-- Fix find_lsp_by_tax_id to return vendor_name from vendor_relationships
-- instead of account name, since vendor_name contains the actual business name
-- (e.g., "CEVA FREIGHT AUSTRALIA PTY LTD") while accounts.name may just be
-- derived from email (e.g., "ceva_admin")

CREATE OR REPLACE FUNCTION public.find_lsp_by_tax_id(
    p_tax_id text,
    p_shipper_account_id uuid DEFAULT NULL
)
RETURNS TABLE (
    lsp_account_id uuid,
    lsp_name text,
    match_type text,
    vendor_relationship_id uuid
) AS $$
DECLARE
    normalized_tax_id text;
BEGIN
    normalized_tax_id := public.normalize_tax_id(p_tax_id);

    IF normalized_tax_id IS NULL OR length(normalized_tax_id) < 5 THEN
        RETURN;
    END IF;

    RETURN QUERY
    -- Strategy 1: Match in vendor_relationships (shipper's known vendors)
    -- Returns vendor_name from vendor_relationships (the actual business name)
    SELECT
        vr.vendor_account_id,
        vr.vendor_name::text,  -- Use vendor_name from vendor_relationships, not accounts.name
        'vendor_relationship'::text,
        vr.id
    FROM public.vendor_relationships vr
    WHERE vr.vendor_status = 'active'
    AND public.normalize_tax_id(vr.vendor_tax_id) = normalized_tax_id
    AND (p_shipper_account_id IS NULL OR vr.shipper_account_id = p_shipper_account_id)

    UNION ALL

    -- Strategy 2: Match in lsp_profiles.tax_id (for vendors who have LSP accounts)
    -- For LSP profiles, use the account name since they've set up their business account
    SELECT
        lp.account_id,
        a.name::text,
        'lsp_profile'::text,
        NULL::uuid
    FROM public.lsp_profiles lp
    JOIN public.accounts a ON lp.account_id = a.id
    WHERE a.account_type = 'lsp'
    AND public.normalize_tax_id(lp.tax_id) = normalized_tax_id

    UNION ALL

    -- Strategy 3: Match in lsp_profiles.tax_identifiers JSONB array
    SELECT
        lp.account_id,
        a.name::text,
        'lsp_profile_identifiers'::text,
        NULL::uuid
    FROM public.lsp_profiles lp
    JOIN public.accounts a ON lp.account_id = a.id
    WHERE a.account_type = 'lsp'
    AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(lp.tax_identifiers) AS ti
        WHERE public.normalize_tax_id(ti->>'value') = normalized_tax_id
    )

    LIMIT 5;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.find_lsp_by_tax_id IS 'Find vendor account by tax identifier. Returns vendor_name from vendor_relationships for strategy 1, account name for LSP profile matches.';
