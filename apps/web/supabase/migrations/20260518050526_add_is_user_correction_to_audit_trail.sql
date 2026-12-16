-- =====================================================
-- Phase 50 — Add is_user_correction column to invoice_audit_trail
--
-- Distinguishes user-originated corrections (inline edits via the
-- invoice detail page) from system-driven updates (validation,
-- approval, status changes). Used to render the "corrected" badge
-- per field on the invoice detail view (Phase 50, D-05/D-09).
--
-- Idempotent and additive — safe to re-run.
-- =====================================================

ALTER TABLE public.invoice_audit_trail
  ADD COLUMN IF NOT EXISTS is_user_correction boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN public.invoice_audit_trail.is_user_correction IS
  'Phase 50 D-05: true when the row originates from a user inline-edit correction (vs system-driven writes from validation, approval, status changes). Used to derive the "corrected" badge per field on the invoice detail view.';

-- Partial index supports the badge query (Phase 50 corrected-field derivation)
-- which only filters rows WHERE is_user_correction = true.
CREATE INDEX IF NOT EXISTS idx_invoice_audit_trail_user_correction
  ON public.invoice_audit_trail(invoice_id, is_user_correction)
  WHERE is_user_correction = true;

-- Verification block: RAISE NOTICE confirms column + index exist post-migration.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'invoice_audit_trail'
      AND column_name = 'is_user_correction'
  ) THEN
    RAISE EXCEPTION 'Phase 50 migration failed: is_user_correction column not created';
  END IF;
  RAISE NOTICE 'Phase 50 migration verified: is_user_correction column present on invoice_audit_trail';
END $$;
