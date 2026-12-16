-- =====================================================
-- FIX BUSINESS ACCOUNT CLAIM EMAIL DUPLICATE
-- =====================================================

-- Update the claim function to not set email on business accounts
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

  -- Update account to set the real owner (but NOT email for business accounts)
  UPDATE public.accounts
  SET 
    primary_owner_user_id = v_user_id,
    -- Don't set email for business accounts to avoid duplicate constraint
    -- email = v_user_email, -- REMOVED: This causes duplicate key error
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
GRANT EXECUTE ON FUNCTION public.claim_business_account_ownership TO authenticated;