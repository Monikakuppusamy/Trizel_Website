-- ============================================================================
-- Migrations 017-019 · FIN-10 provision and AR tracking · FIN-1B credit notes · P4, pgTAP
-- ============================================================================
-- provision_entries, invoice_receipts, credit_notes, credit_note_lines,
-- credit_note_number_counters, portal_invoices, portal_credit_notes,
-- portal_spend_authorisations: reachable within one account, unreachable across accounts
-- under the authenticated role; the receipts ledger is append-only; every FN guard throws;
-- the derived status is a total function; a full credit note withdraws the stored copy and
-- releases the LR without losing the invoice's record of what it billed.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
--
-- Two tenants, because every claim about isolation needs a real other tenant to be denied, and
-- because the credit note's cap arithmetic has to be proven wrong-able, not merely exercised: each
-- FN code below is asserted by making the database refuse something a caller would plausibly try.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(137);

select tests.create_supabase_user('fin2_a', 'fin2_a@test.com');
select tests.create_supabase_user('fin2_b', 'fin2_b@test.com');
set local role postgres;

-- TEAM accounts on both sides, not personal ones, and the reason is a real onboarding constraint
-- rather than a test detail (ADR-013 §2.2 found it first): the platform's own
-- customer_relationships_select_policy resolves through has_role_on_account(), which is FALSE for a
-- personal account because personal accounts carry no membership row. A personal-account tenant can
-- read its own invoices and CANNOT read the customer_relationships row those invoices point at, so
-- public.ar_provision_register — which joins the customer to put a name on the tracker — would come
-- back empty for it. Written down here because the first version of this suite used personal
-- accounts and that is exactly what happened.
select tests.create_supabase_user('fin2_cust', 'fin2_cust@test.com');
select public.create_team_account('Fin2 Lsp A'::text,  tests.get_supabase_uid('fin2_a'));
select public.create_team_account('Fin2 Lsp B'::text,  tests.get_supabase_uid('fin2_b'));
select public.create_team_account('Fin2 Cust A'::text, tests.get_supabase_uid('fin2_cust'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('fin2_a'),    makerkit.get_account_id_by_slug('fin2-lsp-a'),  'owner'),
       (tests.get_supabase_uid('fin2_b'),    makerkit.get_account_id_by_slug('fin2-lsp-b'),  'owner'),
       (tests.get_supabase_uid('fin2_cust'), makerkit.get_account_id_by_slug('fin2-cust-a'), 'owner')
on conflict do nothing;

-- ── ST · structural ─────────────────────────────────────────────────────────
-- These count the PERMISSIVE template only. dom113 adds one RESTRICTIVE money gate to each of provision_entries,
-- credit_notes, credit_note_lines and invoice_receipts (the same thing dom064 did to the cost tables, and the
-- reason the sibling suites filter the same way), and a restrictive policy ANDs onto the template rather than
-- joining it. The numbers asserted are unchanged.
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='provision_entries' and permissive='PERMISSIVE'), 4,
  'ST-01: provision_entries carries the four-verb policy template');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='credit_notes' and permissive='PERMISSIVE'), 4,
  'ST-02: credit_notes carries the four-verb policy template');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='credit_note_lines' and permissive='PERMISSIVE'), 4,
  'ST-03: credit_note_lines carries the four-verb policy template');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='credit_note_number_counters' and permissive='PERMISSIVE'), 4,
  'ST-04: credit_note_number_counters carries the four-verb policy template (the permissive ones: dom126 adds restrictive write gates on top, which num_write_gates.test.sql counts)');
select is((select count(*)::int from pg_policies where schemaname='public' and tablename='invoice_receipts' and permissive='PERMISSIVE'), 2,
  'ST-05: invoice_receipts has exactly SELECT+INSERT policies — append-only by ABSENCE of UPDATE/DELETE, the 008/014 construction, not "using (false)"');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema='public' and table_name='invoice_receipts' and grantee='authenticated'
             and privilege_type in ('UPDATE','DELETE','TRUNCATE')), 0,
  'ST-06: and `authenticated` holds no UPDATE or DELETE grant on it either — RLS filters rows on top of grants, so the grant is the first gate');
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='public' and c.relname in
             ('provision_entries','invoice_receipts','credit_notes','credit_note_lines','credit_note_number_counters',
              'portal_invoices','portal_credit_notes','portal_spend_authorisations')),
  'ST-07: RLS is enabled on all eight new tables');
-- the three P4 tables follow ADR-013 §4, not the four-verb template: a read model has no writer
select is((select count(*)::int from pg_policies where schemaname='public'
             and tablename in ('portal_invoices','portal_credit_notes','portal_spend_authorisations') and cmd <> 'SELECT'), 0,
  'ST-08: no P4 projection table has a write policy at all (ADR-013 §4: absence, not refusal)');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema='public' and table_name in ('portal_invoices','portal_credit_notes','portal_spend_authorisations')
             and grantee='authenticated' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')), 0,
  'ST-09: and `authenticated` holds no write privilege on any of them');
select ok((select count(*) = 0 from pg_constraint fk
            join pg_class src on src.oid = fk.conrelid
            join pg_class tgt on tgt.oid = fk.confrelid
           where fk.contype='f' and src.relname in ('portal_invoices','portal_credit_notes','portal_spend_authorisations')
             and tgt.relname <> 'accounts'),
  'ST-10: the P4 tables declare no foreign key into anything but public.accounts — a declared relationship is an embeddable query path (ADR-007)');
select ok((select count(*) = 0 from pg_attribute a
            join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
           where n.nspname='public' and c.relname in ('portal_invoices','portal_credit_notes','portal_spend_authorisations')
             and a.attnum > 0 and not a.attisdropped
             and a.attname ~ '(cost|vendor|supplier|buy_|margin|gross_profit|purchase|payable)'),
  'ST-11: and not one of their columns is a buy-side column. Price became visible; cost did not.');
select ok((select c.reloptions::text like '%security_invoker=true%' from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relname='ar_provision_register'),
  'ST-12: ar_provision_register is security_invoker — without it the view would run as its owner and hand every tenant''s AR to any signed-in session');

-- ── FX · fixtures for tenant A ──────────────────────────────────────────────
select is(public.seed_default_finance_config(makerkit.get_account_id_by_slug('fin2-lsp-a')), 11,
  'FX-01: seed_default_finance_config now writes 11 keys — the 9 it had plus credit_note.number_format and ar.credit_days');
select ok(public.seed_default_charge_tax_attributes(makerkit.get_account_id_by_slug('fin2-lsp-a')) > 0, 'FX-02: and the charge-code attributes');

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('fin2-lsp-a'), makerkit.get_account_id_by_slug('fin2-cust-a'), 'Fin2 PgTap Cust', 'PGT-FIN2');

insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
select makerkit.get_account_id_by_slug('fin2-lsp-a'), id, 'PGT-PO-FIN2', 10000.00, current_date - 30, current_date + 300, 80
from public.customer_relationships where customer_code='PGT-FIN2';

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status, origin_state, destination_state, chargeable_weight, pod_received_at)
select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'BLIS/MAA/26/920001', id, 'Fin2 Consignor', 'Fin2 Consignee', 'pod_received', 'Tamil Nadu', 'Karnataka', 100, now() - interval '2 days'
from public.customer_relationships where customer_code='PGT-FIN2';

-- one ISSUED invoice: 100000 taxable + 5000 disbursement + 18000 IGST = 123000 paise. ISSUED LAST
-- (TRZ-179, dom121): an issued invoice is sealed, so the header goes in as a draft carrying its number
-- and date, takes its two lines and its link, and is issued by the one update the service uses.
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise,
  spend_authorisation_id, po_reference, issued_at)
select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'individual', 'draft', 'PGT/INV/26-27/00001', '2026-27', current_date - 20, cr.id,
  'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000, 5000, 18000, 18000, 123000,
  sa.id, 'PGT-PO-FIN2', now() - interval '20 days'
from public.customer_relationships cr, public.spend_authorisations sa
where cr.customer_code='PGT-FIN2' and sa.po_number='PGT-PO-FIN2';

insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', 100000, 100000, false, 18, 18000, 118000
from public.customer_invoices ci, public.house_records hr where ci.invoice_number='PGT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/920001';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 2, 'MATHADI', 'Mathadi levy', null, 1, 'SHIPMENT', 5000, 5000, true, 0, 0, 5000
from public.customer_invoices ci, public.house_records hr where ci.invoice_number='PGT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/920001';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
where ci.invoice_number='PGT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/920001';
-- (the invoice is issued after its draw, below: since dom186 an invoice draws as it is issued)

-- a stored tax-invoice document, so "a full reversal withdraws the copy" has a copy to withdraw
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
                                 origin, generated_at, document_number, render_version, source_invoice_id)
select ci.account_id, hr.id, 'tax_invoice', extensions.uuid_generate_v4(), 'text/html; charset=utf-8', 4, '\x3c68313e'::bytea,
       'generated', now(), ci.invoice_number, 'trizel.document.render/1', ci.id
from public.customer_invoices ci, public.house_records hr
where ci.invoice_number='PGT/INV/26-27/00001' and hr.lr_number='BLIS/MAA/26/920001';

-- and the drawdown that a credit note will later reverse
select ok((public.draw_down_spend_authorisation(
             makerkit.get_account_id_by_slug('fin2-lsp-a'),
             (select id from public.spend_authorisations where po_number='PGT-PO-FIN2'),
             (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001'),
             123000, null, 'system'))->>'balance_after_paise' = '877000',
  'FX-03: the invoice drew 123000 paise, leaving 877000 of a 1,000,000-paise authorisation');
update public.customer_invoices set status = 'issued' where invoice_number='PGT/INV/26-27/00001';

-- ── PE · the tracker row appears by itself ──────────────────────────────────
select is((select count(*)::int from public.provision_entries pe
            join public.customer_invoices ci on ci.id = pe.customer_invoice_id
           where ci.invoice_number='PGT/INV/26-27/00001'), 1,
  'PE-01: issuing the invoice created its tracker row — nothing in this file wrote one, migration 018''s trigger did');
select is((select submission_state from public.provision_entries pe
            join public.customer_invoices ci on ci.id = pe.customer_invoice_id
           where ci.invoice_number='PGT/INV/26-27/00001'), 'pending',
  'PE-02: and it opens PENDING, because issuing an invoice is not submitting it');
select is((select due_date from public.provision_entries pe
            join public.customer_invoices ci on ci.id = pe.customer_invoice_id
           where ci.invoice_number='PGT/INV/26-27/00001'), current_date - 20 + 30,
  'PE-03: due_date is invoice_date + the configured ar.credit_days, not a constant in the trigger');
select throws_ok(
  $$ update public.provision_entries set submission_state = 'submitted', submission_date = null $$,
  '23514', null,
  'PE-04: a recorded act needs its date — submission_state=submitted with no submission_date is refused by the check, not stored as a half-state');

-- ── SS · the derived status is a total function over five numbers ───────────
select is(public.provision_submission_status('draft',     'pending',   123000, 0, 0),      'PENDING',   'SS-01: a draft is PENDING');
select is(public.provision_submission_status('cancelled', 'submitted', 123000, 0, 0),      'CANCELLED', 'SS-02: a cancelled invoice is CANCELLED whatever was recorded on it');
select is(public.provision_submission_status('issued',    'pending',   123000, 0, 0),      'PENDING',   'SS-03: issued and not yet submitted is PENDING — the state the old derivation could not express');
select is(public.provision_submission_status('issued',    'submitted', 123000, 0, 0),      'SUBMITTED', 'SS-04: SUBMITTED');
select is(public.provision_submission_status('issued',    'couriered', 123000, 0, 0),      'COURIERED', 'SS-05: COURIERED — unreachable before FIN-10 existed');
select is(public.provision_submission_status('issued',    'couriered', 123000, 0, 123000), 'PAID',      'SS-06: PAID overrides COURIERED once the balance is covered — unreachable before FIN-10 existed');
select is(public.provision_submission_status('issued',    'submitted', 123000, 0, 60000),  'SUBMITTED', 'SS-07: a PART payment does NOT make it paid');
select is(public.provision_submission_status('issued',    'submitted', 123000, 123000, 0), 'CREDITED',  'SS-08: fully credited is CREDITED, not PAID: nobody paid it');
select is(public.provision_submission_status('issued',    'submitted', 123000, 23000, 100000), 'PAID',  'SS-09: a credit plus a receipt that together cover it is PAID');
select is(public.ar_ageing_bucket(0),  '0-30',      'SS-10: bucket 0-30');
select is(public.ar_ageing_bucket(31), '31-60',     'SS-11: bucket 31-60');
select is(public.ar_ageing_bucket(91), '90+',       'SS-12: bucket 90+');
select is(public.ar_ageing_bucket(null), 'not-issued', 'SS-13: null days is not-issued');
select is(public.rpt_ageing_bucket(45), public.ar_ageing_bucket(45),
  'SS-14: the report''s bucket function and the tracker''s are the SAME function — 041 delegates to 018, so they cannot drift into two sets of brackets');

-- ── RC · receipts: partial payment, and every refusal ───────────────────────
select makerkit.authenticate_as('fin2_a');
select lives_ok(
  $$ insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
     select ci.account_id, ci.id, current_date - 3, 50000, 'neft', 'UTR/PGT/1'
       from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001' $$,
  'RC-01: a PART payment of 50000 against a 123000 invoice is accepted');
select is(public.invoice_paid_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 50000::bigint,
  'RC-02: paid is the sum of the receipts, not a stored column');
select is(public.invoice_outstanding_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 73000::bigint,
  'RC-03: and outstanding is the remainder — 123000 less 50000, computed and never stored twice');
select is(public.invoice_payment_date((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), null,
  'RC-04: payment_date stays NULL while a balance stands, which is what makes it safe to print on a statement');
select throws_ok(
  $$ insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method)
     select ci.account_id, ci.id, current_date, 100000, 'neft'
       from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001' $$,
  'FN011', null,
  'RC-05: FN011 · 73000 paise is owed, so 100000 cannot be received. The arithmetic cannot be talked around by a caller');
select throws_ok(
  $$ insert into public.invoice_receipts (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method)
     select ci.account_id, ci.id, 'reversal', current_date, 60000, 'cheque'
       from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001' $$,
  'FN012', null,
  'RC-06: FN012 · only 50000 has been received, so 60000 cannot be reversed');
select throws_ok(
  $$ insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method)
     select ci.account_id, ci.id, ci.invoice_date - 1, 100, 'cash'
       from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001' $$,
  'FN010', null,
  'RC-07: FN010 · money cannot arrive the day before the invoice was raised');
select throws_ok(
  $$ update public.invoice_receipts set amount_paise = 1 $$,
  '42501', null,
  'RC-08: a receipt cannot be EDITED — no update grant, no update policy. A bounced cheque is a reversal row, for the same reason a credit note is not an edited invoice');

-- ── LC · the invoice lifecycle, refused in the database ─────────────────────
select throws_ok(
  $$ update public.customer_invoices set status = 'cancelled' where invoice_number = 'PGT/INV/26-27/00001' $$,
  'FN006', null,
  'LC-01: FN006 · an ISSUED invoice cannot be cancelled, whatever path tries it. The instrument is a credit note (CGST s.34), and the refusal says so');

-- ── CN · the credit note ────────────────────────────────────────────────────
set local role postgres;
-- a PARTIAL credit note first: 40000 of the 100000 freight line
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Freight re-rated',
       ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type,
       40000, 0, 7200, 7200, 47200
from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no,
  charge_code, description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code,
       1, 'SHIPMENT', 40000, false, 18, 7200, 47200
from public.credit_notes cn, public.customer_invoice_lines cil
where cn.scope='partial' and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1;

select throws_ok(
  $$ update public.credit_notes set gst_type = 'cgst_sgst' where scope = 'partial' $$,
  'FN007', null,
  'CN-01: FN007 · the credit note''s GST must MIRROR the invoice''s. Re-deciding it here would reverse a different tax than was charged');
select throws_ok(
  $$ update public.credit_notes set place_of_supply = 'Kerala' where scope = 'partial' $$,
  'FN007', null,
  'CN-02: FN007 · and so must the place of supply');
select throws_ok(
  $$ update public.credit_notes set grand_total_paise = 200000, taxable_paise = 169492, igst_paise = 30508, total_tax_paise = 30508, status = 'issued'
      where scope = 'partial' $$,
  'FN008', null,
  'CN-03: FN008 · a credit note larger than the invoice it credits is refused at issue');

select lives_ok(
  $$ update public.credit_notes set status='issued', credit_note_number='PGT/CRN/26-27/00001', financial_year='2026-27',
            credit_note_date=current_date, issued_at=now() where scope='partial' $$,
  'CN-04: the partial credit note issues');
select is(public.invoice_credited_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 47200::bigint,
  'CN-05: 47200 paise is credited against the invoice');
select is(public.invoice_outstanding_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 25800::bigint,
  'CN-06: and outstanding falls to 123000 - 47200 credited - 50000 received = 25800');

-- the reversal, capped
select is((public.reverse_spend_drawdown(
             makerkit.get_account_id_by_slug('fin2-lsp-a'),
             (select id from public.spend_authorisations where po_number='PGT-PO-FIN2'),
             (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001'),
             (select id from public.credit_notes where scope='partial'),
             47200, null, 'system'))->>'balance_after_paise', '924200',
  'CN-07: the reversal gave 47200 paise back to the PO through the append-only ledger — 877000 + 47200');
select is((select direction from public.spend_drawdown_ledger where credit_note_id is not null limit 1), 'reverse',
  'CN-08: and it is a `reverse` ROW, not an edit of the draw. 014 created that direction and left it unused; this is its first user');
select throws_ok(
  format($$ select public.reverse_spend_drawdown(%L::uuid, %L::uuid, %L::uuid, %L::uuid, 500000, null, 'system') $$,
         makerkit.get_account_id_by_slug('fin2-lsp-a'),
         (select id from public.spend_authorisations where po_number='PGT-PO-FIN2'),
         (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001'),
         (select id from public.credit_notes where scope='partial')),
  'FN005', null,
  'CN-09: FN005 · the invoice drew 123000 and 47200 has come back, so 500000 cannot be reversed. A reversal can never restore more than was taken');

-- the credit note series is its OWN counter
select is(public.next_credit_note_seq(makerkit.get_account_id_by_slug('fin2-lsp-a'), '2026-27'), 1,
  'CN-10: the credit note sequence starts at 1 and is per account + financial year');
select is(public.next_credit_note_seq(makerkit.get_account_id_by_slug('fin2-lsp-a'), '2026-27'), 2, 'CN-11: and increments');
select is((select last_seq from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('fin2-lsp-a') and financial_year='2026-27'), null,
  'CN-12: while the INVOICE counter is untouched — sharing one would put gaps in the invoice series, which the consecutive-serial rule forbids');

-- ── WD · the document a full reversal withdraws ─────────────────────────────
select is((select count(*)::int from public.lr_documents where kind='tax_invoice' and withdrawn_at is null
            and source_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 1,
  'WD-01: before the reversal the stored tax invoice stands');
select is(public.withdraw_invoice_documents(
            makerkit.get_account_id_by_slug('fin2-lsp-a'),
            (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001'),
            'Reversed in full for the test'), 1,
  'WD-02: withdrawing the invoice''s documents marks exactly one');
select is((select count(*)::int from public.lr_documents where kind='tax_invoice' and withdrawn_at is null
            and source_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 0,
  'WD-03: and none of them stands afterwards');
select is((select count(*)::int from public.lr_documents where kind='tax_invoice'
            and source_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 1,
  'WD-04: but the BYTES are still there. A tax invoice is a statutory record under six-year retention; destroying the evidence of what was sent is worse than serving it to the wrong reader');
select is(public.withdraw_invoice_documents(
            makerkit.get_account_id_by_slug('fin2-lsp-a'),
            (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001'),
            'again'), 0,
  'WD-05: withdrawing twice withdraws nothing the second time — idempotent, and it says so by returning 0 rather than lying about a row');

-- ── LK · the released link ──────────────────────────────────────────────────
update public.invoice_lr_links set released_at = now(), release_reason = 'reversed in full'
 where customer_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001');
select is((select count(*)::int from public.invoice_lr_links
            where customer_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 1,
  'LK-01: releasing a link does not DELETE it — the invoice keeps the record of which shipment it billed, which a six-year record has to');
select lives_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'individual', 'draft', id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2';
     insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
     select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
      where ci.status='draft' and ci.invoice_number is null and hr.lr_number='BLIS/MAA/26/920001' $$,
  'LK-02: and the LR is billable again — the partial unique index means at most one LIVE link per shipment, not one ever');

-- ── CB · the customer's credit balance (dom132) ─────────────────────────────
-- invoice 00001: 123000 face. 47200 credited above (partial) and 50000 received. The balance is paid + credited - face,
-- never below zero, and it sits BESIDE outstanding, which keeps its floor at zero and its meaning.
set local role postgres;
select is(public.invoice_credit_balance_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 0::bigint,
  'CB-01: 50000 paid + 47200 credited is less than the 123000 face, so nobody is in credit yet');
-- the rest of the money arrives (the receipt guard allows exactly what is still owed: 25800) ...
insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select ci.account_id, ci.id, current_date - 1, 25800, 'neft', 'UTR/PGT/CB'
  from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001';
-- ... and then the invoice is reversed in full by a credit note for what was still creditable: 60000 freight + 5000 disbursement
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'full', 'duplicate_invoice', 'Reversed after payment',
       ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type, 60000, 5000, 10800, 10800, 75800
from public.customer_invoices ci where ci.invoice_number='PGT/INV/26-27/00001';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no,
  charge_code, description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, cil.line_no, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT',
       case cil.line_no when 1 then 60000 else 5000 end, cil.is_disbursement, cil.gst_rate_pct,
       case cil.line_no when 1 then 10800 else 0 end, case cil.line_no when 1 then 70800 else 5000 end
from public.credit_notes cn, public.customer_invoice_lines cil
where cn.scope='full' and cn.status='draft' and cil.customer_invoice_id = cn.customer_invoice_id
  and cn.customer_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001');
update public.credit_notes set status='issued', credit_note_number='PGT/CRN/26-27/00009', financial_year='2026-27',
       credit_note_date=current_date, issued_at=now() where scope='full' and status='draft'
   and customer_invoice_id = (select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001');
select is(public.invoice_paid_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 75800::bigint,
  'CB-02: 50000 + 25800 has been received');
select is(public.invoice_outstanding_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 0::bigint,
  'CB-03: and outstanding is 0, floored, exactly as before: the face value is fully credited');
select is(public.invoice_credit_balance_paise((select id from public.customer_invoices where invoice_number='PGT/INV/26-27/00001')), 75800::bigint,
  'CB-04: but the customer paid 75800 on an invoice that is now credited in full, and that money no longer vanishes: 75800 + 123000 - 123000');
select is(public.invoice_credit_balance_paise((select id from public.customer_invoices where status='draft' and invoice_number is null limit 1)), 0::bigint,
  'CB-05: a draft is nobody''s credit');
select makerkit.authenticate_as('fin2_a');
select is((select credit_balance_paise from public.ar_provision_register where invoice_number='PGT/INV/26-27/00001'), 75800::bigint,
  'CB-06: the AR register carries the same figure as a column');
select is((select outstanding_paise from public.ar_provision_register where invoice_number='PGT/INV/26-27/00001'), 0::bigint,
  'CB-07: and its outstanding_paise still reads 0, unchanged in meaning');
select ok((select bool_and(r.credit_balance_paise = public.invoice_credit_balance_paise(r.customer_invoice_id)
                           and not (r.credit_balance_paise > 0 and r.outstanding_paise > 0))
             from public.ar_provision_register r),
  'CB-08: on every row the column equals the function, and no row is ever both owing and in credit');
set local role postgres;
select ok((select not p.prosecdef and 'search_path=""' = any(p.proconfig) from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = 'invoice_credit_balance_paise'),
  'CB-09: invoice_credit_balance_paise is SECURITY INVOKER with a pinned search_path: RLS applies, nothing was added that bypasses it');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.portal_invoices'::regclass and conname = 'portal_invoices_credit_balance_tie'),
  'CB-10: the customer''s own projection carries the figure under a tie constraint, like outstanding');

-- ── SL · one LIVE consolidated invoice per customer, period and route (dom131), and the sealed credit note (dom134) ──
set local role postgres;
-- fixtures, built by two throwaway functions so each scenario below is one line. A consolidated invoice is 100000 freight + 5000
-- disbursement + 18000 IGST = 123000, raised as a draft with its lines and issued by the one update the service uses. A credit
-- note is raised as a DRAFT with its lines and, when asked, issued by one update (dom134: that is the only way a note becomes issued).
create function pg_temp.fin2_mk_cons(p_start date, p_end date, p_number text, p_freight bigint default 100000, p_tax bigint default 18000) returns uuid language plpgsql as $f$
declare v_id uuid; v_hr uuid; v_acc uuid := makerkit.get_account_id_by_slug('fin2-lsp-a'); v_cust uuid;
begin
  select id into v_cust from public.customer_relationships where customer_code = 'PGT-FIN2';
  select id into v_hr from public.house_records where lr_number = 'BLIS/MAA/26/920001';
  insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state,
    place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
  values (v_acc, 'consolidated', 'draft', v_cust, p_start, p_end, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', p_freight, 5000, p_tax, p_tax, p_freight + 5000 + p_tax)
  returning id into v_id;
  insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
    quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
  values (v_acc, v_id, v_hr, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', p_freight, p_freight, false, 18, p_tax, p_freight + p_tax),
         (v_acc, v_id, v_hr, 2, 'MATHADI', 'Mathadi levy', null, 1, 'SHIPMENT', 5000, 5000, true, 0, 0, 5000);
  update public.customer_invoices set status = 'issued', invoice_number = p_number, financial_year = '2026-27',
         invoice_date = current_date, issued_at = now() where id = v_id;
  return v_id;
end $f$;
create function pg_temp.fin2_mk_cn(p_invoice text, p_number text, p_mode text, p_issue boolean) returns uuid language plpgsql as $f$
declare v_inv public.customer_invoices; v_cn uuid; v_fr bigint; v_ig bigint; v_dis bigint;
begin
  select * into v_inv from public.customer_invoices where invoice_number = p_invoice;
  -- all: every taxable and disbursement paisa, exact GST · freight: the freight line only, still called full (dom134 refuses to issue it)
  -- · partial: 40000 of the freight
  v_fr  := case p_mode when 'partial' then 40000 else 100000 end;
  v_ig  := case p_mode when 'partial' then 7200 else 18000 end;
  v_dis := case when p_mode = 'all' then 5000 else 0 end;
  insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason, origin_state,
    destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
  values (v_inv.account_id, v_inv.id, v_inv.billing_customer_id, 'draft', case p_mode when 'partial' then 'partial' else 'full' end, 'other', 'slot test',
    v_inv.origin_state, v_inv.destination_state, v_inv.place_of_supply, v_inv.gst_type, v_fr, v_dis, v_ig, v_ig, v_fr + v_dis + v_ig)
  returning id into v_cn;
  insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
    quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
  select v_inv.account_id, v_cn, cil.id, cil.house_record_id, cil.line_no, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT',
         case cil.line_no when 1 then v_fr else v_dis end, cil.is_disbursement, cil.gst_rate_pct,
         case cil.line_no when 1 then v_ig else 0 end, case cil.line_no when 1 then v_fr + v_ig else v_dis end
    from public.customer_invoice_lines cil where cil.customer_invoice_id = v_inv.id and (cil.line_no = 1 or v_dis > 0);
  if p_issue then
    update public.credit_notes set status = 'issued', credit_note_number = p_number, financial_year = '2026-27',
           credit_note_date = current_date, issued_at = now() where id = v_cn;
  end if;
  return v_cn;
end $f$;

-- a note drafted from explicit lines (the header is the sum of the lines, so only the dom134 mirror checks can refuse it):
-- p_lines is [{"n": invoice line_no, "t": taxable, "i": igst, "r": gst rate override, "d": disbursement flag override, "s": sac override, "h": pin the credit line to ANOTHER shipment (lr_number), "inv": take the invoice line from ANOTHER invoice}]
create function pg_temp.fin2_draft_cn(p_invoice text, p_scope text, p_lines jsonb) returns uuid language plpgsql as $f$
declare v_inv public.customer_invoices; v_cn uuid; x jsonb; v_il public.customer_invoice_lines; v_t bigint := 0; v_d bigint := 0; v_i bigint := 0; v_n int := 0;
begin
  select * into v_inv from public.customer_invoices where invoice_number = p_invoice;
  for x in select * from jsonb_array_elements(p_lines) loop
    select il.* into v_il from public.customer_invoice_lines il
     where il.customer_invoice_id = (select id from public.customer_invoices where invoice_number = coalesce(x->>'inv', p_invoice)) and il.line_no = (x->>'n')::int;
    if coalesce((x->>'d')::boolean, v_il.is_disbursement) then v_d := v_d + (x->>'t')::bigint; else v_t := v_t + (x->>'t')::bigint; end if;
    v_i := v_i + coalesce((x->>'i')::bigint, 0);
  end loop;
  insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason, origin_state, destination_state,
    place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
  values (v_inv.account_id, v_inv.id, v_inv.billing_customer_id, 'draft', p_scope, 'other', 'mirror test', v_inv.origin_state, v_inv.destination_state,
    v_inv.place_of_supply, v_inv.gst_type, v_t, v_d, v_i, v_i, v_t + v_d + v_i) returning id into v_cn;
  for x in select * from jsonb_array_elements(p_lines) loop
    v_n := v_n + 1;
    select il.* into v_il from public.customer_invoice_lines il
     where il.customer_invoice_id = (select id from public.customer_invoices where invoice_number = coalesce(x->>'inv', p_invoice)) and il.line_no = (x->>'n')::int;
    insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
      quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
    values (v_inv.account_id, v_cn, v_il.id, coalesce((select hr.id from public.house_records hr where hr.lr_number = x->>'h'), v_il.house_record_id), v_n, v_il.charge_code, v_il.description, coalesce(x->>'s', v_il.sac_code), 1, 'SHIPMENT',
      (x->>'t')::bigint, coalesce((x->>'d')::boolean, v_il.is_disbursement), coalesce((x->>'r')::numeric, v_il.gst_rate_pct), coalesce((x->>'i')::bigint, 0),
      (x->>'t')::bigint + coalesce((x->>'i')::bigint, 0));
  end loop;
  return v_cn;
end $f$;
create function pg_temp.fin2_issue(p_cn uuid, p_number text) returns void language plpgsql as $f$
begin
  update public.credit_notes set status = 'issued', credit_note_number = p_number, financial_year = '2026-27', credit_note_date = current_date, issued_at = now() where id = p_cn;
end $f$;

select ok(to_regclass('public.customer_invoices_one_consolidated_per_period') is null
          and exists (select 1 from pg_trigger where tgrelid = 'public.customer_invoices'::regclass and tgname = 'customer_invoices_one_live_consolidated' and not tgisinternal)
          and exists (select 1 from pg_trigger where tgrelid = 'public.credit_notes'::regclass and tgname = 'credit_notes_seal_guard' and not tgisinternal)
          and exists (select 1 from pg_trigger where tgrelid = 'public.credit_note_lines'::regclass and tgname = 'credit_note_lines_seal_guard' and not tgisinternal),
  'SL-01: the dom013 partial unique index is gone, a trigger holds the same rule where it can see credit_notes, and credit notes and their lines are sealed');
select isnt(pg_temp.fin2_mk_cons(date '2026-04-01', date '2026-04-30', 'PGT/INV/26-27/00101'), null, 'SL-02: the April consolidated invoice is issued and live');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-04-01', date '2026-04-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  '23505', null,
  'SL-03: a second LIVE consolidated invoice for the same customer, period and route is refused as unique_violation, as the index did');
set local role postgres;
select isnt(pg_temp.fin2_mk_cons(date '2026-05-01', date '2026-05-31', 'PGT/INV/26-27/00102'), null,
  'SL-04: another period (or route) is a different slot');
-- a DRAFT full credit note, with real lines and real money, proposes a reversal and frees nothing
select isnt(pg_temp.fin2_mk_cn('PGT/INV/26-27/00101', null, 'all', false), null, 'SL-05: a full credit note is drafted against April');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-04-01', date '2026-04-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  '23505', null,
  'SL-06: and a DRAFT full credit note frees nothing: the invoice is live until the credit note is issued');
select lives_ok(
  $$ update public.credit_notes set status = 'issued', credit_note_number = 'PGT/CRN/26-27/00101', financial_year = '2026-27',
            credit_note_date = current_date, issued_at = now()
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00101') $$,
  'SL-07: the accounts seat issues the full-value credit note (header ties to its lines)');
select lives_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-04-01', date '2026-04-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  'SL-08: an ISSUED full credit note that credits every taxable and disbursement paisa frees the slot');
select throws_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-04-01', date '2026-04-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  '23505', null,
  'SL-09: and then the replacement holds it: a credited invoice is not a licence for two live ones');

-- a PARTIAL issued credit note on the May invoice: the invoice still stands
set local role postgres;
select isnt(pg_temp.fin2_mk_cn('PGT/INV/26-27/00102', 'PGT/CRN/26-27/00102', 'partial', true), null, 'SL-10: a partial credit note is issued against May');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-05-01', date '2026-05-31', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  '23505', null,
  'SL-11: an issued PARTIAL credit note frees nothing: the invoice still stands and its LRs stay linked');

-- the PHANTOM credit note (review finding): a scope-full note that credits no money must never free a slot
set local role postgres;
select isnt(pg_temp.fin2_mk_cons(date '2026-06-01', date '2026-06-30', 'PGT/INV/26-27/00103'), null, 'SL-12: the June consolidated invoice is issued and live');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
       place_of_supply, gst_type, credit_note_number, credit_note_date, financial_year, issued_at)
     select ci.account_id, ci.id, ci.billing_customer_id, 'issued', 'full', 'other', ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type,
            'PHANTOM/1', current_date, '2026-27', now()
       from public.customer_invoices ci where ci.invoice_number = 'PGT/INV/26-27/00103' $$,
  'FN015', null,
  'SL-13: a credit note cannot be INSERTED already issued: a zero-money scope-full note is refused outright (it used to be accepted and to free the slot)');
select lives_ok(
  $$ insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
       place_of_supply, gst_type)
     select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'full', 'other', ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type
       from public.customer_invoices ci where ci.invoice_number = 'PGT/INV/26-27/00103' $$,
  'SL-14: a zero-money draft full note can be written down...');
select throws_ok(
  $$ update public.credit_notes set status = 'issued', credit_note_number = 'PHANTOM/2', credit_note_date = current_date, financial_year = '2026-27', issued_at = now()
      where credit_note_number is null and scope = 'full' and grand_total_paise = 0
        and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00103') $$,
  'FN017', null,
  'SL-15: ...but it cannot be ISSUED: no lines, and a header that does not tie to them');
set local role postgres;
delete from public.credit_notes where status = 'draft' and grand_total_paise = 0
   and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00103');
-- a full-scope note that really credits only the freight (it passes every check because it is honest about its lines) is NOT a reversal in full
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_mk_cn('PGT/INV/26-27/00103', null, 'freight', false), 'PGT/CRN/26-27/00103') $$,
  'FN017', null,
  'SL-16: a scope-full credit note that credits the freight line only cannot be ISSUED (105000 of the invoice would be left), so it cannot release LRs or free a slot');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-06-01', date '2026-06-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  '23505', null,
  'SL-17: and the June slot stays held');

-- ── MC · a credit note must MIRROR the invoice lines it reverses (dom134 issue checks) ──
-- invoice 00105: freight 100000 + 18000 IGST, disbursement 5000. Every malformed note below is DRAFTED (it is only a draft) and refused AT ISSUE.
set local role postgres;
select isnt(pg_temp.fin2_mk_cons(date '2026-08-01', date '2026-08-31', 'PGT/INV/26-27/00105'), null, 'MC-00: the August consolidated invoice is issued');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'full', '[{"n":1,"t":100000,"i":0},{"n":2,"t":5000,"i":0}]'), 'MC/1') $$,
  'FN017', null,
  'MC-01: a full note that credits every taxable paisa and NO GST cannot be issued (the zero-tax draft that used to free the slot while GST was still owed)');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'full', '[{"n":1,"t":100000,"i":18000,"r":5},{"n":2,"t":5000,"i":0}]'), 'MC/2') $$,
  'FN017', null,
  'MC-02: a line at another GST rate than the invoice line carried (5% against 18%) cannot be issued, even with exactly the tax the invoice line would carry');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'full', '[{"n":1,"t":100000,"i":17999},{"n":2,"t":5000,"i":0}]'), 'MC/3') $$,
  'FN017', null,
  'MC-03: tax one paisa under what the invoice line has left cannot be issued');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'full', '[{"n":1,"t":100000,"i":18000}]'), 'MC/4') $$,
  'FN017', null,
  'MC-04: a line MISSING (the disbursement) makes a full note impossible to issue');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":100,"i":18,"inv":"PGT/INV/26-27/00102"}]'), 'MC/5') $$,
  'FN017', null,
  'MC-05: an EXTRA line, one that credits a line of a different invoice, cannot be issued');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":100000,"i":18000},{"n":2,"t":5000,"i":0}]'), 'MC/6') $$,
  'FN017', null,
  'MC-06: a PARTIAL note that reaches the whole value of the invoice cannot be issued: it would be a full reversal that releases nothing');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":40000,"i":0}]'), 'MC/7') $$,
  'FN017', null,
  'MC-07: a partial note with a zero-tax line cannot be issued either (tax is mirrored for partial notes too)');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":40000,"i":7200},{"n":2,"t":0,"i":0}]'), 'MC/7b') $$,
  'FN017', null,
  'MC-07b: a line that credits nothing is not a line, and cannot pad a note');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":2,"t":100,"i":0,"d":false,"s":"996531"}]'), 'MC/7c') $$,
  'FN017', null,
  'MC-07c: a line that calls a disbursement a taxable charge cannot be issued');
set local role postgres;
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status, origin_state, destination_state, chargeable_weight, pod_received_at)
select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'BLIS/MAA/26/920002', id, 'Fin2 Consignor', 'Fin2 Consignee', 'pod_received', 'Tamil Nadu', 'Karnataka', 100, now() - interval '2 days'
from public.customer_relationships where customer_code='PGT-FIN2';
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":40000,"i":7200,"h":"BLIS/MAA/26/920002"}]'), 'MC/7d') $$,
  'FN017', null,
  'MC-07d: a line pinned to a DIFFERENT shipment than the invoice line it credits (same disbursement flag, same amount, same tax) cannot be issued');
select lives_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'partial', '[{"n":1,"t":40000,"i":7200}]'), 'MC/8') $$,
  'MC-08: the honest partial note (40000 at 18% = 7200) issues');
select lives_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00105', 'full', '[{"n":1,"t":60000,"i":10800},{"n":2,"t":5000,"i":0}]'), 'MC/9') $$,
  'MC-09: and the full note for the rest issues, its freight tax being exactly what the line has left (10800)');
select lives_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-08-01', date '2026-08-31', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  'MC-10: the full note ended on the invoice''s grand total to the paisa, so the August slot is free');

-- ROUNDING, both directions. GST is rounded per line, so crediting a line in two pieces can disagree with the invoice by a paisa.
-- Invoice 00106: freight 100001, tax 18000 (round(18000.18)); a partial note of 3 carries tax round(0.54) = 1; the rest is 99998 and the line has 17999 of tax left.
set local role postgres;
select isnt(pg_temp.fin2_mk_cons(date '2026-09-01', date '2026-09-30', 'PGT/INV/26-27/00106', 100001, 18000), null, 'MC-11: the September invoice (freight 100001, tax 18000) is issued');
select lives_ok($$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00106', 'partial', '[{"n":1,"t":3,"i":1}]'), 'MC/11') $$, 'MC-12: a partial credit of 3 (tax 1) issues');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00106', 'full', '[{"n":1,"t":99998,"i":18000},{"n":2,"t":5000,"i":0}]'), 'MC/12') $$,
  'FN008', null,
  'MC-13: re-rounding the last piece (99998 at 18% = 17999.64 = 18000) would take the credited total a paisa OVER the invoice: refused (dom017 FN008 fires first)');
select lives_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00106', 'full', '[{"n":1,"t":99998,"i":17999},{"n":2,"t":5000,"i":0}]'), 'MC/13') $$,
  'MC-14: the REMAINDER tax (17999) is accepted: the invoice can be fully reversed, which the re-rounded tax made impossible');
select is(public.invoice_credited_paise((select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00106')), 123001::bigint,
  'MC-15: and the credited total is exactly the invoice''s grand total (100001 + 5000 + 18000)');
select lives_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-09-01', date '2026-09-30', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  'MC-16: so the slot is free');
-- the other direction. Invoice 00107: freight 100003, tax 18001 (round(18000.54)); a partial of 2 carries tax round(0.36) = 0; the rest is 100001, tax left 18001.
set local role postgres;
select isnt(pg_temp.fin2_mk_cons(date '2026-10-01', date '2026-10-31', 'PGT/INV/26-27/00107', 100003, 18001), null, 'MC-17: the October invoice (freight 100003, tax 18001) is issued');
select lives_ok($$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00107', 'partial', '[{"n":1,"t":2,"i":0}]'), 'MC/17') $$, 'MC-18: a partial credit of 2 (tax 0) issues');
select makerkit.authenticate_as('fin2_a');
select throws_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00107', 'full', '[{"n":1,"t":100001,"i":18000},{"n":2,"t":5000,"i":0}]'), 'MC/18') $$,
  'FN017', null,
  'MC-19: re-rounding the last piece (100001 at 18% = 18000.18 = 18000) would leave the reversal a paisa SHORT, and it is refused: a full note ends on the invoice''s own paisa');
select lives_ok(
  $$ select pg_temp.fin2_issue(pg_temp.fin2_draft_cn('PGT/INV/26-27/00107', 'full', '[{"n":1,"t":100001,"i":18001},{"n":2,"t":5000,"i":0}]'), 'MC/19') $$,
  'MC-20: the remainder tax (18001) is accepted');
select is(public.invoice_credited_paise((select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00107')), 123004::bigint,
  'MC-21: and the credited total is exactly the grand total (100003 + 5000 + 18001): no paisa short');
select lives_ok(
  $$ insert into public.customer_invoices (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type)
     select makerkit.get_account_id_by_slug('fin2-lsp-a'), 'consolidated', 'draft', id, date '2026-10-01', date '2026-10-31', 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst'
       from public.customer_relationships where customer_code='PGT-FIN2' $$,
  'MC-22: so the slot is free');
set local role postgres;

-- the SEAL (dom134), probed as the accounts seat, against the April credit note that freed a slot
select throws_ok(
  $$ update public.credit_notes set status = 'cancelled', cancelled_at = now() where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'FN015', null,
  'SL-21: an issued credit note cannot be CANCELLED (that would bring the superseded invoice back beside its replacement)');
select throws_ok(
  $$ delete from public.credit_notes where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'FN016', null,
  'SL-22: nor DELETED');
select throws_ok(
  $$ update public.credit_notes set grand_total_paise = 1, taxable_paise = 1, igst_paise = 0, total_tax_paise = 0, disbursement_paise = 0
      where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'FN015', null,
  'SL-23: nor have its amounts edited in place');
select throws_ok(
  $$ update public.credit_notes set customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00102')
      where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'FN015', null,
  'SL-24: nor re-pointed at another invoice');
select throws_ok(
  $$ insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
       quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select cn.account_id, cn.id, cil.id, cil.house_record_id, 9, 'EXTRA', 'extra', '996531', 1, 'SHIPMENT', 1, false, 18, 0, 1
       from public.credit_notes cn, public.customer_invoice_lines cil
      where cn.credit_note_number = 'PGT/CRN/26-27/00101' and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1 $$,
  'FN015', null,
  'SL-25: a line cannot be added to an issued credit note');
select throws_ok(
  $$ delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where credit_note_number = 'PGT/CRN/26-27/00101') $$,
  'FN016', null,
  'SL-26: nor deleted from it');
select lives_ok(
  $$ update public.credit_notes set last_modified = now(), irn = 'IRN-TEST-1' where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'SL-27: the two things the seal lets through, last_modified and irn from null, still work');
select throws_ok(
  $$ update public.credit_notes set irn = 'IRN-TEST-2' where credit_note_number = 'PGT/CRN/26-27/00101' $$,
  'FN015', null,
  'SL-28: irn is set once');
select throws_ok(
  $$ insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state, place_of_supply, gst_type)
     select ci.account_id, ci.id, ci.billing_customer_id, 'cancelled', 'partial', 'other', ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type
       from public.customer_invoices ci where ci.invoice_number = 'PGT/INV/26-27/00102' $$,
  'FN015', null,
  'SL-29: a credit note is raised as a draft and nothing else');
set local role postgres;
select isnt(pg_temp.fin2_mk_cn('PGT/INV/26-27/00102', null, 'partial', false), null, 'SL-30: a draft credit note is drafted with its line');
select makerkit.authenticate_as('fin2_a');
select lives_ok(
  $$ update public.credit_notes set reason = 'edited while still a draft'
      where status = 'draft' and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00102') $$,
  'SL-31: a DRAFT credit note can still be edited');
select lives_ok(
  $$ delete from public.credit_notes where status = 'draft' and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'PGT/INV/26-27/00102') $$,
  'SL-32: and deleted, taking its lines with it (the cascade finds no parent and is let through)');
select is((select count(*)::int from public.credit_note_lines l where not exists (select 1 from public.credit_notes c where c.id = l.credit_note_id)), 0,
  'SL-33: no orphan line is left behind');
select throws_ok(
  $$ update public.customer_invoices set period_start = date '2026-05-02' where invoice_number='PGT/INV/26-27/00102' $$,
  'FN013', null,
  'SL-34: the invoice seal is untouched: an issued invoice''s key still cannot be edited, which is why the slot is read from the credit notes and not stamped on the invoice');
set local role postgres;

-- ── XT · cross-tenant ───────────────────────────────────────────────────────
select makerkit.authenticate_as('fin2_b');
select is((select count(*)::int from public.provision_entries), 0, 'XT-01: tenant B sees no provision entry of A''s');
select is((select count(*)::int from public.invoice_receipts), 0, 'XT-02: nor any receipt');
select is((select count(*)::int from public.credit_notes), 0, 'XT-03: nor any credit note');
select is((select count(*)::int from public.credit_note_lines), 0, 'XT-04: nor any credit note line');
select is((select count(*)::int from public.credit_note_number_counters), 0, 'XT-05: nor A''s credit note counter');
select is((select count(*)::int from public.ar_provision_register), 0,
  'XT-06: and the AR register itself is empty for B — the view is security_invoker, so the caller''s own RLS applies through it');
select is((select count(*)::int from public.spend_drawdown_ledger), 0, 'XT-07: nor any ledger row, reversals included');

select makerkit.authenticate_as('fin2_a');
select ok((select count(*) from public.provision_entries) > 0, 'XT-08: while A sees its own — the denial above is isolation, not an empty database');
select ok((select count(*) from public.ar_provision_register) > 0, 'XT-09: and its own AR register');

select * from finish();
ROLLBACK;
