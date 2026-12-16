-- =============================================================================================
-- AT-PLT-005 · the harness's own guards · nerv/SESSIONS.md rule 12, made permanent
-- =============================================================================================
-- `plt_rls_harness.test.sql` proves the harness reproduces a real suite. This file proves the
-- harness's REFUSALS work, because a harness whose safety rails have never been seen to fire is
-- the same decoration rule 12 is about - one level up, in the thing everyone else will build on.
--
-- Three guards and one family are asserted here:
--   ST · `structural()` over the three policy shapes this codebase actually has, so a change to
--        the four-verb template is caught here rather than in whichever suite notices first
--   GD · the three refusals: no tenant column, no control, no specimen
--
-- `structural()` is not exercised by plt_rls_harness.test.sql, because that file has to reach
-- EXACTLY the original suite's plan(8). Without this file the whole family would be untested, and
-- it was in fact broken when first written: `format('%s', true)` renders `t`, not `true`, so every
-- assertion failed - including the green ones. Found by red-teaming, fixed, and pinned here.
-- =============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/rls_harness.sql

select plan(6);

-- ── the three policy shapes in this schema ───────────────────────────────────────────────────
select * from trz_rls.structural(array['public.tenant_config'], 4, 'ST');              -- four-verb template
select * from trz_rls.structural(array['public.invoice_receipts'], 2, 'ST-AP');        -- append-only (dom018). spend_drawdown_ledger was the example until
                                                                                         -- dom144 (TRZ-197) left it a SELECT policy only: no seat inserts, the definer functions do
select * from trz_rls.structural(array['public.portal_documents'], 1, 'ST-RM');        -- read model (ADR-013 §4)

-- ── the guards ───────────────────────────────────────────────────────────────────────────────

-- A relation with no tenant column must be refused with a sentence, not fail inside dynamic SQL.
-- pricing_tiers is the real example: ADR-013 §5.1 records that it is deliberately world-readable
-- and carries no account_id at all.
select throws_ok(
  $q$ select trz_rls.tenant_column('public.pricing_tiers') $q$,
  'P0001', null,
  'GD-01: a relation carrying no tenant column is refused by name');

select trz_rls.two_tenants('gd');

-- "tenant B sees nothing" must be unreachable until "tenant A sees something" has been proven.
select throws_ok(
  $q$ select * from trz_rls.reads_nothing('gd', array['public.tenant_config']) $q$,
  'P0001', null,
  'GD-02: reads_nothing refuses a relation control() has not seen a row in');

-- ...and so must the forged write, which has nothing to forge.
select throws_ok(
  $q$ select * from trz_rls.cannot_write('gd', array['public.tenant_config']) $q$,
  'P0001', null,
  'GD-03: cannot_write refuses without a specimen row from control()');

select * from finish();
ROLLBACK;
