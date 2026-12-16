-- Migration: Backfill vendor_tax_id from vendor_data.tax_number
-- This migration populates the dedicated vendor_tax_id column from the JSONB vendor_data.tax_number field
-- for existing vendor_relationships records where vendor_tax_id is NULL but vendor_data contains a tax_number

-- Backfill vendor_tax_id from vendor_data.tax_number
UPDATE public.vendor_relationships
SET
  vendor_tax_id = vendor_data->>'tax_number',
  -- Default to 'abn' for Australian vendors if no tax_id_type is specified
  -- This can be adjusted later through the vendor profile form
  vendor_tax_id_type = CASE
    WHEN vendor_data->>'tax_id_type' IS NOT NULL THEN (vendor_data->>'tax_id_type')::public.tax_identifier_type
    WHEN vendor_country_code = 'AU' OR vendor_data->'address'->>'country' ILIKE '%australia%' THEN 'abn'::public.tax_identifier_type
    ELSE NULL
  END,
  -- Set country code from address if not already set
  vendor_country_code = COALESCE(
    vendor_country_code,
    CASE
      WHEN vendor_data->'address'->>'country' ILIKE '%australia%' THEN 'AU'
      WHEN vendor_data->'address'->>'country' ILIKE '%new zealand%' THEN 'NZ'
      WHEN vendor_data->'address'->>'country' ILIKE '%united states%' OR vendor_data->'address'->>'country' ILIKE '%usa%' THEN 'US'
      WHEN vendor_data->'address'->>'country' ILIKE '%united kingdom%' OR vendor_data->'address'->>'country' ILIKE '%uk%' THEN 'GB'
      WHEN vendor_data->'address'->>'country' ILIKE '%india%' THEN 'IN'
      WHEN vendor_data->'address'->>'country' ILIKE '%singapore%' THEN 'SG'
      WHEN vendor_data->'address'->>'country' ILIKE '%germany%' THEN 'DE'
      WHEN vendor_data->'address'->>'country' ILIKE '%france%' THEN 'FR'
      WHEN vendor_data->'address'->>'country' ILIKE '%netherlands%' THEN 'NL'
      WHEN vendor_data->'address'->>'country' ILIKE '%italy%' THEN 'IT'
      WHEN vendor_data->'address'->>'country' ILIKE '%spain%' THEN 'ES'
      ELSE NULL
    END
  )
WHERE
  vendor_tax_id IS NULL
  AND vendor_data->>'tax_number' IS NOT NULL
  AND vendor_data->>'tax_number' != '';

-- Add comment documenting this migration
COMMENT ON COLUMN public.vendor_relationships.vendor_tax_id IS 'Vendor tax ID for invoice matching. Backfilled from vendor_data.tax_number on 2025-11-26.';
