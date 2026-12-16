-- =====================================================
-- MANUAL CUSTOMER RELATIONSHIPS MIGRATION V2
-- Updated version that correctly handles the relationship between
-- personal accounts (with vendor relationships) and LSP team accounts
-- =====================================================

-- IMPORTANT: This migration will create customer relationships for ALL LSPs
-- based on vendor relationships tied to the LSP owners' personal accounts

-- 1. First, let's see what we're going to migrate
-- This shows all LSP team accounts and their associated vendor relationships
WITH lsp_vendor_mapping AS (
    SELECT 
        lsp.id as lsp_account_id,
        lsp.name as lsp_name,
        lsp.primary_owner_user_id,
        personal.id as personal_account_id,
        vr.shipper_account_id,
        shipper.name as shipper_name,
        vr.vendor_code,
        vr.vendor_status,
        vr.created_at as relationship_created_at
    FROM public.accounts lsp
    -- Join to get the owner's personal account
    JOIN public.accounts personal ON personal.primary_owner_user_id = lsp.primary_owner_user_id 
        AND personal.is_personal_account = true
    -- Join to get vendor relationships from personal account
    JOIN public.vendor_relationships vr ON vr.vendor_account_id = personal.id
    -- Join to get shipper details
    JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
    WHERE lsp.account_type = 'lsp' 
    AND lsp.is_personal_account = false
    AND vr.vendor_status != 'deleted'
)
SELECT 
    lsp_account_id,
    lsp_name,
    COUNT(*) as vendor_relationships_count,
    STRING_AGG(shipper_name, ', ') as shippers
FROM lsp_vendor_mapping
GROUP BY lsp_account_id, lsp_name
ORDER BY lsp_name;

-- 2. Check what already exists in customer_relationships
SELECT 
    lsp.name as lsp_name,
    COUNT(cr.id) as existing_customer_relationships
FROM public.accounts lsp
LEFT JOIN public.customer_relationships cr ON cr.lsp_account_id = lsp.id
WHERE lsp.account_type = 'lsp' 
AND lsp.is_personal_account = false
GROUP BY lsp.name
ORDER BY lsp.name;

-- =====================================================
-- MAIN MIGRATION QUERY
-- This will create customer relationships for all LSPs
-- based on their personal account vendor relationships
-- =====================================================

BEGIN;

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
SELECT DISTINCT ON (lsp.id, vr.shipper_account_id)
    lsp.id as lsp_account_id,  -- LSP team account ID
    vr.shipper_account_id as customer_account_id,
    shipper.name as customer_name,
    -- Generate customer code using LSP name
    public.generate_customer_code(lsp.id) as customer_code,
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
        'migration_date', now(),
        'personal_account_id', personal.id,
        'vendor_relationship_id', vr.id
    ) as customer_data,
    vr.created_at,
    now() as updated_at
FROM public.accounts lsp
-- Join to get the owner's personal account
JOIN public.accounts personal ON personal.primary_owner_user_id = lsp.primary_owner_user_id 
    AND personal.is_personal_account = true
-- Join to get vendor relationships from personal account
JOIN public.vendor_relationships vr ON vr.vendor_account_id = personal.id
-- Join to get shipper details
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE lsp.account_type = 'lsp' 
AND lsp.is_personal_account = false
AND vr.vendor_status != 'deleted'
-- Skip if relationship already exists
AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = lsp.id
    AND cr.customer_account_id = vr.shipper_account_id
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- Show how many records were inserted
SELECT COUNT(*) as inserted_count 
FROM public.customer_relationships 
WHERE customer_data->>'migrated_from_vendor_relationship' = 'true'
AND created_at >= now() - interval '1 minute';

COMMIT;

-- =====================================================
-- VERIFICATION QUERIES
-- =====================================================

-- 1. Show the migration results for each LSP
SELECT 
    lsp.name as lsp_name,
    COUNT(DISTINCT cr.id) as total_customer_relationships,
    COUNT(DISTINCT CASE WHEN cr.customer_data->>'migrated_from_vendor_relationship' = 'true' 
          THEN cr.id END) as migrated_relationships
FROM public.accounts lsp
LEFT JOIN public.customer_relationships cr ON cr.lsp_account_id = lsp.id
WHERE lsp.account_type = 'lsp' 
AND lsp.is_personal_account = false
GROUP BY lsp.name
ORDER BY lsp.name;

-- 2. Verify ABC Logistics specifically
SELECT 
    customer_name,
    customer_code,
    customer_status,
    customer_data->>'original_vendor_code' as original_vendor_code,
    created_at
FROM public.customer_relationships
WHERE lsp_account_id = '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e'
ORDER BY created_at DESC;

-- 3. Check the unified view to confirm customers are visible
SELECT 
    lsp_account_id,
    COUNT(*) as total_customers,
    COUNT(CASE WHEN source_type = 'vendor_relationship' THEN 1 END) as from_vendor,
    COUNT(CASE WHEN source_type = 'customer_relationship' THEN 1 END) as from_customer
FROM public.lsp_all_customers_view
GROUP BY lsp_account_id;

-- =====================================================
-- ROLLBACK OPTION (if needed)
-- =====================================================
-- If you need to undo the migration, run this:
/*
DELETE FROM public.customer_relationships
WHERE customer_data->>'migrated_from_vendor_relationship' = 'true';
*/