-- Debug script for usage tracking

-- First, let's check if the track_usage function exists
SELECT routine_name, routine_type 
FROM information_schema.routines 
WHERE routine_schema = 'public' 
AND routine_name = 'track_usage';

-- Check the structure of usage_tracking table
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_schema = 'public' 
AND table_name = 'usage_tracking'
ORDER BY ordinal_position;

-- Check if billing_cycles exist for the account
SELECT bc.*, pt.* 
FROM billing_cycles bc
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
WHERE bc.account_id IN (
  SELECT id FROM accounts WHERE name LIKE '%Malvin%'
);

-- Check the Malvin SCM account details
SELECT id, name, account_type, created_at 
FROM accounts 
WHERE name LIKE '%Malvin%';

-- Try to manually insert usage data (replace with actual account ID)
DO $$
DECLARE
  v_account_id UUID;
  v_result TEXT;
BEGIN
  -- Get Malvin SCM account ID
  SELECT id INTO v_account_id 
  FROM accounts 
  WHERE name LIKE '%Malvin%' 
  LIMIT 1;
  
  IF v_account_id IS NULL THEN
    RAISE NOTICE 'Malvin SCM account not found';
  ELSE
    RAISE NOTICE 'Found account ID: %', v_account_id;
    
    -- Try to track usage
    SELECT track_usage(
      v_account_id,
      'invoices_processed'::usage_metric_type,
      10,
      'count',
      '{"test": true}'::jsonb
    ) INTO v_result;
    
    RAISE NOTICE 'track_usage result: %', v_result;
  END IF;
END $$;

-- Check if any usage data was inserted
SELECT * FROM usage_tracking 
WHERE account_id IN (
  SELECT id FROM accounts WHERE name LIKE '%Malvin%'
);

-- Check the get_usage_summary function
SELECT * FROM get_usage_summary(
  (SELECT id FROM accounts WHERE name LIKE '%Malvin%' LIMIT 1)
);

-- Check RLS policies on usage_tracking table
SELECT 
  policyname,
  permissive,
  roles,
  cmd,
  qual::text AS using_expression,
  with_check::text AS with_check_expression
FROM pg_policies
WHERE tablename = 'usage_tracking'
AND schemaname = 'public';