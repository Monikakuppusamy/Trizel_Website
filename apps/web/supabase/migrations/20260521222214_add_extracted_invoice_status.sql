-- =====================================================
-- Phase 50 / Plan 50-18 — Add 'extracted' value to invoice_status enum
--
-- Splits the overloaded 'processing' state into:
--   'processing' — AI extraction in flight (read-only)
--   'extracted'  — AI extraction completed, awaiting validation (editable)
--
-- POSTGRES CONSTRAINT: ALTER TYPE ... ADD VALUE can run in a transaction
-- but the new value CANNOT be used in the SAME transaction. The backfill
-- UPDATE lives in a SEPARATE migration file (Migration B,
-- *_backfill_extracted_invoice_status.sql).
--
-- Idempotent: ADD VALUE IF NOT EXISTS is a no-op if the value already exists.
-- =====================================================

ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'extracted';

-- Cannot run a verification SELECT in the same tx that adds the value.
-- The PgTAP smoke test in apps/web/supabase/tests/phase50-18-extracted-status.sql
-- handles post-migration verification.
