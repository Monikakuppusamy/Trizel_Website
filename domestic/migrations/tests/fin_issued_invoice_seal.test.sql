-- ============================================================================
-- dom121 · an issued invoice is sealed in the database · pgTAP
-- ============================================================================
-- WHAT THIS PROVES, AND IT IS ONE CLAIM: once customer_invoices.status is 'issued', nobody can change the
-- row beyond last_modified and a first irn, add, change or delete a line, or delete the invoice, and that
-- holds for the seat that is ALLOWED to write invoices (the finance seat below holds invoices.create, so
-- dom122's gate admits it and the seal is the only thing standing) and for the owner of the table. The
-- companion claim, that a seat which is NOT allowed to write is refused before the seal is even reached,
-- is fin_write_gates.test.sql. Splitting them is what lets this file say "even the people who may edit
-- invoices cannot edit an issued one".
--
-- WHAT IT MUST NOT BREAK, each asserted with a real seat and a real row:
--   DR  a DRAFT is edited, given lines, has lines removed and is cancelled exactly as before
--   IS  the issue transition (draft -> issued) and the tracker row the dom018 trigger creates for it
--   CN  a credit note against an issued invoice, issued, and the release of the invoice's LR link
--   RC  a receipt against the invoice, and the provision tracker acts on it
--   LC  customer_invoices_lifecycle_guard (dom017) still answers FIRST, so issued -> cancelled is FN006
--
-- FIXTURES are this file's own and are rolled back. They run as postgres; the assertions that matter run as the
-- authenticated finance seat through makerkit.authenticate_as (NOT tests.authenticate_as, which leaves
-- auth.uid() null and lets a policy assertion pass for the wrong reason, nerv/SESSIONS.md wave 8).
-- A draft is the right shape for every invoice that is meant to be issued: it carries its number, date and
-- issued_at (the issued-shape check only binds an issued row), takes its lines and links, and is issued by the
-- one UPDATE the service uses. Inserting it already issued and adding the line afterwards is the edit the seal
-- refuses, which is the reason four older suites and two seeds were reordered in the same change.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(51);

select tests.create_supabase_user('sl_owner', 'sl_owner@test.com');
select tests.create_supabase_user('sl_fin',   'sl_fin@test.com');
select tests.create_supabase_user('sl_gone1', 'sl_gone1@test.com');
select tests.create_supabase_user('sl_gone2', 'sl_gone2@test.com');
set local role postgres;

select public.create_team_account('Sl Team'::text,  tests.get_supabase_uid('sl_owner'));
select public.create_team_account('Sl Gone1'::text, tests.get_supabase_uid('sl_gone1'));
select public.create_team_account('Sl Gone2'::text, tests.get_supabase_uid('sl_gone2'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('sl_owner'), makerkit.get_account_id_by_slug('sl-team'),  'owner'),
  (tests.get_supabase_uid('sl_fin'),   makerkit.get_account_id_by_slug('sl-team'),  'lsp_accounts'),
  (tests.get_supabase_uid('sl_gone1'), makerkit.get_account_id_by_slug('sl-gone1'), 'owner'),
  (tests.get_supabase_uid('sl_gone2'), makerkit.get_account_id_by_slug('sl-gone2'), 'owner')
on conflict (user_id, account_id) do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values
  (makerkit.get_account_id_by_slug('sl-team'),  tests.get_supabase_uid('sl_gone1'), 'Sl Customer', 'SL-1'),
  (makerkit.get_account_id_by_slug('sl-gone1'), tests.get_supabase_uid('sl_owner'), 'Sl Gone1 Customer', 'SLG-1'),
  (makerkit.get_account_id_by_slug('sl-gone2'), tests.get_supabase_uid('sl_owner'), 'Sl Gone2 Customer', 'SLG-2');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('sl-team'), 'SL/MAA/26/900001', cr.id, 'Sl Shipper', 'Sl Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr where cr.customer_code = 'SL-1';

-- D1 · a DRAFT (taxable 700000 is its key) with one line
-- I1 · the invoice that gets issued (taxable 100000 is its key), one line, one LR link
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('sl-team'), 'individual', 'draft', v.num, v.fy, v.dt, cr.id,
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', v.taxable, v.taxable * 18 / 100, v.taxable * 18 / 100, v.taxable * 118 / 100, v.iss
  from public.customer_relationships cr,
       (values (null::text,           null::text, null::date,     700000, null::timestamptz),
               ('SL/INV/26-27/00001', '2026-27',  current_date,   100000, now())) as v(num, fy, dt, taxable, iss)
 where cr.customer_code = 'SL-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description,
  sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', ci.taxable_paise, ci.taxable_paise, false, 18,
       ci.taxable_paise * 18 / 100, ci.taxable_paise * 118 / 100
  from public.customer_invoices ci, public.house_records hr
 where ci.account_id = makerkit.get_account_id_by_slug('sl-team') and hr.lr_number = 'SL/MAA/26/900001';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
 where ci.invoice_number = 'SL/INV/26-27/00001' and hr.lr_number = 'SL/MAA/26/900001';

-- two more tenants, for the one place a tenant delete meets an issued invoice. One holds an issued invoice,
-- the other only a draft.
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select a.id, 'individual', v.st::public.customer_invoice_status, v.num, v.fy, v.dt, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 10, 2, 2, 12, v.iss
  from (values ('sl-gone1', 'draft', 'SLG/INV/1', '2026-27', current_date, now()),
               ('sl-gone2', 'draft', null,        null,      null::date,   null::timestamptz)) as v(slug, st, num, fy, dt, iss)
  join public.accounts a on a.slug = v.slug
  join public.customer_relationships cr on cr.lsp_account_id = a.id;
update public.customer_invoices set status = 'issued' where invoice_number = 'SLG/INV/1';

-- ── ST · the guards are where they are claimed to be ─────────────────────────
select is((select count(*)::int from pg_trigger
           where tgrelid = 'public.customer_invoices'::regclass and not tgisinternal
             and tgname in ('customer_invoices_seal_guard', 'customer_invoices_seal_guard_delete')), 2,
  'ST-01: the header seal is two triggers on customer_invoices (update and delete), so every path is subject to it: a service, a route, psql, a future admin screen');
select is((select count(*)::int from pg_trigger
           where tgrelid = 'public.customer_invoice_lines'::regclass and not tgisinternal
             and tgname = 'customer_invoice_lines_seal_guard'), 1,
  'ST-02: and the line seal is a trigger on customer_invoice_lines, insert, update and delete');
select ok('customer_invoices_lifecycle_guard'::name < 'customer_invoices_seal_guard'::name,
  'ST-03: the dom017 lifecycle guard sorts BEFORE the seal. Triggers fire in name order, and that is what keeps issued -> cancelled answering FN006, the code the screens and tests expect');
select is((select count(*)::int from pg_proc
           where pronamespace = 'public'::regnamespace and prosecdef
             and proname in ('customer_invoices_seal_guard', 'customer_invoice_lines_seal_guard')), 0,
  'ST-04: neither guard is SECURITY DEFINER, like every guard in dom017 and dom018: they run as the caller and widen nothing');

-- ── DR · a DRAFT is untouched by the seal ────────────────────────────────────
select makerkit.authenticate_as('sl_fin');
select lives_ok(
  $$ update public.customer_invoices
        set taxable_paise = 700001, igst_paise = 126000, total_tax_paise = 126000, grand_total_paise = 826001
      where taxable_paise = 700000 and account_id = makerkit.get_account_id_by_slug('sl-team') $$,
  'DR-01: the finance seat edits the amounts of a DRAFT invoice');
select is((select grand_total_paise from public.customer_invoices
            where taxable_paise = 700001 and account_id = makerkit.get_account_id_by_slug('sl-team')), 826001::bigint,
  'DR-02: and the edit happened. DR-01 alone would also pass on an update that matched no row');
select lives_ok(
  $$ update public.customer_invoice_lines set description = 'edited while a draft'
      where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 700001
                                    and account_id = makerkit.get_account_id_by_slug('sl-team')) $$,
  'DR-03: a line of a DRAFT is edited');
select lives_ok(
  $$ insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description,
       sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select account_id, customer_invoice_id, house_record_id, 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
       from public.customer_invoice_lines where description = 'edited while a draft' $$,
  'DR-04: a line is ADDED to a draft');
select lives_ok(
  $$ delete from public.customer_invoice_lines where charge_code = 'HANDLING'
        and customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 700001
                                    and account_id = makerkit.get_account_id_by_slug('sl-team')) $$,
  'DR-05: and removed again');
select lives_ok(
  $$ update public.customer_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = 'wrong period', last_modified = now()
      where taxable_paise = 700001 and account_id = makerkit.get_account_id_by_slug('sl-team') $$,
  'DR-06: the draft is cancelled, the path invoiceService.cancelDraft() takes');
select lives_ok(
  $$ delete from public.customer_invoice_lines
      where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 700001
                                    and account_id = makerkit.get_account_id_by_slug('sl-team')) $$,
  'DR-07: and a CANCELLED invoice is not sealed: its lines can go');
select lives_ok(
  $$ delete from public.customer_invoices where taxable_paise = 700001 and account_id = makerkit.get_account_id_by_slug('sl-team') $$,
  'DR-08: and so can the cancelled invoice itself. Only an ISSUED one is a statutory record');

-- ── IS · the issue transition is a DRAFT update, so the seal does not exist yet ──
select lives_ok(
  $$ update public.customer_invoices set status = 'issued', last_modified = now() where invoice_number = 'SL/INV/26-27/00001' $$,
  'IS-01: the finance seat ISSUES the draft: draft -> issued is an update of a draft row, and the seal fires only when OLD.status is issued');
select is((select status::text from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), 'issued',
  'IS-02: and it is issued afterwards');
select is((select count(*)::int from public.provision_entries pe
             join public.customer_invoices ci on ci.id = pe.customer_invoice_id
            where ci.invoice_number = 'SL/INV/26-27/00001'), 1,
  'IS-03: the dom018 trigger wrote the tracker row at issue, as the issuing seat. The seal did not get in its way');

-- ── SE · the header, as the seat that IS allowed to write invoices ───────────
select throws_ok(
  $$ update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-01: FN013 · the amounts of an issued invoice cannot be changed, even by a seat that holds invoices.create');
select throws_like(
  $$ update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'SL/INV/26-27/00001' $$,
  '%sealed: grand_total_paise, taxable_paise cannot be changed%',
  'SE-02: and the message names exactly the columns that changed, so the person is told what to correct, not merely that it failed');
select throws_ok(
  $$ update public.customer_invoices set invoice_number = 'SL/INV/26-27/00099', gst_type = 'cgst_sgst', igst_paise = 0, cgst_paise = 9000, sgst_paise = 9000
      where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-03: FN013 · neither can the number, the tax treatment or the split');
select throws_ok(
  $$ update public.customer_invoices set billing_customer_id = (select id from public.customer_relationships where customer_code = 'SL-1'), place_of_supply = 'Kerala'
      where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-04: FN013 · nor the place of supply (the party is unchanged here, so only the place is the difference)');
select throws_ok(
  $$ update public.customer_invoices set status = 'draft' where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-05: FN013 · issued -> draft is refused. The dom017 guard never covered it, and it re-opens the document for every edit above');
select throws_ok(
  $$ update public.customer_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = 'x' where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN006', null,
  'SE-06: FN006 · and issued -> cancelled is still answered by the lifecycle guard first, with the code and message that names the credit note');
select lives_ok(
  $$ update public.customer_invoices set status = 'issued' where invoice_number = 'SL/INV/26-27/00001' $$,
  'SE-07: an update that changes nothing (issued -> issued) is not refused. The seal compares values, it does not forbid the verb');
select lives_ok(
  $$ update public.customer_invoices set last_modified = now() where invoice_number = 'SL/INV/26-27/00001' $$,
  'SE-08: last_modified may be touched');
select lives_ok(
  $$ update public.customer_invoices set irn = 'IRN-SL-1', last_modified = now() where invoice_number = 'SL/INV/26-27/00001' $$,
  'SE-09: irn may be set ONCE, from null, which is what a GSP integration does after issue');
select is((select irn from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), 'IRN-SL-1',
  'SE-10: and it was set');
select throws_ok(
  $$ update public.customer_invoices set irn = 'IRN-SL-2' where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-11: FN013 · and not changed again once it holds a value');
select throws_ok(
  $$ delete from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN014', null,
  'SE-12: FN014 · an issued invoice cannot be deleted by the seat that may write invoices');
select is((select count(*)::int from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), 1,
  'SE-13: and it is still there');
select is((select grand_total_paise from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), 118000::bigint,
  'SE-14: with the amount it was issued at (118000), after every refused edit above');

-- the table owner is not exempt: a policy would not bind it, a trigger does
set local role postgres;
select throws_ok(
  $$ update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN013', null,
  'SE-15: FN013 · the same edit as postgres, the owner of the table. RLS does not bind the owner; the trigger does');
select throws_ok(
  $$ delete from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001' $$,
  'FN014', null,
  'SE-16: FN014 · and the same delete');
-- no switch a signed-in seat can throw. The replica role is how a restore or a logical replication apply
-- steps around ordinary triggers on purpose; it needs superuser, and the seat has none.
select makerkit.authenticate_as('sl_fin');
select throws_ok($$ set local session_replication_role = replica $$, '42501', null,
  'SE-17: a signed-in seat cannot set session_replication_role to step around the trigger: it needs superuser');
set local role postgres;

-- ── SL · the lines of an issued invoice ──────────────────────────────────────
select makerkit.authenticate_as('sl_fin');
select throws_ok(
  $$ insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description,
       sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select account_id, customer_invoice_id, house_record_id, 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
       from public.customer_invoice_lines
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'FN013', null,
  'SL-01: FN013 · a line cannot be ADDED to an issued invoice. Without this the header total and the lines it prints stop agreeing');
select throws_ok(
  $$ update public.customer_invoice_lines set rate_paise = 1
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'FN013', null,
  'SL-02: FN013 · a line of an issued invoice cannot be changed');
select throws_ok(
  $$ delete from public.customer_invoice_lines
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'FN014', null,
  'SL-03: FN014 · or deleted');
select is((select count(*)::int from public.customer_invoice_lines
            where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001')), 1,
  'SL-04: and the one line is still there, unedited');

-- a line moved between a draft and an issued invoice is checked at BOTH ends
set local role postgres;
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('sl-team'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 900000, 162000, 162000, 1062000
  from public.customer_relationships cr where cr.customer_code = 'SL-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description,
  sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', 900000, 900000, false, 18, 162000, 1062000
  from public.customer_invoices ci, public.house_records hr
 where ci.taxable_paise = 900000 and ci.account_id = makerkit.get_account_id_by_slug('sl-team') and hr.lr_number = 'SL/MAA/26/900001';
select makerkit.authenticate_as('sl_fin');
select throws_ok(
  $$ update public.customer_invoice_lines
        set customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), line_no = 9
      where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 900000
                                    and account_id = makerkit.get_account_id_by_slug('sl-team')) $$,
  'FN013', null,
  'SL-05: FN013 · a line cannot be MOVED ONTO an issued invoice');
select throws_ok(
  $$ update public.customer_invoice_lines
        set customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 900000
                                    and account_id = makerkit.get_account_id_by_slug('sl-team')), line_no = 8
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'FN013', null,
  'SL-06: FN013 · or MOVED OFF one, which would leave the issued invoice with fewer lines than it was issued with');
select lives_ok(
  $$ delete from public.customer_invoices where taxable_paise = 900000 and account_id = makerkit.get_account_id_by_slug('sl-team') $$,
  'SL-07: a DRAFT invoice with a line is deleted and the line goes with it (the cascade finds no parent to ask, and is not refused)');
select is((select count(*)::int from public.customer_invoice_lines where customer_invoice_id is not null
             and house_record_id = (select id from public.house_records where lr_number = 'SL/MAA/26/900001')), 1,
  'SL-08: only the issued invoice''s line remains');

-- ── RC · receipts and provision tracking live in their own tables ────────────
-- BEFORE the credit note below on purpose: a FULL credit note leaves nothing owed, and the receipt guard (dom018,
-- FN011) rightly refuses money against an invoice that owes nothing. That is that guard's rule, not the seal's.
select lives_ok(
  $$ insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
     select ci.account_id, ci.id, current_date, 50000, 'neft', 'UTR/SL/1' from public.customer_invoices ci
      where ci.invoice_number = 'SL/INV/26-27/00001' $$,
  'RC-01: a receipt is recorded against the issued invoice');
select lives_ok(
  $$ update public.provision_entries set submission_state = 'submitted', submission_date = current_date, submission_reference = 'ACK-SL-1'
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'RC-02: and the provision tracker records the submission');
select is((select submission_state from public.provision_entries
            where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001')), 'submitted',
  'RC-03: it took effect');

-- ── CN · a credit note is how an issued invoice is corrected, and it still works ──
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'full', 'duplicate_invoice', 'Raised twice',
       ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type, 100000, 0, 18000, 18000, 118000
  from public.customer_invoices ci where ci.invoice_number = 'SL/INV/26-27/00001';
select lives_ok(
  $$ insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no,
       charge_code, description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code,
            1, 'SHIPMENT', 100000, false, 18, 18000, 118000
       from public.credit_notes cn, public.customer_invoice_lines cil
      where cn.scope = 'full' and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1 $$,
  'CN-01: the finance seat gives the credit note its line, crediting a line of the sealed invoice (a read of it, not a write)');
select lives_ok(
  $$ update public.credit_notes set status = 'issued', credit_note_number = 'SL/CRN/26-27/00001', financial_year = '2026-27',
            credit_note_date = current_date, issued_at = now() where scope = 'full'
        and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'CN-02: the credit note ISSUES against the issued invoice');
select lives_ok(
  $$ update public.invoice_lr_links set released_at = now(), release_reason = 'Reversed in full by SL/CRN/26-27/00001'
      where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001') $$,
  'CN-03: a full credit note RELEASES the invoice''s LR link. The link is not sealed, because releasing it is a legitimate update');
select is((select count(*)::int from public.invoice_lr_links where released_at is not null
             and customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001')), 1,
  'CN-04: and the link is released, with the invoice keeping its record of what it billed');
select is((select grand_total_paise from public.customer_invoices where invoice_number = 'SL/INV/26-27/00001'), 118000::bigint,
  'CN-05: and the invoice itself is exactly as issued: a credit note corrects it by being ANOTHER document');

-- ── TN · the one place a tenant delete meets an issued invoice ───────────────
set local role postgres;
select throws_ok(
  $$ delete from public.accounts where id = makerkit.get_account_id_by_slug('sl-gone1') $$,
  'FN014', null,
  'TN-01: FN014 · deleting a TENANT that holds an issued invoice is refused. The cascade deletes the invoice through the same trigger, which is intended for a tax record the business is obliged to keep');
select lives_ok(
  $$ delete from public.accounts where id = makerkit.get_account_id_by_slug('sl-gone2') $$,
  'TN-02: and a tenant that holds only a draft is deleted as before');
select is((select count(*)::int from public.accounts where slug = 'sl-gone2'), 0,
  'TN-03: it is gone, so TN-02 was not a no-op');

select * from finish();
ROLLBACK;
