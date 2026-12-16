-- Simple debug queries - run these one by one

-- 1. First, find a rate card that should have vendor info
-- Look for rate cards where vendor_account_id is set (LSP-created cards)
SELECT 
    id,
    rate_card_id,
    rate_card_name,
    vendor_account_id,
    vendor_name,
    account_id
FROM rate_cards
WHERE vendor_account_id IS NOT NULL
LIMIT 5;

-- 2. Pick one ID from above and check its full details
-- Replace 'RATE_CARD_ID_HERE' with an actual ID from query 1
SELECT 
    rc.*,
    'Current vendor_name in DB: ' || COALESCE(rc.vendor_name, 'NULL') as vendor_name_status
FROM rate_cards rc
WHERE rc.id = 'RATE_CARD_ID_HERE';

-- 3. Check what the vendor name SHOULD be
-- Replace 'RATE_CARD_ID_HERE' with the same ID
SELECT 
    rc.id,
    rc.vendor_account_id,
    va.name as vendor_account_name,
    rc.vendor_name as current_vendor_name,
    CASE 
        WHEN rc.vendor_name IS NULL THEN 'vendor_name is NULL - needs update'
        WHEN rc.vendor_name = va.name THEN 'vendor_name matches account name'
        ELSE 'vendor_name does not match: ' || rc.vendor_name || ' vs ' || va.name
    END as status
FROM rate_cards rc
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.id = 'RATE_CARD_ID_HERE';

-- 4. Force update the vendor_name for testing
-- Replace 'RATE_CARD_ID_HERE' with the same ID
UPDATE rate_cards rc
SET vendor_name = (
    SELECT name 
    FROM accounts 
    WHERE id = rc.vendor_account_id
)
WHERE id = 'RATE_CARD_ID_HERE'
RETURNING id, vendor_name, vendor_account_id;

-- 5. After update, check if it's set correctly
SELECT 
    id,
    rate_card_id,
    vendor_name,
    vendor_account_id
FROM rate_cards
WHERE id = 'RATE_CARD_ID_HERE';

-- 6. Check how the application would fetch this (with joins)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name,
    rc.vendor_account_id,
    jsonb_build_object(
        'id', va.id,
        'name', va.name,
        'slug', va.slug,
        'picture_url', va.picture_url
    ) as vendor_account
FROM rate_cards rc
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.id = 'RATE_CARD_ID_HERE';

-- 7. Run the migration update manually for one record to test
-- Replace 'RATE_CARD_ID_HERE' with a rate card that has vendor_account_id but NULL vendor_name
UPDATE rate_cards rc
SET vendor_name = va.name
FROM accounts va
WHERE rc.vendor_account_id = va.id
  AND rc.id = 'RATE_CARD_ID_HERE'
  AND rc.vendor_name IS NULL
RETURNING rc.id, rc.vendor_name, va.name;