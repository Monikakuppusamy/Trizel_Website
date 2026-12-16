-- =====================================================
-- FIX: Vendor listing shows user IDs instead of company names
--
-- The shipper_lsp_connections view reads va.name (accounts.name)
-- for the vendor display name. When an LSP team account is created,
-- kit.setup_new_user sets accounts.name to the email prefix
-- (e.g. "rachel.ronquillo"), not the company name.
--
-- The correct company name IS stored in vendor_relationships.vendor_name
-- (populated from vendor_invitations.vendor_name during acceptance).
-- This migration updates the view to prefer vendor_relationships.vendor_name
-- over accounts.name.
-- =====================================================

DROP VIEW IF EXISTS public.shipper_lsp_connections CASCADE;

CREATE OR REPLACE VIEW public.shipper_lsp_connections AS
WITH vendor_connections AS (
  SELECT
    vr.shipper_account_id AS shipper_id,
    vr.vendor_account_id AS lsp_id,
    COALESCE(vr.vendor_name, va.name)::text AS lsp_name,
    va.picture_url::text AS lsp_picture_url,
    va.email::text AS lsp_email,
    'vendor'::text AS connection_type,
    CASE
      WHEN vr.vendor_status = 'active' THEN true
      ELSE false
    END AS is_active,
    vr.created_at,
    vr.id AS relationship_id
  FROM public.vendor_relationships vr
  JOIN public.accounts va ON va.id = vr.vendor_account_id
),
customer_connections AS (
  SELECT DISTINCT
    sa.id AS shipper_id,
    la.id AS lsp_id,
    la.name::text AS lsp_name,
    la.picture_url::text AS lsp_picture_url,
    la.email::text AS lsp_email,
    'customer'::text AS connection_type,
    true AS is_active,
    am.created_at,
    la.id AS relationship_id
  FROM public.accounts_memberships am
  JOIN public.accounts la ON la.id = am.account_id
  JOIN public.accounts sa ON (
    (sa.id = am.user_id AND sa.is_personal_account = false)
    OR
    (EXISTS (
      SELECT 1
      FROM public.accounts_memberships sam
      WHERE sam.user_id = am.user_id
      AND sam.account_id = sa.id
      AND sa.is_personal_account = false
      AND sa.account_type = 'shipper'
    ))
  )
  WHERE am.account_role = 'customer'
    AND la.account_type = 'lsp'
    AND sa.account_type = 'shipper'
    AND sa.is_personal_account = false
)
SELECT * FROM vendor_connections
UNION ALL
SELECT * FROM customer_connections;

GRANT SELECT ON public.shipper_lsp_connections TO authenticated;

-- Recreate the RPC that depends on the view
CREATE OR REPLACE FUNCTION public.get_shipper_lsp_connections(p_shipper_account_id uuid)
RETURNS TABLE (
  lsp_id uuid,
  lsp_name text,
  lsp_picture_url text,
  lsp_email text,
  connection_type text,
  is_active boolean,
  created_at timestamptz,
  relationship_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_role_on_account(p_shipper_account_id) THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  RETURN QUERY
  SELECT
    slc.lsp_id,
    slc.lsp_name,
    slc.lsp_picture_url,
    slc.lsp_email,
    slc.connection_type,
    slc.is_active,
    slc.created_at,
    slc.relationship_id
  FROM public.shipper_lsp_connections slc
  WHERE slc.shipper_id = p_shipper_account_id
  ORDER BY slc.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_shipper_lsp_connections(uuid) TO authenticated;

COMMENT ON VIEW public.shipper_lsp_connections IS
  'Combined view of all LSP connections for shipper accounts. '
  'vendor_connections uses COALESCE(vr.vendor_name, va.name) so the '
  'company name from the invitation is preferred over the account name '
  'which may be an email-derived default.';
