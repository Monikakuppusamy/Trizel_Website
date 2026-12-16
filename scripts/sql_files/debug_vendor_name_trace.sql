-- Step-by-step debugging for vendor name issue
-- Replace 'YOUR_RATE_CARD_ID' with the actual rate card ID you're testing

-- 1. Basic check - does the rate card exist and what's its vendor info?
SELECT 
    id,
    rate_card_id,
    rate_card_name,
    account_id,
    vendor_account_id,
    vendor_relationship_id,
    vendor_name,
    approval_status,
    created_at,
    updated_at
FROM rate_cards
WHERE id = 'YOUR_RATE_CARD_ID';

-- 2. If vendor_account_id is set, check the vendor account details
SELECT 
    rc.id as rate_card_id,
    rc.vendor_account_id,
    rc.vendor_name as rate_card_vendor_name,
    va.id as vendor_account_id,
    va.name as vendor_account_name,
    va.account_type,
    va.slug as vendor_account_slug
FROM rate_cards rc
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
WHERE rc.id = 'YOUR_RATE_CARD_ID';

-- 3. Check if this is an assigned rate card
SELECT 
    rca.id as assignment_id,
    rca.rate_card_id,
    rca.customer_account_id,
    rca.is_active,
    ca.name as customer_name,
    ca.account_type as customer_account_type
FROM rate_card_customer_assignments rca
JOIN accounts ca ON rca.customer_account_id = ca.id
WHERE rca.rate_card_id = 'YOUR_RATE_CARD_ID';

-- 4. Force update vendor_name from vendor_account
UPDATE rate_cards
SET vendor_name = (
    SELECT name 
    FROM accounts 
    WHERE id = rate_cards.vendor_account_id
)
WHERE id = 'YOUR_RATE_CARD_ID'
  AND vendor_account_id IS NOT NULL
RETURNING id, vendor_name, vendor_account_id;

-- 5. Check the updated value
SELECT 
    id,
    vendor_name,
    vendor_account_id
FROM rate_cards
WHERE id = 'YOUR_RATE_CARD_ID';

-- 6. Test what getRateCardById would return (simulating the join)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.vendor_name,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    jsonb_build_object(
        'id', va.id,
        'name', va.name,
        'slug', va.slug,
        'picture_url', va.picture_url
    ) as vendor_account,
    jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'slug', a.slug,
        'picture_url', a.picture_url
    ) as accounts
FROM rate_cards rc
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
LEFT JOIN accounts a ON rc.account_id = a.id
WHERE rc.id = 'YOUR_RATE_CARD_ID';

-- 7. Debug the migration - see what it would update
WITH updates_needed AS (
    SELECT 
        rc.id,
        rc.rate_card_id,
        rc.vendor_name as current_vendor_name,
        va.name as should_be_vendor_name,
        rc.vendor_account_id
    FROM rate_cards rc
    JOIN accounts va ON rc.vendor_account_id = va.id
    WHERE rc.vendor_name IS NULL 
      AND rc.vendor_account_id IS NOT NULL
)
SELECT * FROM updates_needed
WHERE id = 'YOUR_RATE_CARD_ID'
   OR vendor_account_id IN (
       SELECT vendor_account_id 
       FROM rate_cards 
       WHERE id = 'YOUR_RATE_CARD_ID'
   );

-- 8. Check if user has permission to see this rate card (replace YOUR_USER_ID)
WITH user_accounts AS (
    SELECT account_id 
    FROM accounts_memberships 
    WHERE user_id = 'YOUR_USER_ID'
)
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.vendor_name,
    CASE 
        WHEN rc.account_id IN (SELECT account_id FROM user_accounts) THEN 'User has access via account_id'
        WHEN rc.vendor_account_id IN (SELECT account_id FROM user_accounts) THEN 'User has access via vendor_account_id'
        WHEN EXISTS (
            SELECT 1 FROM rate_card_customer_assignments rca
            WHERE rca.rate_card_id = rc.id 
            AND rca.customer_account_id IN (SELECT account_id FROM user_accounts)
        ) THEN 'User has access via assignment'
        ELSE 'No access found'
    END as access_type
FROM rate_cards rc
WHERE rc.id = 'YOUR_RATE_CARD_ID';