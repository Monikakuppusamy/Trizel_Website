-- =====================================================
-- Phase 50 PgTAP smoke test: verify is_user_correction column
-- on public.invoice_audit_trail after db push (W-05).
--
-- Verifies that the migration in
--   20260515071414_add_is_user_correction_to_audit_trail.sql
-- produced the exact column shape required by Phase 50 D-05:
--   - column is boolean
--   - column defaults to false
--   - column is NOT NULL
--   - partial index idx_invoice_audit_trail_user_correction exists
--
-- Run via:
--   pnpm --filter web supabase test db
-- Or:
--   psql -d postgres -h localhost -p 54322 -U postgres \
--     -f apps/web/supabase/tests/phase50-audit-trail.sql
--
-- Requires the `pgtap` extension on the target database. If absent,
-- enable with: CREATE EXTENSION IF NOT EXISTS pgtap;
-- (The migration's own DO block provides a fallback runtime check.)
-- =====================================================

BEGIN;

SELECT plan(4);

-- Column type assertion
SELECT col_type_is('public', 'invoice_audit_trail', 'is_user_correction', 'boolean', 'is_user_correction column should be boolean');

-- Default value assertion
SELECT col_default_is('public', 'invoice_audit_trail', 'is_user_correction', 'false', 'is_user_correction column should default to false');

-- NOT NULL constraint assertion
SELECT col_not_null('public', 'invoice_audit_trail', 'is_user_correction', 'is_user_correction column should be NOT NULL');

-- Partial index existence assertion
SELECT has_index('public', 'invoice_audit_trail', 'idx_invoice_audit_trail_user_correction', 'Phase 50 partial index on (invoice_id, is_user_correction) should exist');

SELECT * FROM finish();

ROLLBACK;
