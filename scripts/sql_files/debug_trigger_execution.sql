-- Debug why the trigger is still failing

-- 1. Check if there are multiple functions with similar names
SELECT proname, oid, prosrc 
FROM pg_proc 
WHERE proname LIKE '%vendor_relationship%'
ORDER BY proname;

-- 2. Check the exact trigger definition
SELECT 
    t.tgname,
    t.tgtype,
    p.proname,
    n.nspname as function_schema
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE t.tgrelid = 'accounts_memberships'::regclass
AND p.proname = 'check_and_create_vendor_relationship';

-- 3. Test the exact query the trigger would run
DO $$
DECLARE
    v_user_account record;
    v_user_id uuid := '43323eda-ae5a-4b7c-b4ab-d74935702253';
BEGIN
    -- This is the exact query from the trigger
    SELECT * INTO v_user_account
    FROM public.accounts
    WHERE primary_owner_user_id = v_user_id
    AND is_personal_account = true;
    
    IF FOUND THEN
        RAISE NOTICE 'Found account: id=%, name=%', v_user_account.id, v_user_account.name;
    ELSE
        RAISE NOTICE 'No account found for user %', v_user_id;
        
        -- Try without is_personal_account filter
        SELECT * INTO v_user_account
        FROM public.accounts
        WHERE primary_owner_user_id = v_user_id
        ORDER BY created_at
        LIMIT 1;
        
        IF FOUND THEN
            RAISE NOTICE 'Found account without filter: id=%, name=%, is_personal=%, type=%', 
                v_user_account.id, v_user_account.name, v_user_account.is_personal_account, v_user_account.account_type;
        ELSE
            RAISE NOTICE 'No account found at all';
        END IF;
    END IF;
END $$;

-- 4. Check if vendor_relationships has any constraints that might be failing
SELECT
    tc.constraint_name,
    tc.constraint_type,
    kcu.column_name,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
LEFT JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
WHERE tc.table_name = 'vendor_relationships'
ORDER BY tc.constraint_type, tc.constraint_name;