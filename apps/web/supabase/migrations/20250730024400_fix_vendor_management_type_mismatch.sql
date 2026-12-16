-- Fix type mismatch in get_shipper_lsp_connections function
-- The accounts.name column is varchar(255) but function expects text

-- Drop the existing function
DROP FUNCTION IF EXISTS public.get_shipper_lsp_connections(uuid);

-- Recreate with proper casting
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
    slc.lsp_name::text, -- Explicit cast to text
    slc.lsp_picture_url::text, -- Explicit cast to text
    slc.lsp_email::text, -- Explicit cast to text
    slc.connection_type::text, -- Explicit cast to text
    slc.is_active,
    slc.created_at,
    slc.relationship_id
  FROM public.shipper_lsp_connections slc
  WHERE slc.shipper_id = p_shipper_account_id
  ORDER BY slc.created_at DESC;
END;
$$;

-- Also update the view to ensure proper casting
DROP VIEW IF EXISTS public.shipper_lsp_connections;

CREATE OR REPLACE VIEW public.shipper_lsp_connections AS
WITH vendor_connections AS (
  -- Get LSPs that are vendors to the shipper
  SELECT 
    vr.shipper_account_id AS shipper_id,
    vr.vendor_account_id AS lsp_id,
    va.name::text AS lsp_name, -- Cast to text
    va.picture_url::text AS lsp_picture_url, -- Cast to text
    va.email::text AS lsp_email, -- Cast to text
    'vendor'::text AS connection_type,
    CASE 
      WHEN vr.vendor_status = 'active' THEN true 
      ELSE false 
    END AS is_active,
    vr.created_at,
    vr.id AS relationship_id
  FROM public.vendor_relationships vr
  JOIN public.accounts va ON va.id = vr.vendor_account_id
  WHERE va.account_type = 'lsp'
),
customer_connections AS (
  -- Get LSPs where the shipper is a customer
  SELECT 
    sa.id AS shipper_id,
    la.id AS lsp_id,
    la.name::text AS lsp_name, -- Cast to text
    la.picture_url::text AS lsp_picture_url, -- Cast to text
    la.email::text AS lsp_email, -- Cast to text
    'customer'::text AS connection_type,
    true AS is_active, -- Customer memberships are always active if they exist
    am.created_at,
    am.account_id AS relationship_id -- Use membership account_id as unique identifier
  FROM public.accounts_memberships am
  JOIN public.accounts la ON la.id = am.account_id -- LSP account
  JOIN public.accounts sa ON sa.primary_owner_user_id = am.user_id -- Shipper's personal account
  WHERE am.account_role = 'customer'
    AND la.account_type = 'lsp'
    AND sa.account_type = 'shipper'
    AND sa.is_personal_account = false
)
SELECT * FROM vendor_connections
UNION ALL
SELECT * FROM customer_connections;

-- Grant permissions
GRANT SELECT ON public.shipper_lsp_connections TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_shipper_lsp_connections(uuid) TO authenticated;