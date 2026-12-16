-- Check if the trigger exists
SELECT 
  tgname as trigger_name,
  tgrelid::regclass as table_name,
  tgenabled as enabled,
  proname as function_name
FROM pg_trigger t
JOIN pg_proc p ON t.tgfoid = p.oid
WHERE tgrelid = 'public.accounts'::regclass
AND tgname LIKE '%add_current_user%';

-- Check the trigger function
SELECT 
  proname as function_name,
  prosrc as function_source
FROM pg_proc
WHERE proname = 'add_current_user_to_new_account'
AND pronamespace = 'kit'::regnamespace;

-- Let's also check if there are any errors in recent account creations
-- by looking for accounts without memberships
SELECT 
  a.id,
  a.name,
  a.account_type,
  a.is_personal_account,
  a.primary_owner_user_id,
  a.created_at,
  COUNT(am.user_id) as membership_count
FROM accounts a
LEFT JOIN accounts_memberships am ON a.id = am.account_id
WHERE a.is_personal_account = false
GROUP BY a.id, a.name, a.account_type, a.is_personal_account, a.primary_owner_user_id, a.created_at
HAVING COUNT(am.user_id) = 0
ORDER BY a.created_at DESC;