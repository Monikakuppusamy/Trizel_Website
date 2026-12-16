-- Debug the accept_invitation flow to see what's happening

-- 1. Check what the accept_invitation function does
SELECT prosrc FROM pg_proc WHERE proname = 'accept_invitation';

-- 2. Check if there are any BEFORE INSERT triggers on accounts_memberships
SELECT tgname, proname, tgtype
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE tgrelid = 'accounts_memberships'::regclass
ORDER BY tgname;

-- 3. Check the exact state when vendor is trying to accept
-- This simulates what the trigger would see
SELECT 
    '43323eda-ae5a-4b7c-b4ab-d74935702253' as user_id,
    '2f12d769-93a4-4ae5-af78-8c7641b4c040' as account_id,
    'vendor' as account_role,
    (SELECT email FROM auth.users WHERE id = '43323eda-ae5a-4b7c-b4ab-d74935702253') as user_email,
    (SELECT COUNT(*) FROM accounts WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253') as user_accounts_count,
    (SELECT COUNT(*) FROM accounts WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253' AND is_personal_account = true) as personal_accounts_count;

-- 4. Try the exact query from the trigger
SELECT * FROM public.accounts
WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
AND is_personal_account = true;

-- 5. Check all accounts without any filter
SELECT * FROM public.accounts
WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- 6. Check if this is a timing issue - when was the user created vs when are they accepting
SELECT 
    u.id,
    u.email,
    u.created_at as user_created_at,
    a.id as account_id,
    a.created_at as account_created_at,
    NOW() - u.created_at as time_since_user_creation,
    NOW() - a.created_at as time_since_account_creation
FROM auth.users u
LEFT JOIN accounts a ON a.primary_owner_user_id = u.id
WHERE u.id = '43323eda-ae5a-4b7c-b4ab-d74935702253';