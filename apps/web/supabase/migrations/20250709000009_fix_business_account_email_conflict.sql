-- =====================================================
-- FIX BUSINESS ACCOUNT EMAIL CONFLICT
-- =====================================================

-- Update the function to not store email in accounts table for business accounts
-- This prevents conflicts when the user tries to sign up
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

  -- Check if user with this email already exists in auth.users
  SELECT id INTO v_existing_user_id
  FROM auth.users
  WHERE email = p_primary_contact_email;

  -- Create the business account
  -- Don't store email to avoid conflicts - it will be set when account is claimed
  INSERT INTO public.accounts(
    name,
    is_personal_account,
    account_type,
    email, -- Will be NULL for now
    primary_owner_user_id,
    created_by
  )
  VALUES (
    p_account_name,
    false,
    p_account_type,
    NULL, -- Don't set email yet to avoid conflicts
    COALESCE(v_existing_user_id, auth.uid()), -- Use existing user or admin
    auth.uid()
  )
  RETURNING id, slug INTO v_new_account_id, v_account_slug;

  -- Generate secure invite token
  v_invite_token := encode(extensions.gen_random_bytes(32), 'hex');

  -- Create an invitation
  INSERT INTO public.invitations(
    account_id,
    email,
    invite_token,
    invited_by,
    role,
    expires_at,
    invitation_type,
    metadata
  )
  VALUES (
    v_new_account_id,
    p_primary_contact_email,
    v_invite_token,
    auth.uid(),
    v_owner_role,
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
    'invitation_url', '/claim-business/' || v_invite_token,
    'contact_email', p_primary_contact_email
  );
END;
$$;

-- Update the claim function to set the email when claimed
DROP FUNCTION IF EXISTS public.claim_business_account_ownership(text);

CREATE OR REPLACE FUNCTION public.claim_business_account_ownership(
  p_invite_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_account record;
  v_user_id uuid;
  v_temp_owner_id uuid;
  v_user_email text;
BEGIN
  v_user_id := auth.uid();
  
  -- Get user email
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;
  
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.invitations
  WHERE invite_token = p_invite_token
  AND expires_at > now()
  AND invitation_type = 'account_owner';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;

  -- Verify email matches
  IF v_user_email != v_invitation.email THEN
    RAISE EXCEPTION 'Email mismatch. Please sign up with the invited email address.';
  END IF;

  -- Get the account
  SELECT * INTO v_account
  FROM public.accounts
  WHERE id = v_invitation.account_id;

  -- Get temporary owner from metadata
  v_temp_owner_id := (v_invitation.metadata->>'temporary_owner_id')::uuid;

  -- Update account to set the real owner and email
  UPDATE public.accounts
  SET 
    primary_owner_user_id = v_user_id,
    email = v_user_email, -- Set email now
    updated_at = now(),
    updated_by = v_user_id
  WHERE id = v_invitation.account_id;

  -- Remove the temporary owner (superadmin) from memberships if they were added
  DELETE FROM public.accounts_memberships
  WHERE account_id = v_invitation.account_id
  AND user_id = v_temp_owner_id;

  -- Add user as owner member
  INSERT INTO public.accounts_memberships(
    account_id,
    user_id,
    account_role
  )
  VALUES (
    v_invitation.account_id,
    v_user_id,
    public.get_upper_system_role()
  )
  ON CONFLICT (account_id, user_id) DO UPDATE
  SET account_role = public.get_upper_system_role();

  -- Mark invitation as used
  UPDATE public.invitations
  SET 
    updated_at = now()
  WHERE id = v_invitation.id;

  -- If this is an LSP account, vendor relationship will be handled by triggers
  
  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_account.id,
    'account_slug', v_account.slug,
    'account_type', v_account.account_type
  );
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_account_for_business TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_business_account_ownership TO authenticated;