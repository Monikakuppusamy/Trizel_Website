-- =====================================================
-- RECEIVED INVITATIONS SYSTEM
-- Enable team accounts to view and respond to incoming vendor/customer invitations
-- =====================================================

-- =====================================================
-- PART 1: Add 'declined' status to invitation CHECK constraints
-- =====================================================

-- Drop and recreate vendor_invitations status CHECK constraint to include 'declined'
ALTER TABLE public.vendor_invitations
DROP CONSTRAINT IF EXISTS vendor_invitations_status_check;

ALTER TABLE public.vendor_invitations
ADD CONSTRAINT vendor_invitations_status_check
CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled', 'declined'));

-- Drop and recreate customer_invitations status CHECK constraint to include 'declined'
ALTER TABLE public.customer_invitations
DROP CONSTRAINT IF EXISTS customer_invitations_status_check;

ALTER TABLE public.customer_invitations
ADD CONSTRAINT customer_invitations_status_check
CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled', 'declined'));

-- =====================================================
-- PART 2: RPC Function to get received vendor invitations
-- LSPs receive vendor invitations from Shippers
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_received_vendor_invitations(p_account_id uuid)
RETURNS TABLE (
  id uuid,
  shipper_account_id uuid,
  vendor_email varchar(320),
  vendor_name varchar(255),
  invitation_message text,
  invitation_token uuid,
  created_at timestamptz,
  expires_at timestamptz,
  shipper_name varchar(255),
  shipper_email varchar(320),
  shipper_picture_url varchar(1000),
  shipper_slug text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Validate the caller has access to the account
  IF NOT public.has_role_on_account(p_account_id) THEN
    RAISE EXCEPTION 'Access denied: You do not have permission to view invitations for this account';
  END IF;

  -- Return pending, non-expired vendor invitations where:
  -- 1. vendor_email matches the account email, OR
  -- 2. vendor_email matches any team member's email
  RETURN QUERY
  SELECT
    vi.id,
    vi.shipper_account_id,
    vi.vendor_email,
    vi.vendor_name,
    vi.invitation_message,
    vi.invitation_token,
    vi.created_at,
    vi.expires_at,
    sa.name as shipper_name,
    sa.email as shipper_email,
    sa.picture_url as shipper_picture_url,
    sa.slug as shipper_slug
  FROM public.vendor_invitations vi
  JOIN public.accounts sa ON sa.id = vi.shipper_account_id
  WHERE vi.status = 'pending'
    AND vi.expires_at > now()
    AND (
      -- Match account email
      vi.vendor_email = (SELECT email FROM public.accounts WHERE id = p_account_id)
      OR
      -- Match any team member's email
      vi.vendor_email IN (
        SELECT u.email
        FROM auth.users u
        JOIN public.accounts_memberships am ON am.user_id = u.id
        WHERE am.account_id = p_account_id
      )
    )
  ORDER BY vi.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_received_vendor_invitations(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_received_vendor_invitations IS
  'Returns pending vendor invitations where the vendor email matches the account email or any team member email';

-- =====================================================
-- PART 3: RPC Function to get received customer invitations
-- Shippers receive customer invitations from LSPs
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_received_customer_invitations(p_account_id uuid)
RETURNS TABLE (
  id uuid,
  lsp_account_id uuid,
  customer_email varchar(320),
  customer_name varchar(255),
  invitation_message text,
  invitation_token uuid,
  created_at timestamptz,
  expires_at timestamptz,
  lsp_name varchar(255),
  lsp_email varchar(320),
  lsp_picture_url varchar(1000),
  lsp_slug text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Validate the caller has access to the account
  IF NOT public.has_role_on_account(p_account_id) THEN
    RAISE EXCEPTION 'Access denied: You do not have permission to view invitations for this account';
  END IF;

  -- Return pending, non-expired customer invitations where:
  -- 1. customer_email matches the account email, OR
  -- 2. customer_email matches any team member's email
  RETURN QUERY
  SELECT
    ci.id,
    ci.lsp_account_id,
    ci.customer_email,
    ci.customer_name,
    ci.invitation_message,
    ci.invitation_token,
    ci.created_at,
    ci.expires_at,
    la.name as lsp_name,
    la.email as lsp_email,
    la.picture_url as lsp_picture_url,
    la.slug as lsp_slug
  FROM public.customer_invitations ci
  JOIN public.accounts la ON la.id = ci.lsp_account_id
  WHERE ci.status = 'pending'
    AND ci.expires_at > now()
    AND (
      -- Match account email
      ci.customer_email = (SELECT email FROM public.accounts WHERE id = p_account_id)
      OR
      -- Match any team member's email
      ci.customer_email IN (
        SELECT u.email
        FROM auth.users u
        JOIN public.accounts_memberships am ON am.user_id = u.id
        WHERE am.account_id = p_account_id
      )
    )
  ORDER BY ci.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_received_customer_invitations(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_received_customer_invitations IS
  'Returns pending customer invitations where the customer email matches the account email or any team member email';

-- =====================================================
-- PART 4: RPC Function to accept received vendor invitation
-- LSP account accepts invitation from Shipper to become their vendor
-- =====================================================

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

GRANT EXECUTE ON FUNCTION public.accept_received_vendor_invitation(uuid, uuid) TO authenticated;

COMMENT ON FUNCTION public.accept_received_vendor_invitation IS
  'Allows an LSP account to accept a vendor invitation from a shipper, creating a vendor relationship';

-- =====================================================
-- PART 5: RPC Function to accept received customer invitation
-- Shipper account accepts invitation from LSP to become their customer
-- =====================================================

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

GRANT EXECUTE ON FUNCTION public.accept_received_customer_invitation(uuid, uuid) TO authenticated;

COMMENT ON FUNCTION public.accept_received_customer_invitation IS
  'Allows a shipper account to accept a customer invitation from an LSP, creating a customer relationship';

-- =====================================================
-- PART 6: RPC Function to decline a received invitation
-- Works for both vendor and customer invitations
-- =====================================================

CREATE OR REPLACE FUNCTION public.decline_received_invitation(
  p_invitation_id uuid,
  p_invitation_type text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_invitation_email text;
  v_sender_name text;
BEGIN
  -- Validate invitation type
  IF p_invitation_type NOT IN ('vendor', 'customer') THEN
    RAISE EXCEPTION 'Invalid invitation type. Must be "vendor" or "customer"';
  END IF;

  IF p_invitation_type = 'vendor' THEN
    -- Get vendor invitation
    SELECT vi.*, sa.name as sender_name
    INTO v_invitation
    FROM public.vendor_invitations vi
    JOIN public.accounts sa ON sa.id = vi.shipper_account_id
    WHERE vi.id = p_invitation_id
      AND vi.status = 'pending';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Vendor invitation not found or already responded';
    END IF;

    v_invitation_email := v_invitation.vendor_email;
    v_sender_name := v_invitation.sender_name;

    -- Validate caller has access to an account where invitation was sent
    IF NOT EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = v_invitation_email
        AND public.has_role_on_account(a.id)
    ) AND NOT EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.accounts_memberships am ON am.user_id = u.id
      WHERE u.email = v_invitation_email
        AND u.id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Access denied: You do not have permission to decline this invitation';
    END IF;

    -- Update the invitation to declined
    UPDATE public.vendor_invitations
    SET
      status = 'declined',
      responded_at = now(),
      updated_at = now(),
      updated_by = auth.uid()
    WHERE id = p_invitation_id;

  ELSE
    -- Get customer invitation
    SELECT ci.*, la.name as sender_name
    INTO v_invitation
    FROM public.customer_invitations ci
    JOIN public.accounts la ON la.id = ci.lsp_account_id
    WHERE ci.id = p_invitation_id
      AND ci.status = 'pending';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Customer invitation not found or already responded';
    END IF;

    v_invitation_email := v_invitation.customer_email;
    v_sender_name := v_invitation.sender_name;

    -- Validate caller has access to an account where invitation was sent
    IF NOT EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = v_invitation_email
        AND public.has_role_on_account(a.id)
    ) AND NOT EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.accounts_memberships am ON am.user_id = u.id
      WHERE u.email = v_invitation_email
        AND u.id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Access denied: You do not have permission to decline this invitation';
    END IF;

    -- Update the invitation to declined
    UPDATE public.customer_invitations
    SET
      status = 'declined',
      responded_at = now(),
      updated_at = now(),
      updated_by = auth.uid()
    WHERE id = p_invitation_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'sender_name', v_sender_name,
    'message', 'Invitation declined successfully'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.decline_received_invitation(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.decline_received_invitation IS
  'Allows declining a vendor or customer invitation. Type must be "vendor" or "customer"';

-- =====================================================
-- PART 7: Add RLS policies for viewing received invitations
-- These allow accounts to view invitations sent to their email
-- =====================================================

-- Policy for vendor_invitations: Allow accounts to view invitations sent to their email
-- This supplements existing policies that allow shippers to view their sent invitations
CREATE POLICY vendor_invitations_received_view ON public.vendor_invitations
  FOR SELECT
  TO authenticated
  USING (
    -- Allow if invitation email matches an account email that user has access to
    EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = vendor_invitations.vendor_email
        AND public.has_role_on_account(a.id)
    )
    OR
    -- Allow if invitation email matches the current user's email
    vendor_invitations.vendor_email = (
      SELECT email FROM auth.users WHERE id = auth.uid()
    )
  );

-- Policy for customer_invitations: Allow accounts to view invitations sent to their email
-- This supplements existing policies that allow LSPs to view their sent invitations
CREATE POLICY customer_invitations_received_view ON public.customer_invitations
  FOR SELECT
  TO authenticated
  USING (
    -- Allow if invitation email matches an account email that user has access to
    EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.email = customer_invitations.customer_email
        AND public.has_role_on_account(a.id)
    )
    OR
    -- Allow if invitation email matches the current user's email
    customer_invitations.customer_email = (
      SELECT email FROM auth.users WHERE id = auth.uid()
    )
  );

-- =====================================================
-- PART 8: Add indexes for better performance
-- =====================================================

-- Index on vendor_email for faster lookups when finding received invitations
CREATE INDEX IF NOT EXISTS idx_vendor_invitations_vendor_email
ON public.vendor_invitations(vendor_email);

-- Index on customer_email for faster lookups when finding received invitations
CREATE INDEX IF NOT EXISTS idx_customer_invitations_customer_email
ON public.customer_invitations(customer_email);

-- =====================================================
-- Add helpful comments
-- =====================================================

COMMENT ON COLUMN public.vendor_invitations.status IS
  'Invitation status: pending, accepted, rejected, expired, cancelled, or declined';

COMMENT ON COLUMN public.customer_invitations.status IS
  'Invitation status: pending, accepted, rejected, expired, cancelled, or declined';
