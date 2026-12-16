-- ============================================================================
-- AT-FIN-002 (+ partial AT-WEBQ-006) · cross-account isolation, pgTAP
-- ============================================================================
-- Formalises what the 22-Aug DO-block acceptance proved by hand:
-- spend_authorisations, devices and processed_operations are unreachable
-- across accounts under the authenticated role, and reachable within one.
-- Fixtures mirror the export's own conventions (basejump helpers + makerkit).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(8);

select tests.create_supabase_user('fin_owner_a', 'fin_a@test.com');
select tests.create_supabase_user('fin_owner_b', 'fin_b@test.com');

-- Personal accounts auto-created by the Makerkit trigger; account id = user id.
-- FIXTURES run as postgres (service-side setup, mirroring how the platform's
-- server actions write); ASSERTIONS run as the authenticated users.
set local role postgres;

insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (tests.get_supabase_uid('fin_owner_a'), tests.get_supabase_uid('fin_owner_a'), 'PgTap Cust', 'PGT-1');

insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date)
select tests.get_supabase_uid('fin_owner_a'), id, 'PO-PGTAP-1', 50000, current_date, current_date + 30
from public.customer_relationships where customer_code = 'PGT-1';

insert into public.devices (account_id, device_id, user_id, platform, app_version)
values (tests.get_supabase_uid('fin_owner_a'), 'pgtap-dev-1', tests.get_supabase_uid('fin_owner_a'), 'ios', '0.1.0');

insert into public.processed_operations (operation_id, account_id, device_id, command_type, result)
values (extensions.uuid_generate_v4(), tests.get_supabase_uid('fin_owner_a'), 'pgtap-dev-1', 'ConfirmPickup', '{"r":"ok"}');

-- Owner sees their own rows.
select makerkit.authenticate_as('fin_owner_a');
select is((select count(*)::int from public.spend_authorisations where po_number='PO-PGTAP-1'), 1,
  'SA-POS-01: owner sees their spend authorisation');
select is((select count(*)::int from public.devices where device_id='pgtap-dev-1'), 1,
  'DEV-POS-01: owner sees their device');
select is((select count(*)::int from public.processed_operations), 1,
  'OPS-POS-01: owner sees their processed operation');

-- The other account sees NOTHING and cannot write into account A.
select makerkit.authenticate_as('fin_owner_b');

select is((select count(*)::int from public.spend_authorisations), 0,
  'SA-NEG-01: another account sees zero spend authorisations');
select is((select count(*)::int from public.devices), 0,
  'DEV-NEG-01: another account sees zero devices');
select is((select count(*)::int from public.processed_operations), 0,
  'OPS-NEG-01: another account sees zero processed operations');

select throws_ok(
  format($q$ insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date)
             values (%L, %L, 'PO-FORGED', 1, current_date, current_date+1) $q$,
         tests.get_supabase_uid('fin_owner_a'), tests.get_supabase_uid('fin_owner_a')),
  '42501', 'new row violates row-level security policy for table "spend_authorisations"',
  'SA-NEG-02: cannot insert a spend authorisation into another account');

select throws_ok(
  format($q$ insert into public.devices (account_id, device_id, user_id, platform, app_version)
             values (%L, 'forged-dev', %L, 'ios', '0.1.0') $q$,
         tests.get_supabase_uid('fin_owner_a'), tests.get_supabase_uid('fin_owner_b')),
  '42501', 'new row violates row-level security policy for table "devices"',
  'DEV-NEG-02: cannot register a device into another account');

select * from finish();
ROLLBACK;
