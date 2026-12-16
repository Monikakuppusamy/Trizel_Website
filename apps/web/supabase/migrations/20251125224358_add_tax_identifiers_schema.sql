-- =====================================================
-- TAX IDENTIFIERS SCHEMA MIGRATION
-- Properly structure tax/business identifiers for different regions
-- Supports: ABN, ACN, GST, GSTIN, VAT, EIN, UEN, NZBN, etc.
-- =====================================================

-- 1. Create enum for tax identifier types
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tax_identifier_type') THEN
        CREATE TYPE public.tax_identifier_type AS ENUM (
            -- Australia
            'abn',          -- Australian Business Number (11 digits)
            'acn',          -- Australian Company Number (9 digits)
            'gst_au',       -- Australian GST Registration (same as ABN)
            -- New Zealand
            'nzbn',         -- New Zealand Business Number (13 digits)
            'gst_nz',       -- NZ GST Number
            -- India
            'gstin',        -- GST Identification Number (15 chars)
            'pan',          -- Permanent Account Number (10 chars)
            -- UK/Europe
            'vat_gb',       -- UK VAT Number
            'vat_eu',       -- EU VAT Number (with country prefix)
            'eori',         -- Economic Operators Registration and Identification
            -- USA
            'ein',          -- Employer Identification Number
            'duns',         -- Dun & Bradstreet Number
            -- Singapore
            'uen',          -- Unique Entity Number
            'gst_sg',       -- Singapore GST Registration
            -- Other
            'tax_id',       -- Generic tax ID
            'business_reg', -- Generic business registration
            'other'         -- Other identifier type
        );
    END IF;
END $$;

-- 2. Add structured tax identifier columns to lsp_profiles
ALTER TABLE public.lsp_profiles
ADD COLUMN IF NOT EXISTS tax_identifiers jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS primary_tax_id_type public.tax_identifier_type,
ADD COLUMN IF NOT EXISTS country_code varchar(2); -- ISO 3166-1 alpha-2

-- 3. Add structured tax identifier columns to shipper_profiles
ALTER TABLE public.shipper_profiles
ADD COLUMN IF NOT EXISTS tax_identifiers jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS primary_tax_id_type public.tax_identifier_type,
ADD COLUMN IF NOT EXISTS country_code varchar(2);

-- 4. Add tax identifier fields to vendor_relationships for quick lookup
-- This stores the vendor's tax ID as known to the shipper (for invoice matching)
ALTER TABLE public.vendor_relationships
ADD COLUMN IF NOT EXISTS vendor_tax_id text,
ADD COLUMN IF NOT EXISTS vendor_tax_id_type public.tax_identifier_type,
ADD COLUMN IF NOT EXISTS vendor_country_code varchar(2);

-- 5. Create index for tax identifier lookups
CREATE INDEX IF NOT EXISTS idx_lsp_profiles_tax_id ON public.lsp_profiles(tax_id);
CREATE INDEX IF NOT EXISTS idx_lsp_profiles_country ON public.lsp_profiles(country_code);
CREATE INDEX IF NOT EXISTS idx_shipper_profiles_tax_id ON public.shipper_profiles(tax_id);
CREATE INDEX IF NOT EXISTS idx_shipper_profiles_country ON public.shipper_profiles(country_code);
CREATE INDEX IF NOT EXISTS idx_vendor_relationships_tax_id ON public.vendor_relationships(vendor_tax_id);

-- 6. Create GIN index for JSONB tax_identifiers array search
CREATE INDEX IF NOT EXISTS idx_lsp_profiles_tax_identifiers ON public.lsp_profiles USING GIN(tax_identifiers);
CREATE INDEX IF NOT EXISTS idx_shipper_profiles_tax_identifiers ON public.shipper_profiles USING GIN(tax_identifiers);

-- 7. Function to normalize tax IDs (remove spaces, dashes, convert to uppercase)
CREATE OR REPLACE FUNCTION public.normalize_tax_id(raw_tax_id text)
RETURNS text AS $$
BEGIN
    IF raw_tax_id IS NULL THEN
        RETURN NULL;
    END IF;
    -- Remove spaces, dashes, dots and convert to uppercase
    RETURN upper(regexp_replace(raw_tax_id, '[\s\-\.]', '', 'g'));
END;
$$ LANGUAGE plpgsql IMMUTABLE;

GRANT EXECUTE ON FUNCTION public.normalize_tax_id(text) TO authenticated, service_role;

-- 8. Function to find LSP by tax identifier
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
    SELECT
        vr.vendor_account_id,
        a.name,
        'vendor_relationship'::text,
        vr.id
    FROM public.vendor_relationships vr
    JOIN public.accounts a ON vr.vendor_account_id = a.id
    WHERE vr.vendor_status = 'active'
    AND public.normalize_tax_id(vr.vendor_tax_id) = normalized_tax_id
    AND (p_shipper_account_id IS NULL OR vr.shipper_account_id = p_shipper_account_id)

    UNION ALL

    -- Strategy 2: Match in lsp_profiles.tax_id
    SELECT
        lp.account_id,
        a.name,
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
        a.name,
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

GRANT EXECUTE ON FUNCTION public.find_lsp_by_tax_id(text, uuid) TO authenticated, service_role;

-- 9. Function to validate ABN (Australian Business Number) - basic check
CREATE OR REPLACE FUNCTION public.validate_abn(abn text)
RETURNS boolean AS $$
DECLARE
    clean_abn text;
    weights integer[] := ARRAY[10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
    total integer := 0;
    i integer;
BEGIN
    clean_abn := public.normalize_tax_id(abn);

    -- ABN must be exactly 11 digits
    IF clean_abn IS NULL OR length(clean_abn) != 11 OR clean_abn !~ '^\d{11}$' THEN
        RETURN false;
    END IF;

    -- ABN validation: subtract 1 from first digit, then weighted sum mod 89 = 0
    FOR i IN 1..11 LOOP
        IF i = 1 THEN
            total := total + ((substring(clean_abn, i, 1)::integer - 1) * weights[i]);
        ELSE
            total := total + (substring(clean_abn, i, 1)::integer * weights[i]);
        END IF;
    END LOOP;

    RETURN total % 89 = 0;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

GRANT EXECUTE ON FUNCTION public.validate_abn(text) TO authenticated, service_role;

-- 10. Migrate existing tax_id data to new structure
-- For LSP profiles: if tax_id looks like ABN (11 digits), set type accordingly
UPDATE public.lsp_profiles
SET
    primary_tax_id_type = CASE
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{11}$' THEN 'abn'::public.tax_identifier_type
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{9}$' THEN 'acn'::public.tax_identifier_type
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{15}[A-Z0-9]*$' THEN 'gstin'::public.tax_identifier_type
        ELSE 'tax_id'::public.tax_identifier_type
    END,
    tax_identifiers = CASE
        WHEN tax_id IS NOT NULL AND tax_id != '' THEN
            jsonb_build_array(jsonb_build_object(
                'type', CASE
                    WHEN public.normalize_tax_id(tax_id) ~ '^\d{11}$' THEN 'abn'
                    WHEN public.normalize_tax_id(tax_id) ~ '^\d{9}$' THEN 'acn'
                    ELSE 'tax_id'
                END,
                'value', tax_id,
                'is_primary', true
            ))
        ELSE '[]'::jsonb
    END
WHERE primary_tax_id_type IS NULL;

-- For shipper profiles: similar migration
UPDATE public.shipper_profiles
SET
    primary_tax_id_type = CASE
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{11}$' THEN 'abn'::public.tax_identifier_type
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{9}$' THEN 'acn'::public.tax_identifier_type
        WHEN public.normalize_tax_id(tax_id) ~ '^\d{15}[A-Z0-9]*$' THEN 'gstin'::public.tax_identifier_type
        ELSE 'tax_id'::public.tax_identifier_type
    END,
    tax_identifiers = CASE
        WHEN tax_id IS NOT NULL AND tax_id != '' THEN
            jsonb_build_array(jsonb_build_object(
                'type', CASE
                    WHEN public.normalize_tax_id(tax_id) ~ '^\d{11}$' THEN 'abn'
                    WHEN public.normalize_tax_id(tax_id) ~ '^\d{9}$' THEN 'acn'
                    ELSE 'tax_id'
                END,
                'value', tax_id,
                'is_primary', true
            ))
        ELSE '[]'::jsonb
    END
WHERE primary_tax_id_type IS NULL;

-- 11. Add helpful comments
COMMENT ON TYPE public.tax_identifier_type IS 'Enum for different tax/business identifier types across regions';
COMMENT ON COLUMN public.lsp_profiles.tax_identifiers IS 'JSON array of tax identifiers: [{type: "abn", value: "12345678901", is_primary: true}]';
COMMENT ON COLUMN public.lsp_profiles.primary_tax_id_type IS 'Type of the primary tax_id field';
COMMENT ON COLUMN public.vendor_relationships.vendor_tax_id IS 'Vendor tax ID as known to shipper (for invoice matching)';
COMMENT ON FUNCTION public.find_lsp_by_tax_id IS 'Find LSP account by tax identifier, optionally filtered by shipper relationship';
COMMENT ON FUNCTION public.normalize_tax_id IS 'Normalize tax ID by removing spaces, dashes and converting to uppercase';
COMMENT ON FUNCTION public.validate_abn IS 'Validate Australian Business Number using weighted checksum algorithm';
