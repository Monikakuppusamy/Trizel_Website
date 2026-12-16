-- ============================================================================
-- Migrations 011-014 · finance chain isolation + the business-rule constraints, pgTAP
-- ============================================================================
-- charge_tax_attributes, lr_charge_lines, lr_cost_lines, customer_invoices,
-- customer_invoice_lines, invoice_lr_links, invoice_number_counters, spend_drawdown_ledger:
-- reachable within one account, unreachable across accounts under the authenticated role;
-- disbursement_zero_gst throws; the ledger is append-only; numbering is gapless.
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(43);

select tests.create_supabase_user('fin_iso_a', 'fin_iso_a@test.com');
select tests.create_supabase_user('fin_iso_b', 'fin_iso_b@test.com');
set local role postgres;

-- structural: the four-verb template on every table, append-only on the ledger
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='charge_tax_attributes'), 4, 'ST-01: charge_tax_attributes has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='lr_charge_lines'), 4, 'ST-02: lr_charge_lines has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='lr_cost_lines'), 4, 'ST-03: lr_cost_lines has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_invoices'), 4, 'ST-04: customer_invoices has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='customer_invoice_lines'), 4, 'ST-05: customer_invoice_lines has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='invoice_lr_links'), 4, 'ST-06: invoice_lr_links has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='invoice_number_counters'), 4, 'ST-07: invoice_number_counters has 4 policies');
select is((select count(*)::int from pg_policies where permissive='PERMISSIVE' and schemaname='public' and tablename='spend_drawdown_ledger'), 1,
  'ST-08: spend_drawdown_ledger has exactly a SELECT policy: append-only by absence of UPDATE/DELETE, and since dom144 (TRZ-197) written only by the two SECURITY DEFINER drawdown functions');
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
  and c.relname in ('charge_tax_attributes','lr_charge_lines','lr_cost_lines','customer_invoices','customer_invoice_lines','invoice_lr_links','invoice_number_counters','spend_drawdown_ledger')),
  'ST-09: RLS is enabled on all 8 finance tables');

-- fixtures for account A (personal account: account id = user id)
-- 9 until wave 5; 11 since, because FIN-1B and FIN-10 each added one: credit_note.number_format
-- (its own consecutive serial, never the invoice counter) and ar.credit_days (the payment term the
-- tracker ages against). Asserted as a COUNT deliberately, so a key added without a decision fails here.
select is(public.seed_default_finance_config(tests.get_supabase_uid('fin_iso_a')), 11, 'FX-01: seed_default_finance_config writes the 11 finance keys');
select is(public.seed_default_charge_tax_attributes(tests.get_supabase_uid('fin_iso_a')), 13, 'FX-02: seed_default_charge_tax_attributes writes the 13 docs/01 §13.2 codes');
select is(public.seed_default_charge_tax_attributes(tests.get_supabase_uid('fin_iso_a')), 0, 'FX-03: the attribute seed is idempotent');
select is((select gst_rate_pct from public.charge_tax_attributes where account_id=tests.get_supabase_uid('fin_iso_a') and charge_code='FREIGHT'),
  (select (value #>> '{}')::numeric(5,2) from public.tenant_config where account_id=tests.get_supabase_uid('fin_iso_a') and key='gst.default_rate_pct'),
  'FX-04: the seeded rate is the account''s gst.default_rate_pct, not a literal in the function');
select is((select count(*)::int from public.charge_tax_attributes where account_id=tests.get_supabase_uid('fin_iso_a') and is_disbursement), 1, 'FX-05: exactly one disbursement code (MATHADI)');

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('fin_iso_a'), tests.get_supabase_uid('fin_iso_a'), 'PgTap Fin Cust', 'PGT-FIN');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, status, origin_state, destination_state, chargeable_weight)
select tests.get_supabase_uid('fin_iso_a'), 'BLIS/MAA/26/910001', id, 'PgTap Consignor', 'PgTap Consignee', 'pod_received', 'Tamil Nadu', 'Karnataka', 64
from public.customer_relationships where customer_code='PGT-FIN';

insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
select tests.get_supabase_uid('fin_iso_a'), id, 1, 'FREIGHT', 'Air freight', '996531', false, 64, 'KG', 8500, 544000 from public.house_records where lr_number='BLIS/MAA/26/910001';
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
select tests.get_supabase_uid('fin_iso_a'), id, 2, 'MATHADI', 'Mathadi (disbursement)', null, true, 1, 'SHIPMENT', 15000, 15000 from public.house_records where lr_number='BLIS/MAA/26/910001';
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise, vendor_name)
select tests.get_supabase_uid('fin_iso_a'), id, 1, 'AIR_FREIGHT', 'Airline freight', 64, 'KG', 4800, 307200, 'PgTap Airline' from public.house_records where lr_number='BLIS/MAA/26/910001';

insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select tests.get_supabase_uid('fin_iso_a'), 'individual', 'draft', id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 544000, 15000, 97920, 97920, 656920
from public.customer_relationships where customer_code='PGT-FIN';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select tests.get_supabase_uid('fin_iso_a'), i.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 64, 'KG', 8500, 544000, false, 18, 97920, 641920
from public.customer_invoices i, public.house_records hr where hr.lr_number='BLIS/MAA/26/910001';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select tests.get_supabase_uid('fin_iso_a'), i.id, hr.id from public.customer_invoices i, public.house_records hr where hr.lr_number='BLIS/MAA/26/910001';

insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date)
select tests.get_supabase_uid('fin_iso_a'), id, 'PO-PGTAP-FIN', 50000, current_date, current_date + 30 from public.customer_relationships where customer_code='PGT-FIN';
-- (a draw names its invoice since dom186: the draft invoice above, billed to the authorisation's customer)
insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select tests.get_supabase_uid('fin_iso_a'), sa.id, (select i.id from public.customer_invoices i where i.account_id = sa.account_id and i.billing_customer_id = sa.customer_id),
       'draw', 656920, 5000000 - 656920 from public.spend_authorisations sa where sa.po_number='PO-PGTAP-FIN';

-- the business-rule constraints (as postgres, so the failure is the CHECK and not RLS)
select throws_ok(
  $q$ insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, line_total_paise)
      select tests.get_supabase_uid('fin_iso_a'), i.id, hr.id, 9, 'MATHADI', 'Mathadi', 1, 'SHIPMENT', 15000, 15000, true, 18, 15000
      from public.customer_invoices i, public.house_records hr where hr.lr_number='BLIS/MAA/26/910001' $q$,
  '23514', 'new row for relation "customer_invoice_lines" violates check constraint "disbursement_zero_gst"',
  'RULE-01: disbursement_zero_gst throws: a disbursement line with an 18% rate is refused (docs/05 §6.4)');
select throws_ok(
  $q$ insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
      select tests.get_supabase_uid('fin_iso_a'), i.id, hr.id, 9, 'MATHADI', 'Mathadi', 1, 'SHIPMENT', 15000, 15000, true, 0, 2700, 17700
      from public.customer_invoices i, public.house_records hr where hr.lr_number='BLIS/MAA/26/910001' $q$,
  '23514', null, 'RULE-02: a disbursement line carrying a tax amount is refused');
select throws_ok(
  format($q$ insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct, is_disbursement)
             values (%L, 'MATHADI2', 'x', null, 18, true) $q$, tests.get_supabase_uid('fin_iso_a')),
  '23514', null, 'RULE-03: a disbursement charge code cannot carry a GST rate (charge_tax_attributes_disbursement_shape)');
select throws_ok(
  format($q$ insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct, is_disbursement)
             values (%L, 'NOSAC', 'x', null, 18, false) $q$, tests.get_supabase_uid('fin_iso_a')),
  '23514', null, 'RULE-04: a taxable charge code must carry a SAC');
select throws_ok(
  format($q$ insert into public.customer_invoices (account_id, kind, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
             select %L, 'individual', id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100, 18, 18, 999 from public.customer_relationships where customer_code='PGT-FIN' $q$,
         tests.get_supabase_uid('fin_iso_a')),
  '23514', null, 'RULE-05: invoice totals must tie (grand = taxable + disbursement + tax)');
select throws_ok(
  format($q$ insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
             select %L, i.id, hr.id from public.customer_invoices i, public.house_records hr where hr.lr_number='BLIS/MAA/26/910001' $q$,
         tests.get_supabase_uid('fin_iso_a')),
  '23505', null, 'RULE-06: an LR cannot be linked to a second invoice');
select throws_ok(
  format($q$ select public.seed_default_charge_tax_attributes(%L) $q$, tests.get_supabase_uid('fin_iso_b')),
  'FN003', null, 'RULE-07: seeding charge attributes for an account without gst.default_rate_pct fails loudly (no compiled-in 18)');

-- owner (account A) sees its rows and can number invoices gaplessly
select makerkit.authenticate_as('fin_iso_a');
select is((select count(*)::int from public.charge_tax_attributes), 13, 'POS-01: owner sees the 13 charge tax attributes');
select is((select count(*)::int from public.lr_charge_lines), 2, 'POS-02: owner sees the charge lines');
select is((select count(*)::int from public.lr_cost_lines), 1, 'POS-03: owner sees the cost line');
select is((select count(*)::int from public.customer_invoices), 1, 'POS-04: owner sees the invoice');
select is((select count(*)::int from public.customer_invoice_lines), 1, 'POS-05: owner sees the invoice line');
select is((select count(*)::int from public.invoice_lr_links), 1, 'POS-06: owner sees the LR link');
select is((select count(*)::int from public.spend_drawdown_ledger), 1, 'POS-07: owner sees the ledger row');
select is(public.next_invoice_seq(tests.get_supabase_uid('fin_iso_a'), '2026-27'), 1, 'NUM-01: first number of the financial year is 1');
select is(public.next_invoice_seq(tests.get_supabase_uid('fin_iso_a'), '2026-27'), 2, 'NUM-02: the next is 2 (gapless per account + FY)');
select is(public.next_invoice_seq(tests.get_supabase_uid('fin_iso_a'), '2027-28'), 1, 'NUM-03: a new financial year restarts at 1');

-- the ledger is append-only even for its owner
select throws_ok($q$ update public.spend_drawdown_ledger set amount_paise = 1 where true $q$, '42501', null,
  'LEDGER-01: UPDATE on spend_drawdown_ledger is DENIED (no grant, no policy): append-only');
select throws_ok($q$ delete from public.spend_drawdown_ledger where true $q$, '42501', null,
  'LEDGER-02: DELETE on spend_drawdown_ledger is DENIED (no grant, no policy): append-only');

-- the other account sees nothing and cannot write into account A
select makerkit.authenticate_as('fin_iso_b');
select is((select count(*)::int from public.charge_tax_attributes), 0, 'NEG-01: other account sees zero charge tax attributes');
select is((select count(*)::int from public.lr_charge_lines), 0, 'NEG-02: other account sees zero charge lines');
select is((select count(*)::int from public.lr_cost_lines), 0, 'NEG-03: other account sees zero cost lines (buy side stays internal)');
select is((select count(*)::int from public.customer_invoices), 0, 'NEG-04: other account sees zero invoices');
select is((select count(*)::int from public.customer_invoice_lines), 0, 'NEG-05: other account sees zero invoice lines');
select is((select count(*)::int from public.invoice_lr_links), 0, 'NEG-06: other account sees zero LR links');
select is((select count(*)::int from public.invoice_number_counters), 0, 'NEG-07: other account sees zero number counters');
select is((select count(*)::int from public.spend_drawdown_ledger), 0, 'NEG-08: other account sees zero ledger rows');
select throws_ok(
  format($q$ insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, quantity, unit, rate_paise, amount_paise)
             values (%L, (select id from public.house_records where lr_number='BLIS/MAA/26/910001'), 7, 'FREIGHT', 'forged', 1, 'SHIPMENT', 1, 1) $q$,
         tests.get_supabase_uid('fin_iso_a')),
  '42501', 'new row violates row-level security policy for table "lr_charge_lines"',
  'NEG-09: cannot add a charge line into another account');
select throws_ok(
  format($q$ insert into public.customer_invoices (account_id, kind, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type)
             values (%L, 'individual', (select id from public.customer_relationships where customer_code='PGT-FIN'), 'x', 'y', 'y', 'igst') $q$,
         tests.get_supabase_uid('fin_iso_a')),
  '42501', 'new row violates row-level security policy for table "customer_invoices"',
  'NEG-10: cannot create an invoice in another account');

select * from finish();
ROLLBACK;
