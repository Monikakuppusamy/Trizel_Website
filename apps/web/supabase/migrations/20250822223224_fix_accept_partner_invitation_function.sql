-- Fix the accept_partner_invitation function to match the actual partner_relationships table structure
-- Remove partner_name and partner_email columns, add partner_code

CREATE OR REPLACE FUNCTION public.accept_partner_invitation(
  p_invitation_token UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation RECORD;
  v_user_id UUID;
  v_user_email TEXT;
  v_relationship_id UUID;
  v_result JSONB;
BEGIN
  -- Get the current user ID
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not authenticated';
  END IF;
  
  -- Get user email
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;
  
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.partner_invitations
  WHERE invitation_token = p_invitation_token
  AND status = 'pending'
  AND expires_at > NOW();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;
  
  -- Check if email matches
  IF v_user_email != v_invitation.partner_email THEN
    RAISE EXCEPTION 'This invitation was sent to a different email address';
  END IF;
  
  -- Check if relationship already exists
  IF EXISTS (
    SELECT 1 FROM public.partner_relationships
    WHERE primary_lsp_account_id = v_invitation.primary_lsp_account_id
    AND partner_user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Partner relationship already exists';
  END IF;
  
  -- Update invitation status
  UPDATE public.partner_invitations
  SET 
    status = 'accepted',
    accepted_at = NOW(),
    updated_at = NOW(),
    updated_by = v_user_id
  WHERE id = v_invitation.id;
  
  -- Add user as team member with partner role
  INSERT INTO public.accounts_memberships (
    account_id,
    user_id,
    account_role,
    created_by,
    updated_by
  ) VALUES (
    v_invitation.primary_lsp_account_id,
    v_user_id,
    'partner',
    v_user_id,
    v_user_id
  )
  ON CONFLICT (account_id, user_id) DO UPDATE
  SET account_role = 'partner',
      updated_at = NOW();
  
  -- Create partner relationship with correct columns
  INSERT INTO public.partner_relationships (
    primary_lsp_account_id,
    partner_user_id,
    partner_code,
    markup_percentage,
    markup_type,
    status,
    created_by,
    updated_by,
    created_at,
    updated_at
  ) VALUES (
    v_invitation.primary_lsp_account_id,
    v_user_id,
    COALESCE(v_invitation.partner_code, 'PARTNER-' || SUBSTRING(v_user_id::text, 1, 8)),
    COALESCE(v_invitation.markup_percentage, 0.0),
    COALESCE(v_invitation.markup_type, 'percentage'),
    'active',
    v_user_id,
    v_user_id,
    NOW(),
    NOW()
  )
  ON CONFLICT (primary_lsp_account_id, partner_user_id) 
  DO NOTHING
  RETURNING id INTO v_relationship_id;
  
  v_result := jsonb_build_object(
    'success', true,
    'primary_lsp_account_id', v_invitation.primary_lsp_account_id,
    'relationship_id', v_relationship_id,
    'message', 'You have been successfully added as a partner.'
  );
  
  RETURN v_result;
END;
$$;

-- Ensure grant is in place
GRANT EXECUTE ON FUNCTION public.accept_partner_invitation(uuid) TO authenticated;