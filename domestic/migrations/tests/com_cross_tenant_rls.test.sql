-- =============================================================================================
-- AT-COM-019 · the shared cross-tenant RLS regression suite for every table COM touches
-- =============================================================================================
-- The milestone names six surfaces by their generic role, not their table name. Each was resolved
-- by reading the migration that created it (ADR-011, ADR-012 record the naming decisions):
--
--   milestone's name                  actual table                    created by
--   customers extension               public.customer_tax_identities  dom070 (extension: platform's
--                                                                      customer_relationships is
--                                                                      lsp_account_id-keyed, not
--                                                                      account_id-keyed, ADR-012)
--   vendor_relationships extension    public.partner_vendors          dom015 (ADR-012 supersedes the
--                                                                      register's own working name)
--   rate_cards                        public.customer_rate_cards      dom015 (public.rate_cards is
--                                                                      the PLATFORM's own table)
--   rate_card_lines                   public.customer_rate_lines      dom015
--   vendor_rates                      public.vendor_rates             dom015
--   charge_codes                      public.charge_tax_attributes    dom011 (extension: platform's
--                                                                      charge_codes is global and
--                                                                      integer-keyed, BLK-05 forbids
--                                                                      touching it, ADR-011)
--
-- This is a SHARED suite, not a seventh copy of what com_rate_isolation.test.sql and
-- gst_customer_tax_identity.test.sql already assert per-table: it puts all six tables that COM
-- migrations 011/015/070 (and the 064/085 gates layered on top of them) touch into ONE fixture pass
-- and asserts every verb - SELECT, INSERT, UPDATE, DELETE - is isolated, on ALL SIX, so a later COM
-- migration that adds a seventh table or narrows a policy on one of these six has one file to extend
-- rather than six to remember. It is built on migrations/testlib/rls_harness.sql (AT-PLT-005) for
-- SELECT and INSERT, which that harness already carries; UPDATE and DELETE have no harness family
-- yet, so those two verbs are hand-rolled here, filtered on account_id alone (every table below
-- carries exactly one fixture row per tenant, so a plain WHERE account_id = <side> is unambiguous).
--
-- BOTH TENANTS ARE PERSONAL ACCOUNTS (account id = user id), which matters for the tables dom064 and
-- dom085 put a permission-gated restrictive policy on top of: charge_tax_attributes's admin gate
-- (reference_data.manage), partner_vendors' and vendor_rates' cost/admin gates
-- (vendors.manage/partners.manage), customer_rate_cards'/customer_rate_lines' visibility gate
-- (rate_cards.*), and customer_tax_identities' customers.manage write gate and read gate. Every one
-- of those is `public.trz_may_see(account_id, permissions[])`, which is TRUE for the account's own
-- owner regardless of permission grants (dom061) - so tenant A, acting on its own personal account,
-- clears every one of these gates without needing a role or a grant, and the isolation claim below is
-- about the tenant boundary, not about permissions (those are asserted by name elsewhere: dom064's
-- and dom085's own migrations, plt_roles_permissions.test.sql).
--
-- WHY THERE IS NO DELETE-POSITIVE FAMILY. dom085 gives customer_tax_identities (and
-- customer_relationships) a SECOND, unconditional restrictive policy: `as restrictive for delete
-- using (false)`, ANDed onto the tenant check, so DELETE is refused for every session, owner
-- included (cus_customer_master.test.sql asserts this by name). A "the owner can delete its own row"
-- control would spuriously fail on that one table and be a false claim on the other five (nothing
-- requires they stay hard-delete-refusing). The claim this suite makes instead - "tenant B's DELETE
-- of tenant A's row affects zero rows" - holds on all six regardless of that business rule, and is
-- still a real isolation claim: if the tenant-scoping predicate on any of these six were dropped, B's
-- WHERE account_id = <A> would start matching A's row and this assertion would go red naming which
-- table. (For customer_tax_identities specifically, dom085's unconditional false-policy is a second,
-- redundant gate on top of the tenant check - see the red-team note below for why the drop used to
-- prove this suite's sensitivity was made on a table that does NOT carry that second gate.)
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users, using
-- makerkit.authenticate_as (not tests.authenticate_as) via trz_rls.act_as.
--
-- ── MADE TO GO RED ON PURPOSE BEFORE BEING TRUSTED (rule 12) ────────────────────────────────────
-- `drop policy customer_rate_cards_select_policy on public.customer_rate_cards;` was run mid-suite
-- in a throwaway copy of this file. trz_rls.control() went red at POS-03 ("tenant A reads its own
-- rows in public.customer_rate_cards"), because the four-verb SELECT policy tenant A also depends on
-- was the one dropped - naming the exact relation and the exact family. The policy was restored and
-- the suite returned to 42/42 green. That confirms the harness's own claim (its header documents the
-- same drop against public.devices) and this suite's fixture pass earns the same result on a table it
-- alone seeds.
-- =============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/rls_harness.sql

select plan(42);

select trz_rls.two_tenants('com_shared');
set local role postgres;

-- ── fixtures for tenant A · one row per table, enough to seed every family below ────────────────
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (trz_rls.account('com_shared','a'), trz_rls.account('com_shared','a'), 'AT-COM-019 Shared Customer', 'ATC-019-SHARED');

insert into public.customer_tax_identities (account_id, customer_id, billing_address, billing_city, billing_pin, state_of_supply, gstin, pan)
select trz_rls.account('com_shared','a'), id, '1 Anna Salai, Chennai', 'Chennai', '600002', 'Tamil Nadu', '33AAACP1234P1ZL', 'AAACP1234P'
from public.customer_relationships where customer_code = 'ATC-019-SHARED' and lsp_account_id = trz_rls.account('com_shared','a');

insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values (trz_rls.account('com_shared','a'), 'ATCVEN', 'AT-COM-019 Vendor', 'airline');

insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
select trz_rls.account('com_shared','a'), id, 'ATC-CARD', 'AT-COM-019 Card', 'air_a2a'
from public.customer_relationships where customer_code = 'ATC-019-SHARED' and lsp_account_id = trz_rls.account('com_shared','a');

insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, minimum_charge_paise)
select trz_rls.account('com_shared','a'), id, 'FREIGHT', 'per_kg', 8500, 200000
from public.customer_rate_cards where card_code = 'ATC-CARD' and account_id = trz_rls.account('com_shared','a');

insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select trz_rls.account('com_shared','a'), id, 'AIR_FREIGHT', 'per_kg', 4600
from public.partner_vendors where vendor_code = 'ATCVEN' and account_id = trz_rls.account('com_shared','a');

insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct, is_disbursement)
values (trz_rls.account('com_shared','a'), 'FREIGHT', 'Air freight', '996531', 18, false);

-- ── ST · structural: RLS on, the four-verb template, the tenant column. Needs no tenant. ────────
select * from trz_rls.structural(array[
  'public.customer_tax_identities', 'public.partner_vendors', 'public.customer_rate_cards',
  'public.customer_rate_lines', 'public.vendor_rates', 'public.charge_tax_attributes']);

-- ── POS · tenant A reads its own rows on all six, and the row is recorded for cannot_write() ────
select trz_rls.act_as('com_shared','a');
select * from trz_rls.control('com_shared', array[
  'public.customer_tax_identities', 'public.partner_vendors', 'public.customer_rate_cards',
  'public.customer_rate_lines', 'public.vendor_rates', 'public.charge_tax_attributes']);

-- ── NEG / NEG-W · tenant B reads nothing and cannot forge tenant A's row back in ────────────────
select trz_rls.act_as('com_shared','b');
select * from trz_rls.reads_nothing('com_shared', array[
  'public.customer_tax_identities', 'public.partner_vendors', 'public.customer_rate_cards',
  'public.customer_rate_lines', 'public.vendor_rates', 'public.charge_tax_attributes']);
select * from trz_rls.cannot_write('com_shared', array[
  'public.customer_tax_identities', 'public.partner_vendors', 'public.customer_rate_cards',
  'public.customer_rate_lines', 'public.vendor_rates', 'public.charge_tax_attributes']);

-- ── UPD-POS · tenant A can update its own row on all six (no harness family for UPDATE yet) ──────
-- The data-modifying CTE must be the TOP LEVEL statement (Postgres refuses one nested inside a
-- scalar subquery), so each assertion is `WITH upd AS (UPDATE ... RETURNING 1) SELECT is(...)`
-- rather than `SELECT is((WITH upd AS (...) SELECT ...), ...)` — found by running it (rule 12
-- applies to a suite's own SQL, not only to the schema it tests).
select trz_rls.act_as('com_shared','a');

with upd as (
  update public.customer_tax_identities set billing_city = 'Coimbatore'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-01: tenant A updates its own customer_tax_identities row');
with upd as (
  update public.partner_vendors set vendor_name = 'AT-COM-019 Vendor Updated'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-02: tenant A updates its own partner_vendors row');
with upd as (
  update public.customer_rate_cards set card_name = 'AT-COM-019 Card Updated'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-03: tenant A updates its own customer_rate_cards row');
with upd as (
  update public.customer_rate_lines set rate_paise = 8600
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-04: tenant A updates its own customer_rate_lines row');
with upd as (
  update public.vendor_rates set rate_paise = 4700
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-05: tenant A updates its own vendor_rates row');
with upd as (
  update public.charge_tax_attributes set gst_rate_pct = 12
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 1, 'UPD-POS-06: tenant A updates its own charge_tax_attributes row');

-- ── UPD-NEG · tenant B's update of tenant A's row, filtered on A's own account_id, matches nothing ─
select trz_rls.act_as('com_shared','b');

with upd as (
  update public.customer_tax_identities set billing_city = 'Forged City'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-01: tenant B''s update of tenant A''s customer_tax_identities row affects zero rows');
with upd as (
  update public.partner_vendors set vendor_name = 'Forged Vendor'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-02: tenant B''s update of tenant A''s partner_vendors row affects zero rows');
with upd as (
  update public.customer_rate_cards set card_name = 'Forged Card'
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-03: tenant B''s update of tenant A''s customer_rate_cards row affects zero rows');
with upd as (
  update public.customer_rate_lines set rate_paise = 1
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-04: tenant B''s update of tenant A''s customer_rate_lines row affects zero rows');
with upd as (
  update public.vendor_rates set rate_paise = 1
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-05: tenant B''s update of tenant A''s vendor_rates row affects zero rows');
with upd as (
  update public.charge_tax_attributes set gst_rate_pct = 0
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from upd), 0, 'UPD-NEG-06: tenant B''s update of tenant A''s charge_tax_attributes row affects zero rows');

-- ── DEL-NEG · tenant B's delete of tenant A's row, filtered on A's own account_id, matches nothing ─
with del as (
  delete from public.customer_tax_identities
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-01: tenant B''s delete of tenant A''s customer_tax_identities row affects zero rows');
with del as (
  delete from public.partner_vendors
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-02: tenant B''s delete of tenant A''s partner_vendors row affects zero rows');
with del as (
  delete from public.customer_rate_cards
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-03: tenant B''s delete of tenant A''s customer_rate_cards row affects zero rows');
with del as (
  delete from public.customer_rate_lines
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-04: tenant B''s delete of tenant A''s customer_rate_lines row affects zero rows');
with del as (
  delete from public.vendor_rates
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-05: tenant B''s delete of tenant A''s vendor_rates row affects zero rows');
with del as (
  delete from public.charge_tax_attributes
  where account_id = trz_rls.account('com_shared','a') returning 1
) select is((select count(*)::int from del), 0, 'DEL-NEG-06: tenant B''s delete of tenant A''s charge_tax_attributes row affects zero rows');

select * from finish();
ROLLBACK;
