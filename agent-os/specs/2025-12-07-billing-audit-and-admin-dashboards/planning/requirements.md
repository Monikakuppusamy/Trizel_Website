# Spec Requirements: Billing Audit and Admin Dashboards

## Initial Description

Conduct a comprehensive audit of the billing system and super admin dashboards to identify gaps, issues, and improvement opportunities. Focus areas include:
- Usage tracking system analysis
- Billing cycles and pricing tier configuration
- Admin dashboard functionality for usage monitoring
- Identification of why certain metrics (storage_gb, users_active) show 0
- Missing date filters and LSP invoice tracking

## Requirements Discussion

### First Round Questions

This audit was initiated based on the user's request to investigate the billing system. The following findings are based on comprehensive codebase analysis.

## Visual Assets

### Files Provided:
No visual assets provided.

## Audit Findings

### 1. Admin Routes Structure

**Pages Discovered:**
- `/admin/usage/page.tsx` - Main usage monitoring page showing all accounts
- `/admin/usage/analytics/page.tsx` - Comprehensive analytics dashboard with charts
- `/admin/usage/realtime/page.tsx` - Real-time usage monitor
- `/admin/accounts/[id]/usage/page.tsx` - Individual account usage details
- `/admin/accounts/[id]/billing/page.tsx` - Account billing management

**Data Fetching Pattern:**
- Uses `getSupabaseServerAdminClient()` for bypassing RLS
- Calls `get_usage_summary` RPC function for usage data
- Fetches billing cycles with pricing tier joins

### 2. Usage Tracking System Analysis

**Core Tables:**
- `usage_tracking` - Daily aggregated usage per metric type per account
- `usage_realtime_events` - Real-time event log for granular tracking
- `billing_cycles` - Monthly billing periods per account
- `pricing_tiers` - Plan definitions with limits
- `pricing_tier_dynamic_limits` - Flexible limit definitions per tier
- `metered_charges` - Overage charges for billing cycles

**Metric Types (usage_metric_type enum):**
- `invoices_processed`
- `storage_gb`
- `users_active`
- `rate_cards_active`
- `customer_accounts`
- `lane_pairs`
- `api_calls`
- `email_notifications`
- `custom_integrations`

**Key Functions:**
- `get_usage_summary(p_account_id)` - Returns usage with limits for an account
- `get_comprehensive_usage_dashboard(p_account_id)` - Detailed dashboard data with overages
- `calculate_lane_pair_overage(p_account_id)` - LSP-specific lane pair billing
- `calculate_lane_pair_allowance(p_account_id)` - Multiplicative formula: rate_cards x lane_pairs_per_card
- `track_usage_event(p_account_id, p_metric_type, p_quantity)` - Records usage events

### 3. Why storage_gb and users_active Show 0

**Root Cause Analysis:**

**storage_gb:**
- Function `calculate_storage_usage()` exists but looks for objects in `storage.objects` with paths like `{account_id}/%`
- Bucket names searched: 'invoices', 'documents', 'rate_cards'
- **ISSUE**: These bucket names may not match actual bucket configuration
- **ISSUE**: Storage calculation is only triggered by `schedule_process_usage_events()` which requires a scheduled job
- **FIX NEEDED**: Verify bucket names match actual storage buckets, ensure scheduled job runs

**users_active:**
- No automatic trigger exists for tracking active users
- `track_usage_event()` must be manually called for users_active metric
- **ISSUE**: Unlike invoices which have a trigger, user activity isn't tracked automatically
- **FIX NEEDED**: Add trigger or periodic function to count active team members

**Missing Triggers:**
```sql
-- Invoice tracking trigger EXISTS:
CREATE TRIGGER track_invoice_usage AFTER INSERT OR UPDATE ON invoices
  EXECUTE FUNCTION track_invoice_processed();

-- User tracking trigger MISSING
-- Storage tracking trigger MISSING (only scheduled function)
```

### 4. Billing System Architecture

**Billing Cycles:**
```sql
billing_cycles:
  - account_id, pricing_tier_id
  - period_start, period_end (monthly)
  - base_amount, overage_amount, total_amount
  - status: 'active' | 'completed' | 'invoiced' | 'paid' | 'overdue'
  - billing_period: 'monthly' | 'annual'
```

**Pricing Tier Limits:**
- Stored in `pricing_tier_dynamic_limits` table
- Mapped via `limit_key` to metric types
- LSP-specific: `customer_accounts`, `lane_pairs`, `rate_cards_active`, `lane_pairs_per_card`

**Overage Calculation:**
- Invoice overage: $0.10 per invoice over limit
- Lane pair overage: $0.05 per lane pair over calculated allowance
- Lane pair allowance = rate_cards_limit x lanes_per_card_limit (multiplicative)

### 5. Admin Dashboard Gaps

**Missing Features Identified:**

1. **Date Filters on Usage Monitoring:**
   - `/admin/usage/page.tsx` has NO date range selector
   - Shows current month only by default
   - Analytics page HAS time range selector (7d, 30d, 90d, 12m)

2. **LSP Invoice Tracking:**
   - `invoices_processed` metric exists but needs verification of trigger
   - Trigger fires on INSERT or UPDATE when status IN ('validated', 'approved', 'processing')
   - May miss invoices that are created with different initial status

3. **Missing Real-time Data:**
   - `usage_realtime_events` table exists but may not be populated
   - `processed` flag mechanism needs scheduled job to aggregate

4. **Account Type Filtering:**
   - Usage page shows all accounts but doesn't filter by LSP/Shipper
   - Would be helpful to see LSP-only or Shipper-only views

### 6. Key Code Paths for Reference

**Admin Usage Page:**
- Path: `apps/web/app/admin/usage/page.tsx`
- Loads all team accounts, calls `get_usage_summary` for each
- Displays table with invoices, storage, users, rate cards, customers, routes

**Account Usage Detail:**
- Path: `apps/web/app/admin/accounts/[id]/usage/page.tsx`
- Shows individual account metrics with progress bars
- Historical usage table from `usage_tracking` table
- Billing information from `billing_cycles` with pricing tier

**Account Billing Manager:**
- Path: `apps/web/app/admin/accounts/[id]/billing/_components/account-billing-manager.tsx`
- Allows selecting pricing tier and billing period
- Creates/updates billing cycle via API endpoint

**Analytics Dashboard:**
- Path: `apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`
- Client component using React Query
- Calls: `get_usage_analytics`, `get_usage_comparison`, `get_revenue_analytics`
- HAS time range selector (7d, 30d, 90d, 12m)

### 7. Database Function Dependencies

**get_usage_summary depends on:**
- Active billing cycle with pricing_tier_id
- OR activated subscription_request with pricing_tier_id
- `pricing_tier_dynamic_limits` for limit values
- `usage_tracking` table for actual usage
- For LSP: `calculate_lane_pair_overage()`, `get_customer_accounts_count()`, `get_unique_routes_count()`

**Recent Fixes (migrations):**
- `20251207003152_fix_all_analytics_functions_v2.sql` - Fixed column ambiguity in analytics
- `20250815122736_fix_lsp_lane_pair_billing_calculation.sql` - Multiplicative lane pair calculation
- `20250815092618_fix_lsp_metric_mappings.sql` - LSP-specific metric mapping

## Requirements Summary

### Functional Requirements

1. **Fix storage_gb Tracking:**
   - Verify storage bucket names match actual configuration
   - Implement scheduled job or trigger for storage calculation
   - May need to check bucket names: 'invoices', 'documents', 'rate_cards'

2. **Fix users_active Tracking:**
   - Add trigger or function to track active team members
   - Consider: count accounts_memberships excluding external roles

3. **Add Date Filters to Admin Usage Page:**
   - Add date range selector similar to analytics page
   - Filter usage_tracking queries by period_start/period_end

4. **Verify Invoice Tracking:**
   - Confirm trigger fires correctly for all invoice states
   - Consider adding 'pending' status to trigger conditions

5. **Admin Dashboard Improvements:**
   - Add account type filter (LSP/Shipper)
   - Add export functionality for usage data
   - Add alerts for accounts approaching limits

### Existing Code to Reference

**Similar Features Identified:**
- Time range selector: `apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` (lines 45-74)
- Usage table display: `apps/web/app/admin/usage/page.tsx`
- Billing cycle management: `apps/web/app/admin/accounts/[id]/billing/`

### Scope Boundaries

**In Scope:**
- Audit and document current billing system
- Identify gaps in usage tracking
- Propose fixes for storage_gb and users_active metrics
- Add date filters to admin dashboards
- Improve LSP-specific invoice tracking

**Out of Scope:**
- Payment gateway integration (Stripe)
- Automated billing/invoicing
- Customer-facing billing portal
- Multi-currency support

### Technical Considerations

**Database Schema Files:**
- `apps/web/supabase/migrations/20250721223720_pricing_tiers_and_account_applications.sql`
- `apps/web/supabase/migrations/20250724220000_implement_metered_billing_system.sql`
- `apps/web/supabase/migrations/20250724220001_create_automatic_usage_tracking_triggers.sql`
- `apps/web/supabase/migrations/20250815122736_fix_lsp_lane_pair_billing_calculation.sql`

**Key Functions to Modify:**
- `calculate_storage_usage()` - Fix bucket name matching
- `get_usage_summary()` - Potentially add date range parameters
- New function needed: `calculate_active_users()` or trigger

**RLS Considerations:**
- Admin pages use `getSupabaseServerAdminClient()` which bypasses RLS
- This is appropriate for super admin access
- Super admin policies exist on usage tables

### Recommended Priority Order

1. **High Priority:**
   - Fix users_active tracking (missing completely)
   - Fix storage_gb calculation (bucket name verification)
   - Add date filters to /admin/usage page

2. **Medium Priority:**
   - Verify invoice tracking trigger completeness
   - Add account type filtering
   - Add usage alerts/thresholds display

3. **Low Priority:**
   - Export functionality
   - Real-time usage monitoring improvements
   - Historical trend analysis

## Additional Notes

**Scheduled Jobs Required:**
The billing system relies on scheduled jobs that may not be configured:
- `schedule_process_usage_events()` - Process realtime events to aggregates
- `finalize_monthly_billing_cycles()` - End-of-month cycle finalization
- Storage calculation runs inside `schedule_process_usage_events()`

These should be set up via Supabase cron jobs or external scheduler.

**Testing Recommendations:**
- Create test billing cycle for an account
- Manually call `get_usage_summary(account_id)` to verify output
- Check `usage_tracking` table for existing data
- Verify `usage_realtime_events` is being populated
