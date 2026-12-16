-- Remove the overly restrictive LSP account check on invoices.vendor_account_id
--
-- The original constraint required vendor_account_id to be an LSP account,
-- but vendors may be onboarded via vendor_relationships without having
-- created their own LSP account yet. They exist as "vendor" role members
-- in the shipper's account.
--
-- The vendor_account_id should be able to reference any account that is
-- in a vendor relationship with the shipper.

-- Drop the trigger that enforces LSP account type
DROP TRIGGER IF EXISTS ensure_vendor_is_lsp ON public.invoices;

-- Drop the function as it's no longer needed
DROP FUNCTION IF EXISTS public.check_vendor_is_lsp();

-- Also revert the find_lsp_by_tax_id function to not require account_type = 'lsp'
-- for vendor_relationships, since vendors may not have LSP accounts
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
    -- Does NOT require account_type = 'lsp' since vendors may not have LSP accounts yet
    SELECT
        vr.vendor_account_id,
        a.name::text,
        'vendor_relationship'::text,
        vr.id
    FROM public.vendor_relationships vr
    JOIN public.accounts a ON vr.vendor_account_id = a.id
    WHERE vr.vendor_status = 'active'
    AND public.normalize_tax_id(vr.vendor_tax_id) = normalized_tax_id
    AND (p_shipper_account_id IS NULL OR vr.shipper_account_id = p_shipper_account_id)

    UNION ALL

    -- Strategy 2: Match in lsp_profiles.tax_id (for vendors who have LSP accounts)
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

COMMENT ON FUNCTION public.find_lsp_by_tax_id IS 'Find vendor account by tax identifier. Strategy 1 matches vendor_relationships (any account type). Strategies 2-3 match lsp_profiles for vendors with LSP accounts.';
