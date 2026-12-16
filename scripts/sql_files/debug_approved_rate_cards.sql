-- Debug queries to understand approved rate cards visibility issue

-- 1. First, let's see all rate cards with their key fields
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.is_active,
    rc.created_at,
    rc.parent_rate_card_id,
    ca.name as customer_account_name,
    ca.account_type as customer_account_type,
    va.name as vendor_account_name,
    va.account_type as vendor_account_type
FROM rate_cards rc
LEFT JOIN accounts ca ON rc.account_id = ca.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.approval_status = 'approved'
ORDER BY rc.created_at DESC
LIMIT 20;

-- 2. Check rate card customer assignments for approved cards
SELECT 
    rca.id as assignment_id,
    rca.rate_card_id,
    rca.customer_account_id,
    rca.is_active as assignment_active,
    rc.rate_card_name,
    rc.approval_status,
    rc.is_active as rate_card_active,
    rc.account_id as rate_card_account_id,
    rc.vendor_account_id,
    ca.name as assigned_customer_name,
    ca.account_type as assigned_customer_type
FROM rate_card_customer_assignments rca
JOIN rate_cards rc ON rca.rate_card_id = rc.id
JOIN accounts ca ON rca.customer_account_id = ca.id
WHERE rc.approval_status = 'approved'
ORDER BY rc.approved_at DESC
LIMIT 20;

-- 3. Check recently approved rate cards (last 7 days)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    rc.vendor_account_id,
    rc.approved_at,
    rc.is_active,
    ca.name as customer_name,
    ca.slug as customer_slug,
    va.name as vendor_name
FROM rate_cards rc
LEFT JOIN accounts ca ON rc.account_id = ca.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.approval_status = 'approved'
AND rc.approved_at >= NOW() - INTERVAL '7 days'
ORDER BY rc.approved_at DESC;

-- 4. Check for any approved LSP-assigned rate cards
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_name,
    rc.is_active,
    ca.name as customer_name,
    ca.account_type as customer_type,
    va.name as lsp_name,
    va.account_type as lsp_type
FROM rate_cards rc
JOIN accounts ca ON rc.account_id = ca.id
JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.approval_status = 'approved'
AND rc.vendor_account_id IS NOT NULL
AND va.account_type = 'lsp'
ORDER BY rc.approved_at DESC
LIMIT 20;

-- 5. Check what the getRateCardsWithVendorInfo query would return for a specific shipper account
-- Replace 'SHIPPER_ACCOUNT_ID' with the actual shipper account ID
WITH shipper_account AS (
    SELECT id, name, account_type 
    FROM accounts 
    WHERE account_type = 'shipper' 
    LIMIT 1  -- Remove this to check a specific account
)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.is_active,
    sa.name as shipper_name,
    CASE 
        WHEN rc.account_id = sa.id THEN 'Direct assignment to shipper'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'Vendor created'
        WHEN rc.vendor_account_id IS NOT NULL AND rc.approval_status = 'pending_approval' THEN 'LSP pending approval'
        WHEN rc.vendor_account_id IS NOT NULL AND rc.approval_status = 'approved' THEN 'LSP approved'
        ELSE 'Unknown'
    END as visibility_reason
FROM rate_cards rc
CROSS JOIN shipper_account sa
WHERE 
    rc.account_id = sa.id
    AND rc.approval_status != 'draft'
ORDER BY rc.created_at DESC;

-- 6. Check if there are any missing customer assignments for approved LSP rate cards
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.account_id as customer_account_id,
    rc.vendor_account_id as lsp_account_id,
    ca.name as customer_name,
    va.name as lsp_name,
    EXISTS(
        SELECT 1 FROM rate_card_customer_assignments rca 
        WHERE rca.rate_card_id = rc.id
    ) as has_assignment
FROM rate_cards rc
JOIN accounts ca ON rc.account_id = ca.id
JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.approval_status = 'approved'
AND rc.vendor_account_id IS NOT NULL
AND va.account_type = 'lsp'
ORDER BY rc.approved_at DESC;

-- 7. Debug query to see what's visible for a specific shipper with current logic
-- This simulates the current getRateCardsWithVendorInfo logic
WITH shipper_data AS (
    SELECT id, name FROM accounts WHERE account_type = 'shipper' LIMIT 1
),
assigned_cards AS (
    SELECT DISTINCT rca.rate_card_id
    FROM rate_card_customer_assignments rca
    CROSS JOIN shipper_data sd
    WHERE rca.customer_account_id = sd.id
    AND rca.is_active = true
)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.approval_status,
    rc.is_active,
    sd.name as shipper_name,
    CASE
        WHEN rc.id IN (SELECT rate_card_id FROM assigned_cards) THEN 'Via assignment'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'Vendor created'
        WHEN rc.vendor_account_id IS NOT NULL AND rc.approval_status = 'pending_approval' THEN 'LSP pending'
        WHEN rc.vendor_account_id IS NOT NULL AND rc.approval_status = 'approved' THEN 'LSP approved (NOT VISIBLE!)'
        ELSE 'Other'
    END as visibility_status
FROM rate_cards rc
CROSS JOIN shipper_data sd
WHERE rc.account_id = sd.id
AND rc.approval_status != 'draft'
ORDER BY rc.created_at DESC;