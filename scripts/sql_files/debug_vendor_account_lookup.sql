-- Debug query to understand why vendor account lookup is failing
-- User ID from error: 43323eda-ae5a-4b7c-b4ab-d74935702253

-- 1. Check if user exists in auth.users
SELECT id, email, created_at, raw_user_meta_data
FROM auth.users 
WHERE id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- 2. Check ALL accounts for this user (not filtering by is_personal_account)
SELECT id, primary_owner_user_id, name, email, account_type, is_personal_account, created_at
FROM accounts
WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- 3. Check if there's an account with id = user_id (the old buggy way)
SELECT id, primary_owner_user_id, name, email, account_type, is_personal_account, created_at
FROM accounts
WHERE id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- 4. Check the invitation details
SELECT * FROM invitations 
WHERE invite_token = 'cb5bc2d5-f584-4566-8352-efb9d23f8b8f';

-- 5. Check vendor invitations
SELECT * FROM vendor_invitations 
WHERE vendor_email = 'admin_abclogs@trizel.ai'
AND shipper_account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040';

-- 6. Check if user is already a member of the shipper account
SELECT * FROM accounts_memberships
WHERE user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
AND account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040';

-- 7. Check the current trigger function to ensure it was updated
SELECT proname, prosrc 
FROM pg_proc 
WHERE proname = 'check_and_create_vendor_relationship'
LIMIT 1;