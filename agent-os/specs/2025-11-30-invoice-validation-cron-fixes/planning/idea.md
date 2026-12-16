# Invoice Validation Cron Fixes

## Raw Idea

Fix the invoice validation cron system to properly find and validate all invoices that need validation. Current issues:

1. The `get_pending_validations()` function only finds invoices with existing `validation_status = 'pending'` records in `invoice_validation_results`, but the new flow (email ingestion) doesn't create these records upfront.

2. There are two competing triggers for rate card approval - one uses `pg_notify` (no listener) and one uses HTTP webhook. Need to consolidate to just the webhook.

3. The cron job only processes 10 invoices per run, which is slow for backlogs.

4. Need retry logic for failed validations.

## Goals

- Update `get_pending_validations()` to find ALL invoices needing validation (status = 'processing' or 'pending_rate_card' with extracted_data.line_items)
- Remove the pg_notify trigger, keep only HTTP webhook
- Increase batch size and add retry logic
- Ensure invoices from email ingestion get validated properly
