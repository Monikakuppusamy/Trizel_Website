-- =====================================================
-- MANUAL CUSTOMER RELATIONSHIPS MIGRATION V3
-- Fixed version that handles customer code generation properly
-- =====================================================

-- First, let's check what's already there
SELECT 
    lsp_account_id,
    customer_code,
    customer_name,
    created_at
FROM public.customer_relationships
WHERE lsp_account_id = '72f37f1e-7b7b-4a1a-b519-a0e34f8af34e'
ORDER BY customer_code;

-- =====================================================
-- MAIN MIGRATION QUERY - FIXED VERSION
-- Uses ROW_NUMBER to ensure unique customer codes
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
WITH migration_data AS (
    SELECT DISTINCT ON (lsp.id, vr.shipper_account_id)
        lsp.id as lsp_account_id,
        lsp.name as lsp_name,
        vr.shipper_account_id as customer_account_id,
        shipper.name as customer_name,
        vr.vendor_code as original_vendor_code,
        vr.vendor_status,
        vr.vendor_category,
        vr.vendor_tier,
        vr.primary_contact_name,
        vr.primary_contact_email,
        vr.primary_contact_phone,
        vr.created_at as original_created_at,
        personal.id as personal_account_id,
        vr.id as vendor_relationship_id,
        -- Get existing max customer number for this LSP
        (
            SELECT COALESCE(MAX(
                CAST(
                    REGEXP_REPLACE(customer_code, '[^0-9]', '', 'g') AS INTEGER
                )
            ), 0)
            FROM public.customer_relationships
            WHERE lsp_account_id = lsp.id
        ) as existing_max_number
    FROM public.accounts lsp
    JOIN public.accounts personal ON personal.primary_owner_user_id = lsp.primary_owner_user_id 
        AND personal.is_personal_account = true
    JOIN public.vendor_relationships vr ON vr.vendor_account_id = personal.id
    JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
    WHERE lsp.account_type = 'lsp' 
    AND lsp.is_personal_account = false
    AND vr.vendor_status != 'deleted'
    AND NOT EXISTS (
        SELECT 1 FROM public.customer_relationships cr
        WHERE cr.lsp_account_id = lsp.id
        AND cr.customer_account_id = vr.shipper_account_id
    )
)
SELECT 
    lsp_account_id,
    customer_account_id,
    customer_name,
    -- Generate customer code with proper sequencing
    UPPER(LEFT(REGEXP_REPLACE(lsp_name, '[^a-zA-Z]', '', 'g'), 3)) || 
    '-C' || 
    LPAD(
        (existing_max_number + ROW_NUMBER() OVER (PARTITION BY lsp_account_id ORDER BY original_created_at))::text,
        4,
        '0'
    ) as customer_code,
    CASE 
        WHEN vendor_status = 'active' THEN 'active'::text
        WHEN vendor_status = 'inactive' THEN 'inactive'::text
        WHEN vendor_status = 'suspended' THEN 'suspended'::text
        ELSE 'pending'::text
    END as customer_status,
    vendor_category as customer_category,
    vendor_tier as customer_tier,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    jsonb_build_object(
        'original_vendor_code', original_vendor_code,
        'migrated_from_vendor_relationship', true,
        'migration_date', now(),
        'personal_account_id', personal_account_id,
        'vendor_relationship_id', vendor_relationship_id
    ) as customer_data,
    original_created_at as created_at,
    now() as updated_at
FROM migration_data;

-- Show what was inserted
SELECT 
    lsp.name as lsp_name,
    COUNT(*) as relationships_created
FROM public.customer_relationships cr
JOIN public.accounts lsp ON lsp.id = cr.lsp_account_id
WHERE cr.customer_data->>'migrated_from_vendor_relationship' = 'true'
AND cr.created_at >= now() - interval '1 minute'
GROUP BY lsp.name;

COMMIT;

-- =====================================================
-- ALTERNATIVE: Skip customer code generation
-- Use original vendor codes instead
-- =====================================================

-- If the above still has issues, use this simpler approach:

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
    lsp.id as lsp_account_id,
    vr.shipper_account_id as customer_account_id,
    shipper.name as customer_name,
    -- Use original vendor code or generate a unique one
    COALESCE(
        vr.vendor_code, 
        UPPER(LEFT(REGEXP_REPLACE(lsp.name, '[^a-zA-Z]', '', 'g'), 3)) || 
        '-' || 
        LEFT(MD5(RANDOM()::TEXT), 8)
    ) as customer_code,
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
JOIN public.accounts personal ON personal.primary_owner_user_id = lsp.primary_owner_user_id 
    AND personal.is_personal_account = true
JOIN public.vendor_relationships vr ON vr.vendor_account_id = personal.id
JOIN public.accounts shipper ON shipper.id = vr.shipper_account_id
WHERE lsp.account_type = 'lsp' 
AND lsp.is_personal_account = false
AND vr.vendor_status != 'deleted'
AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = lsp.id
    AND cr.customer_account_id = vr.shipper_account_id
)
ON CONFLICT (lsp_account_id, customer_account_id) DO NOTHING;

COMMIT;

-- =====================================================
-- VERIFICATION
-- =====================================================

-- Check results for all LSPs
SELECT 
    lsp.name as lsp_name,
    COUNT(DISTINCT cr.id) as total_customers,
    STRING_AGG(cr.customer_name || ' (' || cr.customer_code || ')', ', ') as customers
FROM public.accounts lsp
LEFT JOIN public.customer_relationships cr ON cr.lsp_account_id = lsp.id
WHERE lsp.account_type = 'lsp' 
AND lsp.is_personal_account = false
GROUP BY lsp.name
ORDER BY lsp.name;