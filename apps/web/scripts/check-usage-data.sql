-- Check Usage Data Script

-- 1. Find all usage tracking data
SELECT 
  ut.*,
  a.name as account_name
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
ORDER BY ut.created_at DESC
LIMIT 20;

-- 2. Check for test data (look for metadata with "test": true)
SELECT 
  ut.*,
  a.name as account_name
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
WHERE ut.metadata->>'test' = 'true'
ORDER BY ut.created_at DESC;

-- 3. Get summary of all usage data by account
SELECT 
  a.name as account_name,
  ut.metric_type,
  SUM(ut.quantity) as total_quantity,
  COUNT(*) as record_count,
  MIN(ut.period_start) as earliest_period,
  MAX(ut.period_end) as latest_period
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
GROUP BY a.name, ut.metric_type
ORDER BY a.name, ut.metric_type;

-- 4. Check for any usage data that might be accumulating incorrectly
SELECT 
  account_id,
  metric_type,
  period_start,
  period_end,
  quantity,
  created_at,
  updated_at
FROM usage_tracking
WHERE metric_type = 'invoices_processed'
ORDER BY created_at DESC
LIMIT 20;

-- 5. Clean up test data (UNCOMMENT ONLY IF YOU WANT TO DELETE TEST DATA)
-- DELETE FROM usage_tracking WHERE metadata->>'test' = 'true';

-- 6. Reset specific account's usage (UNCOMMENT AND REPLACE ACCOUNT_ID)
-- DELETE FROM usage_tracking WHERE account_id = 'YOUR_ACCOUNT_ID_HERE';

-- 7. Check if there are duplicate entries
SELECT 
  account_id,
  metric_type,
  period_start,
  period_end,
  COUNT(*) as duplicate_count
FROM usage_tracking
GROUP BY account_id, metric_type, period_start, period_end
HAVING COUNT(*) > 1;