# Usage Tracking Test Data

Run these queries in your Supabase SQL editor to add some test usage data:

```sql
-- First, get some account IDs (replace with your actual account IDs)
SELECT id, name, account_type FROM accounts WHERE is_personal_account = false LIMIT 5;

-- Insert some test usage data (replace the account_id with actual values)
-- Example: Track some invoices
SELECT track_usage(
  'YOUR_ACCOUNT_ID_HERE'::uuid,
  'invoices_processed'::usage_metric_type,
  25,
  'count',
  '{"test": true}'::jsonb
);

-- Track some storage
SELECT track_usage(
  'YOUR_ACCOUNT_ID_HERE'::uuid,
  'storage_gb'::usage_metric_type,
  15.5,
  'gb',
  '{"test": true}'::jsonb
);

-- Track active users
SELECT track_usage(
  'YOUR_ACCOUNT_ID_HERE'::uuid,
  'users_active'::usage_metric_type,
  8,
  'count',
  '{"test": true}'::jsonb
);

-- Track rate cards
SELECT track_usage(
  'YOUR_ACCOUNT_ID_HERE'::uuid,
  'rate_cards_active'::usage_metric_type,
  4,
  'count',
  '{"test": true}'::jsonb
);

-- Check the usage summary for an account
SELECT * FROM get_usage_summary('YOUR_ACCOUNT_ID_HERE'::uuid);

-- View all usage tracking data
SELECT 
  ut.*, 
  a.name as account_name
FROM usage_tracking ut
JOIN accounts a ON a.id = ut.account_id
ORDER BY ut.created_at DESC;

-- View billing cycles
SELECT 
  bc.*,
  a.name as account_name,
  pt.display_name as tier_name
FROM billing_cycles bc
JOIN accounts a ON a.id = bc.account_id
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
ORDER BY bc.created_at DESC;
```

## Testing the UI

1. **Admin Dashboard** (`/admin`):
   - You should now see two new cards:
     - "Invoices This Month" - Total invoices processed
     - "Accounts with Overages" - Accounts exceeding limits
   - Quick action buttons to navigate to detailed views

2. **Usage Monitoring** (`/admin/usage`):
   - Detailed usage metrics for all accounts
   - Shows invoices, storage, users, and rate cards per account
   - Highlights accounts with overages
   - Click "View Details" to see individual account usage

3. **Team Account Billing** (`/home/[account]/billing`):
   - Usage Dashboard showing current usage with progress bars
   - Overage warnings when limits are exceeded
   - Usage alerts configuration (for accounts with billing.manage permission)

## Automatic Usage Tracking

The system automatically tracks:
- **Invoices**: When status changes from 'draft' to 'submitted' or 'processing'
- **Rate Cards**: When activated or deactivated
- **Active Users**: Call `track_user_sign_in(user_id)` on user sign-in
- **Storage**: Track manually when files are uploaded

## Notes

- Usage is tracked monthly (resets on the 1st of each month)
- Billing cycles are automatically created for new team accounts
- Overage rates are applied when limits are exceeded (if allowed)
- Usage alerts notify when thresholds are reached (50%, 75%, 90%, etc.)