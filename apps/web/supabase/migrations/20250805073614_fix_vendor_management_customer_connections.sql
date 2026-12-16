-- Fix vendor management page to show LSPs where shipper is a customer
-- Updated to use customer_relationships table instead of memberships

-- Drop and recreate the view with proper logic
DROP VIEW IF EXISTS public.shipper_lsp_connections CASCADE;

CREATE OR REPLACE VIEW public.shipper_lsp_connections AS
WITH vendor_connections AS (
  -- Get vendors that the shipper has invited (existing behavior - works correctly)
  -- Note: These vendors may or may not have LSP accounts
  SELECT 
    vr.shipper_account_id AS shipper_id,
    vr.vendor_account_id AS lsp_id,
    va.name::text AS lsp_name,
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
  -- Get LSPs where the shipper is a customer (from memberships)
  -- This handles cases where shipper users have customer role in LSP accounts
  SELECT DISTINCT
    sa.id AS shipper_id,
    la.id AS lsp_id,
    la.name::text AS lsp_name,
    la.picture_url::text AS lsp_picture_url,
    la.email::text AS lsp_email,
    'customer'::text AS connection_type,
    true AS is_active, -- Customer memberships are always active if they exist
    am.created_at,
    la.id AS relationship_id -- Use LSP account id as unique identifier
  FROM public.accounts_memberships am
  JOIN public.accounts la ON la.id = am.account_id -- LSP account
  JOIN public.accounts sa ON (
    -- Case 1: Direct account membership
    (sa.id = am.user_id AND sa.is_personal_account = false)
    OR
    -- Case 2: User membership - find shipper account via user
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
-- Removed customer_relationships_connections to avoid duplication
-- The system automatically creates customer relationships when vendors create LSP accounts
-- So vendor_connections already captures these relationships
SELECT * FROM vendor_connections
UNION ALL
SELECT * FROM customer_connections;

-- Grant permissions
GRANT SELECT ON public.shipper_lsp_connections TO authenticated;

-- Recreate the function that uses this view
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
  -- Check if the user has access to this shipper account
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

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_shipper_lsp_connections(uuid) TO authenticated;

-- Add comment explaining the fix
COMMENT ON VIEW public.shipper_lsp_connections IS 'Combined view of all LSP connections for shipper accounts, including both vendor relationships and customer memberships. Fixed to properly handle both direct account memberships and user-based memberships.';