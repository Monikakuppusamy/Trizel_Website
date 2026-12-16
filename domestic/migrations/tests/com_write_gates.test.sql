-- ============================================================================
-- dom123 · pricing: writes to rate cards, charge lines and cost lines are gated · pgTAP
-- ============================================================================
-- THE CLAIM, per table and per command: a seat that does not hold one of the permissions the services assert for that
-- write is REFUSED when it runs the statement directly against the database as role authenticated, and a seat that does
-- is ADMITTED. Four tables (customer_rate_cards, customer_rate_lines, lr_charge_lines, lr_cost_lines), three commands.
-- The case runner, the meaning of 'refused' and 'rows:0', and why every refusal is followed by an admitted control, are in
-- testlib/write_gate.sql and in fin_write_gates.test.sql, which is the first of the three suites to use them.
--
-- TWO THINGS HERE ARE NOT WHAT THEY LOOK LIKE.
--   1. THE APPLY TIER NO LONGER ADMITS shipments.view (CR-36, TRZ-195, dom127). dom123 admitted it on the INSERT and DELETE
--      of lr_charge_lines and lr_cost_lines, and these cases pinned the read-only seat and the driver as ADMITTED, KNOWN AND
--      LEFT OPEN. dom127 narrowed both tables to shipments.manage, invoices.create and invoices.admin, so those cases now
--      assert REFUSED. A refusal only proves the gate when the base policy would otherwise admit the seat: dom012 admits any
--      account member, so every INSERT refusal here is behavioural. A DELETE refusal also needs a seat that can SEE the
--      row (dom064 and dom084 hide it otherwise): cw_view and cw_mgmt see charge lines, and only cw_mgmt (costs.view) sees
--      cost lines, so the CH-DE and CO-DE refusals use those seats and run BEFORE the admitted control deletes the rows.
--   2. UPDATE IS THE OVERRIDE TIER, NOT THE APPLY TIER. A seat that holds only shipments.view cannot override a priced
--      line (rate_cards.edit|manage or invoices.admin|process), so the update cases do refuse the read-only seat and the driver.
--
-- THE SEATS are the platform's real roles:
--   cw_acm lsp_account_manager · cw_ops lsp_operations_manager (shipments.manage, rate_cards.create|edit, no invoices.*)
--   cw_fin lsp_accounts (invoices.create|process, no rate_cards.*) · cw_mgmt lsp_management (rate_cards.approve and view only, costs.view, shipments.view)
--   cw_view lsp_viewer · cw_drv lsp_driver · cw_proc invoice_processor · cw_iv invoice_viewer · cw_owner owner
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(75);

select tests.create_supabase_user('cw_owner', 'cw_owner@test.com');
select tests.create_supabase_user('cw_acm',   'cw_acm@test.com');
select tests.create_supabase_user('cw_ops',   'cw_ops@test.com');
select tests.create_supabase_user('cw_fin',   'cw_fin@test.com');
select tests.create_supabase_user('cw_mgmt',  'cw_mgmt@test.com');
select tests.create_supabase_user('cw_view',  'cw_view@test.com');
select tests.create_supabase_user('cw_drv',   'cw_drv@test.com');
select tests.create_supabase_user('cw_proc',  'cw_proc@test.com');
select tests.create_supabase_user('cw_iv',    'cw_iv@test.com');
set local role postgres;

select public.create_team_account('Cw Com'::text, tests.get_supabase_uid('cw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cw_owner'), makerkit.get_account_id_by_slug('cw-com'), 'owner'),
  (tests.get_supabase_uid('cw_acm'),   makerkit.get_account_id_by_slug('cw-com'), 'lsp_account_manager'),
  (tests.get_supabase_uid('cw_ops'),   makerkit.get_account_id_by_slug('cw-com'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('cw_fin'),   makerkit.get_account_id_by_slug('cw-com'), 'lsp_accounts'),
  (tests.get_supabase_uid('cw_mgmt'),  makerkit.get_account_id_by_slug('cw-com'), 'lsp_management'),
  (tests.get_supabase_uid('cw_view'),  makerkit.get_account_id_by_slug('cw-com'), 'lsp_viewer'),
  (tests.get_supabase_uid('cw_drv'),   makerkit.get_account_id_by_slug('cw-com'), 'lsp_driver'),
  (tests.get_supabase_uid('cw_proc'),  makerkit.get_account_id_by_slug('cw-com'), 'invoice_processor'),
  (tests.get_supabase_uid('cw_iv'),    makerkit.get_account_id_by_slug('cw-com'), 'invoice_viewer')
on conflict (user_id, account_id) do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('cw-com'), tests.get_supabase_uid('cw_drv'), 'Cw Customer', 'CW-1');

-- three LRs: LR1 takes the inserts, LR2 holds the lines the UPDATE probes edit, LR3 holds the lines the DELETE probes remove
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('cw-com'), 'CW/MAA/26/' || (810000 + n), cr.id, 'Cw Shipper', 'Cw Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'CW-1';
insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'FREIGHT', 'Air freight', 100000, 100000 from public.house_records hr where hr.lr_number in ('CW/MAA/26/810002', 'CW/MAA/26/810003');
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'AIR_FREIGHT', 'Airline', 60000, 60000 from public.house_records hr where hr.lr_number in ('CW/MAA/26/810002', 'CW/MAA/26/810003');

-- two rate cards (RC-1 is edited and takes new lines, RC-2 is deleted) and two lines on RC-1 (LINE-1 is repriced, LINE-2 is deleted)
insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
select makerkit.get_account_id_by_slug('cw-com'), cr.id, v.code, 'Cw ' || v.code, 'air_a2a'
  from public.customer_relationships cr, (values ('CW-RC-1'), ('CW-RC-2')) as v(code) where cr.customer_code = 'CW-1';
insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
select c.account_id, c.id, v.code, 'per_shipment', 1000
  from public.customer_rate_cards c, (values ('CW-LINE-1'), ('CW-LINE-2')) as v(code) where c.card_code = 'CW-RC-1';

-- ═════════ customer_rate_cards ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RK-IN-01', 'cw_fin', 'refused', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-1', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'the accounts seat (lsp_accounts) is refused: create a rate card'),
  ('RK-IN-02', 'cw_mgmt', 'refused', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-2', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'the management seat (lsp_management) is refused: create a rate card'),
  ('RK-IN-03', 'cw_view', 'refused', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-3', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'a read-only seat (lsp_viewer) is refused: create a rate card'),
  ('RK-IN-04', 'cw_drv', 'refused', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-4', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'a driver (lsp_driver) is refused: create a rate card'),
  ('RK-IN-05', 'cw_proc', 'refused', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-5', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'an invoice processor (invoice_processor) is refused: create a rate card'),
  ('RK-IN-06', 'cw_ops', 'rows:1', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-6', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'the ops desk (lsp_operations_manager) is ADMITTED: create a rate card'),
  ('RK-IN-07', 'cw_acm', 'rows:1', $$insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode) select makerkit.get_account_id_by_slug('cw-com'), cr.id, 'CW-NEW-7', 'probe', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'CW-1'$$, 'the account manager (lsp_account_manager) is ADMITTED: create a rate card');
select * from trz_wg.run('RK-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RK-UP-01', 'cw_fin', 'rows:0', $$update public.customer_rate_cards set notes = 'gate probe 1' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the accounts seat (lsp_accounts) is refused: edit a rate card'),
  ('RK-UP-02', 'cw_mgmt', 'rows:0', $$update public.customer_rate_cards set notes = 'gate probe 2' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the management seat (lsp_management) is refused: edit a rate card'),
  ('RK-UP-03', 'cw_view', 'rows:0', $$update public.customer_rate_cards set notes = 'gate probe 3' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'a read-only seat (lsp_viewer) is refused: edit a rate card'),
  ('RK-UP-04', 'cw_proc', 'rows:0', $$update public.customer_rate_cards set notes = 'gate probe 4' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'an invoice processor (invoice_processor) is refused: edit a rate card'),
  ('RK-UP-05', 'cw_ops', 'rows:1', $$update public.customer_rate_cards set notes = 'gate probe 5' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: edit the same rate card'),
  ('RK-UP-06', 'cw_acm', 'rows:1', $$update public.customer_rate_cards set notes = 'gate probe 6' where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the account manager (lsp_account_manager) is ADMITTED: edit the same rate card');
select * from trz_wg.run('RK-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RK-DE-01', 'cw_fin', 'rows:0', $$delete from public.customer_rate_cards where card_code = 'CW-RC-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the accounts seat (lsp_accounts) is refused: delete a rate card'),
  ('RK-DE-02', 'cw_mgmt', 'rows:0', $$delete from public.customer_rate_cards where card_code = 'CW-RC-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the management seat (lsp_management) is refused: delete a rate card'),
  ('RK-DE-03', 'cw_view', 'rows:0', $$delete from public.customer_rate_cards where card_code = 'CW-RC-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'a read-only seat (lsp_viewer) is refused: delete a rate card'),
  ('RK-DE-04', 'cw_proc', 'rows:0', $$delete from public.customer_rate_cards where card_code = 'CW-RC-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'an invoice processor (invoice_processor) is refused: delete a rate card'),
  ('RK-DE-05', 'cw_acm', 'rows:1', $$delete from public.customer_rate_cards where card_code = 'CW-RC-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the account manager (lsp_account_manager) is ADMITTED: delete the same rate card');
select * from trz_wg.run('RK-DE-');

-- ═════════ customer_rate_lines ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RL-IN-01', 'cw_fin', 'refused', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-1', 'per_shipment', 1000 from (select 1) as x$$, 'the accounts seat (lsp_accounts) is refused: add a rate line'),
  ('RL-IN-02', 'cw_mgmt', 'refused', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-2', 'per_shipment', 1000 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a rate line'),
  ('RL-IN-03', 'cw_view', 'refused', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-3', 'per_shipment', 1000 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a rate line'),
  ('RL-IN-04', 'cw_drv', 'refused', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-4', 'per_shipment', 1000 from (select 1) as x$$, 'a driver (lsp_driver) is refused: add a rate line'),
  ('RL-IN-05', 'cw_proc', 'refused', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-5', 'per_shipment', 1000 from (select 1) as x$$, 'an invoice processor (invoice_processor) is refused: add a rate line'),
  ('RL-IN-06', 'cw_ops', 'rows:1', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-6', 'per_shipment', 1000 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a rate line'),
  ('RL-IN-07', 'cw_acm', 'rows:1', $$insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.customer_rate_cards where card_code = 'CW-RC-1' and account_id = makerkit.get_account_id_by_slug('cw-com')), 'CW-NEW-7', 'per_shipment', 1000 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a rate line');
select * from trz_wg.run('RL-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RL-UP-01', 'cw_fin', 'rows:0', $$update public.customer_rate_lines set rate_paise = 1101 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the accounts seat (lsp_accounts) is refused: reprice a rate line'),
  ('RL-UP-02', 'cw_mgmt', 'rows:0', $$update public.customer_rate_lines set rate_paise = 1102 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the management seat (lsp_management) is refused: reprice a rate line'),
  ('RL-UP-03', 'cw_view', 'rows:0', $$update public.customer_rate_lines set rate_paise = 1103 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'a read-only seat (lsp_viewer) is refused: reprice a rate line'),
  ('RL-UP-04', 'cw_proc', 'rows:0', $$update public.customer_rate_lines set rate_paise = 1104 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'an invoice processor (invoice_processor) is refused: reprice a rate line'),
  ('RL-UP-05', 'cw_ops', 'rows:1', $$update public.customer_rate_lines set rate_paise = 1105 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: reprice the same rate line'),
  ('RL-UP-06', 'cw_acm', 'rows:1', $$update public.customer_rate_lines set rate_paise = 1106 where charge_code = 'CW-LINE-1' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the account manager (lsp_account_manager) is ADMITTED: reprice the same rate line');
select * from trz_wg.run('RL-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RL-DE-01', 'cw_fin', 'rows:0', $$delete from public.customer_rate_lines where charge_code = 'CW-LINE-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the accounts seat (lsp_accounts) is refused: delete a rate line'),
  ('RL-DE-02', 'cw_mgmt', 'rows:0', $$delete from public.customer_rate_lines where charge_code = 'CW-LINE-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the management seat (lsp_management) is refused: delete a rate line'),
  ('RL-DE-03', 'cw_view', 'rows:0', $$delete from public.customer_rate_lines where charge_code = 'CW-LINE-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'a read-only seat (lsp_viewer) is refused: delete a rate line'),
  ('RL-DE-04', 'cw_proc', 'rows:0', $$delete from public.customer_rate_lines where charge_code = 'CW-LINE-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'an invoice processor (invoice_processor) is refused: delete a rate line'),
  ('RL-DE-05', 'cw_acm', 'rows:1', $$delete from public.customer_rate_lines where charge_code = 'CW-LINE-2' and account_id = makerkit.get_account_id_by_slug('cw-com')$$, 'the account manager (lsp_account_manager) is ADMITTED: delete the same rate line');
select * from trz_wg.run('RL-DE-');

-- ═════════ lr_charge_lines ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CH-IN-01', 'cw_proc', 'refused', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 21, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'an invoice processor (invoice_processor) is refused: add a charge line (holds no shipments or invoices write permission at all)'),
  ('CH-IN-02', 'cw_iv', 'refused', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 22, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'an invoice viewer (invoice_viewer) is refused: add a charge line (holds no shipments or invoices write permission at all)'),
  ('CH-IN-03', 'cw_ops', 'rows:1', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 23, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a charge line'),
  ('CH-IN-04', 'cw_fin', 'rows:1', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 24, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: add a charge line'),
  ('CH-IN-05', 'cw_acm', 'rows:1', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 25, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a charge line'),
  ('CH-IN-06', 'cw_view', 'refused', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 26, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a charge line (CR-36)'),
  ('CH-IN-07', 'cw_drv', 'refused', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 27, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'a driver (lsp_driver) is refused: add a charge line (CR-36)'),
  ('CH-IN-08', 'cw_mgmt', 'refused', $$insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 28, 'FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a charge line (CR-36)');
select * from trz_wg.run('CH-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CH-UP-01', 'cw_mgmt', 'rows:0', $$update public.lr_charge_lines set description = 'gate probe 1' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the management seat (lsp_management) is refused: override a priced line'),
  ('CH-UP-02', 'cw_view', 'rows:0', $$update public.lr_charge_lines set description = 'gate probe 2' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'a read-only seat (lsp_viewer) is refused: override a priced line'),
  ('CH-UP-03', 'cw_drv', 'rows:0', $$update public.lr_charge_lines set description = 'gate probe 3' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'a driver (lsp_driver) is refused: override a priced line'),
  ('CH-UP-04', 'cw_iv', 'rows:0', $$update public.lr_charge_lines set description = 'gate probe 4' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'an invoice viewer (invoice_viewer) is refused: override a priced line'),
  ('CH-UP-05', 'cw_ops', 'rows:1', $$update public.lr_charge_lines set description = 'gate probe 5' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: override the same priced line'),
  ('CH-UP-06', 'cw_fin', 'rows:1', $$update public.lr_charge_lines set description = 'gate probe 6' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the accounts seat (lsp_accounts) is ADMITTED: override the same priced line');
select * from trz_wg.run('CH-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CH-DE-01', 'cw_proc', 'rows:0', $$delete from public.lr_charge_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'an invoice processor (invoice_processor) is refused: delete the auto-rated lines (a re-rate)'),
  ('CH-DE-02', 'cw_iv', 'rows:0', $$delete from public.lr_charge_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'an invoice viewer (invoice_viewer) is refused: delete the auto-rated lines (a re-rate)'),
  ('CH-DE-03', 'cw_view', 'rows:0', $$delete from public.lr_charge_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'a read-only seat (lsp_viewer) is refused, and can see the rows: delete the auto-rated lines (CR-36)'),
  ('CH-DE-04', 'cw_mgmt', 'rows:0', $$delete from public.lr_charge_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'the management seat (lsp_management) is refused, and can see the rows: delete the auto-rated lines (CR-36)'),
  ('CH-DE-05', 'cw_ops', 'rows:1', $$delete from public.lr_charge_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same lines');
select * from trz_wg.run('CH-DE-');

-- ═════════ lr_cost_lines ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CO-IN-01', 'cw_proc', 'refused', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 21, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'an invoice processor (invoice_processor) is refused: add a cost line'),
  ('CO-IN-02', 'cw_iv', 'refused', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 22, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'an invoice viewer (invoice_viewer) is refused: add a cost line'),
  ('CO-IN-03', 'cw_ops', 'rows:1', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 23, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a cost line'),
  ('CO-IN-04', 'cw_fin', 'rows:1', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 24, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the accounts seat (lsp_accounts) is ADMITTED: add a cost line'),
  ('CO-IN-05', 'cw_acm', 'rows:1', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 25, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a cost line'),
  ('CO-IN-06', 'cw_view', 'refused', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 26, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a cost line (CR-36)'),
  ('CO-IN-07', 'cw_drv', 'refused', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 27, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'a driver (lsp_driver) is refused: add a cost line (CR-36)'),
  ('CO-IN-08', 'cw_mgmt', 'refused', $$insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise) select makerkit.get_account_id_by_slug('cw-com'), (select id from public.house_records where lr_number = 'CW/MAA/26/810001'), 28, 'AIR_FREIGHT', 'probe', 100, 100 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a cost line (CR-36)');
select * from trz_wg.run('CO-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CO-UP-01', 'cw_mgmt', 'rows:0', $$update public.lr_cost_lines set description = 'gate probe 1' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the management seat (lsp_management) is refused: edit a cost line'),
  ('CO-UP-02', 'cw_view', 'rows:0', $$update public.lr_cost_lines set description = 'gate probe 2' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'a read-only seat (lsp_viewer) is refused: edit a cost line'),
  ('CO-UP-03', 'cw_drv', 'rows:0', $$update public.lr_cost_lines set description = 'gate probe 3' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'a driver (lsp_driver) is refused: edit a cost line'),
  ('CO-UP-04', 'cw_proc', 'rows:0', $$update public.lr_cost_lines set description = 'gate probe 4' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'an invoice processor (invoice_processor) is refused: edit a cost line'),
  ('CO-UP-05', 'cw_ops', 'rows:1', $$update public.lr_cost_lines set description = 'gate probe 5' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: edit the same cost line'),
  ('CO-UP-06', 'cw_fin', 'rows:1', $$update public.lr_cost_lines set description = 'gate probe 6' where line_no = 1 and house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810002')$$, 'the accounts seat (lsp_accounts) is ADMITTED: edit the same cost line');
select * from trz_wg.run('CO-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CO-DE-01', 'cw_proc', 'rows:0', $$delete from public.lr_cost_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'an invoice processor (invoice_processor) is refused: delete the auto-rated cost lines'),
  ('CO-DE-02', 'cw_iv', 'rows:0', $$delete from public.lr_cost_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'an invoice viewer (invoice_viewer) is refused: delete the auto-rated cost lines'),
  ('CO-DE-03', 'cw_mgmt', 'rows:0', $$delete from public.lr_cost_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'the management seat (lsp_management) is refused, and can see the rows: delete the auto-rated cost lines (CR-36)'),
  ('CO-DE-04', 'cw_ops', 'rows:1', $$delete from public.lr_cost_lines where house_record_id = (select id from public.house_records where lr_number = 'CW/MAA/26/810003')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same lines');
select * from trz_wg.run('CO-DE-');

-- ── ST · the gates are where they are claimed to be ──────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE')
              and roles = '{authenticated}' and policyname like '%\_write\_gate\_%'
              and tablename in ('customer_rate_cards', 'customer_rate_lines', 'lr_charge_lines', 'lr_cost_lines')), 12,
  'ST-01: four tables carry three restrictive write-gate policies each, one per command, all to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('customer_rate_cards', 'customer_rate_lines', 'lr_charge_lines', 'lr_cost_lines')
              and (cmd = 'ALL' or permissive <> 'RESTRICTIVE')), 0,
  'ST-02: and none is FOR ALL or permissive');

select * from finish();
ROLLBACK;
