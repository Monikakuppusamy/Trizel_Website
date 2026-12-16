-- Fix the vendor invitation acceptance function
-- Remove the requirement for LSP account type since vendors use personal accounts

CREATE OR REPLACE FUNCTION public.accept_vendor_invitation(
  p_invitation_token uuid,
  p_vendor_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_relationship_id uuid;
  v_vendor_code text;
BEGIN
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.vendor_invitations
  WHERE invitation_token = p_invitation_token
    AND status = 'pending'
    AND expires_at > now();
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;
  
  -- Verify the accepting account exists and is a personal account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_vendor_account_id 
    AND is_personal_account = true
  ) THEN
    RAISE EXCEPTION 'Vendor account must be a personal account';
  END IF;
  
  -- Verify the user has access to the account (is the owner)
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts
    WHERE id = p_vendor_account_id
    AND primary_owner_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'You do not have access to this account';
  END IF;
  
  -- Generate vendor code
  v_vendor_code := upper(substring(v_invitation.vendor_name from 1 for 3)) || '-' || 
                   to_char(now(), 'MMDD') || '-' || 
                   substring(md5(random()::text) from 1 for 4);
  
  -- Create the vendor relationship
  INSERT INTO public.vendor_relationships (
    shipper_account_id,
    vendor_account_id,
    vendor_name,
    vendor_code,
    vendor_status,
    primary_contact_email,
    vendor_data,
    created_by
  ) VALUES (
    v_invitation.shipper_account_id,
    p_vendor_account_id,
    COALESCE(v_invitation.vendor_name, (SELECT name FROM public.accounts WHERE id = p_vendor_account_id)),
    v_vendor_code,
    'active',
    (SELECT email FROM auth.users WHERE id = auth.uid()),
    jsonb_build_object(
      'joined_via', 'direct_invitation',
      'invitation_id', v_invitation.id,
      'joined_at', now(),
      'onboarding_completed', false
    ),
    auth.uid()
  )
  RETURNING id INTO v_relationship_id;
  
  -- Update the invitation
  UPDATE public.vendor_invitations
  SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = p_vendor_account_id,
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = v_invitation.id;
  
  RETURN jsonb_build_object(
    'success', true,
    'relationship_id', v_relationship_id,
    'message', 'Vendor invitation accepted successfully'
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A vendor relationship already exists';
  WHEN OTHERS THEN
    RAISE;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.accept_vendor_invitation(uuid, uuid) TO authenticated;