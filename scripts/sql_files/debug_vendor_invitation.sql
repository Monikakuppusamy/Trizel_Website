-- Debug queries for vendor invitation issue

-- 1. Check the user's accounts
SELECT id, primary_owner_user_id, name, account_type, is_personal_account, created_at
FROM accounts
WHERE primary_owner_user_id = '6e8cf739-1836-41cc-933b-8679fac83d7f'
ORDER BY created_at DESC;

-- 2. Check pending vendor invitations for this user
SELECT vi.*, a.account_type as shipper_account_type
FROM vendor_invitations vi
JOIN accounts a ON a.id = vi.shipper_account_id
WHERE vi.vendor_email = (SELECT email FROM auth.users WHERE id = '6e8cf739-1836-41cc-933b-8679fac83d7f')
AND vi.status = 'pending';

-- 3. Check if vendor relationship already exists
SELECT vr.*, 
       sa.name as shipper_name, 
       va.name as vendor_name,
       va.account_type as vendor_account_type
FROM vendor_relationships vr
LEFT JOIN accounts sa ON sa.id = vr.shipper_account_id
LEFT JOIN accounts va ON va.id = vr.vendor_account_id
WHERE vr.shipper_account_id = 'b8f1156c-6ceb-4037-863f-1591eccf36cc';

-- 4. Check the user's email
SELECT id, email FROM auth.users WHERE id = '6e8cf739-1836-41cc-933b-8679fac83d7f';

-- 5. Check if the trigger function exists and its definition
SELECT prosrc FROM pg_proc WHERE proname = 'check_and_create_vendor_relationship';

-- 6. Check recent account memberships for this user
SELECT am.*, a.name as account_name, a.account_type
FROM accounts_memberships am
JOIN accounts a ON a.id = am.account_id
WHERE am.user_id = '6e8cf739-1836-41cc-933b-8679fac83d7f'
ORDER BY am.created_at DESC
LIMIT 5;