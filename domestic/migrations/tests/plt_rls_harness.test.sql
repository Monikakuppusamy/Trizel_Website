-- =============================================================================================
-- AT-PLT-005 · spend_auth_isolation.test.sql, reimplemented on the reusable harness
-- =============================================================================================
-- THIS FILE EXISTS TO BE COMPARED, not to add coverage. It is
-- `migrations/tests/spend_auth_isolation.test.sql` rewritten against
-- `migrations/testlib/rls_harness.sql`, so the harness can be judged on the only question that
-- matters: does the same claim, made through the harness, cost less to write and come out the same?
--
--   the original      69 lines · plan(8) · 8 ok · 0 not ok
--   this file         the same 8 assertions, in 3 harness calls
--
-- The two files are kept SIDE BY SIDE deliberately. The brief for this task was to prove the
-- harness on one suite and leave the other sixteen alone, so nothing is deleted yet: whoever adopts
-- the harness deletes `spend_auth_isolation.test.sql` in the same commit that converts it, and
-- until then both run and both must stay green.
--
-- ── WHAT THE HARNESS ASSERTS THAT THE ORIGINAL DID NOT ────────────────────────────────────────
-- The three claims are the same claims, but two are made more strongly and one is made honestly:
--
--   original                                    harness
--   POS  count(... where po_number=...) = 1     control()  · >= 1 row of tenant A, AND records
--                                                            the row, so the forged write below
--                                                            is A's real row rather than an invented
--                                                            one
--   NEG  count(*) = 0                           reads_nothing() · zero rows of ANY account but B's,
--                                                            which is still 0 here and stays a real
--                                                            claim in a suite where B owns rows
--   NEG  a hand-written forged INSERT with      cannot_write() · tenant A's row copied back
--        made-up values                                        VERBATIM, primary key included
--
-- The exact-count assertions the original made (`= 1`) are a claim about the FIXTURE, not about
-- isolation, so they are not what the harness reproduces. A suite that needs an exact count still
-- writes that line itself; it is one line, and it is about that suite's data.
-- =============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/rls_harness.sql

select plan(8);

select trz_rls.two_tenants('sa_h');

-- FIXTURES run as postgres (service-side setup, mirroring how the platform's server actions
-- write); ASSERTIONS run as the authenticated users. Same as the original.
set local role postgres;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (trz_rls.account('sa_h','a'), trz_rls.account('sa_h','a'), 'Harness Cust', 'HRN-1');

insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date)
select trz_rls.account('sa_h','a'), id, 'PO-HARNESS-1', 50000, current_date, current_date + 30
from public.customer_relationships where customer_code = 'HRN-1';

insert into public.devices (account_id, device_id, user_id, platform, app_version)
values (trz_rls.account('sa_h','a'), 'harness-dev-1', trz_rls.account('sa_h','a'), 'ios', '0.1.0');

insert into public.processed_operations (operation_id, account_id, device_id, command_type, result)
values (extensions.uuid_generate_v4(), trz_rls.account('sa_h','a'), 'harness-dev-1', 'ConfirmPickup', '{"r":"ok"}');

-- ── tenant A · the control. Three assertions, and the specimens the forged writes will use. ──
select trz_rls.act_as('sa_h','a');
select * from trz_rls.control('sa_h',
  array['public.spend_authorisations', 'public.devices', 'public.processed_operations'], 'POS');

-- ── tenant B · reads nothing, writes nothing. Three assertions, then two. ────────────────────
select trz_rls.act_as('sa_h','b');
select * from trz_rls.reads_nothing('sa_h',
  array['public.spend_authorisations', 'public.devices', 'public.processed_operations'], 'NEG');
select * from trz_rls.cannot_write('sa_h',
  array['public.spend_authorisations', 'public.devices'], 'NEG-W');

select * from finish();
ROLLBACK;
