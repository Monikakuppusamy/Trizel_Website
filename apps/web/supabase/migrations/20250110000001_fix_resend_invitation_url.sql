-- Fix the resend_business_invitation function to properly build the invitation URL
CREATE OR REPLACE FUNCTION public.resend_business_invitation(
  p_account_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_account RECORD;
  v_old_invitation RECORD;
  v_new_token TEXT;
  v_new_expires_at TIMESTAMPTZ;
  v_invitation_url TEXT;
  v_site_url TEXT;
BEGIN
  -- Check if user is super admin
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can resend business invitations';
  END IF;

  -- Get the account and old invitation details
  SELECT 
    a.id,
    a.name,
    a.slug,
    a.account_type,
    i.id as invitation_id,
    i.email,
    i.account_id,
    i.expires_at,
    i.invite_token
  INTO v_account
  FROM public.accounts a
  LEFT JOIN public.invitations i ON i.account_id = a.id
  WHERE a.id = p_account_id
    AND a.is_personal_account = false
    AND i.id IS NOT NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business account or invitation not found';
  END IF;

  -- Get site URL (in production this would come from environment)
  v_site_url := COALESCE(
    current_setting('app.settings.site_url', true),
    'http://localhost:3000'
  );

  -- Check if there's already a valid invitation
  IF v_account.expires_at > NOW() THEN
    -- Return existing invitation details
    v_invitation_url := v_site_url || '/claim-business/' || v_account.invite_token;
    
    RETURN jsonb_build_object(
      'success', true,
      'account_id', v_account.id,
      'account_slug', v_account.slug,
      'contact_email', v_account.email,
      'invitation_url', v_invitation_url,
      'expires_at', v_account.expires_at,
      'message', 'Existing invitation is still valid'
    );
  END IF;

  -- Generate new token and expiry
  v_new_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_new_expires_at := NOW() + INTERVAL '7 days';

  -- Update the existing invitation with new token and expiry
  UPDATE public.invitations
  SET 
    invite_token = v_new_token,
    expires_at = v_new_expires_at,
    updated_at = NOW(),
    updated_by = auth.uid()
  WHERE account_id = p_account_id
  RETURNING email INTO v_old_invitation;

  -- Build invitation URL
  v_invitation_url := v_site_url || '/claim-business/' || v_new_token;

  -- Return success with new invitation details
  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_account.id,
    'account_slug', v_account.slug,
    'contact_email', v_old_invitation.email,
    'invitation_url', v_invitation_url,
    'expires_at', v_new_expires_at,
    'message', 'Invitation resent successfully'
  );

EXCEPTION
  WHEN OTHERS THEN
    RAISE EXCEPTION 'Error resending invitation: %', SQLERRM;
END;
$$;

-- Comment on the function
COMMENT ON FUNCTION public.resend_business_invitation(uuid) IS 'Resends business account invitation with a new token and extended expiry. Only super admins can execute this function.';