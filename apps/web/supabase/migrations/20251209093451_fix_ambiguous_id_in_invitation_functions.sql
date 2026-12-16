-- =====================================================
-- FIX: Ambiguous column reference "id" in invitation functions
-- The subqueries were using unqualified "id" which is ambiguous
-- when the outer query already joins public.accounts
-- =====================================================

-- Fix get_received_vendor_invitations function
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
      -- Match account email (FIX: use alias to avoid ambiguity)
      vi.vendor_email = (SELECT acc.email FROM public.accounts acc WHERE acc.id = p_account_id)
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

-- Fix get_received_customer_invitations function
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
      -- Match account email (FIX: use alias to avoid ambiguity)
      ci.customer_email = (SELECT acc.email FROM public.accounts acc WHERE acc.id = p_account_id)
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

-- Comments remain unchanged
COMMENT ON FUNCTION public.get_received_vendor_invitations IS
  'Returns pending vendor invitations where the vendor email matches the account email or any team member email';

COMMENT ON FUNCTION public.get_received_customer_invitations IS
  'Returns pending customer invitations where the customer email matches the account email or any team member email';
