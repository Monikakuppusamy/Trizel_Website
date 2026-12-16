-- =====================================================
-- Migration: Document Invoice Tracking Behavior
-- =====================================================
-- This migration adds documentation comments to the invoice
-- tracking trigger and verifies its configuration.
--
-- Invoice Tracking Trigger Behavior:
-- ---------------------------------
-- The track_invoice_processed() trigger fires under these conditions:
--
-- 1. INSERT: Every new invoice is counted immediately when created
--    - This ensures new invoices are tracked for usage billing
--
-- 2. UPDATE (status change): Tracks when status changes to:
--    - 'validated': Invoice has been validated against rate cards
--    - 'approved': Invoice has been approved by customer
--    - 'processing': Invoice is being processed
--
-- Important Notes:
-- ----------------
-- - The trigger ONLY fires when OLD.status IS DISTINCT FROM NEW.status
--   This prevents duplicate counting when other fields are updated
--
-- - Each invoice is counted ONCE per billable event (INSERT or qualifying status change)
--   The track_usage_event function handles aggregation
--
-- - 'completed' status is NOT currently tracked separately
--   If you want to track completion, add 'completed' to the status list
--
-- Status Transitions NOT Tracked:
-- - 'draft' to any status (only INSERT is tracked)
-- - Any status to 'rejected' or 'cancelled'
-- - Repeated updates to the same status
-- =====================================================

-- Add documentation comment to the trigger function
COMMENT ON FUNCTION public.track_invoice_processed IS
$doc$
Tracks invoice processing for usage billing.

Trigger Conditions:
- INSERT: Tracks when a new invoice is created
- UPDATE: Tracks when status changes to 'validated', 'approved', or 'processing'

The trigger calls track_usage_event() which aggregates usage data into the
usage_tracking table for billing purposes.

Note: Each invoice is counted once per qualifying event. The trigger uses
"OLD.status IS DISTINCT FROM NEW.status" to prevent duplicate counting
when non-status fields are updated.

Related Tables:
- usage_tracking: Stores aggregated usage counts
- usage_events: Raw event log (if enabled)
- billing_cycles: Determines billing period for usage

See also:
- track_usage_event() function
- get_usage_summary() function
$doc$;

-- Verify the trigger exists and is correctly configured
DO $$
DECLARE
  v_trigger_exists BOOLEAN;
  v_function_exists BOOLEAN;
BEGIN
  -- Check if trigger exists on invoices table
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON t.tgrelid = c.oid
    WHERE t.tgname = 'track_invoice_usage'
      AND c.relname = 'invoices'
  ) INTO v_trigger_exists;

  -- Check if function exists
  SELECT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname = 'track_invoice_processed'
  ) INTO v_function_exists;

  IF NOT v_trigger_exists THEN
    RAISE NOTICE 'WARNING: track_invoice_usage trigger does not exist on invoices table';
  ELSE
    RAISE NOTICE 'OK: track_invoice_usage trigger exists on invoices table';
  END IF;

  IF NOT v_function_exists THEN
    RAISE NOTICE 'WARNING: track_invoice_processed function does not exist';
  ELSE
    RAISE NOTICE 'OK: track_invoice_processed function exists';
  END IF;
END $$;
