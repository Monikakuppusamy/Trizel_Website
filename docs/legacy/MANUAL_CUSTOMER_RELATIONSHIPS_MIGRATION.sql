-- =====================================================
-- MANUAL CUSTOMER RELATIONSHIPS MIGRATION
-- This script populates customer_relationships for existing LSP accounts
-- 
-- IMPORTANT CONTEXT:
-- 1. The system has a unified view (lsp_all_customers_view) that shows both:
--    - Direct customer_relationships (new model)
--    - Vendor_relationships where LSP is the vendor (existing model)
-- 
-- 2. This migration is OPTIONAL - LSPs can already see their customers through
--    the unified view even without running this migration.
-- 
-- 3. Benefits of running this migration:
--    - Creates explicit customer_relationships for better data consistency
--    - Allows LSPs to manage customer details independently of vendor relationships
--    - Enables future features that may depend on customer_relationships table
-- 
-- 4. The migration will NOT affect existing vendor relationships - they remain intact
--    for vendor access to shipper accounts.
-- =====================================================

-- First, let's check what data we have
-- 1. Show existing LSP accounts
SELECT 
    id, 
    name, 
    account_type, 
    created_at
FROM public.accounts 
WHERE account_type = 'lsp' 
AND is_personal_account = false
ORDER BY created_at DESC;

-- 2. Show what LSPs currently see in their unified customer view
SELECT 
    lsp_account_id,
    COUNT(*) as total_customers,
    COUNT(CASE WHEN source_type = 'vendor_relationship' THEN 1 END) as from_vendor_relationships,
    COUNT(CASE WHEN source_type = 'customer_relationship' THEN 1 END) as from_customer_relationships
FROM public.lsp_all_customers_view
GROUP BY lsp_account_id;

-- 3. Show existing vendor relationships where vendor is an LSP (candidates for migration)
SELECT 
    vr.id,
    vr.shipper_account_id,
    shipper.name as shipper_name,
    vr.vendor_account_id,
    vendor.name as vendor_name,
    vendor.account_type as vendor_type,
    vr.vendor_code,
    vr.vendor_status,
    vr.created_at
FROM public.vendor_relationships vr
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
WHERE vendor.account_type = 'lsp'
ORDER BY vr.created_at DESC;

-- 4. Check existing customer relationships
SELECT 
    cr.id,
    lsp.name as lsp_name,
    customer.name as customer_name,
    cr.customer_code,
    cr.customer_status,
    cr.created_at
FROM public.customer_relationships cr
JOIN public.accounts lsp ON lsp.id = cr.lsp_account_id
JOIN public.accounts customer ON customer.id = cr.customer_account_id
ORDER BY cr.created_at DESC;

-- =====================================================
-- MIGRATION SCRIPT
-- This will create customer_relationships for all existing
-- vendor_relationships where the vendor is an LSP
-- =====================================================

-- Dry run first - see what would be inserted
SELECT 
    vr.vendor_account_id as lsp_account_id,
    vr.shipper_account_id as customer_account_id,
    shipper.name as customer_name,
    vr.vendor_code as proposed_customer_code,
    CASE 
        WHEN vr.vendor_status = 'active' THEN 'active'::text
        WHEN vr.vendor_status = 'inactive' THEN 'inactive'::text
        WHEN vr.vendor_status = 'suspended' THEN 'suspended'::text
        ELSE 'pending'::text
    END as customer_status,
    vr.vendor_category as customer_category,
    vr.vendor_tier as customer_tier,
    vr.primary_contact_name,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    vr.created_at
FROM public.vendor_relationships vr
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vendor.account_type = 'lsp'
AND NOT EXISTS (
    -- Skip if relationship already exists
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = vr.vendor_account_id
    AND cr.customer_account_id = vr.shipper_account_id
)
ORDER BY vr.created_at;

-- =====================================================
-- ACTUAL MIGRATION - RUN THIS TO CREATE THE RELATIONSHIPS
-- =====================================================

BEGIN;

-- Insert customer relationships for existing vendor relationships where vendor is LSP
INSERT INTO public.customer_relationships (
    lsp_account_id,
    customer_account_id,
    customer_name,
    customer_code,
    customer_status,
    customer_category,
    customer_tier,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    customer_data,
    created_at,
    created_by,
    updated_at,
    updated_by
)
SELECT 
    vr.vendor_account_id, -- LSP becomes the LSP in customer relationship
    vr.shipper_account_id, -- Shipper becomes the customer
    shipper.name, -- Customer name from shipper account
    -- Generate new customer code using the LSP's prefix
    UPPER(LEFT(REGEXP_REPLACE(vendor.name, '[^a-zA-Z]', '', 'g'), 3)) || 
    '-C' || 
    LPAD(
        (ROW_NUMBER() OVER (PARTITION BY vr.vendor_account_id ORDER BY vr.created_at))::text, 
        4, 
        '0'
    ),
    -- Map status
    CASE 
        WHEN vr.vendor_status = 'active' THEN 'active'::text
        WHEN vr.vendor_status = 'inactive' THEN 'inactive'::text
        WHEN vr.vendor_status = 'suspended' THEN 'suspended'::text
        ELSE 'pending'::text
    END,
    vr.vendor_category,
    vr.vendor_tier,
    vr.primary_contact_name,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    -- Store original vendor code in customer_data for reference
    jsonb_build_object(
        'original_vendor_code', vr.vendor_code,
        'migrated_from_vendor_relationship', true,
        'migration_date', now()
    ),
    vr.created_at,
    vr.created_by,
    vr.updated_at,
    vr.updated_by
FROM public.vendor_relationships vr
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vendor.account_type = 'lsp'
AND NOT EXISTS (
    -- Skip if relationship already exists
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = vr.vendor_account_id
    AND cr.customer_account_id = vr.shipper_account_id
);

-- Show how many records were inserted
SELECT COUNT(*) as inserted_count FROM public.customer_relationships 
WHERE customer_data->>'migrated_from_vendor_relationship' = 'true'
AND created_at >= now() - interval '1 minute';

COMMIT;

-- =====================================================
-- VERIFICATION QUERIES
-- =====================================================

-- 1. Verify the migration - show newly created customer relationships
SELECT 
    cr.id,
    lsp.name as lsp_name,
    customer.name as customer_name,
    cr.customer_code,
    cr.customer_status,
    cr.customer_data->>'original_vendor_code' as original_vendor_code,
    cr.created_at
FROM public.customer_relationships cr
JOIN public.accounts lsp ON lsp.id = cr.lsp_account_id
JOIN public.accounts customer ON customer.id = cr.customer_account_id
WHERE cr.customer_data->>'migrated_from_vendor_relationship' = 'true'
ORDER BY cr.created_at DESC;

-- 2. Check if any LSP vendor relationships were missed
SELECT 
    vr.id,
    vendor.name as lsp_name,
    shipper.name as shipper_name,
    vr.vendor_code,
    'Not migrated - investigate' as status
FROM public.vendor_relationships vr
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vendor.account_type = 'lsp'
AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = vr.vendor_account_id
    AND cr.customer_account_id = vr.shipper_account_id
);

-- 3. Summary statistics
SELECT 
    'Total LSP accounts' as metric,
    COUNT(*) as count
FROM public.accounts 
WHERE account_type = 'lsp' AND is_personal_account = false
UNION ALL
SELECT 
    'Total vendor relationships with LSPs' as metric,
    COUNT(*) as count
FROM public.vendor_relationships vr
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
WHERE vendor.account_type = 'lsp'
UNION ALL
SELECT 
    'Total customer relationships' as metric,
    COUNT(*) as count
FROM public.customer_relationships
UNION ALL
SELECT 
    'Migrated customer relationships' as metric,
    COUNT(*) as count
FROM public.customer_relationships
WHERE customer_data->>'migrated_from_vendor_relationship' = 'true';

-- =====================================================
-- OPTIONAL: Update customer codes to match vendor codes
-- Run this if you want to preserve the original vendor codes
-- =====================================================

-- UPDATE public.customer_relationships cr
-- SET customer_code = cr.customer_data->>'original_vendor_code'
-- WHERE cr.customer_data->>'migrated_from_vendor_relationship' = 'true'
-- AND cr.customer_data->>'original_vendor_code' IS NOT NULL;

-- =====================================================
-- SIMPLIFIED VERSION - QUICK MIGRATION
-- Run this single query to migrate all vendor relationships
-- where the vendor is an LSP to customer relationships
-- =====================================================

INSERT INTO public.customer_relationships (
    lsp_account_id,
    customer_account_id,
    customer_name,
    customer_code,
    customer_status,
    customer_category,
    customer_tier,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    customer_data,
    created_at,
    updated_at
)
SELECT DISTINCT ON (vr.vendor_account_id, vr.shipper_account_id)
    vr.vendor_account_id as lsp_account_id,
    vr.shipper_account_id as customer_account_id,
    shipper.name as customer_name,
    -- Use existing function to generate customer code
    public.generate_customer_code(vr.vendor_account_id) as customer_code,
    CASE 
        WHEN vr.vendor_status = 'active' THEN 'active'::text
        WHEN vr.vendor_status = 'inactive' THEN 'inactive'::text
        WHEN vr.vendor_status = 'suspended' THEN 'suspended'::text
        ELSE 'pending'::text
    END as customer_status,
    vr.vendor_category as customer_category,
    vr.vendor_tier as customer_tier,
    vr.primary_contact_name,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    jsonb_build_object(
        'original_vendor_code', vr.vendor_code,
        'migrated_from_vendor_relationship', true,
        'migration_date', now()
    ) as customer_data,
    vr.created_at,
    now() as updated_at
FROM public.vendor_relationships vr
JOIN public.accounts vendor ON vendor.id = vr.vendor_account_id
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vendor.account_type = 'lsp'
AND vr.vendor_status != 'deleted'
AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = vr.vendor_account_id
    AND cr.customer_account_id = vr.shipper_account_id
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;