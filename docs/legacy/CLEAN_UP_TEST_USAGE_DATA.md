# Clean Up Test Usage Data

## Check Current Data

First, check what usage data exists:

```sql
-- See all usage data with test flag
SELECT 
  ut.*,
  a.name as account_name
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
WHERE ut.metadata->>'test' = 'true'
ORDER BY ut.created_at DESC;

-- See usage summary by account
SELECT 
  a.name as account_name,
  ut.metric_type,
  SUM(ut.quantity) as total_quantity,
  COUNT(*) as record_count
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
GROUP BY a.name, ut.metric_type
ORDER BY a.name, ut.metric_type;
```

## Clean Up Options

### Option 1: Delete All Test Data
```sql
-- Delete all usage data marked as test
DELETE FROM usage_tracking WHERE metadata->>'test' = 'true';
```

### Option 2: Delete All Usage Data for Specific Account
```sql
-- Replace with actual account ID
DELETE FROM usage_tracking 
WHERE account_id = (SELECT id FROM accounts WHERE name LIKE '%Malvin%');
```

### Option 3: Reset All Usage Data (Nuclear Option)
```sql
-- WARNING: This deletes ALL usage data
TRUNCATE TABLE usage_tracking;
```

### Option 4: Fix Specific Metrics
```sql
-- Reset invoice count for current month only
UPDATE usage_tracking 
SET quantity = 0
WHERE metric_type = 'invoices_processed'
  AND period_start = date_trunc('month', CURRENT_DATE)::DATE
  AND account_id = (SELECT id FROM accounts WHERE name LIKE '%Malvin%');
```

## Why This Happened

The `track_usage` function is designed to accumulate usage, not replace it. This is correct for production use (e.g., tracking multiple invoices), but when testing, running the function multiple times accumulates the test data.

## Proper Testing Approach

When testing usage tracking:

1. Clean up test data after each test run
2. Use the `metadata` field to mark test data: `{"test": true}`
3. Consider creating a separate test account for usage testing

## Verify Clean Up

After cleaning, verify the data:

```sql
-- Check current month usage for the account
SELECT * FROM get_usage_summary(
  (SELECT id FROM accounts WHERE name LIKE '%Malvin%' LIMIT 1)
);
```