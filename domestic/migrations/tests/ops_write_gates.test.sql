-- ============================================================================
-- dom124 · the shipment and the notification record: writes are gated · pgTAP
-- ============================================================================
-- THE CLAIM, per table and per command: a seat that does not hold one of the permissions the services assert for that
-- write is REFUSED when it runs the statement directly against the database as role authenticated, and a seat that does
-- is ADMITTED. Eight tables (house_records, lr_packages, lr_customer_refs, transport_legs, bookings, master_shipments,
-- pre_alerts, notification_dispatches), three commands. The case runner, the meaning of 'refused' and 'rows:0', and why
-- every refusal is followed by an admitted control, are in testlib/write_gate.sql and in fin_write_gates.test.sql.
--
-- THE POINT OF THE SEATS HERE IS THAT THE FIELD ROLES ARE NOT ONE ROLE. A driver holds shipments.pickup, the airport team
-- shipments.weigh, flight and mawb, the delivery team shipments.deliver, and each updates the LR through its own leg. So
-- house_records UPDATE admits all three and refuses a read-only seat and the management seat, while INSERT and DELETE are
-- the desk's alone. lr_customer_refs is the other place the three differ: a driver APPENDS references (ConfirmPickup) and
-- is admitted to INSERT, and is refused UPDATE and DELETE, which is the narrowing that stops that seat wiping every
-- reference on the tenant (it was not refused before: 32 rows were open to it on the clean-room seed, measured 16 Oct).
--
-- WHAT IS DELIBERATELY ABSENT. The MAWB columns of master_shipments are guarded by the dom090 ticket trigger and by
-- assign_mawb, a SECURITY DEFINER function a policy does not apply to; mas_master_shipments.test.sql owns that claim.
-- The customer portal's booking request (submit_portal_booking) is SECURITY DEFINER too.
--
-- THE SEATS are the platform's real roles:
--   ow_ops lsp_operations_manager · ow_acm lsp_account_manager · ow_owner owner · ow_drv lsp_driver · ow_air lsp_airport_staff
--   ow_dlv lsp_delivery_staff · ow_fin lsp_accounts · ow_mgmt lsp_management · ow_view lsp_viewer
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(144);

select tests.create_supabase_user('ow_owner', 'ow_owner@test.com');
select tests.create_supabase_user('ow_acm',   'ow_acm@test.com');
select tests.create_supabase_user('ow_ops',   'ow_ops@test.com');
select tests.create_supabase_user('ow_drv',   'ow_drv@test.com');
select tests.create_supabase_user('ow_air',   'ow_air@test.com');
select tests.create_supabase_user('ow_dlv',   'ow_dlv@test.com');
select tests.create_supabase_user('ow_fin',   'ow_fin@test.com');
select tests.create_supabase_user('ow_mgmt',  'ow_mgmt@test.com');
select tests.create_supabase_user('ow_view',  'ow_view@test.com');
set local role postgres;

select public.create_team_account('Ow Ops'::text, tests.get_supabase_uid('ow_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('ow_owner'), makerkit.get_account_id_by_slug('ow-ops'), 'owner'),
  (tests.get_supabase_uid('ow_acm'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_account_manager'),
  (tests.get_supabase_uid('ow_ops'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('ow_drv'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_driver'),
  (tests.get_supabase_uid('ow_air'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_airport_staff'),
  (tests.get_supabase_uid('ow_dlv'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_delivery_staff'),
  (tests.get_supabase_uid('ow_fin'),   makerkit.get_account_id_by_slug('ow-ops'), 'lsp_accounts'),
  (tests.get_supabase_uid('ow_mgmt'),  makerkit.get_account_id_by_slug('ow-ops'), 'lsp_management'),
  (tests.get_supabase_uid('ow_view'),  makerkit.get_account_id_by_slug('ow-ops'), 'lsp_viewer')
on conflict (user_id, account_id) do nothing;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('ow-ops'), tests.get_supabase_uid('ow_drv'), 'Ow Customer', 'OW-1');

-- three LRs. LR1 carries the children the probes change and delete. LR2 is the LR the UPDATE probe edits. LR3 has no child at all,
-- so deleting it is the policy's verdict and not a foreign key's.
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/' || (820000 + n), cr.id, 'Ow Shipper', 'Ow Receiver',
       'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'OW-1';
insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm)
select hr.account_id, hr.id, 5, v.len, 10, 10
  from public.house_records hr, (values (11), (12)) as v(len) where hr.lr_number = 'OW/MAA/26/820001';
insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number)
select hr.account_id, hr.id, v.ref from public.house_records hr, (values ('OWREF-1'), ('OWREF-2')) as v(ref) where hr.lr_number = 'OW/MAA/26/820001';
insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence)
select hr.account_id, hr.id, 'pickup', v.seq from public.house_records hr, (values (1), (2)) as v(seq) where hr.lr_number = 'OW/MAA/26/820001';
insert into public.bookings (account_id, customer_id, pieces)
select makerkit.get_account_id_by_slug('ow-ops'), cr.id, v.pcs from public.customer_relationships cr, (values (7), (8)) as v(pcs) where cr.customer_code = 'OW-1';
-- bookings default to source 'ops' and status 'requested'; pieces tells the two apart
insert into public.master_shipments (account_id, flight_number)
select makerkit.get_account_id_by_slug('ow-ops'), v.f from (values ('OW-101'), ('OW-102')) as v(f);
insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select ms.account_id, ms.id, v.mawb, v.ref, 'probe', 'probe'
  from public.master_shipments ms, (values ('MAWB-OW-1', 'PA/26/90001'), ('MAWB-OW-2', 'PA/26/90002')) as v(mawb, ref) where ms.flight_number = 'OW-101';
-- a domain event and its outbox row for the dispatches to hang off, through the real function
select public.emit_domain_event(makerkit.get_account_id_by_slug('ow-ops'), 'lr',
         (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null);
insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'ops@example.test', 'customer', 'milestone', v.k, 'probe', 'probe'
  from public.domain_events e, (values ('ow-nd-1'), ('ow-nd-2')) as v(k)
 where e.account_id = makerkit.get_account_id_by_slug('ow-ops');

-- ═════════ house_records ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('HR-IN-01', 'ow_drv', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829001', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'a driver (shipments.pickup) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-02', 'ow_air', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829002', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the airport team (shipments.weigh, flight, mawb) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-03', 'ow_dlv', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829003', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the delivery team (shipments.deliver) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-04', 'ow_fin', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829004', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-05', 'ow_mgmt', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829005', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the management seat (lsp_management) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-06', 'ow_view', 'refused', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829006', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: create an LR (CreateDraftLR is the desk)'),
  ('HR-IN-07', 'ow_ops', 'rows:1', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829007', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: create an LR'),
  ('HR-IN-08', 'ow_acm', 'rows:1', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829008', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: create an LR'),
  ('HR-IN-09', 'ow_owner', 'rows:1', $$insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state)
select makerkit.get_account_id_by_slug('ow-ops'), 'OW/MAA/26/829009', 'probe', 'probe', 'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka' from (select 1) as x$$, 'the account owner (owner) is ADMITTED: create an LR');
select * from trz_wg.run('HR-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('HR-UP-01', 'ow_mgmt', 'rows:0', $$update public.house_records set consignee_name = 'gate probe 1' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: change an LR'),
  ('HR-UP-02', 'ow_view', 'rows:0', $$update public.house_records set consignee_name = 'gate probe 2' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: change an LR'),
  ('HR-UP-03', 'ow_ops', 'rows:1', $$update public.house_records set consignee_name = 'gate probe 3' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same LR (each of these performs a leg or a status move through a service)'),
  ('HR-UP-04', 'ow_drv', 'rows:1', $$update public.house_records set consignee_name = 'gate probe 4' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is ADMITTED: change the same LR (each of these performs a leg or a status move through a service)'),
  ('HR-UP-05', 'ow_air', 'rows:1', $$update public.house_records set consignee_name = 'gate probe 5' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is ADMITTED: change the same LR (each of these performs a leg or a status move through a service)'),
  ('HR-UP-06', 'ow_dlv', 'rows:1', $$update public.house_records set consignee_name = 'gate probe 6' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is ADMITTED: change the same LR (each of these performs a leg or a status move through a service)'),
  ('HR-UP-07', 'ow_fin', 'rows:1', $$update public.house_records set consignee_name = 'gate probe 7' where lr_number = 'OW/MAA/26/820002' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: change the same LR (each of these performs a leg or a status move through a service)');
select * from trz_wg.run('HR-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('HR-DE-01', 'ow_drv', 'rows:0', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete an LR (no service ever does; the desk owns the record)'),
  ('HR-DE-02', 'ow_air', 'rows:0', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is refused: delete an LR (no service ever does; the desk owns the record)'),
  ('HR-DE-03', 'ow_dlv', 'rows:0', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is refused: delete an LR (no service ever does; the desk owns the record)'),
  ('HR-DE-04', 'ow_fin', 'rows:0', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete an LR (no service ever does; the desk owns the record)'),
  ('HR-DE-05', 'ow_view', 'rows:0', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete an LR (no service ever does; the desk owns the record)'),
  ('HR-DE-06', 'ow_ops', 'rows:1', $$delete from public.house_records where lr_number = 'OW/MAA/26/820003' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same LR');
select * from trz_wg.run('HR-DE-');

-- ═════════ lr_packages ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PK-IN-01', 'ow_drv', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 11, 10, 10, 10 from (select 1) as x$$, 'a driver (shipments.pickup) is refused: add a package'),
  ('PK-IN-02', 'ow_air', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 12, 10, 10, 10 from (select 1) as x$$, 'the airport team (shipments.weigh, flight, mawb) is refused: add a package'),
  ('PK-IN-03', 'ow_dlv', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 13, 10, 10, 10 from (select 1) as x$$, 'the delivery team (shipments.deliver) is refused: add a package'),
  ('PK-IN-04', 'ow_fin', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 14, 10, 10, 10 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: add a package'),
  ('PK-IN-05', 'ow_mgmt', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 15, 10, 10, 10 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a package'),
  ('PK-IN-06', 'ow_view', 'refused', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 16, 10, 10, 10 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a package'),
  ('PK-IN-07', 'ow_ops', 'rows:1', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 17, 10, 10, 10 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a package'),
  ('PK-IN-08', 'ow_acm', 'rows:1', $$insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 18, 10, 10, 10 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a package');
select * from trz_wg.run('PK-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PK-UP-01', 'ow_drv', 'rows:0', $$update public.lr_packages set pieces = 21 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'a driver (shipments.pickup) is refused: change a package'),
  ('PK-UP-02', 'ow_air', 'rows:0', $$update public.lr_packages set pieces = 22 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'the airport team (shipments.weigh, flight, mawb) is refused: change a package'),
  ('PK-UP-03', 'ow_dlv', 'rows:0', $$update public.lr_packages set pieces = 23 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'the delivery team (shipments.deliver) is refused: change a package'),
  ('PK-UP-04', 'ow_view', 'rows:0', $$update public.lr_packages set pieces = 24 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'a read-only seat (lsp_viewer) is refused: change a package'),
  ('PK-UP-05', 'ow_ops', 'rows:1', $$update public.lr_packages set pieces = 25 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same package'),
  ('PK-UP-06', 'ow_acm', 'rows:1', $$update public.lr_packages set pieces = 26 where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 11$$, 'the account manager (lsp_account_manager) is ADMITTED: change the same package');
select * from trz_wg.run('PK-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PK-DE-01', 'ow_drv', 'rows:0', $$delete from public.lr_packages where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 12$$, 'a driver (shipments.pickup) is refused: delete a package'),
  ('PK-DE-02', 'ow_air', 'rows:0', $$delete from public.lr_packages where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 12$$, 'the airport team (shipments.weigh, flight, mawb) is refused: delete a package'),
  ('PK-DE-03', 'ow_dlv', 'rows:0', $$delete from public.lr_packages where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 12$$, 'the delivery team (shipments.deliver) is refused: delete a package'),
  ('PK-DE-04', 'ow_view', 'rows:0', $$delete from public.lr_packages where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 12$$, 'a read-only seat (lsp_viewer) is refused: delete a package'),
  ('PK-DE-05', 'ow_ops', 'rows:1', $$delete from public.lr_packages where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and length_cm = 12$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same package');
select * from trz_wg.run('PK-DE-');

-- ═════════ lr_customer_refs ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RF-IN-01', 'ow_air', 'refused', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-1' from (select 1) as x$$, 'the airport team (shipments.weigh, flight, mawb) is refused: append a customer reference'),
  ('RF-IN-02', 'ow_dlv', 'refused', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-2' from (select 1) as x$$, 'the delivery team (shipments.deliver) is refused: append a customer reference'),
  ('RF-IN-03', 'ow_fin', 'refused', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-3' from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: append a customer reference'),
  ('RF-IN-04', 'ow_mgmt', 'refused', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-4' from (select 1) as x$$, 'the management seat (lsp_management) is refused: append a customer reference'),
  ('RF-IN-05', 'ow_view', 'refused', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-5' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: append a customer reference'),
  ('RF-IN-06', 'ow_drv', 'rows:1', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-6' from (select 1) as x$$, 'a driver (shipments.pickup) is ADMITTED: append a customer reference (ConfirmPickup, UpdateCustomerRefs, CreateDraftLR)'),
  ('RF-IN-07', 'ow_ops', 'rows:1', $$insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'OWREF-NEW-7' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: append a customer reference (ConfirmPickup, UpdateCustomerRefs, CreateDraftLR)');
select * from trz_wg.run('RF-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RF-UP-01', 'ow_drv', 'rows:0', $$update public.lr_customer_refs set e_way_bill_number = 'EWB1' where customer_invoice_number = 'OWREF-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: rewrite a customer reference. The driver appends and never edits, so this seat is refused here'),
  ('RF-UP-02', 'ow_air', 'rows:0', $$update public.lr_customer_refs set e_way_bill_number = 'EWB2' where customer_invoice_number = 'OWREF-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is refused: rewrite a customer reference. The driver appends and never edits, so this seat is refused here'),
  ('RF-UP-03', 'ow_dlv', 'rows:0', $$update public.lr_customer_refs set e_way_bill_number = 'EWB3' where customer_invoice_number = 'OWREF-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is refused: rewrite a customer reference. The driver appends and never edits, so this seat is refused here'),
  ('RF-UP-04', 'ow_view', 'rows:0', $$update public.lr_customer_refs set e_way_bill_number = 'EWB4' where customer_invoice_number = 'OWREF-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: rewrite a customer reference. The driver appends and never edits, so this seat is refused here'),
  ('RF-UP-05', 'ow_ops', 'rows:1', $$update public.lr_customer_refs set e_way_bill_number = 'EWB5' where customer_invoice_number = 'OWREF-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: rewrite the same reference');
select * from trz_wg.run('RF-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RF-DE-01', 'ow_drv', 'rows:0', $$delete from public.lr_customer_refs where customer_invoice_number = 'OWREF-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete a customer reference. A driver can no longer wipe the references on the tenant'),
  ('RF-DE-02', 'ow_air', 'rows:0', $$delete from public.lr_customer_refs where customer_invoice_number = 'OWREF-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is refused: delete a customer reference. A driver can no longer wipe the references on the tenant'),
  ('RF-DE-03', 'ow_dlv', 'rows:0', $$delete from public.lr_customer_refs where customer_invoice_number = 'OWREF-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is refused: delete a customer reference. A driver can no longer wipe the references on the tenant'),
  ('RF-DE-04', 'ow_view', 'rows:0', $$delete from public.lr_customer_refs where customer_invoice_number = 'OWREF-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete a customer reference. A driver can no longer wipe the references on the tenant'),
  ('RF-DE-05', 'ow_ops', 'rows:1', $$delete from public.lr_customer_refs where customer_invoice_number = 'OWREF-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same reference');
select * from trz_wg.run('RF-DE-');

-- ═════════ transport_legs ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('TL-IN-01', 'ow_drv', 'refused', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 11 from (select 1) as x$$, 'a driver (shipments.pickup) is refused: add a transport leg'),
  ('TL-IN-02', 'ow_air', 'refused', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 12 from (select 1) as x$$, 'the airport team (shipments.weigh, flight, mawb) is refused: add a transport leg'),
  ('TL-IN-03', 'ow_dlv', 'refused', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 13 from (select 1) as x$$, 'the delivery team (shipments.deliver) is refused: add a transport leg'),
  ('TL-IN-04', 'ow_fin', 'refused', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 14 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: add a transport leg'),
  ('TL-IN-05', 'ow_view', 'refused', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 15 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a transport leg'),
  ('TL-IN-06', 'ow_ops', 'rows:1', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 16 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a transport leg'),
  ('TL-IN-07', 'ow_acm', 'rows:1', $$insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence) select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'pickup', 17 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a transport leg');
select * from trz_wg.run('TL-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('TL-UP-01', 'ow_drv', 'rows:0', $$update public.transport_legs set leg_kind = 'delivery' where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 1$$, 'a driver (shipments.pickup) is refused: change a transport leg'),
  ('TL-UP-02', 'ow_dlv', 'rows:0', $$update public.transport_legs set leg_kind = 'delivery' where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 1$$, 'the delivery team (shipments.deliver) is refused: change a transport leg'),
  ('TL-UP-03', 'ow_view', 'rows:0', $$update public.transport_legs set leg_kind = 'delivery' where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 1$$, 'a read-only seat (lsp_viewer) is refused: change a transport leg'),
  ('TL-UP-04', 'ow_ops', 'rows:1', $$update public.transport_legs set leg_kind = 'delivery' where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 1$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same leg');
select * from trz_wg.run('TL-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('TL-DE-01', 'ow_drv', 'rows:0', $$delete from public.transport_legs where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 2$$, 'a driver (shipments.pickup) is refused: delete a transport leg'),
  ('TL-DE-02', 'ow_dlv', 'rows:0', $$delete from public.transport_legs where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 2$$, 'the delivery team (shipments.deliver) is refused: delete a transport leg'),
  ('TL-DE-03', 'ow_view', 'rows:0', $$delete from public.transport_legs where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 2$$, 'a read-only seat (lsp_viewer) is refused: delete a transport leg'),
  ('TL-DE-04', 'ow_ops', 'rows:1', $$delete from public.transport_legs where house_record_id = (select id from public.house_records where lr_number = 'OW/MAA/26/820001') and sequence = 2$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same leg');
select * from trz_wg.run('TL-DE-');

-- ═════════ bookings ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BK-IN-01', 'ow_drv', 'refused', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'a driver (shipments.pickup) is refused: record a booking (CreateBooking is the desk)'),
  ('BK-IN-02', 'ow_air', 'refused', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'the airport team (shipments.weigh, flight, mawb) is refused: record a booking (CreateBooking is the desk)'),
  ('BK-IN-03', 'ow_fin', 'refused', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: record a booking (CreateBooking is the desk)'),
  ('BK-IN-04', 'ow_mgmt', 'refused', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'the management seat (lsp_management) is refused: record a booking (CreateBooking is the desk)'),
  ('BK-IN-05', 'ow_view', 'refused', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'a read-only seat (lsp_viewer) is refused: record a booking (CreateBooking is the desk)'),
  ('BK-IN-06', 'ow_ops', 'rows:1', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'the ops desk (lsp_operations_manager) is ADMITTED: record a booking'),
  ('BK-IN-07', 'ow_acm', 'rows:1', $$insert into public.bookings (account_id, customer_id) select makerkit.get_account_id_by_slug('ow-ops'), cr.id from public.customer_relationships cr where cr.customer_code = 'OW-1'$$, 'the account manager (lsp_account_manager) is ADMITTED: record a booking');
select * from trz_wg.run('BK-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BK-UP-01', 'ow_drv', 'rows:0', $$update public.bookings set decline_reason = 'gate probe 1' where source = 'ops' and pieces = 7 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: change a booking'),
  ('BK-UP-02', 'ow_fin', 'rows:0', $$update public.bookings set decline_reason = 'gate probe 2' where source = 'ops' and pieces = 7 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: change a booking'),
  ('BK-UP-03', 'ow_mgmt', 'rows:0', $$update public.bookings set decline_reason = 'gate probe 3' where source = 'ops' and pieces = 7 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: change a booking'),
  ('BK-UP-04', 'ow_view', 'rows:0', $$update public.bookings set decline_reason = 'gate probe 4' where source = 'ops' and pieces = 7 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: change a booking'),
  ('BK-UP-05', 'ow_ops', 'rows:1', $$update public.bookings set decline_reason = 'gate probe 5' where source = 'ops' and pieces = 7 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same booking');
select * from trz_wg.run('BK-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BK-DE-01', 'ow_drv', 'rows:0', $$delete from public.bookings where source = 'ops' and pieces = 8 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete a booking'),
  ('BK-DE-02', 'ow_fin', 'rows:0', $$delete from public.bookings where source = 'ops' and pieces = 8 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete a booking'),
  ('BK-DE-03', 'ow_mgmt', 'rows:0', $$delete from public.bookings where source = 'ops' and pieces = 8 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: delete a booking'),
  ('BK-DE-04', 'ow_view', 'rows:0', $$delete from public.bookings where source = 'ops' and pieces = 8 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete a booking'),
  ('BK-DE-05', 'ow_ops', 'rows:1', $$delete from public.bookings where source = 'ops' and pieces = 8 and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same booking');
select * from trz_wg.run('BK-DE-');

-- ═════════ master_shipments ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('MS-IN-01', 'ow_drv', 'refused', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-91' from (select 1) as x$$, 'a driver (shipments.pickup) is refused: create a master shipment (the flight legs only update one)'),
  ('MS-IN-02', 'ow_dlv', 'refused', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-92' from (select 1) as x$$, 'the delivery team (shipments.deliver) is refused: create a master shipment (the flight legs only update one)'),
  ('MS-IN-03', 'ow_fin', 'refused', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-93' from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: create a master shipment (the flight legs only update one)'),
  ('MS-IN-04', 'ow_mgmt', 'refused', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-94' from (select 1) as x$$, 'the management seat (lsp_management) is refused: create a master shipment (the flight legs only update one)'),
  ('MS-IN-05', 'ow_view', 'refused', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-95' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: create a master shipment (the flight legs only update one)'),
  ('MS-IN-06', 'ow_ops', 'rows:1', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-96' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: create a master shipment'),
  ('MS-IN-07', 'ow_acm', 'rows:1', $$insert into public.master_shipments (account_id, flight_number) select makerkit.get_account_id_by_slug('ow-ops'), 'OW-97' from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: create a master shipment');
select * from trz_wg.run('MS-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('MS-UP-01', 'ow_drv', 'rows:0', $$update public.master_shipments set etd = now() + interval '1 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: change a master shipment'),
  ('MS-UP-02', 'ow_dlv', 'rows:0', $$update public.master_shipments set etd = now() + interval '2 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is refused: change a master shipment'),
  ('MS-UP-03', 'ow_fin', 'rows:0', $$update public.master_shipments set etd = now() + interval '3 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: change a master shipment'),
  ('MS-UP-04', 'ow_view', 'rows:0', $$update public.master_shipments set etd = now() + interval '4 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: change a master shipment'),
  ('MS-UP-05', 'ow_ops', 'rows:1', $$update public.master_shipments set etd = now() + interval '5 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same master (the airport team records the flight: shipments.flight)'),
  ('MS-UP-06', 'ow_air', 'rows:1', $$update public.master_shipments set etd = now() + interval '6 hours' where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is ADMITTED: change the same master (the airport team records the flight: shipments.flight)');
select * from trz_wg.run('MS-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('MS-DE-01', 'ow_drv', 'rows:0', $$delete from public.master_shipments where flight_number = 'OW-102' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete a master shipment. Recording a flight is not deleting one'),
  ('MS-DE-02', 'ow_air', 'rows:0', $$delete from public.master_shipments where flight_number = 'OW-102' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the airport team (shipments.weigh, flight, mawb) is refused: delete a master shipment. Recording a flight is not deleting one'),
  ('MS-DE-03', 'ow_dlv', 'rows:0', $$delete from public.master_shipments where flight_number = 'OW-102' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the delivery team (shipments.deliver) is refused: delete a master shipment. Recording a flight is not deleting one'),
  ('MS-DE-04', 'ow_view', 'rows:0', $$delete from public.master_shipments where flight_number = 'OW-102' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete a master shipment. Recording a flight is not deleting one'),
  ('MS-DE-05', 'ow_ops', 'rows:1', $$delete from public.master_shipments where flight_number = 'OW-102' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same master');
select * from trz_wg.run('MS-DE-');

-- ═════════ pre_alerts ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PA-IN-01', 'ow_drv', 'refused', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-1', 'PA/26/90001', 'probe', 'probe' from (select 1) as x$$, 'a driver (shipments.pickup) is refused: generate a pre-alert (the outbox processor does, for a seat that holds notifications.dispatch)'),
  ('PA-IN-02', 'ow_fin', 'refused', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-2', 'PA/26/90002', 'probe', 'probe' from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: generate a pre-alert (the outbox processor does, for a seat that holds notifications.dispatch)'),
  ('PA-IN-03', 'ow_mgmt', 'refused', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-3', 'PA/26/90003', 'probe', 'probe' from (select 1) as x$$, 'the management seat (lsp_management) is refused: generate a pre-alert (the outbox processor does, for a seat that holds notifications.dispatch)'),
  ('PA-IN-04', 'ow_view', 'refused', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-4', 'PA/26/90004', 'probe', 'probe' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: generate a pre-alert (the outbox processor does, for a seat that holds notifications.dispatch)'),
  ('PA-IN-05', 'ow_ops', 'rows:1', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-5', 'PA/26/90005', 'probe', 'probe' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: generate a pre-alert'),
  ('PA-IN-06', 'ow_acm', 'rows:1', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), (select id from public.master_shipments where flight_number = 'OW-101' and account_id = makerkit.get_account_id_by_slug('ow-ops')), 'MAWB-OW-NEW-6', 'PA/26/90006', 'probe', 'probe' from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: generate a pre-alert');
select * from trz_wg.run('PA-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PA-UP-01', 'ow_drv', 'rows:0', $$update public.pre_alerts set rendered_body = 'gate probe 1' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: rewrite a pre-alert'),
  ('PA-UP-02', 'ow_fin', 'rows:0', $$update public.pre_alerts set rendered_body = 'gate probe 2' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: rewrite a pre-alert'),
  ('PA-UP-03', 'ow_mgmt', 'rows:0', $$update public.pre_alerts set rendered_body = 'gate probe 3' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: rewrite a pre-alert'),
  ('PA-UP-04', 'ow_view', 'rows:0', $$update public.pre_alerts set rendered_body = 'gate probe 4' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: rewrite a pre-alert'),
  ('PA-UP-05', 'ow_ops', 'rows:1', $$update public.pre_alerts set rendered_body = 'gate probe 5' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: rewrite the same pre-alert (the processor upserts and later marks it sent)'),
  ('PA-UP-06', 'ow_acm', 'rows:1', $$update public.pre_alerts set rendered_body = 'gate probe 6' where mawb_number = 'MAWB-OW-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the account manager (lsp_account_manager) is ADMITTED: rewrite the same pre-alert (the processor upserts and later marks it sent)');
select * from trz_wg.run('PA-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PA-DE-01', 'ow_drv', 'rows:0', $$delete from public.pre_alerts where mawb_number = 'MAWB-OW-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete a pre-alert'),
  ('PA-DE-02', 'ow_fin', 'rows:0', $$delete from public.pre_alerts where mawb_number = 'MAWB-OW-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete a pre-alert'),
  ('PA-DE-03', 'ow_mgmt', 'rows:0', $$delete from public.pre_alerts where mawb_number = 'MAWB-OW-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: delete a pre-alert'),
  ('PA-DE-04', 'ow_view', 'rows:0', $$delete from public.pre_alerts where mawb_number = 'MAWB-OW-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete a pre-alert'),
  ('PA-DE-05', 'ow_ops', 'rows:1', $$delete from public.pre_alerts where mawb_number = 'MAWB-OW-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same pre-alert');
select * from trz_wg.run('PA-DE-');

-- ═════════ notification_dispatches ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('ND-IN-01', 'ow_drv', 'refused', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-1', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'a driver (shipments.pickup) is refused: queue a notification (the outbox processor does)'),
  ('ND-IN-02', 'ow_fin', 'refused', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-2', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: queue a notification (the outbox processor does)'),
  ('ND-IN-03', 'ow_mgmt', 'refused', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-3', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'the management seat (lsp_management) is refused: queue a notification (the outbox processor does)'),
  ('ND-IN-04', 'ow_view', 'refused', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-4', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'a read-only seat (lsp_viewer) is refused: queue a notification (the outbox processor does)'),
  ('ND-IN-05', 'ow_ops', 'rows:1', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-5', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'the ops desk (lsp_operations_manager) is ADMITTED: queue a notification'),
  ('ND-IN-06', 'ow_acm', 'rows:1', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select makerkit.get_account_id_by_slug('ow-ops'), e.id, e.id, 'PICKUP_COMPLETED', 'lr', (select id from public.house_records where lr_number = 'OW/MAA/26/820001'), 'in_app', 'ops@example.test', 'customer', 'milestone', 'ow-probe-6', 'probe', 'probe'
  from (select min(id) as id from public.domain_events where account_id = makerkit.get_account_id_by_slug('ow-ops')) as e$$, 'the account manager (lsp_account_manager) is ADMITTED: queue a notification');
select * from trz_wg.run('ND-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('ND-UP-01', 'ow_drv', 'rows:0', $$update public.notification_dispatches set rendered_body = 'gate probe 1' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: rewrite a dispatch'),
  ('ND-UP-02', 'ow_fin', 'rows:0', $$update public.notification_dispatches set rendered_body = 'gate probe 2' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: rewrite a dispatch'),
  ('ND-UP-03', 'ow_mgmt', 'rows:0', $$update public.notification_dispatches set rendered_body = 'gate probe 3' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: rewrite a dispatch'),
  ('ND-UP-04', 'ow_view', 'rows:0', $$update public.notification_dispatches set rendered_body = 'gate probe 4' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: rewrite a dispatch'),
  ('ND-UP-05', 'ow_ops', 'rows:1', $$update public.notification_dispatches set rendered_body = 'gate probe 5' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: rewrite the same dispatch (the processor flips it sent or failed)'),
  ('ND-UP-06', 'ow_acm', 'rows:1', $$update public.notification_dispatches set rendered_body = 'gate probe 6' where dedupe_key = 'ow-nd-1' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the account manager (lsp_account_manager) is ADMITTED: rewrite the same dispatch (the processor flips it sent or failed)');
select * from trz_wg.run('ND-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('ND-DE-01', 'ow_drv', 'rows:0', $$delete from public.notification_dispatches where dedupe_key = 'ow-nd-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a driver (shipments.pickup) is refused: delete a dispatch (a driver could erase the notification log)'),
  ('ND-DE-02', 'ow_fin', 'rows:0', $$delete from public.notification_dispatches where dedupe_key = 'ow-nd-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete a dispatch (a driver could erase the notification log)'),
  ('ND-DE-03', 'ow_mgmt', 'rows:0', $$delete from public.notification_dispatches where dedupe_key = 'ow-nd-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the management seat (lsp_management) is refused: delete a dispatch (a driver could erase the notification log)'),
  ('ND-DE-04', 'ow_view', 'rows:0', $$delete from public.notification_dispatches where dedupe_key = 'ow-nd-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'a read-only seat (lsp_viewer) is refused: delete a dispatch (a driver could erase the notification log)'),
  ('ND-DE-05', 'ow_ops', 'rows:1', $$delete from public.notification_dispatches where dedupe_key = 'ow-nd-2' and account_id = makerkit.get_account_id_by_slug('ow-ops')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same dispatch');
select * from trz_wg.run('ND-DE-');

-- ── ST · the gates are where they are claimed to be ──────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE')
              and roles = '{authenticated}' and policyname like '%\_write\_gate\_%'
              and tablename in ('house_records', 'lr_packages', 'lr_customer_refs', 'transport_legs', 'bookings',
                                'master_shipments', 'pre_alerts', 'notification_dispatches')), 24,
  'ST-01: eight tables carry three restrictive write-gate policies each, one per command, all to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('house_records', 'lr_packages', 'lr_customer_refs', 'transport_legs', 'bookings',
                                'master_shipments', 'pre_alerts', 'notification_dispatches')
              and (cmd = 'ALL' or permissive <> 'RESTRICTIVE')), 0,
  'ST-02: and none is FOR ALL or permissive');

select * from finish();
ROLLBACK;
