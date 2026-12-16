-- Debug query to understand the vendor account issue
-- User ID from the error: cd4e5259-24f4-4d80-86c4-218db6934162
-- Email: admin_abclogs@trizel.ai

-- 1. Check if this user exists and their email
SELECT id, email, created_at 
FROM auth.users 
WHERE id = 'cd4e5259-24f4-4d80-86c4-218db6934162';

-- 2. Check what accounts this user has
SELECT id, primary_owner_user_id, name, email, account_type, is_personal_account, created_at
FROM accounts
WHERE primary_owner_user_id = 'cd4e5259-24f4-4d80-86c4-218db6934162'
ORDER BY created_at;

-- 3. Check ALL accounts for this email (in case the account was created with different user ID)
SELECT id, primary_owner_user_id, name, email, account_type, is_personal_account, created_at
FROM accounts
WHERE email = 'admin_abclogs@trizel.ai'
ORDER BY created_at;

-- 4. Check the invitation details
SELECT * FROM invitations 
WHERE invite_token = '91392440-b059-49af-8778-9654d66507db';

-- 5. Check vendor invitations for this email
SELECT * FROM vendor_invitations 
WHERE vendor_email = 'admin_abclogs@trizel.ai';

-- 6. Check if user was just created (might not have personal account yet)
SELECT id, email, created_at, raw_app_meta_data, raw_user_meta_data
FROM auth.users 
WHERE email = 'admin_abclogs@trizel.ai'
ORDER BY created_at DESC;

-- 7. Check the trigger function source to ensure it was updated
SELECT proname, prosrc 
FROM pg_proc 
WHERE proname = 'check_and_create_vendor_relationship'
LIMIT 1;