# Fix Usage Tracking for Malvin SCM Account

## Issue
The usage tracking system isn't working for the Malvin SCM account. When running `track_usage`, it returns an empty result, and the usage page shows an error.

## Root Cause
1. The `track_usage` function returns `void`, so seeing `[{ 'track_usage': '' }]` is actually normal
2. The main issue is likely that the Malvin SCM account doesn't have an active billing cycle
3. Without a billing cycle, the system can't determine the pricing tier and usage limits

## Solution Steps

### Step 1: Check Account Details
Run this query to find the Malvin SCM account:
```sql
SELECT id, name, account_type, is_personal_account, created_at
FROM accounts 
WHERE name LIKE '%Malvin%';
```

### Step 2: Check Billing Cycle
Check if the account has a billing cycle:
```sql
SELECT bc.*, pt.tier_name, pt.display_name
FROM billing_cycles bc
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
WHERE bc.account_id = 'YOUR_MALVIN_ACCOUNT_ID_HERE';
```

### Step 3: Create Billing Cycle (if missing)
If no billing cycle exists, create one:

First, choose a pricing tier:
```sql
SELECT id, tier_name, display_name, account_type, monthly_price 
FROM pricing_tiers 
WHERE account_type = 'shipper'
ORDER BY monthly_price;
```

Then create the billing cycle:
```sql
INSERT INTO billing_cycles (
  account_id,
  pricing_tier_id,
  billing_period,
  period_start,
  period_end,
  base_amount,
  status
) VALUES (
  'YOUR_MALVIN_ACCOUNT_ID_HERE'::uuid,  -- Replace with actual account ID
  'YOUR_PRICING_TIER_ID_HERE'::uuid,    -- Replace with actual pricing tier ID (e.g., starter tier)
  'monthly',
  date_trunc('month', CURRENT_DATE)::DATE,
  (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
  0,  -- or the monthly price from pricing tier
  'active'
);
```

### Step 4: Test Usage Tracking
Now test the usage tracking:
```sql
DO $$
DECLARE
  v_account_id UUID := 'YOUR_MALVIN_ACCOUNT_ID_HERE'::uuid;
BEGIN
  -- Track some test usage
  PERFORM track_usage(v_account_id, 'invoices_processed'::usage_metric_type, 5, 'count', '{"test": true}'::jsonb);
  PERFORM track_usage(v_account_id, 'storage_gb'::usage_metric_type, 2.5, 'gb', '{"test": true}'::jsonb);
  PERFORM track_usage(v_account_id, 'users_active'::usage_metric_type, 3, 'count', '{"test": true}'::jsonb);
  PERFORM track_usage(v_account_id, 'rate_cards_active'::usage_metric_type, 2, 'count', '{"test": true}'::jsonb);
  
  RAISE NOTICE 'Usage tracked successfully';
END $$;
```

### Step 5: Verify Usage Data
Check if the data was inserted:
```sql
SELECT * FROM usage_tracking 
WHERE account_id = 'YOUR_MALVIN_ACCOUNT_ID_HERE'
ORDER BY created_at DESC;
```

### Step 6: Check Usage Summary
Verify the summary works:
```sql
SELECT * FROM get_usage_summary('YOUR_MALVIN_ACCOUNT_ID_HERE'::uuid);
```

### Step 7: Test in the UI
1. Navigate to `/home/malvin-scm/billing` (replace with actual account slug)
2. The usage dashboard should now show the tracked usage with progress bars
3. If you exceed limits, you'll see overage warnings

## Additional Debugging

### Check API Endpoint
The usage dashboard fetches data from `/api/billing/usage/[accountId]`. You can test this directly:
```bash
curl -H "Authorization: Bearer YOUR_AUTH_TOKEN" \
  http://localhost:3000/api/billing/usage/YOUR_MALVIN_ACCOUNT_ID_HERE
```

### Check RLS Policies
Ensure the user has access to view usage data:
```sql
-- Check if user can see usage_tracking data
SELECT 
  policyname,
  permissive,
  roles,
  cmd,
  qual::text AS using_expression
FROM pg_policies
WHERE tablename = 'usage_tracking'
AND schemaname = 'public';
```

## Expected Behavior
Once properly configured:
1. `track_usage` will continue to return empty (it's a void function)
2. `get_usage_summary` will return usage metrics with limits and percentages
3. The billing page will show usage dashboards with progress bars
4. The admin can view all usage from `/admin/usage`

## Automatic Usage Tracking
The system automatically tracks:
- **Invoices**: When status changes from 'draft' to 'submitted'/'processing'
- **Rate Cards**: When activated/deactivated
- **Active Users**: Call `track_user_sign_in(user_id)` on sign-in
- **Storage**: Track manually when files are uploaded

## Notes
- Usage resets on the 1st of each month
- Billing cycles should be created automatically for new shipper accounts
- If the account was created before the billing system was implemented, you'll need to manually create the billing cycle