-- ============================================================================
-- dom126 · the numbering series, booking references, POD photo staging and the outbox claim: writes are gated · pgTAP
-- ============================================================================
-- THE CLAIM, per table and per command: a seat that does not hold one of the permissions the code asserts for that write is
-- REFUSED when it runs the statement directly against the database as role authenticated, and a seat that does is ADMITTED.
-- Five tables with three commands (invoice_number_counters and credit_note_number_counters: invoices.create or invoices.admin;
-- lr_number_sequences and booking_customer_refs: shipments.manage; photo_upload_staging: shipments.deliver) and the one command of
-- public.outbox that dom126 gates (UPDATE: notifications.dispatch). The case runner, the meaning of 'refused' and 'rows:0', and why
-- every refusal is followed by an admitted control, are in testlib/write_gate.sql and in fin_write_gates.test.sql.
--
-- A 'rows:0' ONLY MEANS "THE GATE REFUSED" IF THE SEAT COULD HAVE SEEN THE ROW. None of these six tables has a restrictive SELECT gate,
-- so every member reads them; the SEE group below proves it for the two seats that are refused the most, which is what makes a
-- refused UPDATE or DELETE here the write gate's doing and not the visibility gate's.
--
-- THE ALLOCATORS ARE THE REAL WRITERS. next_invoice_seq, next_credit_note_seq and next_lr_number are SECURITY INVOKER and each is one
-- upsert, so the first number of a series is an INSERT and every later number an UPDATE, both made by the seat that asks. The FN
-- groups call them as seats on BOTH paths (a series that exists, a series that does not); a seat without the permission is refused by the INSERT check on
-- both, because the upsert checks its proposed row against the INSERT policy first, so the UPDATE gate's own refusal is shown by the direct UP cases and the FN
-- cases show that it admits every seat the INSERT gate admits. They also call them as a seat on its OWN personal
-- account, which is what fin_isolation and ops_desktop_isolation do and why the gates are written with trz_may_see. The outbox
-- processor claims rows with FOR UPDATE SKIP LOCKED, which honours the UPDATE policy by skipping a row it hides: the FNO group shows a
-- seat without notifications.dispatch claims nothing (rows:0) while the ops desk claims both rows. The XT group puts ONE seat in TWO
-- tenants (the ops desk of tenant A, a read-only viewer on tenant B) and runs a claim without an account filter (the processor's own claim carries none at the time of writing) and
-- the dead-letter UPDATE it issues after three failures: the claim returns only tenant A's rows and the dead-letter reaches none of
-- tenant B's, which it can read.
--
-- WHAT IS DELIBERATELY ABSENT. outbox INSERT is not gated (dom126 header: it is the same open decision as domain_events), and outbox
-- has no DELETE privilege: OB-DE-01 shows that even the account owner, who holds every permission here, is refused. The cross-tenant
-- refusals of these tables are the existing isolation suites'.
--
-- THE SEATS are the platform's real roles:
--   nw_owner owner · nw_acm lsp_account_manager · nw_fin lsp_accounts · nw_bill lsp_billing_specialist · nw_ops lsp_operations_manager
--   nw_dlv lsp_delivery_staff · nw_drv lsp_driver · nw_air lsp_airport_staff · nw_mgmt lsp_management · nw_view lsp_viewer
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(183);

select tests.create_supabase_user('nw_owner', 'nw_owner@test.com');
select tests.create_supabase_user('nw_acm',   'nw_acm@test.com');
select tests.create_supabase_user('nw_fin',   'nw_fin@test.com');
select tests.create_supabase_user('nw_bill',  'nw_bill@test.com');
select tests.create_supabase_user('nw_ops',   'nw_ops@test.com');
select tests.create_supabase_user('nw_dlv',   'nw_dlv@test.com');
select tests.create_supabase_user('nw_drv',   'nw_drv@test.com');
select tests.create_supabase_user('nw_air',   'nw_air@test.com');
select tests.create_supabase_user('nw_mgmt',  'nw_mgmt@test.com');
select tests.create_supabase_user('nw_view',  'nw_view@test.com');
set local role postgres;

select public.create_team_account('Nw Num'::text, tests.get_supabase_uid('nw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('nw_owner'), makerkit.get_account_id_by_slug('nw-num'), 'owner'),
  (tests.get_supabase_uid('nw_acm'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_account_manager'),
  (tests.get_supabase_uid('nw_fin'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_accounts'),
  (tests.get_supabase_uid('nw_bill'),  makerkit.get_account_id_by_slug('nw-num'), 'lsp_billing_specialist'),
  (tests.get_supabase_uid('nw_ops'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('nw_dlv'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_delivery_staff'),
  (tests.get_supabase_uid('nw_drv'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_driver'),
  (tests.get_supabase_uid('nw_air'),   makerkit.get_account_id_by_slug('nw-num'), 'lsp_airport_staff'),
  (tests.get_supabase_uid('nw_mgmt'),  makerkit.get_account_id_by_slug('nw-num'), 'lsp_management'),
  (tests.get_supabase_uid('nw_view'),  makerkit.get_account_id_by_slug('nw-num'), 'lsp_viewer')
on conflict (user_id, account_id) do nothing;

-- a SECOND tenant for the XT group: the ops desk of tenant A is only a viewer here; the account manager is an ops manager here, so it
-- holds notifications.dispatch on BOTH tenants and is the control.
select public.create_team_account('Nw Num B'::text, tests.get_supabase_uid('nw_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('nw_ops'), makerkit.get_account_id_by_slug('nw-num-b'), 'lsp_viewer'),
  (tests.get_supabase_uid('nw_acm'), makerkit.get_account_id_by_slug('nw-num-b'), 'lsp_operations_manager')
on conflict (user_id, account_id) do nothing;

-- the rows the probes target. A customer, one LR, one booking carrying three references, two staging rows (UPDATE targets the first,
-- DELETE the second), two events with their outbox rows, and one row in each series through the real allocators (as the connecting role,
-- which the policies to authenticated do not bind).
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('nw-num'), tests.get_supabase_uid('nw_drv'), 'Nw Customer', 'NW-1');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('nw-num'), 'NW/MAA/26/850001', cr.id, 'Nw Shipper', 'Nw Receiver',
       'air_a2a', 'to_be_billed', 'draft', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr where cr.customer_code = 'NW-1';
insert into public.bookings (account_id, customer_id, pieces)
select makerkit.get_account_id_by_slug('nw-num'), cr.id, 7 from public.customer_relationships cr where cr.customer_code = 'NW-1';
insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number)
select b.account_id, b.id, v.ref from public.bookings b, (values ('NWBR-1'), ('NWBR-2'), ('NWBR-3')) as v(ref)
 where b.account_id = makerkit.get_account_id_by_slug('nw-num');
insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes)
select v.op, hr.account_id, hr.id, 1000
  from public.house_records hr, (values ('00000000-0000-4000-8000-0000000b0001'::uuid), ('00000000-0000-4000-8000-0000000b0002'::uuid)) as v(op)
 where hr.lr_number = 'NW/MAA/26/850001';
select public.emit_domain_event(makerkit.get_account_id_by_slug('nw-num'), 'lr',
         (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null);
select public.emit_domain_event(makerkit.get_account_id_by_slug('nw-num'), 'lr',
         (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 'WEIGHT_UPDATED', '{}'::jsonb, 'web', null, null);
select public.emit_domain_event(makerkit.get_account_id_by_slug('nw-num-b'), 'lr', gen_random_uuid(), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null);
select public.emit_domain_event(makerkit.get_account_id_by_slug('nw-num-b'), 'lr', gen_random_uuid(), 'WEIGHT_UPDATED', '{}'::jsonb, 'web', null, null);
select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27');
select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27');
select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26');

-- ═════════ FIX · the fixtures are real, or nothing below proves anything ═════════
select is((select count(*)::int from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num')), 1, 'FIX-01: the fixture left 1 row(s) in invoice_number_counters for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num')), 1, 'FIX-02: the fixture left 1 row(s) in credit_note_number_counters for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num')), 1, 'FIX-03: the fixture left 1 row(s) in lr_number_sequences for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.booking_customer_refs where account_id = makerkit.get_account_id_by_slug('nw-num')), 3, 'FIX-04: the fixture left 3 row(s) in booking_customer_refs for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.photo_upload_staging where account_id = makerkit.get_account_id_by_slug('nw-num')), 2, 'FIX-05: the fixture left 2 row(s) in photo_upload_staging for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num')), 2, 'FIX-06: the fixture left 2 row(s) in outbox for the tenant, so a zero below is a refusal and not an empty table');
select is((select count(*)::int from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num-b')), 2, 'FIX-07: the fixture left 2 outbox row(s) for the second tenant, so a zero in the XT group is a refusal and not an empty table');

-- ═════════ SEE · the seats refused the most can read every row they are refused changing ═════════
select makerkit.authenticate_as('nw_view');
select is((select count(*)::int from public.invoice_number_counters), 1, 'SEE-01: a read-only seat (lsp_viewer) reads the 1 row(s) of invoice_number_counters, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.credit_note_number_counters), 1, 'SEE-02: a read-only seat (lsp_viewer) reads the 1 row(s) of credit_note_number_counters, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.lr_number_sequences), 1, 'SEE-03: a read-only seat (lsp_viewer) reads the 1 row(s) of lr_number_sequences, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.booking_customer_refs), 3, 'SEE-04: a read-only seat (lsp_viewer) reads the 3 row(s) of booking_customer_refs, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.photo_upload_staging), 2, 'SEE-05: a read-only seat (lsp_viewer) reads the 2 row(s) of photo_upload_staging, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.outbox), 2, 'SEE-06: a read-only seat (lsp_viewer) reads the 2 row(s) of outbox, so its refusals below are the write gate and not the visibility gate');
set local role postgres;
select makerkit.authenticate_as('nw_drv');
select is((select count(*)::int from public.invoice_number_counters), 1, 'SEE-07: a driver (lsp_driver, shipments.pickup) reads the 1 row(s) of invoice_number_counters, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.credit_note_number_counters), 1, 'SEE-08: a driver (lsp_driver, shipments.pickup) reads the 1 row(s) of credit_note_number_counters, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.lr_number_sequences), 1, 'SEE-09: a driver (lsp_driver, shipments.pickup) reads the 1 row(s) of lr_number_sequences, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.booking_customer_refs), 3, 'SEE-10: a driver (lsp_driver, shipments.pickup) reads the 3 row(s) of booking_customer_refs, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.photo_upload_staging), 2, 'SEE-11: a driver (lsp_driver, shipments.pickup) reads the 2 row(s) of photo_upload_staging, so its refusals below are the write gate and not the visibility gate');
select is((select count(*)::int from public.outbox), 2, 'SEE-12: a driver (lsp_driver, shipments.pickup) reads the 2 row(s) of outbox, so its refusals below are the write gate and not the visibility gate');
set local role postgres;

-- ═════════ invoice_number_counters ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IC-IN-01', 'nw_view', 'refused', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2031-32', 0 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add an invoice-number counter'),
  ('IC-IN-02', 'nw_drv', 'refused', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2032-33', 0 from (select 1) as x$$, 'a driver (lsp_driver, shipments.pickup) is refused: add an invoice-number counter'),
  ('IC-IN-03', 'nw_mgmt', 'refused', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2033-34', 0 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add an invoice-number counter'),
  ('IC-IN-04', 'nw_ops', 'refused', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2034-35', 0 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: add an invoice-number counter'),
  ('IC-IN-05', 'nw_fin', 'rows:1', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2035-36', 0 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: add an invoice-number counter (invoices.create or invoices.admin)'),
  ('IC-IN-06', 'nw_bill', 'rows:1', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2036-37', 0 from (select 1) as x$$, 'the billing specialist (lsp_billing_specialist, invoices.create) is ADMITTED: add an invoice-number counter (invoices.create or invoices.admin)'),
  ('IC-IN-07', 'nw_acm', 'rows:1', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2037-38', 0 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add an invoice-number counter (invoices.create or invoices.admin)'),
  ('IC-IN-08', 'nw_owner', 'rows:1', $$insert into public.invoice_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2038-39', 0 from (select 1) as x$$, 'the account owner (owner) is ADMITTED: add an invoice-number counter (invoices.create or invoices.admin)');
select * from trz_wg.run('IC-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IC-UP-01', 'nw_view', 'rows:0', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a read-only seat (lsp_viewer) is refused: change an invoice-number counter it can read'),
  ('IC-UP-02', 'nw_drv', 'rows:0', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a driver (lsp_driver, shipments.pickup) is refused: change an invoice-number counter it can read'),
  ('IC-UP-03', 'nw_mgmt', 'rows:0', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the management seat (lsp_management) is refused: change an invoice-number counter it can read'),
  ('IC-UP-04', 'nw_ops', 'rows:0', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the ops desk (lsp_operations_manager) is refused: change an invoice-number counter it can read'),
  ('IC-UP-05', 'nw_fin', 'rows:1', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: change the same row'),
  ('IC-UP-06', 'nw_owner', 'rows:1', $$update public.invoice_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the account owner (owner) is ADMITTED: change the same row');
select * from trz_wg.run('IC-UP-');

-- ═════════ credit_note_number_counters ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CC-IN-01', 'nw_view', 'refused', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2031-32', 0 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a credit-note counter'),
  ('CC-IN-02', 'nw_drv', 'refused', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2032-33', 0 from (select 1) as x$$, 'a driver (lsp_driver, shipments.pickup) is refused: add a credit-note counter'),
  ('CC-IN-03', 'nw_mgmt', 'refused', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2033-34', 0 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a credit-note counter'),
  ('CC-IN-04', 'nw_ops', 'refused', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2034-35', 0 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is refused: add a credit-note counter'),
  ('CC-IN-05', 'nw_fin', 'rows:1', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2035-36', 0 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: add a credit-note counter (invoices.create or invoices.admin)'),
  ('CC-IN-06', 'nw_bill', 'rows:1', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2036-37', 0 from (select 1) as x$$, 'the billing specialist (lsp_billing_specialist, invoices.create) is ADMITTED: add a credit-note counter (invoices.create or invoices.admin)'),
  ('CC-IN-07', 'nw_acm', 'rows:1', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2037-38', 0 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a credit-note counter (invoices.create or invoices.admin)'),
  ('CC-IN-08', 'nw_owner', 'rows:1', $$insert into public.credit_note_number_counters (account_id, financial_year, last_seq) select makerkit.get_account_id_by_slug('nw-num'), '2038-39', 0 from (select 1) as x$$, 'the account owner (owner) is ADMITTED: add a credit-note counter (invoices.create or invoices.admin)');
select * from trz_wg.run('CC-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CC-UP-01', 'nw_view', 'rows:0', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a read-only seat (lsp_viewer) is refused: change a credit-note counter it can read'),
  ('CC-UP-02', 'nw_drv', 'rows:0', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a driver (lsp_driver, shipments.pickup) is refused: change a credit-note counter it can read'),
  ('CC-UP-03', 'nw_mgmt', 'rows:0', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the management seat (lsp_management) is refused: change a credit-note counter it can read'),
  ('CC-UP-04', 'nw_ops', 'rows:0', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the ops desk (lsp_operations_manager) is refused: change a credit-note counter it can read'),
  ('CC-UP-05', 'nw_fin', 'rows:1', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: change the same row'),
  ('CC-UP-06', 'nw_owner', 'rows:1', $$update public.credit_note_number_counters set last_modified = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the account owner (owner) is ADMITTED: change the same row');
select * from trz_wg.run('CC-UP-');

-- ═════════ lr_number_sequences ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LS-IN-01', 'nw_view', 'refused', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI1', '26', 0 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add an LR number sequence'),
  ('LS-IN-02', 'nw_drv', 'refused', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI2', '26', 0 from (select 1) as x$$, 'a driver (lsp_driver, shipments.pickup) is refused: add an LR number sequence'),
  ('LS-IN-03', 'nw_mgmt', 'refused', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI3', '26', 0 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add an LR number sequence'),
  ('LS-IN-04', 'nw_fin', 'refused', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI4', '26', 0 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: add an LR number sequence'),
  ('LS-IN-05', 'nw_dlv', 'refused', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI5', '26', 0 from (select 1) as x$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: add an LR number sequence'),
  ('LS-IN-06', 'nw_ops', 'rows:1', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI6', '26', 0 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add an LR number sequence (shipments.manage)'),
  ('LS-IN-07', 'nw_acm', 'rows:1', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI7', '26', 0 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add an LR number sequence (shipments.manage)'),
  ('LS-IN-08', 'nw_owner', 'rows:1', $$insert into public.lr_number_sequences (account_id, branch_code, year_yy, last_seq) select makerkit.get_account_id_by_slug('nw-num'), 'NWI8', '26', 0 from (select 1) as x$$, 'the account owner (owner) is ADMITTED: add an LR number sequence (shipments.manage)');
select * from trz_wg.run('LS-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LS-UP-01', 'nw_view', 'rows:0', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'a read-only seat (lsp_viewer) is refused: change an LR number sequence it can read'),
  ('LS-UP-02', 'nw_drv', 'rows:0', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'a driver (lsp_driver, shipments.pickup) is refused: change an LR number sequence it can read'),
  ('LS-UP-03', 'nw_mgmt', 'rows:0', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the management seat (lsp_management) is refused: change an LR number sequence it can read'),
  ('LS-UP-04', 'nw_fin', 'rows:0', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: change an LR number sequence it can read'),
  ('LS-UP-05', 'nw_dlv', 'rows:0', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: change an LR number sequence it can read'),
  ('LS-UP-06', 'nw_ops', 'rows:1', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row'),
  ('LS-UP-07', 'nw_owner', 'rows:1', $$update public.lr_number_sequences set updated_at = now() where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the account owner (owner) is ADMITTED: change the same row');
select * from trz_wg.run('LS-UP-');

-- ═════════ booking_customer_refs ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BR-IN-01', 'nw_view', 'refused', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-1' from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a booking customer reference'),
  ('BR-IN-02', 'nw_drv', 'refused', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-2' from (select 1) as x$$, 'a driver (lsp_driver, shipments.pickup) is refused: add a booking customer reference'),
  ('BR-IN-03', 'nw_mgmt', 'refused', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-3' from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a booking customer reference'),
  ('BR-IN-04', 'nw_fin', 'refused', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-4' from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: add a booking customer reference'),
  ('BR-IN-05', 'nw_dlv', 'refused', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-5' from (select 1) as x$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: add a booking customer reference'),
  ('BR-IN-06', 'nw_ops', 'rows:1', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-6' from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a booking customer reference (shipments.manage)'),
  ('BR-IN-07', 'nw_acm', 'rows:1', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-7' from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a booking customer reference (shipments.manage)'),
  ('BR-IN-08', 'nw_owner', 'rows:1', $$insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number) select makerkit.get_account_id_by_slug('nw-num'), (select id from public.bookings where account_id = makerkit.get_account_id_by_slug('nw-num') limit 1), 'NWBR-NEW-8' from (select 1) as x$$, 'the account owner (owner) is ADMITTED: add a booking customer reference (shipments.manage)');
select * from trz_wg.run('BR-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BR-UP-01', 'nw_view', 'rows:0', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-1' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a read-only seat (lsp_viewer) is refused: change a booking customer reference it can read'),
  ('BR-UP-02', 'nw_drv', 'rows:0', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-2' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a driver (lsp_driver, shipments.pickup) is refused: change a booking customer reference it can read'),
  ('BR-UP-03', 'nw_mgmt', 'rows:0', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-3' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the management seat (lsp_management) is refused: change a booking customer reference it can read'),
  ('BR-UP-04', 'nw_fin', 'rows:0', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-4' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: change a booking customer reference it can read'),
  ('BR-UP-05', 'nw_dlv', 'rows:0', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-5' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: change a booking customer reference it can read'),
  ('BR-UP-06', 'nw_ops', 'rows:1', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-6' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row'),
  ('BR-UP-07', 'nw_owner', 'rows:1', $$update public.booking_customer_refs set e_way_bill_number = 'EWB-UP-7' where customer_invoice_number = 'NWBR-1' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the account owner (owner) is ADMITTED: change the same row');
select * from trz_wg.run('BR-UP-');

-- ═════════ photo_upload_staging ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PH-IN-01', 'nw_view', 'refused', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0101'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'a read-only seat (lsp_viewer) is refused: add a POD photo staging row'),
  ('PH-IN-02', 'nw_drv', 'refused', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0102'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'a driver (lsp_driver, shipments.pickup) is refused: add a POD photo staging row'),
  ('PH-IN-03', 'nw_mgmt', 'refused', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0103'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the management seat (lsp_management) is refused: add a POD photo staging row'),
  ('PH-IN-04', 'nw_fin', 'refused', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0104'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: add a POD photo staging row'),
  ('PH-IN-05', 'nw_air', 'refused', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0105'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the airport team (lsp_airport_staff) is refused: add a POD photo staging row'),
  ('PH-IN-06', 'nw_dlv', 'rows:1', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0106'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is ADMITTED: add a POD photo staging row (shipments.deliver)'),
  ('PH-IN-07', 'nw_ops', 'rows:1', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0107'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the ops desk (lsp_operations_manager) is ADMITTED: add a POD photo staging row (shipments.deliver)'),
  ('PH-IN-08', 'nw_acm', 'rows:1', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0108'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the account manager (lsp_account_manager) is ADMITTED: add a POD photo staging row (shipments.deliver)'),
  ('PH-IN-09', 'nw_owner', 'rows:1', $$insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) select '00000000-0000-4000-8000-0000000b0109'::uuid, makerkit.get_account_id_by_slug('nw-num'), (select id from public.house_records where lr_number = 'NW/MAA/26/850001'), 1000 from (select 1) as x$$, 'the account owner (owner) is ADMITTED: add a POD photo staging row (shipments.deliver)');
select * from trz_wg.run('PH-IN-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PH-UP-01', 'nw_view', 'rows:0', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a read-only seat (lsp_viewer) is refused: change a POD photo staging row it can read'),
  ('PH-UP-02', 'nw_drv', 'rows:0', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a driver (lsp_driver, shipments.pickup) is refused: change a POD photo staging row it can read'),
  ('PH-UP-03', 'nw_mgmt', 'rows:0', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the management seat (lsp_management) is refused: change a POD photo staging row it can read'),
  ('PH-UP-04', 'nw_fin', 'rows:0', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: change a POD photo staging row it can read'),
  ('PH-UP-05', 'nw_air', 'rows:0', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the airport team (lsp_airport_staff) is refused: change a POD photo staging row it can read'),
  ('PH-UP-06', 'nw_dlv', 'rows:1', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is ADMITTED: change the same row'),
  ('PH-UP-07', 'nw_ops', 'rows:1', $$update public.photo_upload_staging set updated_at = now() where operation_id = '00000000-0000-4000-8000-0000000b0001'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: change the same row');
select * from trz_wg.run('PH-UP-');

-- ═════════ outbox · UPDATE is gated on notifications.dispatch; INSERT is the open decision; DELETE has no privilege ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('OB-UP-01', 'nw_view', 'rows:0', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'a read-only seat (lsp_viewer) is refused: mark or reset an outbox row it can read'),
  ('OB-UP-02', 'nw_drv', 'rows:0', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'a driver (lsp_driver, shipments.pickup) is refused: mark or reset an outbox row it can read'),
  ('OB-UP-03', 'nw_mgmt', 'rows:0', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the management seat (lsp_management) is refused: mark or reset an outbox row it can read'),
  ('OB-UP-04', 'nw_fin', 'rows:0', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: mark or reset an outbox row it can read'),
  ('OB-UP-05', 'nw_dlv', 'rows:0', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: mark or reset an outbox row it can read'),
  ('OB-UP-06', 'nw_ops', 'rows:1', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the ops desk (lsp_operations_manager) is ADMITTED: mark the same outbox row (the processor does, as the seat that runs it)'),
  ('OB-UP-07', 'nw_acm', 'rows:1', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the account manager (lsp_account_manager) is ADMITTED: mark the same outbox row (the processor does, as the seat that runs it)'),
  ('OB-UP-08', 'nw_owner', 'rows:1', $$update public.outbox set attempts = attempts where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the account owner (owner) is ADMITTED: mark the same outbox row (the processor does, as the seat that runs it)');
select * from trz_wg.run('OB-UP-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('OB-DE-01', 'nw_owner', 'refused', $$delete from public.outbox where event_id = (select min(id) from public.domain_events where account_id = makerkit.get_account_id_by_slug('nw-num'))$$, 'the account owner, who holds every permission in play, is refused: authenticated holds no DELETE privilege on outbox (the gate is not the reason)');
select * from trz_wg.run('OB-DE-');

-- ═════════ FN · the real writers, called by the seats ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('FNI-01', 'nw_ops', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the ops desk (lsp_operations_manager) is refused: take the next invoice number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNI-02', 'nw_view', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'a read-only seat (lsp_viewer) is refused: take the next invoice number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNI-03', 'nw_drv', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'a driver (lsp_driver, shipments.pickup) is refused: take the next invoice number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNI-04', 'nw_mgmt', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the management seat (lsp_management) is refused: take the next invoice number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNI-05', 'nw_fin', 'rows:1', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: take the next invoice number (issue does)'),
  ('FNI-06', 'nw_bill', 'rows:1', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the billing specialist (lsp_billing_specialist, invoices.create) is ADMITTED: take the next invoice number (issue does)'),
  ('FNI-07', 'nw_acm', 'rows:1', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the account manager (lsp_account_manager) is ADMITTED: take the next invoice number (issue does)'),
  ('FNI-08', 'nw_owner', 'rows:1', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the account owner (owner) is ADMITTED: take the next invoice number (issue does)'),
  ('FNI-09', 'nw_ops', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2049-50')$$, 'the ops desk (lsp_operations_manager) is refused: start a new financial year''s invoice series (the INSERT path)'),
  ('FNI-10', 'nw_view', 'refused', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2050-51')$$, 'a read-only seat (lsp_viewer) is refused: start a new financial year''s invoice series (the INSERT path)'),
  ('FNI-11', 'nw_fin', 'rows:1', $$select public.next_invoice_seq(makerkit.get_account_id_by_slug('nw-num'), '2051-52')$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: start a new financial year''s invoice series'),
  ('FNI-12', 'nw_view', 'rows:1', $$select public.next_invoice_seq(tests.get_supabase_uid('nw_view'), '2026-27')$$, 'a read-only seat on its OWN personal account is ADMITTED by trz_may_see''s first clause (fin_isolation NUM-01 relies on this)');
select * from trz_wg.run('FNI-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('FNC-01', 'nw_ops', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the ops desk (lsp_operations_manager) is refused: take the next credit-note number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNC-02', 'nw_view', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'a read-only seat (lsp_viewer) is refused: take the next credit-note number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNC-03', 'nw_drv', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'a driver (lsp_driver, shipments.pickup) is refused: take the next credit-note number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNC-04', 'nw_mgmt', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the management seat (lsp_management) is refused: take the next credit-note number (the series exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNC-05', 'nw_fin', 'rows:1', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: take the next credit-note number (issue does)'),
  ('FNC-06', 'nw_bill', 'rows:1', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the billing specialist (lsp_billing_specialist, invoices.create) is ADMITTED: take the next credit-note number (issue does)'),
  ('FNC-07', 'nw_acm', 'rows:1', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the account manager (lsp_account_manager) is ADMITTED: take the next credit-note number (issue does)'),
  ('FNC-08', 'nw_owner', 'rows:1', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2026-27')$$, 'the account owner (owner) is ADMITTED: take the next credit-note number (issue does)'),
  ('FNC-09', 'nw_ops', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2049-50')$$, 'the ops desk (lsp_operations_manager) is refused: start a new financial year''s credit-note series (the INSERT path)'),
  ('FNC-10', 'nw_view', 'refused', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2050-51')$$, 'a read-only seat (lsp_viewer) is refused: start a new financial year''s credit-note series (the INSERT path)'),
  ('FNC-11', 'nw_fin', 'rows:1', $$select public.next_credit_note_seq(makerkit.get_account_id_by_slug('nw-num'), '2051-52')$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: start a new financial year''s credit-note series'),
  ('FNC-12', 'nw_view', 'rows:1', $$select public.next_credit_note_seq(tests.get_supabase_uid('nw_view'), '2026-27')$$, 'a read-only seat on its OWN personal account is ADMITTED by trz_may_see''s first clause');
select * from trz_wg.run('FNC-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('FNL-01', 'nw_fin', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: take the next LR number (the sequence exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNL-02', 'nw_dlv', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: take the next LR number (the sequence exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNL-03', 'nw_view', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'a read-only seat (lsp_viewer) is refused: take the next LR number (the sequence exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNL-04', 'nw_drv', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'a driver (lsp_driver, shipments.pickup) is refused: take the next LR number (the sequence exists; refused by the upsert''s INSERT check, which runs first)'),
  ('FNL-05', 'nw_ops', 'rows:1', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: take the next LR number (CreateDraftLR does)'),
  ('FNL-06', 'nw_acm', 'rows:1', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the account manager (lsp_account_manager) is ADMITTED: take the next LR number (CreateDraftLR does)'),
  ('FNL-07', 'nw_owner', 'rows:1', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWB', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the account owner (owner) is ADMITTED: take the next LR number (CreateDraftLR does)'),
  ('FNL-08', 'nw_fin', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWQ8', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: start a new branch''s sequence (the INSERT path)'),
  ('FNL-09', 'nw_dlv', 'refused', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWQ9', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: start a new branch''s sequence (the INSERT path)'),
  ('FNL-10', 'nw_ops', 'rows:1', $$select public.next_lr_number(makerkit.get_account_id_by_slug('nw-num'), 'NWQ10', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: start a new branch''s sequence'),
  ('FNL-11', 'nw_view', 'rows:1', $$select public.next_lr_number(tests.get_supabase_uid('nw_view'), 'NWP', 'NW/{branch}/{yy}/{seq6}', '26')$$, 'a read-only seat on its OWN personal account is ADMITTED by trz_may_see''s first clause (ops_desktop_isolation NUM-02 relies on this)');
select * from trz_wg.run('FNL-');
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('FNO-01', 'nw_view', 'rows:0', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'a read-only seat (lsp_viewer) claims NOTHING: the row lock honours the UPDATE policy and skips the rows it hides (no error)'),
  ('FNO-02', 'nw_fin', 'rows:0', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'the accounts seat (lsp_accounts, invoices.create) claims NOTHING: the row lock honours the UPDATE policy and skips the rows it hides (no error)'),
  ('FNO-03', 'nw_dlv', 'rows:0', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) claims NOTHING: the row lock honours the UPDATE policy and skips the rows it hides (no error)'),
  ('FNO-04', 'nw_ops', 'rows:2', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'the ops desk (lsp_operations_manager) claims both unprocessed rows (the outbox processor does, as the seat that runs it)'),
  ('FNO-05', 'nw_acm', 'rows:2', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'the account manager (lsp_account_manager) claims both unprocessed rows (the outbox processor does, as the seat that runs it)'),
  ('FNO-06', 'nw_owner', 'rows:2', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null and o.account_id = makerkit.get_account_id_by_slug('nw-num') order by o.event_id limit 50 for update of o skip locked$$, 'the account owner (owner) claims both unprocessed rows (the outbox processor does, as the seat that runs it)');
select * from trz_wg.run('FNO-');

-- ═════════ XT · one seat, two tenants: the claim and the dead-letter reach only the tenant where the seat holds notifications.dispatch ═════════
-- The ops desk of tenant A is a read-only viewer on tenant B. A claim without an account filter, which is what the processor's own claim
-- carries at the time of writing (outboxProcessor.ts routePass), runs as an authenticated session, and after three failures the processor sets
-- processed_at on the rows it could not route. The UPDATE gate scopes both: the row lock skips what the seat may not update, and the dead-letter UPDATE
-- touches none of it.
select makerkit.authenticate_as('nw_ops');
select is((select count(*)::int from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num-b')), 2, 'XT-01: the ops desk of tenant A READS the 2 outbox rows of tenant B (it is a viewer there), so the zeros below are the write gate and not the visibility gate');
set local role postgres;
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('XT-CL-01', 'nw_ops', 'rows:2', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null order by o.event_id limit 50 for update of o skip locked$$, 'the ops desk of tenant A claims 2 rows with NO account filter: tenant A''s two, and none of the two it can read on tenant B'),
  ('XT-CL-02', 'nw_acm', 'rows:4', $$select o.event_id from public.outbox o join public.domain_events e on e.id = o.event_id where o.processed_at is null order by o.event_id limit 50 for update of o skip locked$$, 'the account manager holds notifications.dispatch on both tenants and claims all 4 with the same statement (the control: the 2 above are the gate, not the data)'),
  ('XT-UP-01', 'nw_ops', 'rows:0', $$update public.outbox set attempts = attempts + 1, last_error = 'x', processed_at = now() where event_id = any(array(select event_id from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num-b')))$$, 'the ops desk of tenant A is refused: dead-letter tenant B''s events, which it can read (its viewer role there holds no notifications.dispatch)'),
  ('XT-UP-02', 'nw_ops', 'rows:2', $$update public.outbox set attempts = attempts + 1, last_error = 'x', processed_at = now() where event_id = any(array(select event_id from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num')))$$, 'the same seat, the same statement, on tenant A where it holds notifications.dispatch, is ADMITTED'),
  ('XT-UP-03', 'nw_acm', 'rows:2', $$update public.outbox set attempts = attempts + 1, last_error = 'x', processed_at = now() where event_id = any(array(select event_id from public.outbox where account_id = makerkit.get_account_id_by_slug('nw-num-b')))$$, 'the account manager, an ops manager on tenant B, is ADMITTED to dead-letter tenant B''s events');
select * from trz_wg.run('XT-');

-- ═════════ invoice_number_counters · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('IC-DE-01', 'nw_view', 'rows:0', $$delete from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a read-only seat (lsp_viewer) is refused: delete an invoice-number counter it can read'),
  ('IC-DE-02', 'nw_drv', 'rows:0', $$delete from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a driver (lsp_driver, shipments.pickup) is refused: delete an invoice-number counter it can read'),
  ('IC-DE-03', 'nw_mgmt', 'rows:0', $$delete from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the management seat (lsp_management) is refused: delete an invoice-number counter it can read'),
  ('IC-DE-04', 'nw_ops', 'rows:0', $$delete from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the ops desk (lsp_operations_manager) is refused: delete an invoice-number counter it can read'),
  ('IC-DE-05', 'nw_fin', 'rows:1', $$delete from public.invoice_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: delete the same row');
select * from trz_wg.run('IC-DE-');

-- ═════════ credit_note_number_counters · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('CC-DE-01', 'nw_view', 'rows:0', $$delete from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a read-only seat (lsp_viewer) is refused: delete a credit-note counter it can read'),
  ('CC-DE-02', 'nw_drv', 'rows:0', $$delete from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'a driver (lsp_driver, shipments.pickup) is refused: delete a credit-note counter it can read'),
  ('CC-DE-03', 'nw_mgmt', 'rows:0', $$delete from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the management seat (lsp_management) is refused: delete a credit-note counter it can read'),
  ('CC-DE-04', 'nw_ops', 'rows:0', $$delete from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the ops desk (lsp_operations_manager) is refused: delete a credit-note counter it can read'),
  ('CC-DE-05', 'nw_fin', 'rows:1', $$delete from public.credit_note_number_counters where account_id = makerkit.get_account_id_by_slug('nw-num') and financial_year = '2026-27'$$, 'the accounts seat (lsp_accounts, invoices.create) is ADMITTED: delete the same row');
select * from trz_wg.run('CC-DE-');

-- ═════════ lr_number_sequences · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('LS-DE-01', 'nw_view', 'rows:0', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'a read-only seat (lsp_viewer) is refused: delete an LR number sequence it can read'),
  ('LS-DE-02', 'nw_drv', 'rows:0', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'a driver (lsp_driver, shipments.pickup) is refused: delete an LR number sequence it can read'),
  ('LS-DE-03', 'nw_mgmt', 'rows:0', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the management seat (lsp_management) is refused: delete an LR number sequence it can read'),
  ('LS-DE-04', 'nw_fin', 'rows:0', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete an LR number sequence it can read'),
  ('LS-DE-05', 'nw_dlv', 'rows:0', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: delete an LR number sequence it can read'),
  ('LS-DE-06', 'nw_ops', 'rows:1', $$delete from public.lr_number_sequences where account_id = makerkit.get_account_id_by_slug('nw-num') and branch_code = 'NWB' and year_yy = '26'$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same row');
select * from trz_wg.run('LS-DE-');

-- ═════════ booking_customer_refs · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('BR-DE-01', 'nw_view', 'rows:0', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a read-only seat (lsp_viewer) is refused: delete a booking customer reference it can read'),
  ('BR-DE-02', 'nw_drv', 'rows:0', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a driver (lsp_driver, shipments.pickup) is refused: delete a booking customer reference it can read'),
  ('BR-DE-03', 'nw_mgmt', 'rows:0', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the management seat (lsp_management) is refused: delete a booking customer reference it can read'),
  ('BR-DE-04', 'nw_fin', 'rows:0', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete a booking customer reference it can read'),
  ('BR-DE-05', 'nw_dlv', 'rows:0', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is refused: delete a booking customer reference it can read'),
  ('BR-DE-06', 'nw_ops', 'rows:1', $$delete from public.booking_customer_refs where customer_invoice_number = 'NWBR-2' and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the ops desk (lsp_operations_manager) is ADMITTED: delete the same row');
select * from trz_wg.run('BR-DE-');

-- ═════════ photo_upload_staging · DELETE ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PH-DE-01', 'nw_view', 'rows:0', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a read-only seat (lsp_viewer) is refused: delete a POD photo staging row it can read'),
  ('PH-DE-02', 'nw_drv', 'rows:0', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'a driver (lsp_driver, shipments.pickup) is refused: delete a POD photo staging row it can read'),
  ('PH-DE-03', 'nw_mgmt', 'rows:0', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the management seat (lsp_management) is refused: delete a POD photo staging row it can read'),
  ('PH-DE-04', 'nw_fin', 'rows:0', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the accounts seat (lsp_accounts, invoices.create) is refused: delete a POD photo staging row it can read'),
  ('PH-DE-05', 'nw_air', 'rows:0', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the airport team (lsp_airport_staff) is refused: delete a POD photo staging row it can read'),
  ('PH-DE-06', 'nw_dlv', 'rows:1', $$delete from public.photo_upload_staging where operation_id = '00000000-0000-4000-8000-0000000b0002'::uuid and account_id = makerkit.get_account_id_by_slug('nw-num')$$, 'the delivery team (lsp_delivery_staff, shipments.deliver) is ADMITTED: delete the same row');
select * from trz_wg.run('PH-DE-');

-- ── ST · the gates are where they are claimed to be ──────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE')
              and roles = '{authenticated}' and policyname like '%\_write\_gate\_%'
              and tablename in ('invoice_number_counters', 'credit_note_number_counters', 'lr_number_sequences', 'booking_customer_refs', 'photo_upload_staging', 'outbox')), 16,
  'ST-01: five tables carry three restrictive write-gate policies each and outbox carries one (its UPDATE), all to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and policyname like '%\_write\_gate\_%'
              and tablename in ('invoice_number_counters', 'credit_note_number_counters', 'lr_number_sequences', 'booking_customer_refs', 'photo_upload_staging', 'outbox')
              and (cmd = 'ALL' or permissive <> 'RESTRICTIVE')), 0,
  'ST-02: and none is FOR ALL or permissive');
select is((select array_agg(cmd order by cmd) from pg_policies
            where schemaname = 'public' and tablename = 'outbox' and policyname like '%\_write\_gate\_%'), array['UPDATE'],
  'ST-03: outbox has exactly one write gate, UPDATE; its INSERT is the open decision and it has no DELETE privilege');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('invoice_number_counters', 'credit_note_number_counters')
              and policyname like '%\_write\_gate\_%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%invoices.create%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%invoices.admin%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%invoices.process%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%invoices.view%'), 6,
  'ST-04: both counters are keyed on exactly invoices.create and invoices.admin, never on invoices.process (which records receipts and cannot issue) or a view permission');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('lr_number_sequences', 'booking_customer_refs')
              and policyname like '%\_write\_gate\_%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%shipments.manage%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%shipments.view%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%shipments.pickup%'), 6,
  'ST-05: the LR sequence and the booking references are keyed on shipments.manage alone: no field leg and no view permission');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'photo_upload_staging'
              and policyname like '%\_write\_gate\_%'
              and (coalesce(qual, '') || coalesce(with_check, '')) like '%shipments.deliver%'
              and (coalesce(qual, '') || coalesce(with_check, '')) not like '%shipments.manage%'), 3,
  'ST-06: photo staging is keyed on shipments.deliver alone, the permission of CapturePOD');

select * from finish();
ROLLBACK;
