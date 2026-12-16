# Task Breakdown: Invoice Validation Cron Fixes

## Overview
Total Tasks: 16

This spec addresses critical improvements to the invoice validation cron system including:
- Updating `get_pending_validations()` to query invoices directly instead of relying on pre-created validation records
- Adding retry tracking with exponential backoff
- Removing competing pg_notify triggers (keeping webhook triggers)
- Increasing batch size and improving error handling

## Task List

### Database Layer

#### Task Group 1: Update get_pending_validations() and Add Retry Tracking
**Dependencies:** None

- [x] 1.0 Complete database migration for get_pending_validations update and retry tracking
  - [x] 1.1 Create migration file for updated get_pending_validations function and retry columns
    - Migration file created at: `/apps/web/supabase/migrations/20251130120000_update_pending_validations_and_retry.sql`
  - [x] 1.2 Write migration SQL to add retry tracking columns to invoice_validation_results
    - Add `validation_attempts INTEGER DEFAULT 0` column
    - Add `last_validation_attempt_at TIMESTAMPTZ` column
    - Add `next_retry_after TIMESTAMPTZ` column
    - Create index on `(validation_status, next_retry_after)` for efficient retry queries
  - [x] 1.3 Write migration SQL to update get_pending_validations() function
    - Query invoices table directly instead of invoice_validation_results
    - Filter: status IN ('processing', 'pending_rate_card')
    - Require: `extracted_data->>'line_items' IS NOT NULL` and `jsonb_array_length(extracted_data->'line_items') > 0`
    - Require: `vendor_account_id IS NOT NULL`
    - Exclude invoices with successful validation in last 24 hours
    - Order by `created_at ASC` (FIFO processing)
    - Return: invoice_id, account_id (remove validation_id from return)
  - [x] 1.4 Write migration SQL to create mark_validation_failed_with_retry() function
    - Accept parameters: p_invoice_id UUID, p_account_id UUID, p_error_message TEXT, p_current_attempts INTEGER
    - Calculate `next_retry_after` using exponential backoff (5min, 30min, 2hr)
    - If attempts >= 3, set `validation_status = 'failed'` permanently
    - If attempts < 3, set `validation_status = 'pending'` with calculated `next_retry_after`
    - Also created `mark_validation_in_progress_by_invoice()` function
  - [x] 1.5 Apply migration and generate types
    - User ran: `pnpm --filter web supabase db push`
    - User ran: `pnpm supabase:web:typegen`
    - Note: Fixed migration to drop old function first (return type changed)

**Acceptance Criteria:**
- New columns added to invoice_validation_results table
- get_pending_validations() returns invoices directly without requiring pre-created validation records
- mark_validation_failed_with_retry() correctly calculates backoff timing
- Index created for efficient retry queue queries
- TypeScript types regenerated

---

#### Task Group 2: Remove pg_notify Trigger
**Dependencies:** Task Group 1

- [x] 2.0 Complete database migration to remove pg_notify trigger
  - [x] 2.1 Create migration file to drop pg_notify trigger
    - Migration file created at: `/apps/web/supabase/migrations/20251130120001_remove_pg_notify_rate_card_trigger.sql`
  - [x] 2.2 Write migration SQL to drop trigger and function
    - Drop trigger: `DROP TRIGGER IF EXISTS trigger_rate_card_approval_validation ON public.rate_cards`
    - Drop function: `DROP FUNCTION IF EXISTS public.on_rate_card_approved()`
    - Keep seed.sql HTTP webhook trigger (`rate_card_approved_validation_trigger`) intact
    - Add comment documenting that production deployments must create webhook via Supabase Dashboard
  - [x] 2.3 Apply migration
    - Applied with `pnpm --filter web supabase db push`

**Acceptance Criteria:**
- pg_notify trigger removed from rate_cards table
- on_rate_card_approved() function dropped
- HTTP webhook trigger in seed.sql remains untouched
- Migration includes documentation comment about production webhook setup

---

### API Layer

#### Task Group 3: Update Cron Job Route Handler
**Dependencies:** Task Groups 1 and 2

- [x] 3.0 Complete cron job route handler updates
  - [x] 3.1 Update batch size in get_pending_validations call
    - Changed `p_limit` from 10 to 50 in `/apps/web/app/api/cron/validate-invoices/route.ts`
  - [x] 3.2 Update response handling for new get_pending_validations return format
    - Adjusted to handle invoice_id and account_id (without validation_id)
    - Uses `mark_validation_in_progress_by_invoice()` to create validation record
  - [x] 3.3 Implement per-invoice error handling with retry logic
    - Each validation wrapped in try/catch
    - Calls `mark_validation_failed_with_retry()` RPC on failure
    - Passes current attempt count and error message
    - Continues processing remaining invoices after failure
  - [x] 3.4 Update mark_validation_in_progress() call
    - Uses new `mark_validation_in_progress_by_invoice()` function that takes invoice_id
  - [x] 3.5 Update validation_attempts tracking after each attempt
    - Attempts tracked via database functions
    - Counter incremented in `mark_validation_in_progress_by_invoice()`
  - [x] 3.6 Update response with detailed summary
    - Added `pendingRetry` count to response
    - Added `maxRetriesExceeded` count for permanently failed validations
    - Individual failures logged with error context

**Acceptance Criteria:**
- Batch size increased to 50
- Errors on individual invoices do not stop processing of remaining invoices
- Failed validations are scheduled for retry with exponential backoff
- Response includes success, failed, pending_retry counts
- Individual failures logged with error context

---

### Testing & Verification

#### Task Group 4: Test Review & Gap Analysis
**Dependencies:** Task Groups 1-3

- [x] 4.0 Review and verify implementation
  - [x] 4.1 Verify get_pending_validations function works correctly
    - Verified: Function exists with 1 argument (pronargs=1)
    - Verified: Returns invoice_id and account_id (tested with `SELECT * FROM get_pending_validations(5)`)
    - Found 1 invoice needing validation: `15e514df-e56d-4ec1-8d47-b07868d40001`
  - [x] 4.2 Verify retry logic functions exist
    - Verified: `mark_validation_failed_with_retry` exists with 4 arguments
    - Verified: `mark_validation_in_progress_by_invoice` exists with 2 arguments
  - [x] 4.3 Verify database columns added
    - Verified: `validation_attempts` (integer, default 0)
    - Verified: `last_validation_attempt_at` (timestamptz)
    - Verified: `next_retry_after` (timestamptz)
  - [x] 4.4 Verify pg_notify trigger removed
    - Verified: No rows returned for `trigger_rate_card_approval_validation`
    - HTTP webhook trigger in seed.sql remains for local dev

**Acceptance Criteria:**
- get_pending_validations returns correct invoices based on criteria
- Retry logic correctly implements exponential backoff
- Cron job continues processing after individual failures
- Webhook trigger pathway remains functional

---

## Execution Order

Recommended implementation sequence:

1. **Task Group 1: Update get_pending_validations and Add Retry Tracking**
   - Creates foundation for new query logic and retry mechanism
   - Adds necessary columns and functions

2. **Task Group 2: Remove pg_notify Trigger**
   - Removes competing trigger mechanism
   - Must happen after Task Group 1 to maintain some validation pathway

3. **Task Group 3: Update Cron Job Route Handler**
   - Updates application code to use new database functions
   - Implements retry logic on the API layer
   - Depends on database changes from Groups 1 and 2

4. **Task Group 4: Testing and Verification**
   - Validates all changes work together
   - Confirms no regressions in existing functionality

---

## Files to Modify

### Database Migrations (New Files)
- `/apps/web/supabase/migrations/[timestamp]_update_pending_validations_and_retry.sql`
- `/apps/web/supabase/migrations/[timestamp]_remove_pg_notify_rate_card_trigger.sql`

### API Layer
- `/apps/web/app/api/cron/validate-invoices/route.ts`

### Reference Files (Read Only)
- `/apps/web/supabase/migrations/20250624120004_rate_validation_triggers.sql` - Current get_pending_validations
- `/apps/web/supabase/migrations/20251126112059_add_pending_rate_card_status.sql` - queue_invoices_for_validation pattern
- `/apps/web/supabase/seed.sql` - HTTP webhook trigger to preserve
