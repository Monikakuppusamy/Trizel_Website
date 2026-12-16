-- Debug queries for vendor name display issue
-- Run these queries in your Supabase SQL editor to diagnose the problem

-- 1. Check if vendor_name column exists and has data
SELECT 
    id,
    rate_card_id,
    rate_card_name,
    account_id,
    vendor_account_id,
    vendor_relationship_id,
    vendor_name,
    approval_status,
    created_at
FROM rate_cards
WHERE vendor_account_id IS NOT NULL 
   OR vendor_relationship_id IS NOT NULL
ORDER BY created_at DESC
LIMIT 10;

-- 2. Check specific rate card that you're testing with
-- Replace 'YOUR_RATE_CARD_ID' with the actual rate card ID you're viewing
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.vendor_name,
    rc.approval_status,
    -- Account info
    a.name as account_name,
    a.account_type as account_type,
    -- Vendor account info
    va.name as vendor_account_name,
    va.account_type as vendor_account_type,
    -- Vendor relationship info
    vr.vendor_name as vr_vendor_name,
    vr.vendor_code,
    vra.name as vr_vendor_account_name
FROM rate_cards rc
LEFT JOIN accounts a ON rc.account_id = a.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
LEFT JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
LEFT JOIN accounts vra ON vr.vendor_account_id = vra.id
WHERE rc.id = 'YOUR_RATE_CARD_ID';

-- 3. Check how many rate cards have null vendor_name
SELECT 
    COUNT(*) as total_rate_cards,
    COUNT(CASE WHEN vendor_name IS NOT NULL THEN 1 END) as with_vendor_name,
    COUNT(CASE WHEN vendor_name IS NULL AND vendor_account_id IS NOT NULL THEN 1 END) as missing_vendor_name_with_vendor_account,
    COUNT(CASE WHEN vendor_name IS NULL AND vendor_relationship_id IS NOT NULL THEN 1 END) as missing_vendor_name_with_vendor_relationship
FROM rate_cards;

-- 4. Check the migration status - did it update any records?
-- Run the SELECT part of the migration to see what should be updated
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name as current_vendor_name,
    va.name as should_be_vendor_name,
    'vendor_account' as source
FROM rate_cards rc
JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.vendor_account_id IS NOT NULL
  AND rc.vendor_name IS NULL

UNION ALL

SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name as current_vendor_name,
    vr.vendor_name as should_be_vendor_name,
    'vendor_relationship' as source
FROM rate_cards rc
JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
WHERE rc.vendor_relationship_id IS NOT NULL
  AND rc.vendor_name IS NULL
  AND vr.vendor_name IS NOT NULL

UNION ALL

SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name as current_vendor_name,
    va.name as should_be_vendor_name,
    'vendor_relationship_account' as source
FROM rate_cards rc
JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
JOIN accounts va ON vr.vendor_account_id = va.id
WHERE rc.vendor_relationship_id IS NOT NULL
  AND rc.vendor_name IS NULL
  AND vr.vendor_name IS NULL;

-- 5. Check rate_card_customer_assignments to see assigned cards
SELECT 
    rca.id as assignment_id,
    rca.rate_card_id,
    rca.customer_account_id,
    rca.is_active,
    rc.rate_card_name,
    rc.vendor_account_id,
    rc.vendor_name,
    ca.name as customer_name,
    va.name as vendor_account_name
FROM rate_card_customer_assignments rca
JOIN rate_cards rc ON rca.rate_card_id = rc.id
JOIN accounts ca ON rca.customer_account_id = ca.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rca.is_active = true
ORDER BY rca.created_at DESC
LIMIT 10;

-- 6. Test the customer_rate_cards_with_vendor view
-- This will show if the view is accessible and what data it returns
SELECT 
    id,
    rate_card_id,
    rate_card_name,
    vendor_name,
    vendor_account_name,
    vendor_account_id,
    approval_status
FROM customer_rate_cards_with_vendor
WHERE vendor_account_id IS NOT NULL
LIMIT 10;

-- 7. Check if there are any rate cards created by LSPs
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_name,
    rc.created_at,
    a.name as account_name,
    a.account_type,
    va.name as vendor_account_name,
    va.account_type as vendor_account_type
FROM rate_cards rc
JOIN accounts a ON rc.account_id = a.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.vendor_account_id IS NOT NULL
ORDER BY rc.created_at DESC
LIMIT 10;

-- 8. Manually update a specific rate card to test
-- Replace with your test rate card ID and vendor name
-- UPDATE rate_cards 
-- SET vendor_name = 'ABC Logistics'
-- WHERE id = 'YOUR_RATE_CARD_ID';

-- 9. Check the actual data being returned by getRateCardById query
-- This simulates what the application is fetching
SELECT 
    rc.*,
    va.id as "vendor_account.id",
    va.name as "vendor_account.name",
    va.slug as "vendor_account.slug",
    va.picture_url as "vendor_account.picture_url"
FROM rate_cards rc
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.id = 'YOUR_RATE_CARD_ID';

-- 10. Check if the user has permission to see the vendor info
-- Replace YOUR_USER_ID with the actual user ID
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name,
    rc.vendor_account_id,
    -- Check if user has access to vendor account
    EXISTS (
        SELECT 1 
        FROM accounts_memberships am 
        WHERE am.account_id = rc.vendor_account_id 
        AND am.user_id = 'YOUR_USER_ID'
    ) as has_vendor_access,
    -- Check if user has access to customer account
    EXISTS (
        SELECT 1 
        FROM accounts_memberships am 
        WHERE am.account_id = rc.account_id 
        AND am.user_id = 'YOUR_USER_ID'
    ) as has_customer_access
FROM rate_cards rc
WHERE rc.id = 'YOUR_RATE_CARD_ID';