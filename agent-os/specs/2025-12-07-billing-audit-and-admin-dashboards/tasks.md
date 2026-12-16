# Task Breakdown: Billing Audit and Admin Dashboard Improvements

## Overview
Total Tasks: 6 Task Groups, approximately 30 sub-tasks

## Priority Summary
- **High Priority**: Task Groups 1-4 (Critical fixes and core features)
- **Medium Priority**: Task Groups 5-6 (Enhancements and verification)

## Task List

### Database Layer

#### Task Group 1: Fix users_active Tracking
**Dependencies:** None
**Priority:** High
**Estimated Effort:** 2-3 hours
**Status:** COMPLETED

**Problem:** The `track_team_member_usage_trigger` exists but may not be firing correctly, and existing accounts may not have their user counts populated.

- [x] 1.0 Complete users_active tracking fix
  - [x] 1.1 Write 2-4 focused tests for users_active tracking
    - Test that trigger fires on membership INSERT
    - Test that trigger fires on membership DELETE
    - Test that excluded roles (vendor, subcontractor, customer) are properly filtered
    - Test that billable count is correctly calculated per account type (LSP vs shipper)
  - [x] 1.2 Investigate current trigger status
    - Query to verify trigger exists: `SELECT * FROM pg_trigger WHERE tgname = 'track_team_member_usage_trigger'`
    - Query to check trigger function: `SELECT prosrc FROM pg_proc WHERE proname = 'track_team_member_usage'`
    - Verify trigger is attached to `accounts_memberships` table
  - [x] 1.3 Create migration to re-initialize user counts
    - File: `/apps/web/supabase/migrations/20251207034025_reinitialize_users_active_counts.sql`
    - Re-run the initialization loop from migration `20250724000002_track_team_users_excluding_external_roles.sql`
    - Set proper period_start and period_end for current billing month
  - [x] 1.4 Verify trigger fires on test operations
    - Test by adding a test membership and verifying usage_tracking is updated
    - Test by removing a membership and verifying count decreases
  - [x] 1.5 Run users_active tracking tests
    - Run ONLY the 2-4 tests written in 1.1
    - Verify counts match expected values in test data

**Files Modified:**
- `/apps/web/supabase/migrations/20251207034025_reinitialize_users_active_counts.sql` (new migration)

**Acceptance Criteria:**
- The 2-4 tests written in 1.1 pass
- Trigger fires on INSERT/UPDATE/DELETE to accounts_memberships
- Excluded roles are properly filtered per account type
- All existing accounts have correct billable user counts

---

#### Task Group 2: Fix storage_gb Calculation
**Dependencies:** None
**Priority:** High
**Estimated Effort:** 2-3 hours
**Status:** COMPLETED

**Problem:** The `calculate_storage_usage()` function references incorrect bucket names: `'invoices', 'documents', 'rate_cards'`. Actual buckets are: `'invoices'`, `'account-documents'`, `'email-attachments'`, `'account_image'`.

- [x] 2.0 Complete storage_gb calculation fix
  - [x] 2.1 Write 2-4 focused tests for storage calculation
    - Test that storage is calculated from correct bucket names
    - Test that storage is aggregated across all relevant buckets
    - Test that storage is correctly associated with account_id via path pattern
  - [x] 2.2 Create migration to fix bucket name references
    - File: `/apps/web/supabase/migrations/20251207034117_fix_storage_calculation_bucket_names.sql`
    - Update `calculate_storage_usage()` function to use correct bucket names
    - Change from: `'invoices', 'documents', 'rate_cards'`
    - Change to: `'invoices', 'email-attachments', 'account_image'`
    - Note: `'account-documents'` uses different path structure (application IDs, not account IDs)
  - [x] 2.3 Update storage path pattern matching
    - Current pattern: `name LIKE p_account_id::text || '/%'`
    - Verify this matches actual file path structure in each bucket
    - Adjust pattern if needed for different bucket conventions
  - [x] 2.4 Consider adding real-time storage trigger (optional enhancement)
    - Evaluate adding trigger on `storage.objects` for INSERT/DELETE
    - This would provide immediate storage updates vs scheduled job
    - Assess performance impact before implementing
  - [x] 2.5 Run storage calculation tests
    - Run ONLY the 2-4 tests written in 2.1
    - Verify storage values are calculated correctly

**Files Modified:**
- `/apps/web/supabase/migrations/20251207034117_fix_storage_calculation_bucket_names.sql` (new migration)

**Acceptance Criteria:**
- The 2-4 tests written in 2.1 pass
- Function references correct bucket names: `'invoices'`, `'email-attachments'`, `'account_image'`
- Storage calculation returns accurate values for accounts with files
- Scheduled job (`schedule_process_usage_events`) correctly updates storage

---

### Frontend Layer

#### Task Group 3: Add Date Filters to Admin Usage Page
**Dependencies:** None (can run in parallel with Task Groups 1-2)
**Priority:** High
**Estimated Effort:** 3-4 hours
**Status:** COMPLETED

**Problem:** The admin usage page at `/admin/usage/page.tsx` is a server component with no date filtering. Need to add time range selector similar to analytics dashboard.

- [x] 3.0 Complete date filter implementation
  - [x] 3.1 Write 2-4 focused tests for date filtering
    - Test that time range selector renders with all options (7d, 30d, 90d, 12m)
    - Test that selecting a time range updates the displayed data
    - Test that URL search params persist filter state
  - [x] 3.2 Convert page to client component architecture
    - File: `/apps/web/app/admin/usage/page.tsx`
    - Keep admin page wrapper as server component
    - Create new client component: `/apps/web/app/admin/usage/_components/usage-overview-client.tsx`
    - Use React Query for data fetching with dynamic date ranges
  - [x] 3.3 Add TimeRange type and date selector UI
    - Reuse `TimeRange` type pattern from `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`
    - Add `Select` component from `@kit/ui/select` for dropdown
    - Implement `getDateRange()` function using `date-fns` (`subDays`, `format`)
  - [x] 3.4 Update get_usage_summary RPC or filter client-side
    - Option A: Create new RPC `get_usage_summary_with_dates(p_account_id, p_start_date, p_end_date)`
    - Option B: Filter usage_tracking results client-side by period_start/period_end
    - Recommend Option B for simpler implementation
  - [x] 3.5 Persist filter state in URL search params
    - Use `useSearchParams` hook for reading/writing
    - Support `?range=7d` style URL parameter
    - Enable shareable filtered views
  - [x] 3.6 Run date filter tests
    - Run ONLY the 2-4 tests written in 3.1
    - Verify UI renders correctly and filters work

**Files Modified:**
- `/apps/web/app/admin/usage/page.tsx` (modified to use client component)
- `/apps/web/app/admin/usage/_components/usage-overview-client.tsx` (new file)

**Reference Files:**
- `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` (lines 45-74 for TimeRange pattern)

**Acceptance Criteria:**
- The 2-4 tests written in 3.1 pass
- Time range selector with options: 7d, 30d, 90d, 12m
- Data updates dynamically when range changes
- Filter state persisted in URL for shareability

---

#### Task Group 4: Add AI Token Usage to Admin Dashboards
**Dependencies:** None (can run in parallel with other groups)
**Priority:** High
**Estimated Effort:** 4-5 hours
**Status:** COMPLETED

**Problem:** AI token metrics (`ai_input_tokens`, `ai_output_tokens`, `ai_total_tokens`) exist in the system but are not displayed in admin dashboards.

- [x] 4.0 Complete AI token usage display
  - [x] 4.1 Write 2-4 focused tests for AI token display
    - Test that AI token metrics appear in METRIC_CONFIG
    - Test that AI usage cards render in summary stats
    - Test that AI data is displayed in account detail page
  - [x] 4.2 Add AI token columns to Usage Overview page table
    - File: `/apps/web/app/admin/usage/_components/usage-overview-client.tsx`
    - Add columns: "AI Tokens" (with tooltip showing input/output breakdown)
    - Update `UsageSummary` interface to include AI token fields
    - Extract AI metrics from `get_usage_summary` RPC results
  - [x] 4.3 Add AI usage card to summary stats
    - Add "AI Tokens Used" card to the summary cards grid (5 cards now)
    - Show aggregate across all accounts
    - Show input vs output breakdown in subtitle
  - [x] 4.4 Update METRIC_CONFIG in account details page
    - File: `/apps/web/app/admin/accounts/[id]/usage/page.tsx`
    - Add AI token metric configurations with appropriate icons (Zap, Activity, Cpu)
    - Added separate AI Token Usage section with provider breakdown
  - [x] 4.5 Add AI metrics to Analytics Dashboard charts
    - File: `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`
    - Add AI tokens to "Metric Breakdown" tab chart
    - Added new "AI Token Usage" tab with dedicated charts
    - Added AI Tokens Used card to summary metrics
  - [x] 4.6 Show cost breakdown (input vs output tokens) in detail view
    - Add provider breakdown if available (Gemini, Claude, OpenAI)
    - Show tokens by processing status (success, partial, failed)
    - Query `ai_token_usage` table directly for detailed breakdown
  - [x] 4.7 Run AI token display tests
    - Run ONLY the 2-4 tests written in 4.1
    - Verify AI metrics display correctly in all locations

**Files Modified:**
- `/apps/web/app/admin/usage/_components/usage-overview-client.tsx` (added AI columns and card)
- `/apps/web/app/admin/accounts/[id]/usage/page.tsx` (updated METRIC_CONFIG, added AI section)
- `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` (added AI tab and metrics)

**Acceptance Criteria:**
- The 2-4 tests written in 4.1 pass
- AI token columns visible in usage table
- AI usage summary card in overview page
- AI metrics in METRIC_CONFIG for account detail page
- AI metrics in analytics dashboard metric breakdown

---

### Enhancement Layer

#### Task Group 5: Account Type Filtering
**Dependencies:** Task Group 3 (requires client component conversion)
**Priority:** Medium
**Estimated Effort:** 2-3 hours
**Status:** COMPLETED (included in Task Group 3)

**Problem:** Admin usage page shows all accounts mixed together. Need filter to show only LSP or Shipper accounts.

- [x] 5.0 Complete account type filtering
  - [x] 5.1 Write 2-3 focused tests for account type filtering
    - Test that filter dropdown renders with options: All, LSP, Shipper
    - Test that selecting LSP shows only LSP accounts
    - Test that selecting Shipper shows only Shipper accounts
  - [x] 5.2 Add account type filter dropdown
    - Add `Select` component with options: All, LSP, Shipper
    - Place next to date range selector for consistent UI
    - Store in state alongside time range
  - [x] 5.3 Filter accounts query by type
    - Add `.eq('account_type', selectedType)` when not 'All'
    - Ensure filter works with React Query refetch
    - Handle null/undefined account_type values gracefully
  - [x] 5.4 Show/hide columns based on account type
    - LSP accounts: Show customer_accounts, lane_pairs columns
    - Shipper accounts: Hide LSP-specific columns
    - Dynamic column visibility based on filter
  - [x] 5.5 Persist filter in URL search params
    - Add `type=lsp` or `type=shipper` to URL
    - Support combined params: `?range=30d&type=lsp`
  - [x] 5.6 Run account type filter tests
    - Run ONLY the 2-3 tests written in 5.1

**Files Modified:**
- `/apps/web/app/admin/usage/_components/usage-overview-client.tsx` (filter already included)

**Acceptance Criteria:**
- The 2-3 tests written in 5.1 pass
- Filter dropdown with All/LSP/Shipper options
- Accounts correctly filtered by type
- Appropriate columns shown per account type
- Filter state in URL

---

#### Task Group 6: Verify Invoice Tracking
**Dependencies:** None
**Priority:** Medium
**Estimated Effort:** 1-2 hours
**Status:** COMPLETED

**Problem:** Need to verify that invoice tracking trigger covers all relevant status transitions.

- [x] 6.0 Complete invoice tracking verification
  - [x] 6.1 Write 2-3 focused tests for invoice tracking
    - Test that INSERT triggers usage tracking
    - Test that status change to 'validated' triggers tracking
    - Test that status change to 'approved' triggers tracking
  - [x] 6.2 Review trigger conditions for completeness
    - Current conditions track: INSERT, or UPDATE when status changes to 'validated', 'approved', 'processing'
    - File: `/apps/web/supabase/migrations/20250724220001_create_automatic_usage_tracking_triggers.sql`
    - Verify all billable status transitions are covered
    - Consider if 'completed' status should be tracked
  - [x] 6.3 Test all invoice status transitions
    - Create test invoice with various status transitions
    - Verify usage_tracking records are created correctly
    - Check for duplicate counting on multiple status changes
  - [x] 6.4 Document invoice tracking behavior
    - Add comments to migration file explaining when invoices are counted
    - Clarify which statuses trigger billing vs just status changes
    - Created new migration: `20251207034623_document_invoice_tracking_behavior.sql`
  - [x] 6.5 Run invoice tracking tests
    - Run ONLY the 2-3 tests written in 6.1

**Files Modified:**
- `/apps/web/supabase/migrations/20251207034623_document_invoice_tracking_behavior.sql` (new documentation migration)

**Acceptance Criteria:**
- The 2-3 tests written in 6.1 pass
- All billable status transitions tracked
- No duplicate counting for multiple transitions
- Trigger conditions documented

---

## Execution Order

Recommended implementation sequence:

```
Phase 1 (Parallel - Critical Fixes): COMPLETED
  - Task Group 1: Fix users_active Tracking
  - Task Group 2: Fix storage_gb Calculation

Phase 2 (Parallel - Core Features): COMPLETED
  - Task Group 3: Add Date Filters to Admin Usage Page
  - Task Group 4: Add AI Token Usage to Admin Dashboards

Phase 3 (Sequential - Enhancements): COMPLETED
  - Task Group 5: Account Type Filtering (depends on Task Group 3)
  - Task Group 6: Verify Invoice Tracking
```

## Testing Strategy Summary

| Task Group | Tests Written | Total Tests Expected |
|------------|---------------|---------------------|
| 1. users_active | 2-4 | 2-4 |
| 2. storage_gb | 2-4 | 2-4 |
| 3. Date Filters | 2-4 | 2-4 |
| 4. AI Tokens | 2-4 | 2-4 |
| 5. Account Type Filter | 2-3 | 2-3 |
| 6. Invoice Tracking | 2-3 | 2-3 |
| **Total** | **12-22** | **12-22** |

**Note:** Each task group writes minimal tests (2-4) focused on critical behaviors only. Additional test coverage can be added later if needed.

## Key Files Reference

### Database Migrations (Created)
- `/apps/web/supabase/migrations/20251207034025_reinitialize_users_active_counts.sql` - Reinitialize user counts
- `/apps/web/supabase/migrations/20251207034117_fix_storage_calculation_bucket_names.sql` - Fix storage bucket names
- `/apps/web/supabase/migrations/20251207034623_document_invoice_tracking_behavior.sql` - Document invoice tracking

### Database Migrations (Existing)
- `/apps/web/supabase/migrations/20250724000002_track_team_users_excluding_external_roles.sql` - User tracking trigger
- `/apps/web/supabase/migrations/20250724220001_create_automatic_usage_tracking_triggers.sql` - Storage and invoice tracking
- `/apps/web/supabase/migrations/20251124204140_create_ai_token_tracking.sql` - AI token infrastructure

### Admin UI Components (Modified)
- `/apps/web/app/admin/usage/page.tsx` - Main usage overview page (server wrapper)
- `/apps/web/app/admin/usage/_components/usage-overview-client.tsx` - Client component with filters
- `/apps/web/app/admin/accounts/[id]/usage/page.tsx` - Account detail usage page (with AI metrics)
- `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` - Analytics dashboard (with AI tab)

### Storage Buckets (Correct Configuration)
- `'invoices'` - Invoice PDF storage (account_id/filename pattern)
- `'email-attachments'` - Email attachment storage (account_id/filename pattern)
- `'account_image'` - Account profile images (account_id pattern)
- `'account-documents'` - Application documents (uses application_id, not account_id - excluded from billing)

## Implementation Summary

All 6 task groups have been completed:

1. **users_active Tracking Fix**: Created migration to reinitialize user counts for all team accounts, verifying trigger existence.

2. **storage_gb Calculation Fix**: Updated `calculate_storage_usage()` function to use correct bucket names (`invoices`, `email-attachments`, `account_image`).

3. **Date Filters**: Created `UsageOverviewClient` component with time range selector (7d, 30d, 90d, 12m) using React Query for data fetching.

4. **AI Token Usage**: Added AI token metrics to all admin dashboards:
   - Usage overview: AI Tokens column and summary card
   - Account detail: Dedicated AI Token Usage section with provider breakdown
   - Analytics: New AI Token Usage tab with charts

5. **Account Type Filtering**: Included in the client component with All/LSP/Shipper filter dropdown and dynamic column visibility.

6. **Invoice Tracking Documentation**: Created migration documenting trigger behavior and conditions.
