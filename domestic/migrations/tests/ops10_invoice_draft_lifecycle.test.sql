-- ============================================================================
-- dom017 `customer_invoices_lifecycle_guard` · the DRAFT half · AT-FIN-017, pgTAP
-- ============================================================================
-- The guard has three branches. Before this file, one of them was tested.
--
--   1. issued -> cancelled            REFUSED (FN006)   proven by fin2_ar_and_credit_notes LC-01
--   2. cancelled -> anything else     REFUSED (FN006)   NOTHING tested it
--   3. draft -> cancelled             PERMITTED         NOTHING tested it
--
-- Branch 3 is the one `invoiceService.cancelDraft()` depends on, and until wave 10 that function
-- had no route, no screen and no test, so the transition it exists to perform had never been
-- executed anywhere in the build. A permitted transition nobody exercises is not "obviously fine":
-- it is a branch of a trigger that could have been written `if new.status = 'cancelled' then raise`
-- and every suite in the repository would still have passed. Branch 2 is the one that makes
-- "discarding a draft cannot be undone" true rather than a sentence on a screen.
--
-- WHAT IS DELIBERATELY NOT HERE. The route (`POST /fin/invoices/:id/cancel`), the permission
-- assertion and the customer-principal refusal are proven in
-- packages/domain/tests/ops10InvoiceCancel.integration.test.ts, over HTTP, because those are claims
-- about the API and not about the database. This file only claims what Postgres itself enforces -
-- which is the point of the split: the screen may stop offering Cancel tomorrow and branch 1 must
-- still refuse.
--
-- FIXTURES run as postgres (service-side setup); the RLS assertions run as the authenticated user
-- through makerkit.authenticate_as - NOT tests.authenticate_as, which leaves auth.uid() null and
-- makes a policy assertion pass for the wrong reason (nerv/SESSIONS.md, wave 8).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(14);

select tests.create_supabase_user('ops10_lsp', 'ops10_lsp@test.com');
select tests.create_supabase_user('ops10_other', 'ops10_other@test.com');
set local role postgres;

select public.create_team_account('Ops10 Lsp'::text,   tests.get_supabase_uid('ops10_lsp'));
select public.create_team_account('Ops10 Other'::text, tests.get_supabase_uid('ops10_other'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('ops10_lsp'),   makerkit.get_account_id_by_slug('ops10-lsp'),   'owner'),
       (tests.get_supabase_uid('ops10_other'), makerkit.get_account_id_by_slug('ops10-other'), 'owner')
on conflict do nothing;

-- one customer, three invoices on it: a draft to discard, a draft to leave alone, an issued one
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code, customer_status)
values (makerkit.get_account_id_by_slug('ops10-lsp'), makerkit.get_account_id_by_slug('ops10-other'),
        'Ops10 Customer', 'OPS10-C1', 'active');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('ops10-lsp'), 'OPS10/MAA/26/900001', cr.id, 'Ops10 Shipper', 'Ops10 Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
from public.customer_relationships cr where cr.customer_code = 'OPS10-C1';

-- two drafts, told apart by their taxable value rather than by row order. THE FIRST VERSION OF
-- THIS FILE PICKED ITS TARGET WITH `select customer_invoice_id from public.invoice_lr_links limit 1`
-- and passed DR-01 while updating NOTHING: on the clean-room database that table already holds the
-- demo seed's links, so the "draft" it discarded was another fixture's ISSUED invoice and the
-- lives_ok was true of a zero-row update. Every query below is scoped to this suite's own account
-- and its own amounts (nerv/SESSIONS.md rule 11: a suite owns the fixtures it mutates).
--
-- A draft carries no number, no date and no issued_at, which is not an omission here but the shape
-- `customer_invoices_issued_shape` enforces: a number is taken at issue, never before.
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state,
  place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('ops10-lsp'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka',
       'Karnataka', 'igst', v.amount, 18000, 18000, v.amount + 18000
from public.customer_relationships cr, (values (100000), (200000)) as v(amount)
where cr.customer_code = 'OPS10-C1';

-- and one ISSUED, with the number, date and issued_at the same constraint requires of it. Its
-- taxable value is a THIRD distinct amount: sharing 100000 with the first draft made the DR-02
-- subquery return two rows and abort the file, which is the cheap version of the same defect the
-- fixture note above describes - a lookup key that is not a key.
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state,
  place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise,
  invoice_number, invoice_date, issued_at)
select makerkit.get_account_id_by_slug('ops10-lsp'), 'individual', 'issued', cr.id, 'Tamil Nadu', 'Karnataka',
       'Karnataka', 'igst', 300000, 18000, 18000, 318000,
       'OPS10/INV/26-27/00001', current_date, now()
from public.customer_relationships cr where cr.customer_code = 'OPS10-C1';

-- the LR link the discard has to release: this is what makes a stuck draft expensive rather than
-- untidy. While it stands, the LR is spoken for and the next consolidated run skips it.
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id
from public.customer_invoices ci, public.house_records hr
where ci.account_id = makerkit.get_account_id_by_slug('ops10-lsp')
  and ci.status = 'draft' and ci.taxable_paise = 100000
  and hr.lr_number = 'OPS10/MAA/26/900001';

-- ── ST · the guard is where it is claimed to be ─────────────────────────────
select is((select count(*)::int from pg_trigger
           where tgrelid = 'public.customer_invoices'::regclass
             and tgname = 'customer_invoices_lifecycle_guard' and not tgisinternal), 1,
  'ST-01: the lifecycle guard is a trigger on customer_invoices, so every path is subject to it - a service, a route, psql, a future admin screen');

select is((select count(*)::int from information_schema.columns
           where table_schema='public' and table_name='customer_invoices'
             and column_name in ('cancelled_at','cancel_reason')), 2,
  'ST-02: cancelled_at and cancel_reason exist, so a discard is a recorded act and not a status flipped in place');

-- ── DR · a DRAFT may be discarded (branch 3, never exercised before) ────────
select lives_ok(
  $$ update public.customer_invoices
        set status = 'cancelled', cancelled_at = now(), cancel_reason = 'generated for the wrong period'
      where status = 'draft' and taxable_paise = 100000
        and account_id = makerkit.get_account_id_by_slug('ops10-lsp') $$,
  'DR-01: a DRAFT may be cancelled. The guard permits it, which is what invoiceService.cancelDraft() has always depended on and nothing had ever run');

select is((select status::text from public.customer_invoices
           where account_id = makerkit.get_account_id_by_slug('ops10-lsp') and taxable_paise = 100000), 'cancelled',
  'DR-02: and it is actually cancelled afterwards - the transition happened, it was not merely not-refused. DR-01 alone would also pass on an update that matched no row');

select is((select cancel_reason from public.customer_invoices
           where account_id = makerkit.get_account_id_by_slug('ops10-lsp') and taxable_paise = 100000),
          'generated for the wrong period',
  'DR-03: and the reason survives on the row, in the operator''s own words. It is the only record of why the draft stopped existing');

-- the service deletes the links; the database does not cascade, and that is the point of asserting
-- it here rather than assuming it: a discard that left the link would leave the LR permanently spoken for
select is((select count(*)::int from public.invoice_lr_links l
             join public.customer_invoices ci on ci.id = l.customer_invoice_id
            where ci.status = 'cancelled'
              and ci.account_id = makerkit.get_account_id_by_slug('ops10-lsp')), 1,
  'DR-04: the DATABASE does not release the link on its own - deleting it is the service''s act (invoiceService.cancelDraft), and this is the row that proves the trigger is not silently doing it');

delete from public.invoice_lr_links
 where customer_invoice_id in (select id from public.customer_invoices
                                where status = 'cancelled'
                                  and account_id = makerkit.get_account_id_by_slug('ops10-lsp'));
select is((select count(*)::int from public.invoice_lr_links
            where account_id = makerkit.get_account_id_by_slug('ops10-lsp')), 0,
  'DR-05: once released, the LR is unspoken-for and the next consolidated run can bill it again');

-- ── LC · a cancelled invoice does not come back (branch 2, never tested) ────
select throws_ok(
  $$ update public.customer_invoices set status = 'draft'
      where status = 'cancelled' and account_id = makerkit.get_account_id_by_slug('ops10-lsp') $$,
  'FN006', null,
  'LC-01: FN006 · cancelled -> draft is refused. "Discarding a draft cannot be undone" is enforced in the database, not only written on the screen');

select throws_ok(
  $$ update public.customer_invoices set status = 'issued'
      where status = 'cancelled' and account_id = makerkit.get_account_id_by_slug('ops10-lsp') $$,
  'FN006', null,
  'LC-02: FN006 · and cancelled -> issued too, so a discarded draft cannot be resurrected into a numbered document');

select throws_ok(
  $$ update public.customer_invoices set status = 'cancelled'
      where status = 'issued' and account_id = makerkit.get_account_id_by_slug('ops10-lsp') $$,
  'FN006', null,
  'LC-03: FN006 · issued -> cancelled is still refused. Asserted again from this file because the two acts share one word on the screen and a future edit that widened branch 3 would be caught here, next to the draft case it would have widened');

select lives_ok(
  $$ update public.customer_invoices
        set status = 'issued', invoice_number = 'OPS10/INV/26-27/00002', invoice_date = current_date, issued_at = now()
      where status = 'draft' and taxable_paise = 200000
        and account_id = makerkit.get_account_id_by_slug('ops10-lsp') $$,
  'LC-04: the OTHER draft still issues normally. The guard refuses transitions, it does not freeze the table');

-- ── IS · none of it is reachable from the other tenant ──────────────────────
select makerkit.authenticate_as('ops10_other');
select is((select count(*)::int from public.customer_invoices
            where account_id = makerkit.get_account_id_by_slug('ops10-lsp')), 0,
  'IS-01: the other tenant reads none of these invoices, cancelled or otherwise - a discard does not open a door');

select is((select count(*)::int from public.customer_invoices), 0,
  'IS-02: and it reads no invoice at all, so IS-01 is not passing because the filter matched nothing everywhere');

select makerkit.authenticate_as('ops10_lsp');
select ok((select count(*) from public.customer_invoices
            where account_id = makerkit.get_account_id_by_slug('ops10-lsp')) = 3,
  'IS-03: the owning tenant reads all three, which is what makes IS-01 a statement about isolation rather than about an empty table');

select * from finish();
ROLLBACK;
