-- ============================================================================
-- dom183 · TRZ-213 · 1A-FIN-026 · OQ-060 · the CargoWise One mapping and the unmapped-code guard · pgTAP
-- ============================================================================
-- THE CLAIM (TRZ-213 "Done when", the half the build owns): an invoice carrying an unmapped code cannot be
-- finalised and says why. The other half, every code mapped and signed off by Broekman Finance, is data the
-- joint session supplies; this suite proves the place it goes and the rule that reads it.
--
--   S    the shape: both tables, RLS, three restrictive write gates each on reference_data.manage, TRUNCATE revoked,
--        the guard on both document tables
--   FN   the switch: off unless tenant_config cw1.mapping_enforced is the JSON boolean true
--   OFF  with the switch off, an invoice and a credit note with unmapped codes issue exactly as before
--   GT   who may write the mapping: the account manager (reference_data.manage) yes; the finance seat and a
--        read-only seat no; every member reads it
--   ON   with the switch on: an unmapped code refuses the draft -> issued transition with FN019 and names the code
--        and the tax case; the tax code for the document's OWN case is what counts; a blank value is unmapped; two
--        codes are both named; the owner of the table is refused too (every role); a refused invoice stays a draft
--   CN   the same for a credit note, including one that corrects an invoice issued while the switch was off
--   ISO  another tenant's mapping is invisible and does not map this tenant's code
--   STAMP the database records who changed a mapping row and when, whatever the client sends (review point 3)
--
-- FIXTURES run as postgres and are rolled back. Drafts carry their number, date and issued_at already, as in
-- fin_issued_invoice_seal.test.sql: the issued-shape check binds only an issued row, and issuing is then the one
-- UPDATE the service makes. Seats: cm_owner owner · cm_acm lsp_account_manager · cm_fin lsp_accounts (invoices.create)
-- · cm_view lsp_viewer · cm_owner_b owner of the second tenant.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(47);

select tests.create_supabase_user('cm_owner',   'cm_owner@test.com');
select tests.create_supabase_user('cm_acm',     'cm_acm@test.com');
select tests.create_supabase_user('cm_fin',     'cm_fin@test.com');
select tests.create_supabase_user('cm_view',    'cm_view@test.com');
select tests.create_supabase_user('cm_owner_b', 'cm_owner_b@test.com');
set local role postgres;

select public.create_team_account('Cm Team'::text, tests.get_supabase_uid('cm_owner'));
select public.create_team_account('Cm B'::text,    tests.get_supabase_uid('cm_owner_b'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cm_acm'),  makerkit.get_account_id_by_slug('cm-team'), 'lsp_account_manager'),
  (tests.get_supabase_uid('cm_fin'),  makerkit.get_account_id_by_slug('cm-team'), 'lsp_accounts'),
  (tests.get_supabase_uid('cm_view'), makerkit.get_account_id_by_slug('cm-team'), 'lsp_viewer')
on conflict (user_id, account_id) do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('cm-team'), tests.get_supabase_uid('cm_owner_b'), 'Cm Customer', 'CM-1');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('cm-team'), 'CM/MAA/26/910001', cr.id, 'Cm Shipper', 'Cm Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr where cr.customer_code = 'CM-1';

-- the drafts, each with its number already on it, one line per listed code
--   OFF1 FREIGHT and OFF2 HALTING are issued with the switch OFF; OFF2 is then credited (CN)
--   IGST FREIGHT · CGST FREIGHT (same state) · BLANK DOCKET · TWO HANDLING+PACKING · PG LOADING
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('cm-team'), 'individual', 'draft', v.num, '2026-27', current_date, cr.id,
       'Tamil Nadu', case when v.gst = 'igst' then 'Karnataka' else 'Tamil Nadu' end, case when v.gst = 'igst' then 'Karnataka' else 'Tamil Nadu' end,
       v.gst::public.gst_type, v.taxable,
       case when v.gst = 'cgst_sgst' then v.taxable * 9 / 100 else 0 end, case when v.gst = 'cgst_sgst' then v.taxable * 9 / 100 else 0 end,
       case when v.gst = 'igst' then v.taxable * 18 / 100 else 0 end, v.taxable * 18 / 100, v.taxable * 118 / 100, now()
  from public.customer_relationships cr,
       (values ('CM/INV/OFF1', 'igst', 100000), ('CM/INV/OFF2', 'igst', 100000), ('CM/INV/IGST', 'igst', 200000),
               ('CM/INV/CGST', 'cgst_sgst', 300000), ('CM/INV/BLANK', 'igst', 400000), ('CM/INV/TWO', 'igst', 500000),
               ('CM/INV/PG', 'igst', 600000)) as v(num, gst, taxable)
 where cr.customer_code = 'CM-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description,
  sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, cgst_paise, sgst_paise, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, l.no, l.code, l.code, '996531', 1, 'SHIPMENT', l.taxable, l.taxable, false, 18,
       case when ci.gst_type = 'cgst_sgst' then l.taxable * 9 / 100 else 0 end, case when ci.gst_type = 'cgst_sgst' then l.taxable * 9 / 100 else 0 end,
       case when ci.gst_type = 'igst' then l.taxable * 18 / 100 else 0 end, l.taxable * 118 / 100
  from public.customer_invoices ci
  join (values ('CM/INV/OFF1', 1, 'FREIGHT', 100000), ('CM/INV/OFF2', 1, 'HALTING', 100000), ('CM/INV/IGST', 1, 'FREIGHT', 200000),
               ('CM/INV/CGST', 1, 'FREIGHT', 300000), ('CM/INV/BLANK', 1, 'DOCKET', 400000),
               ('CM/INV/TWO', 1, 'HANDLING', 250000), ('CM/INV/TWO', 2, 'PACKING', 250000), ('CM/INV/PG', 1, 'LOADING', 600000))
       as l(num, no, code, taxable) on l.num = ci.invoice_number
  join public.house_records hr on hr.lr_number = 'CM/MAA/26/910001';

-- ═════════ S · the shape ═════════
select has_table('public', 'cw1_charge_mappings', 'S-01: the charge-code mapping table exists');
select has_table('public', 'cw1_ledger_mappings', 'S-02: the ledger mapping table exists');
select is((select bool_and(relrowsecurity) from pg_class where oid in ('public.cw1_charge_mappings'::regclass, 'public.cw1_ledger_mappings'::regclass)), true,
  'S-03: row level security is on for both');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('cw1_charge_mappings', 'cw1_ledger_mappings') and permissive = 'RESTRICTIVE'
              and policyname like '%\_write\_gate\_%' and (coalesce(qual, '') || coalesce(with_check, '')) like '%reference_data.manage%'), 6,
  'S-04: three restrictive write gates on each table, each on reference_data.manage');
select is(has_table_privilege('authenticated', 'public.cw1_charge_mappings', 'TRUNCATE') or has_table_privilege('authenticated', 'public.cw1_ledger_mappings', 'TRUNCATE'),
  false, 'S-05: authenticated holds no TRUNCATE on either table (isolation-convention 2.3)');
select is((select count(*)::int from pg_trigger where not tgisinternal and tgname in ('customer_invoices_cw1_mapping_guard', 'credit_notes_cw1_mapping_guard')), 2,
  'S-06: the guard is on both document tables');

-- ═════════ FN · the switch ═════════
select is(public.cw1_mapping_enforced(makerkit.get_account_id_by_slug('cm-team')), false,
  'FN-01: with no tenant_config row the guard is off');

-- ═════════ OFF · switch off: nothing changes ═════════
select makerkit.authenticate_as('cm_fin');
select lives_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/OFF1'$$,
  'OFF-01: with the switch off, an invoice whose code has no mapping issues exactly as before');
select lives_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/OFF2'$$,
  'OFF-02: and so does a second one (the invoice the credit note below corrects)');
set local role postgres;
select is((select count(*)::int from public.customer_invoices where invoice_number in ('CM/INV/OFF1', 'CM/INV/OFF2') and status = 'issued'), 2,
  'OFF-03: both are issued');

insert into public.tenant_config (account_id, key, value)
values (makerkit.get_account_id_by_slug('cm-team'), 'cw1.mapping_enforced', 'true'::jsonb);
select is(public.cw1_mapping_enforced(makerkit.get_account_id_by_slug('cm-team')), true, 'FN-02: the JSON boolean true switches it on');

-- ═════════ GT · who may write the mapping ═════════
select makerkit.authenticate_as('cm_fin');
select throws_ok(
  $$insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code) values (makerkit.get_account_id_by_slug('cm-team'), 'sell', 'FREIGHT', 'X')$$,
  '42501', null, 'GT-01: the finance seat (lsp_accounts, no reference_data.manage) cannot write a mapping');
set local role postgres;
select makerkit.authenticate_as('cm_view');
select throws_ok(
  $$insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code) values (makerkit.get_account_id_by_slug('cm-team'), 'sell', 'FREIGHT', 'X')$$,
  '42501', null, 'GT-02: nor can a read-only seat');
set local role postgres;
select makerkit.authenticate_as('cm_acm');
select lives_ok(
  $$insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, agreed_by, agreed_on)
    values (makerkit.get_account_id_by_slug('cm-team'), 'sell', 'FREIGHT', 'FRT', '4100', 'GST18-L', 'Cm Finance', current_date)$$,
  'GT-03: the account manager (reference_data.manage) writes FREIGHT: charge code, ledger and the same-state tax code only');
select lives_ok(
  $$insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger) values (makerkit.get_account_id_by_slug('cm-team'), 'receivable', '1200')$$,
  'GT-04: and a ledger mapping');
set local role postgres;
select makerkit.authenticate_as('cm_view');
select is(trz_wg.try($$update public.cw1_charge_mappings set cw1_ledger = '9999'$$), 'rows:0', 'GT-05: a read-only seat cannot change a mapping (0 rows)');
select is(trz_wg.try($$delete from public.cw1_ledger_mappings$$), 'rows:0', 'GT-06: nor delete a ledger mapping (0 rows)');
set local role postgres;
select makerkit.authenticate_as('cm_fin');
select is((select count(*)::int from public.cw1_charge_mappings), 1, 'GT-07: the finance seat reads the mapping, to see why an invoice is refused');
select throws_ok(
  $$insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger) values (makerkit.get_account_id_by_slug('cm-team'), 'payable', '2100')$$,
  '42501', null, 'GT-08: and cannot write a ledger mapping');

-- ═════════ ON · switch on: the guard ═════════
-- (still the finance seat, the one that issues invoices)
select throws_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/IGST'$$,
  'FN019', null, 'ON-01: FREIGHT has no IGST tax code, so an other-state invoice carrying it is refused');
select throws_like($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/IGST'$$,
  '%charge code FREIGHT has no CargoWise One mapping for IGST (other state) tax%', 'ON-02: and the refusal names the code and the tax case');
select lives_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/CGST'$$,
  'ON-03: a same-state invoice with the same code issues: the tax code for the document''s OWN case is what counts');
set local role postgres;
select makerkit.authenticate_as('cm_acm');
update public.cw1_charge_mappings set cw1_tax_code_igst = 'IGST18-L' where trizel_code = 'FREIGHT';
insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
values (makerkit.get_account_id_by_slug('cm-team'), 'sell', 'DOCKET', 'DKT', '   ', 'GST18-L', 'IGST18-L');
set local role postgres;
select makerkit.authenticate_as('cm_fin');
select lives_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/IGST'$$,
  'ON-04: once the IGST tax code is added, the refused invoice issues');
select throws_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/BLANK'$$,
  'FN019', null, 'ON-05: a mapping whose ledger is blank is not a mapping');
select throws_like($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/TWO'$$,
  '%charge codes HANDLING, PACKING have no CargoWise One mapping%', 'ON-06: two unmapped codes are both named, in order');
set local role postgres;
select throws_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/PG'$$,
  'FN019', null, 'ON-07: the owner of the table is refused too: the guard is the floor for every role');
select is((select count(*)::int from public.customer_invoices where invoice_number in ('CM/INV/BLANK', 'CM/INV/TWO', 'CM/INV/PG') and status = 'draft'), 3,
  'ON-08: every refused invoice is still a draft');
select is(public.cw1_unmapped_charge_codes(makerkit.get_account_id_by_slug('cm-team'), 'igst', array['FREIGHT', 'LOADING', 'DOCKET', 'LOADING']),
  array['DOCKET', 'LOADING'], 'ON-09: the question the services ask returns the unmapped codes, distinct and sorted');
select is(public.cw1_unmapped_charge_codes(makerkit.get_account_id_by_slug('cm-team'), 'igst', array['FREIGHT']), '{}'::text[],
  'ON-10: and an empty array when every code is mapped');

-- ═════════ CN · a credit note ═════════
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise,
  credit_note_number, financial_year, credit_note_date, issued_at)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'full', 'duplicate_invoice', 'Raised twice',
       ci.origin_state, ci.destination_state, ci.place_of_supply, ci.gst_type, 100000, 0, 18000, 18000, 118000,
       'CM/CRN/0001', '2026-27', current_date, now()
  from public.customer_invoices ci where ci.invoice_number = 'CM/INV/OFF2';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no,
  charge_code, description, sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT', 100000, false, 18, 18000, 118000
  from public.credit_notes cn join public.customer_invoice_lines cil on cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1
 where cn.credit_note_number = 'CM/CRN/0001';
select makerkit.authenticate_as('cm_fin');
select throws_like($$update public.credit_notes set status = 'issued' where credit_note_number = 'CM/CRN/0001'$$,
  'This credit note cannot be finalised: charge code HALTING%', 'CN-01: a credit note carrying an unmapped code is refused the same way');
set local role postgres;
select makerkit.authenticate_as('cm_acm');
insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
values (makerkit.get_account_id_by_slug('cm-team'), 'sell', 'HALTING', 'HLT', '4110', 'GST18-L', 'IGST18-L');
set local role postgres;
select makerkit.authenticate_as('cm_fin');
select lives_ok($$update public.credit_notes set status = 'issued' where credit_note_number = 'CM/CRN/0001'$$,
  'CN-02: and issues once the code is mapped');
set local role postgres;

-- ═════════ ISO · another tenant ═════════
insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
values (makerkit.get_account_id_by_slug('cm-b'), 'sell', 'LOADING', 'LDG', '4120', 'GST18-L', 'IGST18-L');
select makerkit.get_account_id_by_slug('cm-b') as cm_b \gset
select makerkit.authenticate_as('cm_fin');
select is((select count(*)::int from public.cw1_charge_mappings where account_id = :'cm_b'::uuid), 0,
  'ISO-01: a seat of this tenant reads none of the other tenant''s mapping');
set local role postgres;
select makerkit.authenticate_as('cm_acm');
select throws_ok(
  format($$insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code) values (%L::uuid, 'sell', 'FREIGHT', 'X')$$, :'cm_b'),
  '42501', null, 'ISO-02: nor writes a mapping into it, whatever its permissions here');
set local role postgres;
select is(public.cw1_unmapped_charge_codes(makerkit.get_account_id_by_slug('cm-team'), 'igst', array['LOADING']), array['LOADING'],
  'ISO-03: the other tenant''s LOADING mapping does not map this tenant''s LOADING');
select throws_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/PG'$$,
  'FN019', null, 'ISO-04: so this tenant''s LOADING invoice is still refused');

-- ═════════ UP · a Trizel code is upper case, as dom011 requires (Vishnu's review point 4) ═════════
select throws_ok(
  format($$insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code) values (%L::uuid, 'sell', 'Freight', 'FRT')$$,
         makerkit.get_account_id_by_slug('cm-team')),
  '23514', null, 'UP-01: a mapping loaded as Freight is refused, so no row is kept that never matches the FREIGHT on a line');

-- ═════════ HLP · the guard reads through one definer helper with an account check (review point 5) ═════════
select is((select (tgtype & 22) = 22 from pg_trigger where tgname = 'customer_invoices_cw1_mapping_guard')
          and (select (tgtype & 22) = 22 from pg_trigger where tgname = 'credit_notes_cw1_mapping_guard'), true,
  'HLP-01: both guards fire BEFORE INSERT OR UPDATE');
select makerkit.authenticate_as('cm_fin');
select is(public.trz_cw1_unmapped_on_document(makerkit.get_account_id_by_slug('cm-team'), 'invoice',
            (select id from public.customer_invoices where invoice_number = 'CM/INV/PG'), 'igst'),
  array['LOADING'], 'HLP-02: a staff seat asking about its own invoice gets the code the guard refuses');
set local role postgres;
select makerkit.authenticate_as('cm_owner_b');
select throws_ok(
  format($$select public.trz_cw1_unmapped_on_document(%L::uuid, 'invoice', (select id from public.customer_invoices where invoice_number = 'CM/INV/PG'), 'igst')$$,
         makerkit.get_account_id_by_slug('cm-team')),
  '42501', null, 'HLP-03: a seat with no role on the account is refused, though the helper runs as its owner');
set local role postgres;
select throws_ok(
  format($$select public.trz_cw1_unmapped_on_document(%L::uuid, 'quote', gen_random_uuid(), 'igst')$$, makerkit.get_account_id_by_slug('cm-team')),
  '22023', null, 'HLP-04: an unknown document kind is refused rather than read as mapped');

-- ═════════ FN · the switch reads only a JSON boolean ═════════
insert into public.tenant_config (account_id, key, value) values (:'cm_b'::uuid, 'cw1.mapping_enforced', '"yes"'::jsonb);
select is(public.cw1_mapping_enforced(:'cm_b'::uuid), false, 'FN-03: a value that is not the JSON boolean true leaves the guard off');
update public.tenant_config set value = 'false'::jsonb where account_id = makerkit.get_account_id_by_slug('cm-team') and key = 'cw1.mapping_enforced';
select is(public.cw1_mapping_enforced(makerkit.get_account_id_by_slug('cm-team')), false, 'FN-04: false switches it off again');
select lives_ok($$update public.customer_invoices set status = 'issued' where invoice_number = 'CM/INV/PG'$$,
  'FN-05: and the refused invoice then issues: the switch is the only thing standing');

-- ═════════ STAMP · the database records who changed a mapping and when (review point 3) ═════════
-- cm_acm holds reference_data.manage; each write supplies someone else's id and an old time, which must not stick.
select makerkit.authenticate_as('cm_acm');
insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, updated_by, updated_at)
values (makerkit.get_account_id_by_slug('cm-team'), 'buy', 'AIR_FREIGHT', 'AFR', tests.get_supabase_uid('cm_owner'), '2000-01-01');
set local role postgres;
select is((select updated_by from public.cw1_charge_mappings where trizel_code = 'AIR_FREIGHT' and side = 'buy'),
  tests.get_supabase_uid('cm_acm'), 'STAMP-01: an insert records the signed-in seat as updated_by, not the id the client sent');
select makerkit.authenticate_as('cm_acm');
update public.cw1_charge_mappings
   set cw1_ledger = '5100', updated_by = tests.get_supabase_uid('cm_owner'), updated_at = '2000-01-01', created_at = '2000-01-01'
 where trizel_code = 'AIR_FREIGHT' and side = 'buy';
set local role postgres;
select is((select updated_by = tests.get_supabase_uid('cm_acm') and updated_at = now()
             from public.cw1_charge_mappings where trizel_code = 'AIR_FREIGHT' and side = 'buy'), true,
  'STAMP-02: an update records the seat and the time of the write, whatever updated_by and updated_at it supplies');
select isnt((select created_at from public.cw1_charge_mappings where trizel_code = 'AIR_FREIGHT' and side = 'buy'),
  '2000-01-01'::timestamptz, 'STAMP-03: and created_at keeps its first value');
select makerkit.authenticate_as('cm_acm');
insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger, updated_by)
values (makerkit.get_account_id_by_slug('cm-team'), 'payable', '2100', tests.get_supabase_uid('cm_owner'));
set local role postgres;
select is((select updated_by from public.cw1_ledger_mappings where item = 'payable' and account_id = makerkit.get_account_id_by_slug('cm-team')),
  tests.get_supabase_uid('cm_acm'), 'STAMP-04: the ledger mapping is stamped the same way');

select * from finish();
ROLLBACK;
