-- ============================================================================
-- dom122 · the invoice chain: writes are gated at the database · pgTAP
-- ============================================================================
-- THE CLAIM, per table and per command: a seat that does not hold one of the permissions the services assert for
-- that write is REFUSED when it runs the statement directly against the database as role authenticated, and a seat
-- that does hold one is ADMITTED. Nine tables (customer_invoices, customer_invoice_lines, invoice_lr_links,
-- credit_notes, credit_note_lines, invoice_receipts, provision_entries, spend_authorisations, spend_drawdown_ledger),
-- three commands, in the table of cases below.
--
-- EVERY REFUSAL HAS A CONTROL. An UPDATE or a DELETE that a restrictive policy refuses does not raise: the row is
-- simply not there for that seat, so it reports 'rows:0', which is also what a statement that matches nothing
-- reports. So each 'rows:0' is followed by an admitted seat running the SAME statement shape against the SAME row and
-- reporting 'rows:1', and an INSERT refusal ('refused', 42501) is followed by an admitted seat inserting. Break the
-- policy and the refusal turns into the control's answer; break the fixture and the control fails. (testlib/write_gate.sql.)
--
-- THE SEATS are the platform's real roles, not synthetic ones, so the matrix being tested is the matrix that ships:
--   gw_owner  owner                     invoices.admin, process; purchase_orders.manage   (no invoices.create)
--   gw_fin    lsp_accounts              invoices.create, process; purchase_orders.manage
--   gw_proc   invoice_processor         invoices.process and view, nothing that writes an invoice
--   gw_mgmt   lsp_management            invoices.view, purchase_orders.view; no write permission in this chain
--   gw_ops    lsp_operations_manager    shipments.*, purchase_orders.manage; NO invoices.*
--   gw_view   lsp_viewer                read-only; passes dom064's SELECT gate through analytics.view and reports.view
--   gw_drv    lsp_driver                shipments.pickup and shipments.view
--   gw_bill   lsp_billing_specialist    invoices.create and process; purchase_orders.view only (the seat that ISSUES but does not manage POs)
--
-- WHAT IS NOT HERE. The seal on an ISSUED invoice is fin_issued_invoice_seal.test.sql; the acceptance criterion that
-- joins the two (a read-only role cannot change or delete an issued invoice, and the seat that may still cannot)
-- is the last block of this file. The service-level proof that every admitted seat still WORKS through the
-- services is the existing integration suites, which run unchanged under these gates; the census that ties the
-- policies to the services' own permission constants is packages/domain/tests/writeGates.integration.test.ts.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(173);

select tests.create_supabase_user('gw_owner', 'gw_owner@test.com');
select tests.create_supabase_user('gw_fin',   'gw_fin@test.com');
select tests.create_supabase_user('gw_proc',  'gw_proc@test.com');
select tests.create_supabase_user('gw_mgmt',  'gw_mgmt@test.com');
select tests.create_supabase_user('gw_view',  'gw_view@test.com');
select tests.create_supabase_user('gw_ops',   'gw_ops@test.com');
select tests.create_supabase_user('gw_drv',   'gw_drv@test.com');
select tests.create_supabase_user('gw_bill',  'gw_bill@test.com');
set local role postgres;

select public.create_team_account('Gw Fin'::text, tests.get_supabase_uid('gw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('gw_owner'), makerkit.get_account_id_by_slug('gw-fin'), 'owner'),
  (tests.get_supabase_uid('gw_fin'),   makerkit.get_account_id_by_slug('gw-fin'), 'lsp_accounts'),
  (tests.get_supabase_uid('gw_proc'),  makerkit.get_account_id_by_slug('gw-fin'), 'invoice_processor'),
  (tests.get_supabase_uid('gw_mgmt'),  makerkit.get_account_id_by_slug('gw-fin'), 'lsp_management'),
  (tests.get_supabase_uid('gw_view'),  makerkit.get_account_id_by_slug('gw-fin'), 'lsp_viewer'),
  (tests.get_supabase_uid('gw_ops'),   makerkit.get_account_id_by_slug('gw-fin'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('gw_drv'),   makerkit.get_account_id_by_slug('gw-fin'), 'lsp_driver'),
  (tests.get_supabase_uid('gw_bill'),  makerkit.get_account_id_by_slug('gw-fin'), 'lsp_billing_specialist')
on conflict (user_id, account_id) do nothing;
-- a second account the owner also owns, for the cross-account cases (SD-08, SD-09): owner there, nothing of gw-fin's on it
select public.create_team_account('Gw Other'::text, tests.get_supabase_uid('gw_owner'));

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('gw-fin'), tests.get_supabase_uid('gw_drv'), 'Gw Customer', 'GW-1');

-- six LRs: the links, lines and the invoice each need their own, because an LR is on at most one live invoice
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('gw-fin'), 'GW/MAA/26/' || (800000 + n), cr.id, 'Gw Shipper', 'Gw Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 6) as g(n) where cr.customer_code = 'GW-1';

-- five invoices, every one BORN A DRAFT (dom121 seals an issued invoice, so lines go on before the issue):
--   I1 and I2 are issued below · D1 (310000) takes the UPDATE probes · D2 (320000) is deleted · D3 (330000) has the line and the link that are deleted
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', v.num, v.fy, v.dt, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst',
       v.t, v.t * 18 / 100, v.t * 18 / 100, v.t * 118 / 100, v.iss
  from public.customer_relationships cr,
       (values ('GW/INV/26-27/00001', '2026-27', current_date, 100000, now()),
               ('GW/INV/26-27/00002', '2026-27', current_date, 200000, now()),
               (null, null, null::date, 310000, null::timestamptz),
               (null, null, null::date, 320000, null::timestamptz),
               (null, null, null::date, 330000, null::timestamptz)) as v(num, fy, dt, t, iss)
 where cr.customer_code = 'GW-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, v.ln, v.code, v.code, '996531', 1, 'SHIPMENT', v.amt, v.amt, false, 18, v.amt * 18 / 100, v.amt * 118 / 100
  from (values (100000, 1, 'FREIGHT',  100000, 'GW/MAA/26/800001'),
               (100000, 2, 'HANDLING',   5000, 'GW/MAA/26/800001'),
               (310000, 1, 'FREIGHT',  310000, 'GW/MAA/26/800002'),
               (330000, 1, 'FREIGHT',  330000, 'GW/MAA/26/800003')) as v(inv_t, ln, code, amt, lr)
  join public.customer_invoices ci on ci.taxable_paise = v.inv_t and ci.account_id = makerkit.get_account_id_by_slug('gw-fin')
  join public.house_records hr on hr.lr_number = v.lr;
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id
  from (values (100000, 'GW/MAA/26/800001'), (310000, 'GW/MAA/26/800002'), (330000, 'GW/MAA/26/800003')) as v(inv_t, lr)
  join public.customer_invoices ci on ci.taxable_paise = v.inv_t and ci.account_id = makerkit.get_account_id_by_slug('gw-fin')
  join public.house_records hr on hr.lr_number = v.lr;
update public.customer_invoices set status = 'issued' where invoice_number in ('GW/INV/26-27/00001', 'GW/INV/26-27/00002');
-- I2 keeps no tracker row, so the INSERT probe has an issued invoice to create one for
delete from public.provision_entries where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002');

-- the draft invoice the SD cases draw on (customer GW-1, no lines: a draw does not read them)
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 200000, 0, 0, 200000, 'sd-draft'
  from public.customer_relationships cr where cr.customer_code = 'GW-1';

-- three draft credit notes on I1 (cn1 takes the UPDATE probe and the line; cn2 is deleted; cn3 receives a line from the owner), and cn1's first line.
-- Two more on a DRAFT invoice of the same customer (cn4, cn5): since dom186 a reversal names a credit note of the invoice it reverses, and a draw is
-- made only on a draft invoice (it is issued as it draws), so the SD cases draw on that draft and reverse against it
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Gw', ci.origin_state, ci.destination_state,
       ci.place_of_supply, ci.gst_type, 1000, 0, 180, 180, 1180, v.note
  from public.customer_invoices ci, (values ('cn1', 'GW/INV/26-27/00001'), ('cn2', 'GW/INV/26-27/00001'), ('cn3', 'GW/INV/26-27/00001'),
                                            ('cn4', 'sd-draft'), ('cn5', 'sd-draft')) as v(note, inv) where coalesce(ci.invoice_number, ci.notes) = v.inv;
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from public.credit_notes cn, public.customer_invoice_lines cil
 where cn.notes = 'cn1' and cil.customer_invoice_id = cn.customer_invoice_id and cil.line_no = 1;

-- three authorisations for the customer: PO-1 is active and takes the UPDATE probes, PO-2 is expired and is deleted,
-- PO-3 is exhausted and is the OTHER authorisation the per-authorisation reversal cap is tested against (TRZ-197)
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, v.po, 1000.00, current_date - 30, current_date + 300, v.st::public.spend_authorisation_status, 80
  from public.customer_relationships cr, (values ('GW-PO-1', 'active'), ('GW-PO-2', 'expired'), ('GW-PO-3', 'exhausted')) as v(po, st)
 where cr.customer_code = 'GW-1';

-- PO-4 and one draft invoice belong to the OTHER account (gw-other) and name the SAME customer GW-1 as the gw-fin rows. The cross-account cases
-- (SD-08, SD-09, SD-14) are each built so that ONE rule can refuse them: the customer always matches and the other half of the pair is real on the
-- account named. Before this, SD-08 and SD-09 named a PO and an invoice that were both on the wrong account, so either of the two rules refused them
-- and neither was shown to.
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-other'), cr.id, 'GW-PO-4', 1000.00, current_date - 30, current_date + 300, 'active', 80
  from public.customer_relationships cr where cr.customer_code = 'GW-1';
insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-other'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 410000, 0, 0, 410000, 'gw-other-draft'
  from public.customer_relationships cr where cr.customer_code = 'GW-1';

-- a receipt and a ledger row to exist, so the append-only pair has something for a rewrite to find
insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select ci.account_id, ci.id, current_date, 100, 'neft', 'UTR/GW/0' from public.customer_invoices ci where ci.invoice_number = 'GW/INV/26-27/00001';
insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select sa.account_id, sa.id, (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900
  from public.spend_authorisations sa where sa.po_number = 'GW-PO-1';

-- ── ST · the gates are where they are claimed to be ──────────────────────────
-- 22 policies, not 27: seven tables carry three (insert, update, delete), invoice_receipts (append-only) carries the INSERT gate only,
-- and spend_drawdown_ledger carries none since dom144 (TRZ-197): no seat inserts into it, only the two drawdown functions do
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE')
              and roles = '{authenticated}' and policyname like '%\_write\_gate\_%'
              and tablename in ('customer_invoices','customer_invoice_lines','invoice_lr_links','credit_notes','credit_note_lines',
                                'invoice_receipts','provision_entries','spend_authorisations','spend_drawdown_ledger')), 22,
  'ST-01: seven tables carry three restrictive write-gate policies (one per command), invoice_receipts carries the INSERT gate, and spend_drawdown_ledger none (dom144), all to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('customer_invoices','customer_invoice_lines','invoice_lr_links','credit_notes','credit_note_lines',
                                'invoice_receipts','provision_entries','spend_authorisations','spend_drawdown_ledger')
              and (cmd = 'ALL' or permissive <> 'RESTRICTIVE')), 0,
  'ST-02: and none is FOR ALL or permissive: a restrictive FOR ALL would also restrict SELECT, and a permissive one would widen');
-- the append-only pair is protected by what it has always been protected by (isolation-convention section 2): no UPDATE or DELETE
-- privilege, and no UPDATE or DELETE policy at all. These two assertions break the day a GRANT or a permissive policy appears.
select is((select count(*)::int from (values ('invoice_receipts'), ('spend_drawdown_ledger')) as t(name),
                                      (values ('update'), ('delete')) as c(priv)
            where has_table_privilege('authenticated', 'public.' || t.name, c.priv)), 0,
  'ST-03: authenticated holds no UPDATE or DELETE privilege on invoice_receipts or spend_drawdown_ledger: they are append-only by grant');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('invoice_receipts', 'spend_drawdown_ledger') and cmd in ('UPDATE', 'DELETE', 'ALL')), 0,
  'ST-04: and neither has an UPDATE, DELETE or FOR ALL policy of any kind: RLS denies the command by default, which is the documented convention for an append-only table');
select ok(not has_table_privilege('authenticated', 'public.spend_drawdown_ledger', 'INSERT'),
  'ST-05: authenticated holds no INSERT privilege on spend_drawdown_ledger: only draw_down_spend_authorisation and reverse_spend_drawdown, SECURITY DEFINER since dom144 (TRZ-197), write it');

-- ═════════ customer_invoices ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CI-IN-01', 'gw_view', 'refused', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400001, 0, 0, 400001
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'a read-only seat (lsp_viewer) is refused: insert a draft invoice'),
  ('CI-IN-02', 'gw_mgmt', 'refused', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400002, 0, 0, 400002
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the management seat (lsp_management) is refused: insert a draft invoice'),
  ('CI-IN-03', 'gw_ops', 'refused', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400003, 0, 0, 400003
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the ops desk (lsp_operations_manager) is refused: insert a draft invoice'),
  ('CI-IN-04', 'gw_drv', 'refused', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400004, 0, 0, 400004
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'a driver (lsp_driver) is refused: insert a draft invoice'),
  ('CI-IN-05', 'gw_proc', 'refused', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400005, 0, 0, 400005
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'an invoice processor (invoices.process alone) is refused: insert a draft invoice'),
  ('CI-IN-06', 'gw_fin', 'rows:1', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400006, 0, 0, 400006
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the accounts seat (lsp_accounts) is ADMITTED: insert a draft invoice'),
  ('CI-IN-07', 'gw_owner', 'rows:1', $$insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
  taxable_paise, igst_paise, total_tax_paise, grand_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), 'individual', 'draft', cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 400007, 0, 0, 400007
  from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the account owner (invoices.admin) is ADMITTED: insert a draft invoice');
select * from trz_wg.run('CI-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CI-UP-01', 'gw_view', 'rows:0', $$update public.customer_invoices set notes = 'gate probe 1' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: update a draft invoice (the control is the next two)'),
  ('CI-UP-02', 'gw_mgmt', 'rows:0', $$update public.customer_invoices set notes = 'gate probe 2' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: update a draft invoice (the control is the next two)'),
  ('CI-UP-03', 'gw_ops', 'rows:0', $$update public.customer_invoices set notes = 'gate probe 3' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is refused: update a draft invoice (the control is the next two)'),
  ('CI-UP-04', 'gw_proc', 'rows:0', $$update public.customer_invoices set notes = 'gate probe 4' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: update a draft invoice (the control is the next two)'),
  ('CI-UP-05', 'gw_fin', 'rows:1', $$update public.customer_invoices set notes = 'gate probe 5' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the accounts seat (lsp_accounts) is ADMITTED: update the same draft invoice'),
  ('CI-UP-06', 'gw_owner', 'rows:1', $$update public.customer_invoices set notes = 'gate probe 6' where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the account owner (invoices.admin) is ADMITTED: update the same draft invoice');
select * from trz_wg.run('CI-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CI-DE-01', 'gw_view', 'rows:0', $$delete from public.customer_invoices where taxable_paise = 320000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: delete a draft invoice (the control is the next one)'),
  ('CI-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.customer_invoices where taxable_paise = 320000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: delete a draft invoice (the control is the next one)'),
  ('CI-DE-03', 'gw_ops', 'rows:0', $$delete from public.customer_invoices where taxable_paise = 320000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is refused: delete a draft invoice (the control is the next one)'),
  ('CI-DE-04', 'gw_proc', 'rows:0', $$delete from public.customer_invoices where taxable_paise = 320000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: delete a draft invoice (the control is the next one)'),
  ('CI-DE-05', 'gw_fin', 'rows:1', $$delete from public.customer_invoices where taxable_paise = 320000 and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same draft invoice');
select * from trz_wg.run('CI-DE-');

-- ═════════ customer_invoice_lines ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CL-IN-01', 'gw_view', 'refused', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 11, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a line to a draft invoice'),
  ('CL-IN-02', 'gw_mgmt', 'refused', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 12, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a line to a draft invoice'),
  ('CL-IN-03', 'gw_ops', 'refused', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 13, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: add a line to a draft invoice'),
  ('CL-IN-04', 'gw_drv', 'refused', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 14, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'a driver (lsp_driver) is refused: add a line to a draft invoice'),
  ('CL-IN-05', 'gw_proc', 'refused', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 15, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'an invoice processor (invoices.process alone) is refused: add a line to a draft invoice'),
  ('CL-IN-06', 'gw_fin', 'rows:1', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 16, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: add a line to the same draft invoice'),
  ('CL-IN-07', 'gw_owner', 'rows:1', $$insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800002'), 17, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 100, 100, false, 18, 18, 118
  from (select 1) as x$$, 'the account owner (invoices.admin) is ADMITTED: add a line to the same draft invoice');
select * from trz_wg.run('CL-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CL-UP-01', 'gw_view', 'rows:0', $$update public.customer_invoice_lines set description = 'gate probe 1' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'a read-only seat (lsp_viewer) is refused: edit a line of a draft invoice'),
  ('CL-UP-02', 'gw_mgmt', 'rows:0', $$update public.customer_invoice_lines set description = 'gate probe 2' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the management seat (lsp_management) is refused: edit a line of a draft invoice'),
  ('CL-UP-03', 'gw_ops', 'rows:0', $$update public.customer_invoice_lines set description = 'gate probe 3' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the ops desk (lsp_operations_manager) is refused: edit a line of a draft invoice'),
  ('CL-UP-04', 'gw_proc', 'rows:0', $$update public.customer_invoice_lines set description = 'gate probe 4' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'an invoice processor (invoices.process alone) is refused: edit a line of a draft invoice'),
  ('CL-UP-05', 'gw_fin', 'rows:1', $$update public.customer_invoice_lines set description = 'gate probe 5' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the accounts seat (lsp_accounts) is ADMITTED: edit the same line'),
  ('CL-UP-06', 'gw_owner', 'rows:1', $$update public.customer_invoice_lines set description = 'gate probe 6' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the account owner (invoices.admin) is ADMITTED: edit the same line');
select * from trz_wg.run('CL-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CL-DE-01', 'gw_view', 'rows:0', $$delete from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'a read-only seat (lsp_viewer) is refused: delete the lines of a draft invoice'),
  ('CL-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the management seat (lsp_management) is refused: delete the lines of a draft invoice'),
  ('CL-DE-03', 'gw_ops', 'rows:0', $$delete from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the ops desk (lsp_operations_manager) is refused: delete the lines of a draft invoice'),
  ('CL-DE-04', 'gw_proc', 'rows:0', $$delete from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'an invoice processor (invoices.process alone) is refused: delete the lines of a draft invoice'),
  ('CL-DE-05', 'gw_fin', 'rows:1', $$delete from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same lines');
select * from trz_wg.run('CL-DE-');

-- ═════════ invoice_lr_links ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LK-IN-01', 'gw_view', 'refused', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800004')$$, 'a read-only seat (lsp_viewer) is refused: link an LR to a draft invoice'),
  ('LK-IN-02', 'gw_mgmt', 'refused', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800005')$$, 'the management seat (lsp_management) is refused: link an LR to a draft invoice'),
  ('LK-IN-03', 'gw_ops', 'refused', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800006')$$, 'the ops desk (lsp_operations_manager) is refused: link an LR to a draft invoice'),
  ('LK-IN-04', 'gw_drv', 'refused', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800007')$$, 'a driver (lsp_driver) is refused: link an LR to a draft invoice'),
  ('LK-IN-05', 'gw_proc', 'refused', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800008')$$, 'an invoice processor (invoices.process alone) is refused: link an LR to a draft invoice'),
  ('LK-IN-06', 'gw_fin', 'rows:1', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800004')$$, 'the accounts seat (lsp_accounts) is ADMITTED: link an LR to the same draft invoice'),
  ('LK-IN-07', 'gw_owner', 'rows:1', $$insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.house_records where lr_number = 'GW/MAA/26/800005')$$, 'the account owner (invoices.admin) is ADMITTED: link an LR to the same draft invoice');
select * from trz_wg.run('LK-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LK-UP-01', 'gw_view', 'rows:0', $$update public.invoice_lr_links set release_reason = 'gate probe 1' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'a read-only seat (lsp_viewer) is refused: update an invoice-LR link'),
  ('LK-UP-02', 'gw_mgmt', 'rows:0', $$update public.invoice_lr_links set release_reason = 'gate probe 2' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'the management seat (lsp_management) is refused: update an invoice-LR link'),
  ('LK-UP-03', 'gw_ops', 'rows:0', $$update public.invoice_lr_links set release_reason = 'gate probe 3' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'the ops desk (lsp_operations_manager) is refused: update an invoice-LR link'),
  ('LK-UP-04', 'gw_proc', 'rows:0', $$update public.invoice_lr_links set release_reason = 'gate probe 4' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'an invoice processor (invoices.process alone) is refused: update an invoice-LR link'),
  ('LK-UP-05', 'gw_fin', 'rows:1', $$update public.invoice_lr_links set release_reason = 'gate probe 5' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'the accounts seat (lsp_accounts) is ADMITTED: update the same link (a credit note releases links this way)'),
  ('LK-UP-06', 'gw_owner', 'rows:1', $$update public.invoice_lr_links set release_reason = 'gate probe 6' where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 310000 and account_id = makerkit.get_account_id_by_slug('gw-fin')) and house_record_id = (select id from public.house_records where lr_number = 'GW/MAA/26/800002')$$, 'the account owner (invoices.admin) is ADMITTED: update the same link (a credit note releases links this way)');
select * from trz_wg.run('LK-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LK-DE-01', 'gw_view', 'rows:0', $$delete from public.invoice_lr_links where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'a read-only seat (lsp_viewer) is refused: delete an invoice-LR link'),
  ('LK-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.invoice_lr_links where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the management seat (lsp_management) is refused: delete an invoice-LR link'),
  ('LK-DE-03', 'gw_ops', 'rows:0', $$delete from public.invoice_lr_links where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the ops desk (lsp_operations_manager) is refused: delete an invoice-LR link'),
  ('LK-DE-04', 'gw_proc', 'rows:0', $$delete from public.invoice_lr_links where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'an invoice processor (invoices.process alone) is refused: delete an invoice-LR link'),
  ('LK-DE-05', 'gw_fin', 'rows:1', $$delete from public.invoice_lr_links where customer_invoice_id = (select id from public.customer_invoices where taxable_paise = 330000 and account_id = makerkit.get_account_id_by_slug('gw-fin'))$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same link');
select * from trz_wg.run('LK-DE-');

-- ═════════ credit_notes ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CN-IN-01', 'gw_view', 'refused', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-1'
  from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: raise a credit note'),
  ('CN-IN-02', 'gw_mgmt', 'refused', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-2'
  from (select 1) as x$$, 'the management seat (lsp_management) is refused: raise a credit note'),
  ('CN-IN-03', 'gw_ops', 'refused', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-3'
  from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: raise a credit note'),
  ('CN-IN-04', 'gw_proc', 'refused', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-4'
  from (select 1) as x$$, 'an invoice processor (invoices.process alone) is refused: raise a credit note'),
  ('CN-IN-05', 'gw_fin', 'rows:1', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-5'
  from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: raise a credit note'),
  ('CN-IN-06', 'gw_owner', 'rows:1', $$insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
  origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise, notes)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.customer_relationships where customer_code = 'GW-1'), 'draft', 'partial', 'rate_error', 'gate probe',
       'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst', 1000, 0, 180, 180, 1180, 'cn-probe-6'
  from (select 1) as x$$, 'the account owner (invoices.admin) is ADMITTED: raise a credit note');
select * from trz_wg.run('CN-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CN-UP-01', 'gw_view', 'rows:0', $$update public.credit_notes set reason = 'gate probe 1' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: edit a credit note'),
  ('CN-UP-02', 'gw_mgmt', 'rows:0', $$update public.credit_notes set reason = 'gate probe 2' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: edit a credit note'),
  ('CN-UP-03', 'gw_ops', 'rows:0', $$update public.credit_notes set reason = 'gate probe 3' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is refused: edit a credit note'),
  ('CN-UP-04', 'gw_proc', 'rows:0', $$update public.credit_notes set reason = 'gate probe 4' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: edit a credit note'),
  ('CN-UP-05', 'gw_fin', 'rows:1', $$update public.credit_notes set reason = 'gate probe 5' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the accounts seat (lsp_accounts) is ADMITTED: edit the same credit note'),
  ('CN-UP-06', 'gw_owner', 'rows:1', $$update public.credit_notes set reason = 'gate probe 6' where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the account owner (invoices.admin) is ADMITTED: edit the same credit note');
select * from trz_wg.run('CN-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CN-DE-01', 'gw_view', 'rows:0', $$delete from public.credit_notes where notes = 'cn2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: delete a credit note'),
  ('CN-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.credit_notes where notes = 'cn2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: delete a credit note'),
  ('CN-DE-03', 'gw_ops', 'rows:0', $$delete from public.credit_notes where notes = 'cn2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is refused: delete a credit note'),
  ('CN-DE-04', 'gw_proc', 'rows:0', $$delete from public.credit_notes where notes = 'cn2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: delete a credit note'),
  ('CN-DE-05', 'gw_fin', 'rows:1', $$delete from public.credit_notes where notes = 'cn2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same credit note');
select * from trz_wg.run('CN-DE-');

-- ═════════ credit_note_lines ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CT-IN-01', 'gw_view', 'refused', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a credit note line'),
  ('CT-IN-02', 'gw_mgmt', 'refused', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a credit note line'),
  ('CT-IN-03', 'gw_ops', 'refused', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: add a credit note line'),
  ('CT-IN-04', 'gw_drv', 'refused', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'a driver (lsp_driver) is refused: add a credit note line'),
  ('CT-IN-05', 'gw_proc', 'refused', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'an invoice processor (invoices.process alone) is refused: add a credit note line'),
  ('CT-IN-06', 'gw_fin', 'rows:1', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 2),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 2, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: add a credit note line'),
  ('CT-IN-07', 'gw_owner', 'rows:1', $$insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
  quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.credit_notes where notes = 'cn3' and account_id = makerkit.get_account_id_by_slug('gw-fin')),
       (select id from public.customer_invoice_lines where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001') and line_no = 1),
       (select id from public.house_records where lr_number = 'GW/MAA/26/800001'), 1, 'HANDLING', 'Handling', '996531', 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from (select 1) as x$$, 'the account owner (invoices.admin) is ADMITTED: add a credit note line');
select * from trz_wg.run('CT-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CT-UP-01', 'gw_view', 'rows:0', $$update public.credit_note_lines set description = 'gate probe 1' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'a read-only seat (lsp_viewer) is refused: edit a credit note line'),
  ('CT-UP-02', 'gw_mgmt', 'rows:0', $$update public.credit_note_lines set description = 'gate probe 2' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the management seat (lsp_management) is refused: edit a credit note line'),
  ('CT-UP-03', 'gw_ops', 'rows:0', $$update public.credit_note_lines set description = 'gate probe 3' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the ops desk (lsp_operations_manager) is refused: edit a credit note line'),
  ('CT-UP-04', 'gw_proc', 'rows:0', $$update public.credit_note_lines set description = 'gate probe 4' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'an invoice processor (invoices.process alone) is refused: edit a credit note line'),
  ('CT-UP-05', 'gw_fin', 'rows:1', $$update public.credit_note_lines set description = 'gate probe 5' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the accounts seat (lsp_accounts) is ADMITTED: edit the same line'),
  ('CT-UP-06', 'gw_owner', 'rows:1', $$update public.credit_note_lines set description = 'gate probe 6' where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 1$$, 'the account owner (invoices.admin) is ADMITTED: edit the same line');
select * from trz_wg.run('CT-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CT-DE-01', 'gw_view', 'rows:0', $$delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 2$$, 'a read-only seat (lsp_viewer) is refused: delete a credit note line'),
  ('CT-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 2$$, 'the management seat (lsp_management) is refused: delete a credit note line'),
  ('CT-DE-03', 'gw_ops', 'rows:0', $$delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 2$$, 'the ops desk (lsp_operations_manager) is refused: delete a credit note line'),
  ('CT-DE-04', 'gw_proc', 'rows:0', $$delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 2$$, 'an invoice processor (invoices.process alone) is refused: delete a credit note line'),
  ('CT-DE-05', 'gw_fin', 'rows:1', $$delete from public.credit_note_lines where credit_note_id = (select id from public.credit_notes where notes = 'cn1' and account_id = makerkit.get_account_id_by_slug('gw-fin')) and line_no = 2$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same line');
select * from trz_wg.run('CT-DE-');

-- ═════════ invoice_receipts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RC-IN-01', 'gw_view', 'refused', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/1' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: record a receipt'),
  ('RC-IN-02', 'gw_mgmt', 'refused', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/2' from (select 1) as x$$, 'the management seat (lsp_management) is refused: record a receipt'),
  ('RC-IN-03', 'gw_ops', 'refused', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/3' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: record a receipt'),
  ('RC-IN-04', 'gw_proc', 'rows:1', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/4' from (select 1) as x$$, 'an invoice processor (invoices.process alone) is ADMITTED: record a receipt (invoices.process is enough to record money received)'),
  ('RC-IN-05', 'gw_fin', 'rows:1', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/5' from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: record a receipt (invoices.process is enough to record money received)'),
  ('RC-IN-06', 'gw_owner', 'rows:1', $$insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), current_date, 100, 'neft', 'UTR/GW/6' from (select 1) as x$$, 'the account owner (invoices.admin) is ADMITTED: record a receipt (invoices.process is enough to record money received)');
select * from trz_wg.run('RC-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RC-UP-01', 'gw_fin', 'refused', $$update public.invoice_receipts set remarks = 'rewritten'$$, 'the accounts seat (lsp_accounts) is refused: rewrite a receipt. Append-only by grant and by the absence of a permissive policy: no UPDATE privilege exists, so even a seat that may INSERT is stopped'),
  ('RC-UP-02', 'gw_owner', 'refused', $$update public.invoice_receipts set remarks = 'rewritten'$$, 'the account owner (invoices.admin) is refused: rewrite a receipt. Append-only by grant and by the absence of a permissive policy: no UPDATE privilege exists, so even a seat that may INSERT is stopped');
select * from trz_wg.run('RC-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RC-DE-01', 'gw_fin', 'refused', $$delete from public.invoice_receipts$$, 'the accounts seat (lsp_accounts) is refused: delete a receipt. Append-only by grant'),
  ('RC-DE-02', 'gw_owner', 'refused', $$delete from public.invoice_receipts$$, 'the account owner (invoices.admin) is refused: delete a receipt. Append-only by grant');
select * from trz_wg.run('RC-DE-');

-- ═════════ provision_entries ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PE-IN-01', 'gw_view', 'refused', $$insert into public.provision_entries (account_id, customer_invoice_id, billing_customer_id)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002'), (select id from public.customer_relationships where customer_code = 'GW-1') from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: create a tracker row (only the seat that ISSUES does, through the dom018 trigger)'),
  ('PE-IN-02', 'gw_mgmt', 'refused', $$insert into public.provision_entries (account_id, customer_invoice_id, billing_customer_id)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002'), (select id from public.customer_relationships where customer_code = 'GW-1') from (select 1) as x$$, 'the management seat (lsp_management) is refused: create a tracker row (only the seat that ISSUES does, through the dom018 trigger)'),
  ('PE-IN-03', 'gw_ops', 'refused', $$insert into public.provision_entries (account_id, customer_invoice_id, billing_customer_id)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002'), (select id from public.customer_relationships where customer_code = 'GW-1') from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: create a tracker row (only the seat that ISSUES does, through the dom018 trigger)'),
  ('PE-IN-04', 'gw_proc', 'refused', $$insert into public.provision_entries (account_id, customer_invoice_id, billing_customer_id)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002'), (select id from public.customer_relationships where customer_code = 'GW-1') from (select 1) as x$$, 'an invoice processor (invoices.process alone) is refused: create a tracker row (only the seat that ISSUES does, through the dom018 trigger)'),
  ('PE-IN-05', 'gw_fin', 'rows:1', $$insert into public.provision_entries (account_id, customer_invoice_id, billing_customer_id)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00002'), (select id from public.customer_relationships where customer_code = 'GW-1') from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: create a tracker row');
select * from trz_wg.run('PE-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PE-UP-01', 'gw_view', 'rows:0', $$update public.provision_entries set notes = 'gate probe 1' where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'a read-only seat (lsp_viewer) is refused: record a submission act'),
  ('PE-UP-02', 'gw_mgmt', 'rows:0', $$update public.provision_entries set notes = 'gate probe 2' where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'the management seat (lsp_management) is refused: record a submission act'),
  ('PE-UP-03', 'gw_ops', 'rows:0', $$update public.provision_entries set notes = 'gate probe 3' where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'the ops desk (lsp_operations_manager) is refused: record a submission act'),
  ('PE-UP-04', 'gw_proc', 'rows:1', $$update public.provision_entries set notes = 'gate probe 4' where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'an invoice processor (invoices.process alone) is ADMITTED: record a submission act (invoices.process is the tracker seat)'),
  ('PE-UP-05', 'gw_fin', 'rows:1', $$update public.provision_entries set notes = 'gate probe 5' where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'the accounts seat (lsp_accounts) is ADMITTED: record a submission act (invoices.process is the tracker seat)');
select * from trz_wg.run('PE-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PE-DE-01', 'gw_view', 'rows:0', $$delete from public.provision_entries where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'a read-only seat (lsp_viewer) is refused: delete a tracker row (invoices.process updates it but never deletes it)'),
  ('PE-DE-02', 'gw_ops', 'rows:0', $$delete from public.provision_entries where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'the ops desk (lsp_operations_manager) is refused: delete a tracker row (invoices.process updates it but never deletes it)'),
  ('PE-DE-03', 'gw_proc', 'rows:0', $$delete from public.provision_entries where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'an invoice processor (invoices.process alone) is refused: delete a tracker row (invoices.process updates it but never deletes it)'),
  ('PE-DE-04', 'gw_fin', 'rows:1', $$delete from public.provision_entries where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')$$, 'the accounts seat (lsp_accounts) is ADMITTED: delete the same tracker row');
select * from trz_wg.run('PE-DE-');

-- ═════════ spend_authorisations ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SA-IN-01', 'gw_view', 'refused', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-11', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'a read-only seat (lsp_viewer) is refused: enter a spend authorisation'),
  ('SA-IN-02', 'gw_mgmt', 'refused', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-12', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the management seat (lsp_management) is refused: enter a spend authorisation'),
  ('SA-IN-03', 'gw_drv', 'refused', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-13', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'a driver (lsp_driver) is refused: enter a spend authorisation'),
  ('SA-IN-04', 'gw_proc', 'refused', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-14', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'an invoice processor (invoices.process alone) is refused: enter a spend authorisation'),
  ('SA-IN-05', 'gw_bill', 'refused', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-15', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the billing specialist (lsp_billing_specialist: invoices.create, no purchase_orders.manage) is refused: enter a spend authorisation'),
  ('SA-IN-06', 'gw_ops', 'rows:1', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-16', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the ops desk (lsp_operations_manager) is ADMITTED: enter a spend authorisation (purchase_orders.manage)'),
  ('SA-IN-07', 'gw_fin', 'rows:1', $$insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select makerkit.get_account_id_by_slug('gw-fin'), cr.id, 'GW-PO-17', 500.00, current_date - 30, current_date + 300, 'expired', 80 from public.customer_relationships cr where cr.customer_code = 'GW-1'$$, 'the accounts seat (lsp_accounts) is ADMITTED: enter a spend authorisation (purchase_orders.manage)');
select * from trz_wg.run('SA-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SA-UP-01', 'gw_view', 'rows:0', $$update public.spend_authorisations set alert_threshold_pct = 71 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: edit a spend authorisation'),
  ('SA-UP-02', 'gw_mgmt', 'rows:0', $$update public.spend_authorisations set alert_threshold_pct = 72 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: edit a spend authorisation'),
  ('SA-UP-03', 'gw_proc', 'rows:0', $$update public.spend_authorisations set alert_threshold_pct = 73 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: edit a spend authorisation'),
  ('SA-UP-04', 'gw_ops', 'rows:1', $$update public.spend_authorisations set alert_threshold_pct = 74 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: edit it'),
  ('SA-UP-05', 'gw_fin', 'rows:1', $$update public.spend_authorisations set alert_threshold_pct = 75 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the accounts seat (lsp_accounts) is ADMITTED: edit it'),
  ('SA-UP-06', 'gw_bill', 'rows:0', $$update public.spend_authorisations set alert_threshold_pct = 76 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the billing specialist (lsp_billing_specialist: invoices.create, no purchase_orders.manage) is refused since dom144 (TRZ-197): it issues invoices but does not manage POs, and the draw and the reverse no longer need it to write an authorisation'),
  ('SA-UP-07', 'gw_bill', 'rows:0', $$update public.spend_authorisations set status = 'expired' where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'nor change its status'),
  ('SA-UP-08', 'gw_bill', 'rows:0', $$update public.spend_authorisations set authorised_amount = 100000.00 where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'nor raise its authorised amount, which is the ceiling itself');
select * from trz_wg.run('SA-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SA-DE-01', 'gw_view', 'rows:0', $$delete from public.spend_authorisations where po_number = 'GW-PO-2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'a read-only seat (lsp_viewer) is refused: delete a spend authorisation'),
  ('SA-DE-02', 'gw_mgmt', 'rows:0', $$delete from public.spend_authorisations where po_number = 'GW-PO-2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the management seat (lsp_management) is refused: delete a spend authorisation'),
  ('SA-DE-03', 'gw_proc', 'rows:0', $$delete from public.spend_authorisations where po_number = 'GW-PO-2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'an invoice processor (invoices.process alone) is refused: delete a spend authorisation'),
  ('SA-DE-04', 'gw_bill', 'rows:0', $$delete from public.spend_authorisations where po_number = 'GW-PO-2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the billing specialist (lsp_billing_specialist: invoices.create, no purchase_orders.manage) is refused: delete a spend authorisation'),
  ('SA-DE-05', 'gw_ops', 'rows:1', $$delete from public.spend_authorisations where po_number = 'GW-PO-2' and account_id = makerkit.get_account_id_by_slug('gw-fin')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete it');
select * from trz_wg.run('SA-DE-');

-- ═════════ spend_drawdown_ledger ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('DL-IN-01', 'gw_view', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: append a ledger row (a draw is made by the seat that issues an invoice)'),
  ('DL-IN-02', 'gw_mgmt', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'the management seat (lsp_management) is refused: append a ledger row (a draw is made by the seat that issues an invoice)'),
  ('DL-IN-03', 'gw_ops', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: append a ledger row (a draw is made by the seat that issues an invoice)'),
  ('DL-IN-04', 'gw_proc', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'an invoice processor (invoices.process alone) is refused: append a ledger row (a draw is made by the seat that issues an invoice)'),
  ('DL-IN-05', 'gw_fin', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'the accounts seat (lsp_accounts) is refused since dom144 (TRZ-197): INSERT is not granted to authenticated, and only the two drawdown functions write the ledger'),
  ('DL-IN-06', 'gw_owner', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'the account owner (invoices.admin) is refused the same way'),
  ('DL-IN-07', 'gw_bill', 'refused', $$insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select makerkit.get_account_id_by_slug('gw-fin'), (select id from public.spend_authorisations where po_number = 'GW-PO-1' and account_id = makerkit.get_account_id_by_slug('gw-fin')), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 'draw', 100, 99900 from (select 1) as x$$, 'the billing specialist (invoices.create) is refused the same way, for a draw row; a reverse row is refused by the same missing privilege');
select * from trz_wg.run('DL-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('DL-UP-01', 'gw_fin', 'refused', $$update public.spend_drawdown_ledger set amount_paise = 1$$, 'the accounts seat (lsp_accounts) is refused: rewrite a ledger row. Append-only by grant'),
  ('DL-UP-02', 'gw_owner', 'refused', $$update public.spend_drawdown_ledger set amount_paise = 1$$, 'the account owner (invoices.admin) is refused: rewrite a ledger row. Append-only by grant');
select * from trz_wg.run('DL-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('DL-DE-01', 'gw_fin', 'refused', $$delete from public.spend_drawdown_ledger$$, 'the accounts seat (lsp_accounts) is refused: delete a ledger row. Append-only by grant'),
  ('DL-DE-02', 'gw_owner', 'refused', $$delete from public.spend_drawdown_ledger$$, 'the account owner (invoices.admin) is refused: delete a ledger row. Append-only by grant');
select * from trz_wg.run('DL-DE-');

-- ═════════ TRZ-197 · the drawdown goes through the two functions, and only for the seat that issues ═════════
-- dom144 makes draw_down_spend_authorisation and reverse_spend_drawdown SECURITY DEFINER with their own check (invoices.create or
-- invoices.admin), so the seat that issues still draws a PO down and a credit note still restores it, while the direct writes above
-- are refused. A call reports 'rows:1' when it runs, 'refused' when the function's own check refuses it.
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('SD-01', 'gw_bill', 'rows:1', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'), 1000)$$,
   'the billing specialist still draws the PO down when an invoice is issued, through the function'),
  ('SD-02', 'gw_proc', 'refused', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'), 1000)$$,
   'an invoice processor (invoices.process alone) is refused by the function''s own check'),
  ('SD-03', 'gw_view', 'refused', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'), 1000)$$,
   'and so is a read-only seat'),
  ('SD-04', 'gw_bill', 'rows:1', $$select public.reverse_spend_drawdown(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'), (select id from public.credit_notes where notes = 'cn4'), 500)$$,
   'a partial credit note (cn4, a draft of the SD invoice for 1180) still restores what the invoice drew, through the function. A reversal names a credit note of the invoice since dom186, so this case passes one'),
  ('SD-05', 'gw_bill', 'error:FN005', $$select public.reverse_spend_drawdown(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'), (select id from public.credit_notes where notes = 'cn5'), 600)$$,
   'a reverse can never exceed what is still drawn against that invoice: 1000 drawn, 500 restored, 600 refused (cn5 is for 1180 and unused, so only the invoice cap refuses)'),
  ('SD-06', 'gw_bill', 'error:FN005', $$select public.reverse_spend_drawdown(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-3'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), (select id from public.credit_notes where notes = 'cn3'), 100)$$,
   'nor restore balance to an authorisation the invoice never drew from: I1 drew 100 from PO-1, so PO-3 can take back nothing (the cap is per authorisation)'),
  ('SD-08', 'gw_owner', 'error:FN002', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-other'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-4'), (select id from public.customer_invoices where notes = 'sd-draft'), 100)$$,
   'a seat with invoices.admin on ANOTHER account cannot draw by naming its own account and its own authorisation (PO-4, for the same customer) with an invoice of THIS account: the invoice is not on the account named. Only that rule refuses it'),
  ('SD-09', 'gw_owner', 'error:FN002', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-other'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'gw-other-draft'), 100)$$,
   'nor draw on THIS account''s authorisation (PO-1) by naming its own account and a real invoice of its own (the customer matches): the authorisation is not on the account named. Only that rule refuses it'),
  ('SD-14', 'gw_owner', 'error:FN002', $$select public.draw_down_spend_authorisation(makerkit.get_account_id_by_slug('gw-other'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-4'), null, 100)$$,
   'nor draw with no invoice at all, though the account and its authorisation are real: every caller must name the invoice (dom186)'),
  ('SD-10', 'gw_bill', 'error:FN002', $$select public.reverse_spend_drawdown(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where notes = 'sd-draft'),
      (select id from public.credit_notes where notes = 'cn1'), 10)$$,
   'a reverse naming a credit note of a DIFFERENT invoice is refused: cn1 is a credit note of I1, not of the SD invoice'),
  ('SD-11', 'gw_bill', 'rows:1', $$select public.reverse_spend_drawdown(makerkit.get_account_id_by_slug('gw-fin'),
      (select id from public.spend_authorisations where po_number = 'GW-PO-1'), (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'),
      (select id from public.credit_notes where notes = 'cn1'), 50)$$,
   'and a credit note of the same invoice restores through the function: cn1 gives back 50 of the 100 I1 drew from PO-1');
select * from trz_wg.run('SD-');
set local role postgres;
select is(public.spend_authorisation_balance_paise((select id from public.spend_authorisations where po_number = 'GW-PO-1')), 99450::bigint,
  'SD-07: PO-1 holds exactly what the admitted calls left: 100000 authorised, the fixture''s 100 drawn, SD-01''s 1000 drawn, SD-04''s 500 and SD-11''s 50 restored; no refused write moved it');
-- SD-12: an authenticated session with no user id (claims without a sub) is refused, not waved through by a null.
create temp table sd12_ids on commit drop as
select makerkit.get_account_id_by_slug('gw-fin') as account_id,
       (select id from public.spend_authorisations where po_number = 'GW-PO-1') as sa_id,
       (select id from public.customer_invoices where notes = 'sd-draft') as inv_id;
grant select on sd12_ids to authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.draw_down_spend_authorisation(i.account_id, i.sa_id, i.inv_id, 100) from sd12_ids i $$,
  '42501', null, 'SD-12: an authenticated session with no user id is refused the draw (42501), not admitted by a null permission check');
select throws_ok($$ select public.reverse_spend_drawdown(i.account_id, i.sa_id, i.inv_id, null, 100) from sd12_ids i $$,
  '42501', null, 'SD-13: and the reverse');
set local role postgres;
select set_config('request.jwt.claims', '', true);

-- ═════════ the acceptance criterion: a read-only role cannot change or delete an ISSUED invoice ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('AC-01', 'gw_view', 'rows:0', $$update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'GW/INV/26-27/00001'$$, 'a read-only seat changes the amounts of an ISSUED invoice: no row is there for it to change'),
  ('AC-02', 'gw_view', 'rows:0', $$delete from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'$$, 'a read-only seat deletes an ISSUED invoice: no row'),
  ('AC-03', 'gw_mgmt', 'rows:0', $$update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'GW/INV/26-27/00001'$$, 'the management seat changes the amounts of an ISSUED invoice: no row'),
  ('AC-04', 'gw_ops', 'rows:0', $$update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'GW/INV/26-27/00001'$$, 'the ops desk changes the amounts of an ISSUED invoice: no row'),
  ('AC-05', 'gw_fin', 'error:FN013', $$update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'GW/INV/26-27/00001'$$, 'the accounts seat IS admitted by the gate and is stopped by the seal (dom121): two independent layers'),
  ('AC-06', 'gw_fin', 'error:FN014', $$delete from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'$$, 'the accounts seat deleting an ISSUED invoice is stopped by the seal'),
  ('AC-07', 'gw_owner', 'error:FN013', $$update public.customer_invoices set taxable_paise = 1, grand_total_paise = 1 + total_tax_paise where invoice_number = 'GW/INV/26-27/00001'$$, 'the account owner (invoices.admin) is stopped by the seal too');
select * from trz_wg.run('AC-');

-- the seal and the gate leave the issued invoice exactly as it was issued, after every attempt above
select is((select grand_total_paise from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 118000::bigint,
  'AC-08: the issued invoice still holds the amount it was issued at (118000) after the read-only, the management, the ops and the accounts attempts');
select is((select count(*)::int from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001'), 1,
  'AC-09: and it still exists');
select is((select count(*)::int from public.customer_invoice_lines
            where customer_invoice_id = (select id from public.customer_invoices where invoice_number = 'GW/INV/26-27/00001')), 2,
  'AC-10: with both of its lines');

select * from finish();
ROLLBACK;
