# Specification: Billing Audit and Admin Dashboard Improvements

## Goal

Fix critical gaps in the billing and usage tracking system, including broken `users_active` and `storage_gb` metrics, and enhance admin dashboards with date filtering, account type filtering, and AI token usage visibility.

## User Stories

- As a super admin, I want to see accurate usage metrics (storage, active users, AI tokens) for each account so that I can properly bill customers
- As a super admin, I want to filter admin usage data by date range and account type so that I can analyze specific periods and customer segments

## Specific Requirements

**Fix users_active Tracking Issue**
- Investigate why trigger `track_team_member_usage_trigger` may not be firing correctly
- The trigger exists in migration `20250724000002_track_team_users_excluding_external_roles.sql` and uses `get_billable_team_member_count()` function
- Verify trigger is installed and functioning on `accounts_memberships` table
- Ensure excluded roles (vendor, subcontractor, customer) are properly filtered per account type
- Run initialization script to populate existing accounts with correct user counts

**Fix storage_gb Calculation Issue**
- Current `calculate_storage_usage()` function references incorrect bucket names: `'invoices', 'documents', 'rate_cards'`
- Actual bucket names discovered: `'invoices'`, `'account-documents'`, `'email-attachments'`, `'account_image'`
- Update function to use correct bucket identifiers for storage calculation
- Storage calculation only runs inside `schedule_process_usage_events()` scheduled job - verify job is configured
- Consider adding trigger on `storage.objects` insert/delete for real-time tracking

**Add Date Filters to Admin Usage Page**
- Add time range selector to `/admin/usage/page.tsx` matching analytics dashboard pattern
- Support options: 7d, 30d, 90d, 12m using the existing `TimeRange` type pattern
- Use `date-fns` functions `subDays`, `format` for date calculations (already in analytics dashboard)
- Add date parameters to `get_usage_summary` RPC calls or filter results client-side
- Convert server component to client component with React Query for dynamic filtering

**Add AI Token Usage to Admin Dashboards**
- AI token metrics already exist in enum: `ai_input_tokens`, `ai_output_tokens`, `ai_total_tokens`
- `ai_token_usage` table tracks per-invoice token consumption with provider breakdown
- Add AI metrics display to `/admin/usage/page.tsx` summary cards
- Add AI metrics to `/admin/accounts/[id]/usage/page.tsx` in METRIC_CONFIG
- Include AI usage in analytics dashboard metric breakdown tab

**Add Account Type Filter to Admin Usage Page**
- Add dropdown filter for account_type: All, LSP, Shipper
- Filter accounts query with `.eq('account_type', selectedType)` when not 'All'
- Show appropriate columns based on filter (LSP shows customer_accounts, lane_pairs)
- Persist filter state in URL search params for shareability

## Existing Code to Leverage

**Time Range Selector Pattern**
- File: `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` (lines 45-74)
- Implements `TimeRange` type with 7d, 30d, 90d, 12m options
- Uses `Select` component from `@kit/ui/select` for dropdown
- `getDateRange()` function calculates start/end dates using `date-fns`

**User Tracking Trigger**
- File: `/apps/web/supabase/migrations/20250724000002_track_team_users_excluding_external_roles.sql`
- Contains `get_billable_team_member_count()` function that properly excludes external roles
- Trigger `track_team_member_usage_trigger` fires on accounts_memberships INSERT/UPDATE/DELETE
- Initialization loop at end populates existing accounts

**AI Token Tracking Infrastructure**
- File: `/apps/web/supabase/migrations/20251124204140_create_ai_token_tracking.sql`
- Tables: `ai_token_usage`, `ai_provider_api_keys`
- Aggregation function: `aggregate_ai_token_usage()` populates `usage_tracking`
- RLS policies allow authenticated users to read their account's token usage

**Admin Usage Page Structure**
- File: `/apps/web/app/admin/usage/page.tsx`
- Server component using `getSupabaseServerAdminClient()`
- `UsageSummary` interface includes account_type field
- Loops through accounts calling `get_usage_summary` RPC

**METRIC_CONFIG Pattern**
- File: `/apps/web/app/admin/accounts/[id]/usage/page.tsx` (lines 21-58)
- Maps metric_type to label, icon, unit, color
- Extend this pattern to include AI token metrics

## Out of Scope

- Payment gateway integration (Stripe) or automated billing/invoicing
- Customer-facing billing portal or self-service billing management
- Multi-currency support or currency conversion
- Real-time usage streaming/websocket updates
- Modifying pricing tier structures or overage rate configurations
- Export functionality for usage data (CSV/PDF)
- Usage alerts/threshold notifications
- Historical trend analysis charts
- Changes to the scheduled job infrastructure (pg_cron setup)
- Modifications to the per-seat billing service
