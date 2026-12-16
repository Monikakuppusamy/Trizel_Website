-- ============================================================================
-- dom125 · the reporting projection: writes are gated · pgTAP
-- ============================================================================
-- THE CLAIM, per table and per command: a seat that holds neither reports.rebuild nor invoices.process is REFUSED when it runs the
-- statement directly against the database as role authenticated, and a seat that holds either is ADMITTED. Six tables (rpt_shipment_facts,
-- rpt_invoice_facts, rpt_invoice_lr_facts, rpt_cost_facts, rpt_po_facts, rpt_projection_state), three commands. The case
-- runner, the meaning of 'refused' and 'rows:0', and why every refusal is followed by an admitted control, are in
-- testlib/write_gate.sql and in fin_write_gates.test.sql.
--
-- A 'rows:0' ONLY MEANS "THE GATE REFUSED" IF THE SEAT COULD HAVE SEEN THE ROW. These tables already carry restrictive SELECT
-- gates (dom064, dom113), and a seat that cannot read a row also changes none of it. So the seats chosen to be refused an
-- UPDATE or a DELETE of a fact table are the ones that CAN read it (the read-only seat holds reports.view), and the SEE group
-- below reads the specimen rows as that seat first. A driver reads none of the five fact tables, so it is used for INSERT
-- (refused by WITH CHECK whatever it can see) and for rpt_projection_state, which has no visibility gate and which a driver
-- does read.
--
-- THE PROJECTOR IS THE REAL WRITER. rpt_refresh_reporting_projection and rpt_consume_events are SECURITY INVOKER, so they write
-- the six tables as the seat that calls them. The PJ group calls them as seats, and a seat without the permission is refused
-- at the first projection write, which is the point of gating the tables and not only the functions. Only seats that can READ
-- the fact tables appear as refused in it: the projector writes by upsert, and an INSERT ... ON CONFLICT DO UPDATE also has to
-- pass the SELECT policy for the row (measured: a driver's rebuild is refused by rpt_shipment_facts_gp_visibility on the
-- ungated tables), so a driver's refusal would be the visibility gate's and would not move when this gate does.
--
-- THE TWO FINANCE ROLES AND THE MANAGEMENT ROLE ARE HERE ON PURPOSE. The staff routes admit the personas operations, supervisor and
-- finance, and the registry requires reports.rebuild, which lsp_accounts and lsp_billing_specialist do not hold and lsp_management
-- does (dom125 header). The gate is the union of the two, so each leg is pinned by a seat that holds only that leg: the finance
-- seats are ADMITTED through invoices.process (they do not hold reports.rebuild) and the management seat is ADMITTED through
-- reports.rebuild (it does not hold invoices.process). Settling the difference, either way, is a visible edit to this file.
--
-- THE SEATS are the platform's real roles:
--   rw_owner owner · rw_ops lsp_operations_manager · rw_acm lsp_account_manager · rw_mgmt lsp_management
--   rw_fin lsp_accounts · rw_bill lsp_billing_specialist · rw_view lsp_viewer · rw_drv lsp_driver
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(107);

select tests.create_supabase_user('rw_owner', 'rw_owner@test.com');
select tests.create_supabase_user('rw_ops',   'rw_ops@test.com');
select tests.create_supabase_user('rw_acm',   'rw_acm@test.com');
select tests.create_supabase_user('rw_mgmt',  'rw_mgmt@test.com');
select tests.create_supabase_user('rw_fin',   'rw_fin@test.com');
select tests.create_supabase_user('rw_bill',  'rw_bill@test.com');
select tests.create_supabase_user('rw_view',  'rw_view@test.com');
select tests.create_supabase_user('rw_drv',   'rw_drv@test.com');
set local role postgres;

select public.create_team_account('Rw Rpt'::text, tests.get_supabase_uid('rw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rw_owner'), makerkit.get_account_id_by_slug('rw-rpt'), 'owner'),
  (tests.get_supabase_uid('rw_ops'),   makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('rw_acm'),   makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_account_manager'),
  (tests.get_supabase_uid('rw_mgmt'),  makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_management'),
  (tests.get_supabase_uid('rw_fin'),   makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_accounts'),
  (tests.get_supabase_uid('rw_bill'),  makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_billing_specialist'),
  (tests.get_supabase_uid('rw_view'),  makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_viewer'),
  (tests.get_supabase_uid('rw_drv'),   makerkit.get_account_id_by_slug('rw-rpt'), 'lsp_driver')
on conflict (user_id, account_id) do nothing;

-- the source rows the real projector turns into facts: a customer, three LRs, a cost line on LR3, a draft invoice carrying its
-- number with its line and its link to LR1, and a blanket PO. LR2 and LR3 are the specimens the UPDATE and DELETE probes target.
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('rw-rpt'), tests.get_supabase_uid('rw_drv'), 'Rw Customer', 'RW-1');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('rw-rpt'), 'RW/MAA/26/' || (840000 + n), cr.id, 'Rw Shipper', 'Rw Receiver',
       'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'RW-1';
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'AIR_FREIGHT', 'Airline', 60000, 60000 from public.house_records hr where hr.lr_number = 'RW/MAA/26/840003';
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('rw-rpt'), 'individual', 'draft', 'RW/INV/26-27/00001', '2026-27', current_date, cr.id,
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 100000, 18000, 18000, 118000, now()
  from public.customer_relationships cr where cr.customer_code = 'RW-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', 100000, 100000, false, 18, 18000, 118000
  from public.customer_invoices ci, public.house_records hr where ci.invoice_number = 'RW/INV/26-27/00001' and hr.lr_number = 'RW/MAA/26/840001';
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id from public.customer_invoices ci, public.house_records hr
 where ci.invoice_number = 'RW/INV/26-27/00001' and hr.lr_number = 'RW/MAA/26/840001';
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('rw-rpt'), cr.id, 'RW-PO-1', 1000.00, current_date - 30, current_date + 300, 'active', 80
  from public.customer_relationships cr where cr.customer_code = 'RW-1';

-- the projection, built by the product's own function as the connecting role (a policy to authenticated does not bind it)
select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'));

-- ═════════ FIX · the fixtures are real, or nothing below proves anything ═════════
select is((select count(*)::int from public.rpt_shipment_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 3, 'FIX-SF: the projector left 3 row(s) in rpt_shipment_facts for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.rpt_invoice_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'FIX-IF: the projector left 1 row(s) in rpt_invoice_facts for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.rpt_invoice_lr_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'FIX-IL: the projector left 1 row(s) in rpt_invoice_lr_facts for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.rpt_cost_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'FIX-CF: the projector left 1 row(s) in rpt_cost_facts for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.rpt_po_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'FIX-PF: the projector left 1 row(s) in rpt_po_facts for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'FIX-PS: the projector left 1 row(s) in rpt_projection_state for the tenant, so a zero below is a refusal and not an empty table');

-- ═════════ SEE · the seats refused an UPDATE or a DELETE below can read the rows they are refused changing ═════════
select makerkit.authenticate_as('rw_view');
select is((select count(*)::int from public.rpt_shipment_facts), 3, 'SEE-01: a read-only seat (lsp_viewer, reports.view) reads the 3 row(s) of rpt_shipment_facts, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.rpt_invoice_facts), 1, 'SEE-02: a read-only seat (lsp_viewer, reports.view) reads the 1 row(s) of rpt_invoice_facts, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.rpt_invoice_lr_facts), 1, 'SEE-03: a read-only seat (lsp_viewer, reports.view) reads the 1 row(s) of rpt_invoice_lr_facts, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.rpt_cost_facts), 1, 'SEE-04: a read-only seat (lsp_viewer, reports.view) reads the 1 row(s) of rpt_cost_facts, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.rpt_po_facts), 1, 'SEE-05: a read-only seat (lsp_viewer, reports.view) reads the 1 row(s) of rpt_po_facts, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.rpt_projection_state), 1, 'SEE-06: a read-only seat (lsp_viewer, reports.view) reads the 1 row(s) of rpt_projection_state, so its refusals below are the write gate and not the visibility gate');
set local role postgres;
select makerkit.authenticate_as('rw_drv');
select is((select count(*)::int from public.rpt_shipment_facts), 0, 'SEE-07: a driver (lsp_driver) reads 0 row(s) of rpt_shipment_facts: dom064 and dom113 hide it from the field, so a driver is used for INSERT only');
select is((select count(*)::int from public.rpt_invoice_facts), 0, 'SEE-08: a driver (lsp_driver) reads 0 row(s) of rpt_invoice_facts: dom064 and dom113 hide it from the field, so a driver is used for INSERT only');
select is((select count(*)::int from public.rpt_invoice_lr_facts), 0, 'SEE-09: a driver (lsp_driver) reads 0 row(s) of rpt_invoice_lr_facts: dom064 and dom113 hide it from the field, so a driver is used for INSERT only');
select is((select count(*)::int from public.rpt_cost_facts), 0, 'SEE-10: a driver (lsp_driver) reads 0 row(s) of rpt_cost_facts: dom064 and dom113 hide it from the field, so a driver is used for INSERT only');
select is((select count(*)::int from public.rpt_po_facts), 0, 'SEE-11: a driver (lsp_driver) reads 0 row(s) of rpt_po_facts: dom064 and dom113 hide it from the field, so a driver is used for INSERT only');
select is((select count(*)::int from public.rpt_projection_state), 1, 'SEE-12: a driver (lsp_driver) reads 1 row(s) of rpt_projection_state: which has no visibility gate, so a driver is a valid refused seat for it');
set local role postgres;

-- ═════════ rpt_shipment_facts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SF-IN-01', 'rw_view', 'refused', $$insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0101'::uuid, 'RW/PROBE/SF-01', now(), current_date, 'air_a2a', 'draft' from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write a shipment fact'),
  ('SF-IN-02', 'rw_fin', 'rows:1', $$insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0102'::uuid, 'RW/PROBE/SF-02', now(), current_date, 'air_a2a', 'draft' from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write a shipment fact (through invoices.process: the route admits persona finance)'),
  ('SF-IN-03', 'rw_drv', 'refused', $$insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0103'::uuid, 'RW/PROBE/SF-03', now(), current_date, 'air_a2a', 'draft' from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write a shipment fact'),
  ('SF-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0104'::uuid, 'RW/PROBE/SF-04', now(), current_date, 'air_a2a', 'draft' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write a shipment fact (the projector does, as the seat that rebuilds)'),
  ('SF-IN-05', 'rw_mgmt', 'rows:1', $$insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0105'::uuid, 'RW/PROBE/SF-05', now(), current_date, 'air_a2a', 'draft' from (select 1) as x$$, 'the management seat (lsp_management) is ADMITTED: write a shipment fact (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('SF-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SF-UP-01', 'rw_view', 'rows:0', $$update public.rpt_shipment_facts set commodity = 'gate probe 1' where lr_number = 'RW/MAA/26/840002' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change a shipment fact it can read'),
  ('SF-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_shipment_facts set commodity = 'gate probe 2' where lr_number = 'RW/MAA/26/840002' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('SF-UP-03', 'rw_ops', 'rows:1', $$update public.rpt_shipment_facts set commodity = 'gate probe 3' where lr_number = 'RW/MAA/26/840002' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('SF-UP-');

-- ═════════ rpt_invoice_facts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IF-IN-01', 'rw_view', 'refused', $$insert into public.rpt_invoice_facts (account_id, source_customer_invoice_id, kind, status, submission_status, source_created_at, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0201'::uuid, 'individual', 'draft', 'PENDING', now(), current_date from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write an invoice fact'),
  ('IF-IN-02', 'rw_fin', 'rows:1', $$insert into public.rpt_invoice_facts (account_id, source_customer_invoice_id, kind, status, submission_status, source_created_at, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0202'::uuid, 'individual', 'draft', 'PENDING', now(), current_date from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write an invoice fact (through invoices.process: the route admits persona finance)'),
  ('IF-IN-03', 'rw_drv', 'refused', $$insert into public.rpt_invoice_facts (account_id, source_customer_invoice_id, kind, status, submission_status, source_created_at, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0203'::uuid, 'individual', 'draft', 'PENDING', now(), current_date from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write an invoice fact'),
  ('IF-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_invoice_facts (account_id, source_customer_invoice_id, kind, status, submission_status, source_created_at, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0204'::uuid, 'individual', 'draft', 'PENDING', now(), current_date from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write an invoice fact (the projector does, as the seat that rebuilds)'),
  ('IF-IN-05', 'rw_mgmt', 'rows:1', $$insert into public.rpt_invoice_facts (account_id, source_customer_invoice_id, kind, status, submission_status, source_created_at, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0205'::uuid, 'individual', 'draft', 'PENDING', now(), current_date from (select 1) as x$$, 'the management seat (lsp_management) is ADMITTED: write an invoice fact (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('IF-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IF-UP-01', 'rw_view', 'rows:0', $$update public.rpt_invoice_facts set po_reference = 'gate probe 1' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change an invoice fact it can read'),
  ('IF-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_invoice_facts set po_reference = 'gate probe 2' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('IF-UP-03', 'rw_ops', 'rows:1', $$update public.rpt_invoice_facts set po_reference = 'gate probe 3' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('IF-UP-');

-- ═════════ rpt_invoice_lr_facts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IL-IN-01', 'rw_view', 'refused', $$insert into public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id, source_house_record_id, invoice_kind, invoice_status, lr_number, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0301'::uuid, '00000000-0000-4000-8000-0000000a0301'::uuid, 'individual', 'draft', 'RW/PROBE/IL-01', current_date from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write an (invoice, LR) fact'),
  ('IL-IN-02', 'rw_fin', 'rows:1', $$insert into public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id, source_house_record_id, invoice_kind, invoice_status, lr_number, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0302'::uuid, '00000000-0000-4000-8000-0000000a0302'::uuid, 'individual', 'draft', 'RW/PROBE/IL-02', current_date from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write an (invoice, LR) fact (through invoices.process: the route admits persona finance)'),
  ('IL-IN-03', 'rw_drv', 'refused', $$insert into public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id, source_house_record_id, invoice_kind, invoice_status, lr_number, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0303'::uuid, '00000000-0000-4000-8000-0000000a0303'::uuid, 'individual', 'draft', 'RW/PROBE/IL-03', current_date from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write an (invoice, LR) fact'),
  ('IL-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id, source_house_record_id, invoice_kind, invoice_status, lr_number, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0304'::uuid, '00000000-0000-4000-8000-0000000a0304'::uuid, 'individual', 'draft', 'RW/PROBE/IL-04', current_date from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write an (invoice, LR) fact (the projector does, as the seat that rebuilds)'),
  ('IL-IN-05', 'rw_mgmt', 'rows:1', $$insert into public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id, source_house_record_id, invoice_kind, invoice_status, lr_number, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0305'::uuid, '00000000-0000-4000-8000-0000000a0305'::uuid, 'individual', 'draft', 'RW/PROBE/IL-05', current_date from (select 1) as x$$, 'the management seat (lsp_management) is ADMITTED: write an (invoice, LR) fact (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('IL-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IL-UP-01', 'rw_view', 'rows:0', $$update public.rpt_invoice_lr_facts set consignee_name = 'gate probe 1' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change an (invoice, LR) fact it can read'),
  ('IL-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_invoice_lr_facts set consignee_name = 'gate probe 2' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('IL-UP-03', 'rw_ops', 'rows:1', $$update public.rpt_invoice_lr_facts set consignee_name = 'gate probe 3' where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('IL-UP-');

-- ═════════ rpt_cost_facts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CF-IN-01', 'rw_view', 'refused', $$insert into public.rpt_cost_facts (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0401'::uuid, '00000000-0000-4000-8000-0000000a0401'::uuid, 'RW/PROBE/CF-01', 'AIR_FREIGHT', current_date from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write a cost fact'),
  ('CF-IN-02', 'rw_fin', 'rows:1', $$insert into public.rpt_cost_facts (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0402'::uuid, '00000000-0000-4000-8000-0000000a0402'::uuid, 'RW/PROBE/CF-02', 'AIR_FREIGHT', current_date from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write a cost fact (through invoices.process: the route admits persona finance)'),
  ('CF-IN-03', 'rw_drv', 'refused', $$insert into public.rpt_cost_facts (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0403'::uuid, '00000000-0000-4000-8000-0000000a0403'::uuid, 'RW/PROBE/CF-03', 'AIR_FREIGHT', current_date from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write a cost fact'),
  ('CF-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_cost_facts (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0404'::uuid, '00000000-0000-4000-8000-0000000a0404'::uuid, 'RW/PROBE/CF-04', 'AIR_FREIGHT', current_date from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write a cost fact (the projector does, as the seat that rebuilds)'),
  ('CF-IN-05', 'rw_mgmt', 'rows:1', $$insert into public.rpt_cost_facts (account_id, source_lr_cost_line_id, source_house_record_id, lr_number, cost_code, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0405'::uuid, '00000000-0000-4000-8000-0000000a0405'::uuid, 'RW/PROBE/CF-05', 'AIR_FREIGHT', current_date from (select 1) as x$$, 'the management seat (lsp_management) is ADMITTED: write a cost fact (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('CF-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CF-UP-01', 'rw_view', 'rows:0', $$update public.rpt_cost_facts set description = 'gate probe 1' where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change a cost fact it can read'),
  ('CF-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_cost_facts set description = 'gate probe 2' where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('CF-UP-03', 'rw_ops', 'rows:1', $$update public.rpt_cost_facts set description = 'gate probe 3' where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('CF-UP-');

-- ═════════ rpt_po_facts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PF-IN-01', 'rw_view', 'refused', $$insert into public.rpt_po_facts (account_id, source_spend_authorisation_id, po_number, status, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0501'::uuid, 'RW-PROBE-PO-01', 'active', current_date from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write a PO fact'),
  ('PF-IN-02', 'rw_fin', 'rows:1', $$insert into public.rpt_po_facts (account_id, source_spend_authorisation_id, po_number, status, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0502'::uuid, 'RW-PROBE-PO-02', 'active', current_date from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write a PO fact (through invoices.process: the route admits persona finance)'),
  ('PF-IN-03', 'rw_drv', 'refused', $$insert into public.rpt_po_facts (account_id, source_spend_authorisation_id, po_number, status, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0503'::uuid, 'RW-PROBE-PO-03', 'active', current_date from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write a PO fact'),
  ('PF-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_po_facts (account_id, source_spend_authorisation_id, po_number, status, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0504'::uuid, 'RW-PROBE-PO-04', 'active', current_date from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write a PO fact (the projector does, as the seat that rebuilds)'),
  ('PF-IN-05', 'rw_mgmt', 'rows:1', $$insert into public.rpt_po_facts (account_id, source_spend_authorisation_id, po_number, status, report_date) select makerkit.get_account_id_by_slug('rw-rpt'), '00000000-0000-4000-8000-0000000a0505'::uuid, 'RW-PROBE-PO-05', 'active', current_date from (select 1) as x$$, 'the management seat (lsp_management) is ADMITTED: write a PO fact (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('PF-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PF-UP-01', 'rw_view', 'rows:0', $$update public.rpt_po_facts set customer_name = 'gate probe 1' where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change a PO fact it can read'),
  ('PF-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_po_facts set customer_name = 'gate probe 2' where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('PF-UP-03', 'rw_ops', 'rows:1', $$update public.rpt_po_facts set customer_name = 'gate probe 3' where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('PF-UP-');

-- ═════════ rpt_projection_state ═════════
-- the cursor row exists from the fixture; remove it so the admitted INSERT below has a free key (refused seats are refused before the key is looked at)
delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PS-IN-01', 'rw_view', 'refused', $$insert into public.rpt_projection_state (account_id) select makerkit.get_account_id_by_slug('rw-rpt') from (select 1) as x$$, 'a read-only seat (lsp_viewer, reports.view) is refused: write the projection cursor'),
  ('PS-IN-02', 'rw_drv', 'refused', $$insert into public.rpt_projection_state (account_id) select makerkit.get_account_id_by_slug('rw-rpt') from (select 1) as x$$, 'a driver (lsp_driver, no reports permission) is refused: write the projection cursor'),
  ('PS-IN-03', 'rw_fin', 'rows:1', $$insert into public.rpt_projection_state (account_id) select makerkit.get_account_id_by_slug('rw-rpt') from (select 1) as x$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: write the projection cursor (through invoices.process: the route admits persona finance)');
select * from trz_wg.run('PS-IN-');
-- the admitted insert above took the free key; free it again so the registry leg (reports.rebuild) has the same statement to run
delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PS-IN-04', 'rw_ops', 'rows:1', $$insert into public.rpt_projection_state (account_id) select makerkit.get_account_id_by_slug('rw-rpt') from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: write the projection cursor (the projector does, as the seat that rebuilds)');
select * from trz_wg.run('PS-IN-04');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PS-UP-01', 'rw_view', 'rows:0', $$update public.rpt_projection_state set last_error = 'gate probe 1' where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: change the projection cursor it can read'),
  ('PS-UP-02', 'rw_fin', 'rows:1', $$update public.rpt_projection_state set last_error = 'gate probe 2' where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: change the same row (through invoices.process)'),
  ('PS-UP-03', 'rw_drv', 'rows:0', $$update public.rpt_projection_state set last_error = 'gate probe 3' where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a driver (lsp_driver, no reports permission) is refused: change the projection cursor it can read'),
  ('PS-UP-04', 'rw_ops', 'rows:1', $$update public.rpt_projection_state set last_error = 'gate probe 4' where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('PS-UP-');

-- ═════════ PJ · the projector, called by the seats ═════════
-- A refused call raises 42501 at the first projection write. The admitted calls are the real rebuild and catch-up.
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PJ-01', 'rw_view', 'refused', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'a read-only seat is refused: rebuild the projection'),
  ('PJ-02', 'rw_fin', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the accounts seat is ADMITTED: rebuild (the route admits persona finance and the registry requires reports.rebuild; the gate is the union, and this seat holds invoices.process)'),
  ('PJ-03', 'rw_bill', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the billing specialist is ADMITTED: rebuild (persona finance, as above)'),
  ('PJ-04', 'rw_view', 'refused', $$select public.rpt_consume_events(makerkit.get_account_id_by_slug('rw-rpt'), 1000)$$, 'a read-only seat is refused: catch the projection up'),
  ('PJ-05', 'rw_fin', 'rows:1', $$select public.rpt_consume_events(makerkit.get_account_id_by_slug('rw-rpt'), 1000)$$, 'the accounts seat is ADMITTED: catch up (persona finance, as above)'),
  ('PJ-06', 'rw_ops', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the ops desk is ADMITTED: rebuild the projection'),
  ('PJ-07', 'rw_acm', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the account manager is ADMITTED: rebuild the projection'),
  ('PJ-08', 'rw_mgmt', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the management seat is ADMITTED by the database: rebuild (the route refuses persona management; reports.rebuild is held)'),
  ('PJ-09', 'rw_owner', 'rows:1', $$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'))$$, 'the account owner is ADMITTED: rebuild the projection'),
  ('PJ-10', 'rw_ops', 'rows:1', $$select public.rpt_consume_events(makerkit.get_account_id_by_slug('rw-rpt'), 1000)$$, 'the ops desk is ADMITTED: catch the projection up');
select * from trz_wg.run('PJ-');

-- the real calls produced the real result: as the ops desk, the rebuild is a full one and the catch-up an incremental one,
-- and the synthetic rows the INSERT group added are gone (the rebuild removes a fact whose source is gone) while the rows the
-- sources justify are back (the DELETE groups have not run yet, so this is the full set)
select makerkit.authenticate_as('rw_ops');
select is((select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt')) ->> 'mode'), 'full',
  'PJ-12: the ops desk''s rebuild reports mode full');
select is((select public.rpt_consume_events(makerkit.get_account_id_by_slug('rw-rpt'), 1000) ->> 'mode'), 'incremental',
  'PJ-13: the ops desk''s catch-up reports mode incremental');
set local role postgres;
select is((select count(*)::int from public.rpt_shipment_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 3, 'PJ-14: after the ops desk''s rebuild rpt_shipment_facts holds exactly the 3 row(s) its sources justify');
select is((select count(*)::int from public.rpt_invoice_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'PJ-15: after the ops desk''s rebuild rpt_invoice_facts holds exactly the 1 row(s) its sources justify');
select is((select count(*)::int from public.rpt_invoice_lr_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'PJ-16: after the ops desk''s rebuild rpt_invoice_lr_facts holds exactly the 1 row(s) its sources justify');
select is((select count(*)::int from public.rpt_cost_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'PJ-17: after the ops desk''s rebuild rpt_cost_facts holds exactly the 1 row(s) its sources justify');
select is((select count(*)::int from public.rpt_po_facts where account_id = makerkit.get_account_id_by_slug('rw-rpt')), 1, 'PJ-18: after the ops desk''s rebuild rpt_po_facts holds exactly the 1 row(s) its sources justify');
select is((select shipment_rows || '/' || invoice_rows || '/' || invoice_lr_rows || '/' || cost_rows || '/' || po_rows from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')), '3/1/1/1/1', 'PJ-19: and the cursor the ops desk wrote counts what it projected (shipments/invoices/invoice-LRs/costs/POs)');

-- DELETE. An admitted delete removes its specimen row, so each table is run twice: first the refused seats and the finance seat
-- (the invoices.process leg), then the real rebuild puts the rows back, then the ops desk (the reports.rebuild leg) deletes the same row.

-- ═════════ rpt_shipment_facts · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SF-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_shipment_facts where lr_number = 'RW/MAA/26/840003' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete a shipment fact it can read'),
  ('SF-DE-02', 'rw_fin', 'rows:1', $$delete from public.rpt_shipment_facts where lr_number = 'RW/MAA/26/840003' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('SF-DE-');

-- ═════════ rpt_invoice_facts · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IF-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_invoice_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete an invoice fact it can read'),
  ('IF-DE-02', 'rw_fin', 'rows:1', $$delete from public.rpt_invoice_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('IF-DE-');

-- ═════════ rpt_invoice_lr_facts · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IL-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_invoice_lr_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete an (invoice, LR) fact it can read'),
  ('IL-DE-02', 'rw_fin', 'rows:1', $$delete from public.rpt_invoice_lr_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('IL-DE-');

-- ═════════ rpt_cost_facts · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CF-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_cost_facts where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete a cost fact it can read'),
  ('CF-DE-02', 'rw_fin', 'rows:1', $$delete from public.rpt_cost_facts where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('CF-DE-');

-- ═════════ rpt_po_facts · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PF-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_po_facts where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete a PO fact it can read'),
  ('PF-DE-02', 'rw_fin', 'rows:1', $$delete from public.rpt_po_facts where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('PF-DE-');

-- ═════════ rpt_projection_state · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PS-DE-01', 'rw_view', 'rows:0', $$delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a read-only seat (lsp_viewer, reports.view) is refused: delete the projection cursor it can read'),
  ('PS-DE-02', 'rw_drv', 'rows:0', $$delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'a driver (lsp_driver, no reports permission) is refused: delete the projection cursor it can read'),
  ('PS-DE-03', 'rw_fin', 'rows:1', $$delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the accounts seat (lsp_accounts, persona finance) is ADMITTED: delete the same row (through invoices.process)');
select * from trz_wg.run('PS-DE-');

-- ═════════ DR · the rows are put back by the real rebuild (as the connecting role), then the registry leg deletes the same rows ═════════
select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rw-rpt'));
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('DR-SF', 'rw_ops', 'rows:1', $$delete from public.rpt_shipment_facts where lr_number = 'RW/MAA/26/840003' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the shipment fact the read-only seat was refused'),
  ('DR-IF', 'rw_ops', 'rows:1', $$delete from public.rpt_invoice_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk is ADMITTED: delete the invoice fact the read-only seat was refused'),
  ('DR-IL', 'rw_ops', 'rows:1', $$delete from public.rpt_invoice_lr_facts where invoice_number = 'RW/INV/26-27/00001' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk is ADMITTED: delete the (invoice, LR) fact the read-only seat was refused'),
  ('DR-CF', 'rw_ops', 'rows:1', $$delete from public.rpt_cost_facts where lr_number = 'RW/MAA/26/840003' and cost_code = 'AIR_FREIGHT' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk is ADMITTED: delete the cost fact the read-only seat was refused'),
  ('DR-PF', 'rw_ops', 'rows:1', $$delete from public.rpt_po_facts where po_number = 'RW-PO-1' and account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk is ADMITTED: delete the PO fact the read-only seat was refused'),
  ('DR-PS', 'rw_ops', 'rows:1', $$delete from public.rpt_projection_state where account_id = makerkit.get_account_id_by_slug('rw-rpt')$$, 'the ops desk is ADMITTED: delete the projection cursor the read-only seat and the driver were refused');
select * from trz_wg.run('DR-');

-- ── ST · the gates are where they are claimed to be ──────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE')
              and roles = '{authenticated}' and policyname like '%\_write\_gate\_%'
              and tablename in ('rpt_shipment_facts', 'rpt_invoice_facts', 'rpt_invoice_lr_facts', 'rpt_cost_facts', 'rpt_po_facts', 'rpt_projection_state')), 18,
  'ST-01: six tables carry three restrictive write-gate policies each, one per command, all to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('rpt_shipment_facts', 'rpt_invoice_facts', 'rpt_invoice_lr_facts', 'rpt_cost_facts', 'rpt_po_facts', 'rpt_projection_state')
              and (cmd = 'ALL' or permissive <> 'RESTRICTIVE')), 0,
  'ST-02: and none is FOR ALL or permissive');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('rpt_shipment_facts', 'rpt_invoice_facts', 'rpt_invoice_lr_facts', 'rpt_cost_facts', 'rpt_po_facts', 'rpt_projection_state')
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%reports.rebuild%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%invoices.process%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%.view%'), 18,
  'ST-03: and every one is keyed on reports.rebuild and invoices.process, never on a .view permission, which is all the read-only seat holds');
select is((select count(*)::int from pg_policies p
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('rpt_shipment_facts', 'rpt_invoice_facts', 'rpt_invoice_lr_facts', 'rpt_cost_facts', 'rpt_po_facts', 'rpt_projection_state')
              and (select array_agg(distinct m[1] order by m[1])
                     from regexp_matches(coalesce(qual, '') || coalesce(with_check, ''), '''([a-z_.]+)''::text', 'g') as m)
                  = array['invoices.process', 'reports.rebuild']), 18,
  'ST-04: and every one names exactly those two permissions and no third (a policy widened by any other permission is red here, not only in the census)');

select * from finish();
ROLLBACK;
