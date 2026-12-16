# Quick Fix for Malvin SCM Usage Tracking

## The Problem
When you run `track_usage` for Malvin SCM, it returns `[{ 'track_usage': '' }]` because:
1. The function returns `void` (nothing) - this is normal
2. The real issue: Malvin SCM account likely has no billing cycle

## Quick Solution

Run these SQL queries in your Supabase SQL Editor:

```sql
-- 1. Find Malvin SCM account ID
SELECT id, name, account_type FROM accounts WHERE name LIKE '%Malvin%';
-- Copy the ID from the result

-- 2. Check if it has a billing cycle
SELECT * FROM billing_cycles WHERE account_id = 'PASTE_MALVIN_ID_HERE';

-- 3. If no billing cycle exists, create one:
-- First, pick a pricing tier (use starter for testing)
SELECT id, tier_name, display_name, monthly_price 
FROM pricing_tiers 
WHERE account_type = 'shipper' AND tier_name = 'starter';
-- Copy the ID from the result

-- 4. Create the billing cycle
INSERT INTO billing_cycles (
  account_id,
  pricing_tier_id,
  billing_period,
  period_start,
  period_end,
  base_amount,
  status
) VALUES (
  'PASTE_MALVIN_ID_HERE'::uuid,
  'PASTE_PRICING_TIER_ID_HERE'::uuid,
  'monthly',
  date_trunc('month', CURRENT_DATE)::DATE,
  (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
  0,
  'active'
);

-- 5. Now track some usage
SELECT track_usage(
  'PASTE_MALVIN_ID_HERE'::uuid,
  'invoices_processed'::usage_metric_type,
  10,
  'count',
  '{"test": true}'::jsonb
);

-- 6. Check if it worked
SELECT * FROM get_usage_summary('PASTE_MALVIN_ID_HERE'::uuid);
```

## Testing in the UI

1. Go to `/home/malvin-scm/billing` (or whatever the account slug is)
2. You should see the Usage Overview section with progress bars
3. If not, check the browser console for errors

## Why This Happened

The usage tracking system requires:
- An active billing cycle to determine pricing tier
- A pricing tier to determine usage limits
- Without these, the system can't calculate usage percentages

New accounts created through the shipper application flow should have billing cycles created automatically. Accounts created manually or before the billing system was implemented need manual setup.