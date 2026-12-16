-- Debug queries for charge template versioning system

-- 1. Check charge_templates table structure
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_schema = 'public' 
AND table_name = 'charge_templates'
ORDER BY ordinal_position;

-- 2. Check rate_cards table structure
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_schema = 'public' 
AND table_name = 'rate_cards'
ORDER BY ordinal_position;

-- 3. Check rate_card_charges table structure
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_schema = 'public' 
AND table_name = 'rate_card_charges'
ORDER BY ordinal_position;

-- 4. View existing charge templates
SELECT 
    ct.id,
    ct.name,
    ct.template_code,
    ct.amount,
    ct.currency,
    ct.charge_code,
    ct.lsp_account_id,
    a.name as lsp_account_name
FROM charge_templates ct
LEFT JOIN accounts a ON a.id = ct.lsp_account_id
WHERE ct.is_active = true
ORDER BY ct.created_at DESC;

-- 5. Find rate cards using charge templates
SELECT 
    rc.id as rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    rc.vendor_account_id,
    COUNT(DISTINCT rcc.id) as linked_charges_count
FROM rate_cards rc
JOIN rate_card_lane_pairs rclp ON rclp.rate_card_id = rc.id
JOIN rate_card_charges rcc ON rcc.lane_pair_id = rclp.id
WHERE rcc.charge_template_id IS NOT NULL
AND rcc.is_template_linked = true
GROUP BY rc.id, rc.rate_card_name, rc.approval_status, rc.account_id, rc.vendor_account_id;

-- 6. View linked charges with their templates
SELECT 
    rc.rate_card_name,
    rc.approval_status,
    rcc.charge_amount,
    rcc.charge_currency,
    rcc.is_template_linked,
    ct.name as template_name,
    ct.amount as template_amount,
    ct.currency as template_currency,
    CASE 
        WHEN rcc.charge_amount = ct.amount THEN 'Synced'
        ELSE 'Out of Sync'
    END as sync_status
FROM rate_card_charges rcc
JOIN charge_templates ct ON ct.id = rcc.charge_template_id
JOIN rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
JOIN rate_cards rc ON rc.id = rclp.rate_card_id
WHERE rcc.is_template_linked = true
ORDER BY rc.rate_card_name, ct.name;

-- 7. Check if new versioning tables exist
SELECT 
    table_name,
    CASE 
        WHEN table_name IN ('template_update_batches', 'template_update_affected_cards') 
        THEN 'Versioning Table'
        ELSE 'Core Table'
    END as table_type
FROM information_schema.tables 
WHERE table_schema = 'public' 
AND table_name IN (
    'charge_templates',
    'rate_cards',
    'rate_card_charges',
    'template_update_batches',
    'template_update_affected_cards'
)
ORDER BY table_name;

-- 8. Check RLS policies on tables
SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN (
    'charge_templates',
    'rate_cards',
    'template_update_batches',
    'template_update_affected_cards'
)
ORDER BY tablename, policyname;

-- 9. Find approved rate cards that would be affected by template updates
SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.version_number,
    rc.is_latest_version,
    rc.has_local_modifications,
    COUNT(DISTINCT rcc.id) as template_linked_charges
FROM rate_cards rc
JOIN rate_card_lane_pairs rclp ON rclp.rate_card_id = rc.id
JOIN rate_card_charges rcc ON rcc.lane_pair_id = rclp.id
WHERE rc.approval_status = 'approved'
AND rc.is_latest_version = true
AND rcc.charge_template_id IS NOT NULL
AND rcc.is_template_linked = true
AND (rc.has_local_modifications IS NULL OR rc.has_local_modifications = false)
GROUP BY rc.id, rc.rate_card_name, rc.approval_status, rc.version_number, rc.is_latest_version, rc.has_local_modifications;

-- 10. Test query to simulate what would happen on template update
WITH template_to_update AS (
    SELECT id, name, amount 
    FROM charge_templates 
    WHERE id = '[TEMPLATE_ID_HERE]' -- Replace with actual template ID
)
SELECT 
    'Draft Rate Cards' as category,
    COUNT(DISTINCT rc.id) as affected_count
FROM rate_card_charges rcc
JOIN rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
JOIN rate_cards rc ON rc.id = rclp.rate_card_id
JOIN template_to_update t ON t.id = rcc.charge_template_id
WHERE rcc.is_template_linked = true
AND rc.approval_status = 'draft'

UNION ALL

SELECT 
    'Approved Rate Cards (Would Version)' as category,
    COUNT(DISTINCT rc.id) as affected_count
FROM rate_card_charges rcc
JOIN rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
JOIN rate_cards rc ON rc.id = rclp.rate_card_id
JOIN template_to_update t ON t.id = rcc.charge_template_id
WHERE rcc.is_template_linked = true
AND rc.approval_status = 'approved'
AND rc.is_latest_version = true
AND (rc.has_local_modifications IS NULL OR rc.has_local_modifications = false);

-- 11. Check current user permissions
SELECT 
    auth.uid() as current_user_id,
    am.account_id,
    am.account_role,
    a.name as account_name,
    a.account_type,
    CASE 
        WHEN a.account_type = 'lsp' THEN 'LSP Account'
        WHEN a.account_type = 'shipper' THEN 'Shipper Account'
        ELSE 'Other'
    END as account_type_label
FROM accounts_memberships am
JOIN accounts a ON a.id = am.account_id
WHERE am.user_id = auth.uid();

-- 12. Debug specific rate card ownership
-- Replace with actual rate card ID to debug
SELECT 
    rc.id,
    rc.rate_card_name,
    rc.account_id,
    acc.name as account_name,
    rc.vendor_account_id,
    vacc.name as vendor_account_name,
    rc.approval_status,
    rc.version_number,
    rc.parent_rate_card_id
FROM rate_cards rc
LEFT JOIN accounts acc ON acc.id = rc.account_id
LEFT JOIN accounts vacc ON vacc.id = rc.vendor_account_id
WHERE rc.id = '[RATE_CARD_ID_HERE]'; -- Replace with actual rate card ID