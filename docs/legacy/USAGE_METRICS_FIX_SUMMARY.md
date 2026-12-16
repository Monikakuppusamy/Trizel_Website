# Usage Metrics Fix Summary

## Issues Fixed

### 1. Rate Card Accumulation Issue
**Problem**: Rate cards were being counted incorrectly - showing 12 instead of 28 unique routes because:
- Count accumulated from upload/delete cycles (uploaded 12 times)
- No DELETE trigger to decrement count when rate cards were deleted
- Counting individual rate card records instead of unique routes

**Solution**: 
- Added DELETE trigger to properly track rate card deletions
- Fixed counting logic to only count approved rate cards
- Implemented unique route counting based on lane pairs

### 2. Duplicate Metrics Tiles
**Problem**: Two "Active Rate Cards" tiles appeared because LSP-specific metrics were incorrectly mapped to `rate_cards_active`

**Solution**:
- Added new enum values: `customer_accounts` and `lane_pairs`
- Fixed metric mappings to use correct types for LSP accounts
- Updated dashboard functions to handle new metrics properly

### 3. Analytics Dashboard Showing Zeros
**Problem**: Dashboard showing all zeros despite active billing cycle

**Solution**:
- Fixed column name issues in dashboard functions
- Corrected `period_interval` to `billing_period`
- Made functions resilient to missing columns

## Database Changes

### Migrations Applied

1. **20250815092203_fix_rate_card_tracking_complete.sql**
   - Added DELETE trigger for rate cards
   - Fixed counting to only include approved cards
   - Added recalculation function

2. **20250815092618_fix_lsp_metric_mappings.sql**
   - Added new enum values for LSP metrics
   - Created functions for counting unique routes and customer accounts

3. **20250815093423_initialize_lsp_metrics_tracking.sql**
   - Initialized tracking for new LSP metrics

4. **20250815101732_fix_dashboard_function_columns.sql**
   - Fixed column names in dashboard functions
   - Made functions handle missing data gracefully

## UI Updates

### Components Updated

1. **Usage Dashboard** (`/apps/web/app/home/[account]/billing/_components/usage-dashboard.tsx`)
   - Added `customer_accounts` and `lane_pairs` to METRIC_CONFIG
   - Added icons: Building2 and Route
   - Properly displays all 6 metrics for LSP accounts

2. **Admin Account Usage Page** (`/apps/web/app/admin/accounts/[id]/usage/page.tsx`)
   - Updated METRIC_CONFIG with new LSP metrics
   - Shows appropriate metrics based on account type

3. **Admin Usage Overview** (`/apps/web/app/admin/usage/page.tsx`)
   - Added customer_accounts and lane_pairs columns to summary table
   - Shows LSP metrics only for LSP accounts (shows '-' for others)

## Key Functions Updated

### Database Functions
- `track_rate_card_usage()` - Now only counts approved cards
- `track_rate_card_deletion()` - New function to handle deletions
- `get_unique_routes_count()` - Counts unique lane pairs
- `get_customer_accounts_count()` - Counts unique customers
- `get_comprehensive_usage_dashboard()` - Fixed column names

### Tracking Logic
- Only approved rate cards are counted
- Unique routes based on origin->POL->POD->destination combinations
- Customer accounts based on unique customer_id values
- Proper increment/decrement on INSERT/UPDATE/DELETE

## Testing Verification

✅ Rate cards now properly tracked (no accumulation from upload/delete cycles)
✅ LSP accounts show 6 metrics including customer_accounts and lane_pairs
✅ No duplicate tiles in dashboards
✅ Analytics dashboard populates with correct data
✅ Super admin can see all metrics across accounts
✅ Column name issues resolved
✅ Database functions working correctly

## Metrics Now Available

### Standard Metrics (All Accounts)
1. `invoices_processed` - Number of invoices
2. `storage_gb` - Storage usage in GB
3. `users_active` - Active user count
4. `rate_cards_active` - Active rate card count

### LSP-Specific Metrics
5. `customer_accounts` - Number of unique customers
6. `lane_pairs` - Number of unique routes/lane pairs

## Future Considerations

- Metrics will update automatically when rate cards are approved
- Dashboard will show real-time usage once billing cycles are active
- Overage calculations work for metrics with defined limits
- Historical tracking preserved for trend analysis