-- =====================================================
-- Phase 50 / Plan 50-18 — Backfill stuck invoices to 'extracted'
--
-- Migration A added 'extracted' to the invoice_status enum. This migration
-- moves invoices that completed AI extraction but never advanced past
-- 'processing' (because the edge fn previously wrote 'processing' on AI
-- success and no automated path promoted them) into the new 'extracted'
-- state, where the Phase 50 edit UI can reach them.
--
-- Predicate safety:
--   status='processing' AND extracted_data IS NOT NULL
-- distinguishes "AI completed" rows from "AI mid-flight" rows (which have
-- extracted_data IS NULL until the edge fn's final write at lines 949/974
-- of process-invoice/index.ts).
--
-- Idempotent: re-running this migration is a no-op once rows are at
-- 'extracted' (the WHERE clause excludes them).
-- =====================================================

UPDATE public.invoices
   SET status = 'extracted'
 WHERE status = 'processing'
   AND extracted_data IS NOT NULL;

-- Verification block: report how many rows moved, fail loudly only if
-- the column / enum value isn't in place (which would indicate Migration A
-- did not apply).
DO $$
DECLARE
  moved_count integer;
BEGIN
  GET DIAGNOSTICS moved_count = ROW_COUNT;
  RAISE NOTICE 'Phase 50-18 backfill: moved % invoice(s) from processing -> extracted', moved_count;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'invoice_status' AND e.enumlabel = 'extracted'
  ) THEN
    RAISE EXCEPTION 'Phase 50-18 migration sequencing error: extracted enum value missing — Migration A must run before Migration B';
  END IF;
END $$;
