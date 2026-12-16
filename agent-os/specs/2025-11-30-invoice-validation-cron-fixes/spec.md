# Specification: Invoice Validation Cron Fixes

## Goal
Fix the invoice validation cron system to properly detect and process invoices that need validation, remove competing triggers, increase throughput, and add retry logic for failed validations.

## User Stories
- As a shipper, I want newly ingested invoices to be automatically queued for validation so that I do not have to manually trigger validation after email ingestion.
- As a system operator, I want failed validations to be retried automatically so that transient errors do not leave invoices unprocessed.

## Specific Requirements

**Update get_pending_validations() function**
- Query invoices table directly instead of relying on pre-created `invoice_validation_results` records
- Find invoices with status IN ('processing', 'pending_rate_card')
- Require `extracted_data->>'line_items' IS NOT NULL` and `jsonb_array_length(extracted_data->'line_items') > 0`
- Require `vendor_account_id IS NOT NULL` to ensure vendor context exists for rate card lookup
- Exclude invoices with a successful validation completed within the last 24 hours
- Order results by `created_at ASC` (oldest first) to ensure FIFO processing
- Return invoice_id and account_id (remove validation_id from return since records may not exist yet)

**Add validation_attempts tracking to invoice_validation_results**
- Add `validation_attempts INTEGER DEFAULT 0` column to track retry count
- Add `last_validation_attempt_at TIMESTAMPTZ` column for exponential backoff calculation
- Add `next_retry_after TIMESTAMPTZ` column to schedule delayed retries
- Create index on `(validation_status, next_retry_after)` for efficient retry queries

**Remove pg_notify trigger from migration**
- Create new migration to drop the `trigger_rate_card_approval_validation` trigger from `rate_cards` table
- Drop the `on_rate_card_approved()` function that uses pg_notify
- Keep the HTTP webhook trigger in seed.sql (`rate_card_approved_validation_trigger`) as the primary mechanism
- Document that production deployments must create this webhook via Supabase Dashboard

**Update cron job batch size and retry logic**
- Increase `p_limit` from 10 to 50 in the `get_pending_validations()` call
- Skip invoices where `next_retry_after > NOW()` to respect backoff timing
- Maximum 3 validation attempts before marking as permanently failed
- Use exponential backoff: 5 minutes, 30 minutes, 2 hours between retries
- Update `validation_attempts` and `last_validation_attempt_at` after each attempt

**Create mark_validation_failed_with_retry() function**
- Accept validation_id, error_message, and current_attempts as parameters
- Calculate `next_retry_after` based on attempt number using exponential backoff
- If attempts >= 3, set `validation_status = 'failed'` permanently
- If attempts < 3, set `validation_status = 'pending'` with calculated `next_retry_after`
- Log retry scheduling in `validation_audit_log`

**Update cron route handler error handling**
- Catch validation errors per invoice and call `mark_validation_failed_with_retry()`
- Continue processing remaining invoices even if one fails
- Return detailed summary with success, failed, and pending_retry counts
- Log individual invoice failures with error messages for debugging

## Existing Code to Leverage

**get_pending_validations() in 20250624120004_rate_validation_triggers.sql**
- Current function queries `invoice_validation_results` with `validation_status = 'pending'`
- New implementation should query `invoices` table directly with status filters
- Preserve the LIMIT parameter and ordering approach

**queue_invoices_for_validation() in 20251126112059_add_pending_rate_card_status.sql**
- Already queries invoices by status and extracted_data presence
- Reuse the `extracted_data->>'line_items' IS NOT NULL` pattern
- Reuse the `jsonb_array_length` check for non-empty line items

**rate-validation.service.ts validateInvoice() method**
- Creates validation result record if not exists via `createValidationResult()`
- Returns validation result with `id` for tracking
- Handles `pending_rate_card` status when no approved rate cards found

**/api/cron/validate-invoices/route.ts**
- Current structure with Promise.allSettled for parallel processing
- Existing logging context pattern with `getLogger()`
- Current result counting pattern for completed/failed tracking

**retry_count pattern in 20250711000000_consolidated_notification_approval_system.sql**
- Existing pattern for tracking retry counts in similar tables
- Can reference for column naming and constraint patterns

## Out of Scope
- Changes to the rate-validation.service.ts core validation logic
- Modifications to the trigger-validation webhook endpoint
- Changes to how email ingestion creates invoices
- Adding new validation status enum values beyond existing ones
- Real-time notification of validation failures
- Dashboard UI for viewing retry status
- Configuration UI for retry parameters
- Changes to the InvoiceEmailService notification logic
- Modifications to the validation_audit_log structure
- Rate card approval workflow changes
