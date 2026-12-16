-- Check for triggers on vendor_relationships table
SELECT 
    tgname as trigger_name,
    tgtype,
    proname as function_name,
    tgenabled as enabled
FROM pg_trigger t
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE tgrelid = 'vendor_relationships'::regclass
ORDER BY tgname;

-- Check if there are any rules
SELECT 
    rulename,
    ev_type,
    is_instead
FROM pg_rules
WHERE tablename = 'vendor_relationships';

-- Check column defaults and constraints
SELECT 
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_name = 'vendor_relationships'
AND column_name = 'vendor_account_id';

-- Try a simpler insert to see what happens
DO $$
BEGIN
    RAISE NOTICE 'About to insert vendor_account_id: %', '43323eda-ae5a-4b7c-b4ab-d74935702253';
    
    -- Try to insert with minimal data
    INSERT INTO vendor_relationships (
        shipper_account_id,
        vendor_account_id,
        vendor_name,
        vendor_code,
        vendor_status,
        primary_contact_email
    ) VALUES (
        '2f12d769-93a4-4ae5-af78-8c7641b4c040'::uuid,
        '43323eda-ae5a-4b7c-b4ab-d74935702253'::uuid,
        'ABC Logistics Test',
        'TEST-' || substring(md5(random()::text) from 1 for 4),
        'active',
        'admin_abclogs@trizel.ai'
    );
    
    RAISE NOTICE 'Insert successful';
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Error during insert: %', SQLERRM;
    RAISE NOTICE 'SQLSTATE: %', SQLSTATE;
END;
$$;