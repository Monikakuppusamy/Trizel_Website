-- =====================================================
-- FIX INVITATION ROLE CONSTRAINT FOR ACCOUNT OWNER INVITATIONS
-- =====================================================

-- First, let's make the role column nullable for account_owner invitations
ALTER TABLE public.invitations 
ALTER COLUMN role DROP NOT NULL;

-- Update the function to handle the role properly
DROP FUNCTION IF EXISTS public.create_account_for_business(text, text, text, text);

CREATE OR REPLACE FUNCTION public.create_account_for_business(
  p_account_name text,
  p_account_type text,
  p_primary_contact_email text,
  p_primary_contact_name text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_account_id uuid;
  v_invite_token text;
  v_existing_user_id uuid;
  v_account_slug text;
  v_owner_role text;
BEGIN
  -- Only superadmin can use this function
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only superadmin can create accounts for businesses';
  END IF;

  -- Validate account type
  IF p_account_type NOT IN ('lsp', 'shipper') THEN
    RAISE EXCEPTION 'Invalid account type. Must be either "lsp" or "shipper"';
  END IF;

  -- Get the owner role
  SELECT public.get_upper_system_role() INTO v_owner_role;

  -- Check if user with this email already exists
  SELECT id INTO v_existing_user_id
  FROM public.accounts
  WHERE email = p_primary_contact_email
  AND is_personal_account = true;

  -- Create the business account with the superadmin as temporary owner
  INSERT INTO public.accounts(
    name,
    is_personal_account,
    account_type,
    email,
    primary_owner_user_id,
    created_by
  )
  VALUES (
    p_account_name,
    false,
    p_account_type,
    p_primary_contact_email,
    auth.uid(), -- Use superadmin as temporary owner
    auth.uid()
  )
  RETURNING id, slug INTO v_new_account_id, v_account_slug;

  -- Generate secure invite token using pgcrypto extension
  v_invite_token := encode(extensions.gen_random_bytes(32), 'hex');

  -- Create an invitation for the primary contact
  INSERT INTO public.invitations(
    account_id,
    email,
    invite_token,
    invited_by,
    role, -- Add the owner role here
    expires_at,
    invitation_type,
    metadata
  )
  VALUES (
    v_new_account_id,
    p_primary_contact_email,
    v_invite_token,
    auth.uid(),
    v_owner_role, -- Use the owner role
    now() + interval '30 days',
    'account_owner',
    jsonb_build_object(
      'account_type', p_account_type,
      'contact_name', p_primary_contact_name,
      'is_initial_setup', true,
      'temporary_owner_id', auth.uid()
    )
  );

  -- Return account details and invitation info
  RETURN jsonb_build_object(
    'account_id', v_new_account_id,
    'account_slug', v_account_slug,
    'account_type', p_account_type,
    'invitation_token', v_invite_token,
    'invitation_url', '/join/business/' || v_invite_token,
    'contact_email', p_primary_contact_email
  );
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_account_for_business TO authenticated;

-- Add a check constraint to ensure role is only required for team_member invitations
ALTER TABLE public.invitations
ADD CONSTRAINT invitation_role_required_for_team_members
CHECK (
  (invitation_type = 'team_member' AND role IS NOT NULL) OR
  (invitation_type IN ('vendor', 'account_owner') AND role IS NOT NULL) OR
  (invitation_type NOT IN ('team_member', 'vendor', 'account_owner'))
);