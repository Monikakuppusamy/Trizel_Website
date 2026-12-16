-- Fix find_lsp_by_tax_id function to verify account_type = 'lsp' in vendor_relationship strategy
-- This ensures only actual LSP accounts are returned, preventing the trigger error
-- "Vendor account must be an LSP account" when updating invoices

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
    -- Now also verifies the vendor account is actually an LSP account
    SELECT
        vr.vendor_account_id,
        a.name::text,
        'vendor_relationship'::text,
        vr.id
    FROM public.vendor_relationships vr
    JOIN public.accounts a ON vr.vendor_account_id = a.id
    WHERE vr.vendor_status = 'active'
    AND a.account_type = 'lsp'  -- Added: ensure vendor is an LSP account
    AND public.normalize_tax_id(vr.vendor_tax_id) = normalized_tax_id
    AND (p_shipper_account_id IS NULL OR vr.shipper_account_id = p_shipper_account_id)

    UNION ALL

    -- Strategy 2: Match in lsp_profiles.tax_id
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

COMMENT ON FUNCTION public.find_lsp_by_tax_id IS 'Find LSP account by tax identifier, optionally filtered by shipper relationship. Searches vendor_relationships, lsp_profiles.tax_id, and lsp_profiles.tax_identifiers. Only returns accounts with account_type = lsp.';
