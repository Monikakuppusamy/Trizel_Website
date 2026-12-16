-- =====================================================
-- FIX ABC LOGISTICS CUSTOMER VISIBILITY
-- This query helps identify and fix why ABC Logistics 
-- doesn't see any customers
-- =====================================================

-- 1. First, let's find ABC Logistics' team account and the owner's personal account
SELECT 
    ta.id as team_account_id,
    ta.name as team_name,
    ta.account_type,
    ta.primary_owner_user_id,
    pa.id as personal_account_id,
    pa.name as personal_name,
    u.email as owner_email
FROM public.accounts ta
JOIN auth.users u ON u.id = ta.primary_owner_user_id
JOIN public.accounts pa ON pa.primary_owner_user_id = u.id AND pa.is_personal_account = true
WHERE ta.name = 'ABC Logistics' 
AND ta.is_personal_account = false;

-- 2. Check if the personal account has any vendor relationships
-- Replace {personal_account_id} with the ID from query 1
SELECT 
    vr.id,
    vr.vendor_account_id,
    vr.shipper_account_id,
    shipper.name as customer_name,
    vr.vendor_code,
    vr.vendor_status
FROM public.vendor_relationships vr
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vr.vendor_account_id = '{personal_account_id}'; -- Replace with actual personal account ID

-- 3. Check what the unified view shows for ABC Logistics team account
SELECT *
FROM public.lsp_all_customers_view
WHERE lsp_account_id = '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e';

-- =====================================================
-- SOLUTION: Copy vendor relationships from personal 
-- account to LSP team account
-- =====================================================

-- This function already exists in your database
-- Call it with the personal account ID and team account ID
-- Replace the IDs based on results from query 1

SELECT public.copy_vendor_to_customer_relationships(
    '{personal_account_id}',  -- Replace with personal account ID from query 1
    '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e'  -- ABC Logistics team account ID
);

-- =====================================================
-- ALTERNATIVE: Direct migration if function doesn't work
-- =====================================================

-- If the function above doesn't work, use this direct insert
-- Replace {personal_account_id} with the actual ID from query 1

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
SELECT 
    '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e' as lsp_account_id, -- ABC Logistics team account
    vr.shipper_account_id as customer_account_id,
    shipper.name as customer_name,
    public.generate_customer_code('72f37f1e-7b7b-4a1a-b519-a0e34f8af34e') as customer_code,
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
        'personal_account_id', vr.vendor_account_id
    ) as customer_data,
    vr.created_at,
    now() as updated_at
FROM public.vendor_relationships vr
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE vr.vendor_account_id = '{personal_account_id}' -- Replace with personal account ID
AND vr.vendor_status != 'deleted'
AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e'
    AND cr.customer_account_id = vr.shipper_account_id
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

-- =====================================================
-- VERIFICATION
-- =====================================================

-- After running the migration, check if ABC Logistics can see customers
SELECT 
    customer_name,
    customer_code,
    customer_status,
    source_type,
    active_rate_cards_count
FROM public.lsp_all_customers_view
WHERE lsp_account_id = '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e';

-- =====================================================
-- IMPORTANT NOTES
-- =====================================================
-- 1. The issue is that vendor relationships are tied to personal accounts
-- 2. When vendors create LSP team accounts, the relationships don't automatically transfer
-- 3. The unified view (lsp_all_customers_view) only shows vendor relationships
--    where the vendor_account_id matches the LSP account ID
-- 4. Since ABC Logistics' vendor relationships are on the personal account,
--    they need to be copied to customer_relationships for the team account