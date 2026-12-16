-- Check which invitation system is being used

-- 1. Check regular invitations table for this token
SELECT * FROM invitations 
WHERE invite_token = '7d0dfd45-ede7-409a-8c21-a417acc4f58e';

-- 2. Check vendor invitations table
SELECT * FROM vendor_invitations 
WHERE id = '7d0dfd45-ede7-409a-8c21-a417acc4f58e'
OR vendor_email = (SELECT email FROM auth.users WHERE id = '6e8cf739-1836-41cc-933b-8679fac83d7f');

-- 3. Check the accept_invitation function
SELECT prosrc FROM pg_proc WHERE proname = 'accept_invitation';

-- 4. Check if there are any triggers on the invitations table
SELECT tgname, tgrelid::regclass, proname 
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE tgrelid::regclass::text IN ('invitations', 'vendor_invitations', 'accounts_memberships');

-- 5. Check recent entries in both invitation tables
SELECT 'invitations' as table_name, id, invite_token, email, role, account_id, created_at 
FROM invitations 
ORDER BY created_at DESC 
LIMIT 5
UNION ALL
SELECT 'vendor_invitations' as table_name, id::text, id::text as invite_token, vendor_email as email, 
       'vendor' as role, shipper_account_id as account_id, created_at 
FROM vendor_invitations 
ORDER BY created_at DESC 
LIMIT 5;