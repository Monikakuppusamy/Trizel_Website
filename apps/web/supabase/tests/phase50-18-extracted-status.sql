-- =====================================================
-- Phase 50 / Plan 50-18 PgTAP smoke test
--
-- Verifies:
--   1. The 'extracted' value exists on the public.invoice_status enum
--   2. All 8 Plan 50-18 workflow values are present (subset check)
--
-- NOTE: `ADD VALUE` without a BEFORE/AFTER clause appends 'extracted' to the
-- END of the enum (highest enumsortorder). This is intentional and consistent
-- across all environments — nothing in the app sorts by raw enum order. The
-- assertion below is a SUBSET check (not an exact-order results_eq) so it is
-- also tolerant of the pre-existing 'pending_rate_card' enum value, which is
-- present in deployed databases but absent from the committed schema files
-- (a pre-existing drift unrelated to Plan 50-18).
--
-- Run via:
--   pnpm --filter web supabase test db
-- =====================================================

BEGIN;

SELECT plan(2);

-- Assertion 1: 'extracted' is a valid enum value
SELECT ok(
  EXISTS (
    SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'invoice_status' AND e.enumlabel = 'extracted'
  ),
  'invoice_status enum should include extracted value'
);

-- Assertion 2: all 8 Plan 50-18 workflow values are present (subset check —
-- tolerant of pre-existing pending_rate_card drift and of enum ordering)
SELECT is(
  (
    SELECT count(*)::int
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'invoice_status'
       AND e.enumlabel = ANY (ARRAY[
         'received', 'processing', 'validated', 'discrepancy_found',
         'approved', 'disputed', 'paid', 'extracted'
       ])
  ),
  8,
  'invoice_status enum should contain all 8 Plan 50-18 workflow values'
);

SELECT * FROM finish();

ROLLBACK;
