-- =====================================================
-- FIX: Add team membership when accepting received invitations
--
-- When accepting via "Received Invitations" tab, the RPC functions
-- only created relationship records but not accounts_memberships.
-- This made the flow inconsistent with the email invite path (/join)
-- which creates both. Without membership, the accepted account
-- doesn't appear in the team switcher.
-- =====================================================

-- Fix accept_received_vendor_invitation: add LSP owner as vendor member of Shipper team
CREATE OR REPLACE FUNCTION public.accept_received_vendor_invitation(
  p_invitation_id uuid,
  p_accepting_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_accepting_account record;
  v_relationship_id uuid;
  v_vendor_code text;
BEGIN
  -- Validate caller has invites.manage permission on the accepting account
  IF NOT public.has_permission(auth.uid(), p_accepting_account_id, 'invites.manage'::public.app_permissions) THEN
    RAISE EXCEPTION 'Access denied: You do not have permission to manage invitations for this account';
  END IF;

  -- Get the invitation
  SELECT vi.*, sa.name as shipper_name
  INTO v_invitation
  FROM public.vendor_invitations vi
  JOIN public.accounts sa ON sa.id = vi.shipper_account_id
  WHERE vi.id = p_invitation_id
    AND vi.status = 'pending'
    AND vi.expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;

  -- Get the accepting account details
  SELECT * INTO v_accepting_account
  FROM public.accounts
  WHERE id = p_accepting_account_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accepting account not found';
  END IF;

  -- Validate the accepting account is an LSP
  IF v_accepting_account.account_type != 'lsp' THEN
    RAISE EXCEPTION 'Only LSP accounts can accept vendor invitations';
  END IF;

  -- Validate the invitation email matches the account or a team member
  IF NOT (
    v_invitation.vendor_email = v_accepting_account.email
    OR EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.accounts_memberships am ON am.user_id = u.id
      WHERE am.account_id = p_accepting_account_id
        AND u.email = v_invitation.vendor_email
    )
  ) THEN
    RAISE EXCEPTION 'This invitation was not sent to your account or any of your team members';
  END IF;

  -- Check if relationship already exists
  IF EXISTS (
    SELECT 1 FROM public.vendor_relationships
    WHERE shipper_account_id = v_invitation.shipper_account_id
      AND vendor_account_id = p_accepting_account_id
  ) THEN
    RAISE EXCEPTION 'A vendor relationship already exists with this shipper';
  END IF;

  -- Generate vendor code
  v_vendor_code := upper(substring(COALESCE(v_invitation.vendor_name, v_accepting_account.name) from 1 for 3)) || '-' ||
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
    p_accepting_account_id,
    COALESCE(v_invitation.vendor_name, v_accepting_account.name),
    v_vendor_code,
    'active',
    v_accepting_account.email,
    jsonb_build_object(
      'joined_via', 'received_invitation',
      'invitation_id', v_invitation.id,
      'joined_at', now(),
      'is_lsp', true
    ),
    auth.uid()
  )
  RETURNING id INTO v_relationship_id;

  -- Add the LSP account owner as a vendor member of the Shipper's team
  -- This makes the Shipper appear in the LSP user's team switcher
  INSERT INTO public.accounts_memberships (
    user_id,
    account_id,
    account_role,
    created_by
  ) VALUES (
    v_accepting_account.primary_owner_user_id,
    v_invitation.shipper_account_id,
    'vendor',
    auth.uid()
  )
  ON CONFLICT (user_id, account_id) DO NOTHING;

  -- Also delete the corresponding team invitation if one exists
  -- (since we're creating the membership directly)
  DELETE FROM public.invitations
  WHERE email = v_invitation.vendor_email
    AND account_id = v_invitation.shipper_account_id;

  -- Update the invitation
  UPDATE public.vendor_invitations
  SET
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = p_accepting_account_id,
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object(
    'success', true,
    'relationship_id', v_relationship_id,
    'shipper_name', v_invitation.shipper_name,
    'message', 'Vendor invitation accepted successfully'
  );

EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A vendor relationship already exists with this shipper';
  WHEN OTHERS THEN
    RAISE;
END;
$$;

-- Fix accept_received_customer_invitation: add Shipper owner as customer member of LSP team
CREATE OR REPLACE FUNCTION public.accept_received_customer_invitation(
  p_invitation_id uuid,
  p_accepting_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_accepting_account record;
  v_relationship_id uuid;
  v_customer_code text;
BEGIN
  -- Validate caller has invites.manage permission on the accepting account
  IF NOT public.has_permission(auth.uid(), p_accepting_account_id, 'invites.manage'::public.app_permissions) THEN
    RAISE EXCEPTION 'Access denied: You do not have permission to manage invitations for this account';
  END IF;

  -- Get the invitation
  SELECT ci.*, la.name as lsp_name
  INTO v_invitation
  FROM public.customer_invitations ci
  JOIN public.accounts la ON la.id = ci.lsp_account_id
  WHERE ci.id = p_invitation_id
    AND ci.status = 'pending'
    AND ci.expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;

  -- Get the accepting account details
  SELECT * INTO v_accepting_account
  FROM public.accounts
  WHERE id = p_accepting_account_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accepting account not found';
  END IF;

  -- Validate the accepting account is a shipper
  IF v_accepting_account.account_type != 'shipper' THEN
    RAISE EXCEPTION 'Only shipper accounts can accept customer invitations';
  END IF;

  -- Validate the invitation email matches the account or a team member
  IF NOT (
    v_invitation.customer_email = v_accepting_account.email
    OR EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.accounts_memberships am ON am.user_id = u.id
      WHERE am.account_id = p_accepting_account_id
        AND u.email = v_invitation.customer_email
    )
  ) THEN
    RAISE EXCEPTION 'This invitation was not sent to your account or any of your team members';
  END IF;

  -- Check if relationship already exists
  IF EXISTS (
    SELECT 1 FROM public.customer_relationships
    WHERE lsp_account_id = v_invitation.lsp_account_id
      AND customer_account_id = p_accepting_account_id
  ) THEN
    RAISE EXCEPTION 'A customer relationship already exists with this LSP';
  END IF;

  -- Generate customer code using existing function
  v_customer_code := public.generate_customer_code(v_invitation.lsp_account_id);

  -- Create the customer relationship
  INSERT INTO public.customer_relationships (
    lsp_account_id,
    customer_account_id,
    customer_name,
    customer_code,
    customer_status,
    primary_contact_email,
    customer_data,
    created_by
  ) VALUES (
    v_invitation.lsp_account_id,
    p_accepting_account_id,
    COALESCE(v_invitation.customer_name, v_accepting_account.name),
    v_customer_code,
    'active',
    v_accepting_account.email,
    jsonb_build_object(
      'joined_via', 'received_invitation',
      'invitation_id', v_invitation.id,
      'joined_at', now()
    ),
    auth.uid()
  )
  RETURNING id INTO v_relationship_id;

  -- Add the Shipper account owner as a customer member of the LSP's team
  -- This makes the LSP appear in the Shipper user's team switcher
  INSERT INTO public.accounts_memberships (
    user_id,
    account_id,
    account_role,
    created_by
  ) VALUES (
    v_accepting_account.primary_owner_user_id,
    v_invitation.lsp_account_id,
    'customer',
    auth.uid()
  )
  ON CONFLICT (user_id, account_id) DO NOTHING;

  -- Also delete the corresponding team invitation if one exists
  DELETE FROM public.invitations
  WHERE email = v_invitation.customer_email
    AND account_id = v_invitation.lsp_account_id;

  -- Update the invitation
  UPDATE public.customer_invitations
  SET
    status = 'accepted',
    responded_at = now(),
    customer_account_id = p_accepting_account_id,
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object(
    'success', true,
    'relationship_id', v_relationship_id,
    'lsp_name', v_invitation.lsp_name,
    'message', 'Customer invitation accepted successfully'
  );

EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A customer relationship already exists with this LSP';
  WHEN OTHERS THEN
    RAISE;
END;
$$;
