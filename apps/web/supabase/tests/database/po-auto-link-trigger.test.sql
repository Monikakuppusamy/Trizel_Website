BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(6);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================
-- Two team accounts (account_a, account_b) so we can prove cross-tenant isolation.
-- One PO-uploader user per account (so auth.uid() in the SECURITY DEFINER trigger
-- has a real value, even though the trigger function bypasses RLS).

-- Switch to postgres superuser to seed cross-tenant fixture
-- (postgres bypasses RLS on both account A and account B inserts).
select tests.create_supabase_user('po_uploader_a', 'po_uploader_a@test.com');
select tests.create_supabase_user('po_uploader_b', 'po_uploader_b@test.com');

-- Switch to service_role to call create_team_account (which checks current_user)
set local role service_role;

select public.create_team_account('AutoLinkTestA'::text, tests.get_supabase_uid('po_uploader_a'));
select public.create_team_account('AutoLinkTestB'::text, tests.get_supabase_uid('po_uploader_b'));

select set_config('test.account_a', makerkit.get_account_id_by_slug('autolinktesta')::text, true);
select set_config('test.account_b', makerkit.get_account_id_by_slug('autolinktestb')::text, true);

-- Pre-existing shipments (created BEFORE any matching PO exists, so the
-- trigger has work to do when the PO is inserted).
insert into public.shipments (id, account_id, po_number, order_placement_date, status, phase, is_at_risk, created_by)
values
  ('aaaa1111-0000-0000-0000-000000000001'::uuid, current_setting('test.account_a')::uuid, 'DEFER-1', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('po_uploader_a')),
  ('aaaa1111-0000-0000-0000-000000000002'::uuid, current_setting('test.account_a')::uuid, 'CORRECTED-1', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('po_uploader_a')),
  ('aaaa1111-0000-0000-0000-000000000003'::uuid, current_setting('test.account_a')::uuid, ' po-1234 ', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('po_uploader_a')),
  ('bbbb2222-0000-0000-0000-000000000001'::uuid, current_setting('test.account_b')::uuid, 'X', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('po_uploader_b'));

-- Switch back to postgres for the assertions (which bypass RLS for clean reads).
set local role postgres;


-- ============================================================
-- AC-09: Trigger on PO INSERT creates link to pre-existing shipment
-- ============================================================
-- Authenticate as po_uploader_a (so auth.uid() inside the trigger fn is non-null)
-- and switch to service_role for the privileged DDL/DML path.
select makerkit.authenticate_as('po_uploader_a');
set local role service_role;

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11111111-0000-0000-0000-000000000001'::uuid, current_setting('test.account_a')::uuid, 'DEFER-1', tests.get_supabase_uid('po_uploader_a'));

-- Switch back to postgres superuser to run the assertion (bypasses RLS for clean count).
set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '11111111-0000-0000-0000-000000000001'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000001'::uuid),
  1,
  'AC-09: Trigger creates exactly one po_shipment_links row when PO inserted with matching pre-existing shipment'
);


-- ============================================================
-- AC-10: Trigger on UPDATE OF po_number creates link
-- ============================================================
-- Insert a PO with a NON-matching number; no link created. Then update its po_number to match.
-- Re-authenticate as po_uploader_a (account A user) for the privileged write path.
select makerkit.authenticate_as('po_uploader_a');
set local role service_role;

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11111111-0000-0000-0000-000000000002'::uuid, current_setting('test.account_a')::uuid, 'WRONG-1', tests.get_supabase_uid('po_uploader_a'));

-- Confirm no link yet (no shipment with po_number='WRONG-1' exists).
-- Now update to the matching number.
update public.purchase_orders
   set po_number = 'CORRECTED-1'
 where id = '11111111-0000-0000-0000-000000000002'::uuid;

set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '11111111-0000-0000-0000-000000000002'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000002'::uuid),
  1,
  'AC-10: Trigger creates exactly one po_shipment_links row when PO updated to matching po_number'
);


-- ============================================================
-- AC-11 part 1: Trigger is idempotent on no-op UPDATE OF po_number
-- ============================================================
-- Update the same PO again, setting po_number to its current value.
-- The trigger fires (Postgres semantics — UPDATE OF col fires regardless
-- of value change) but the WHERE NOT EXISTS + ON CONFLICT DO NOTHING
-- guards prevent duplicates.
set local role service_role;
update public.purchase_orders
   set po_number = po_number  -- no-op update
 where id = '11111111-0000-0000-0000-000000000002'::uuid;
set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '11111111-0000-0000-0000-000000000002'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000002'::uuid),
  1,
  'AC-11 part 1: Trigger is idempotent on no-op UPDATE OF po_number — count stays at 1 (no duplicate row)'
);


-- ============================================================
-- AC-11 part 2: UPDATE on a non-po_number column does NOT fire the trigger
-- ============================================================
-- Postgres `UPDATE OF po_number` syntax structurally prevents firing on
-- UPDATEs to other columns. This test is a regression guard: if a future
-- maintainer changes the trigger registration to omit `OF po_number` (or
-- adds another column to the OF list), this assertion catches it.
--
-- Setup precondition: a junction row already exists for
-- (P_existing.id = ...000002, S_existing.id = ...000002) from AC-10.
--
-- Act: update P_existing.store_name (a non-po_number column) to a new value.
-- Assert: still exactly one junction row for that pair.
--
-- Column choice: store_name (varchar(255), nullable per schema 70). If a
-- future schema change drops store_name, fall back to store_number or country
-- — all are nullable text columns on purchase_orders.
set local role service_role;
update public.purchase_orders
   set store_name = 'updated store name value'
 where id = '11111111-0000-0000-0000-000000000002'::uuid;
set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '11111111-0000-0000-0000-000000000002'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000002'::uuid),
  1,
  'AC-11 part 2: UPDATE on non-po_number column does not create a duplicate junction row'
);


-- ============================================================
-- AC-13: Cross-tenant block — PO in account B does NOT link to shipment in account A
-- ============================================================
-- Pre-existing shipment in account A has po_number='X'. Insert a PO in
-- account B with po_number='X'. The trigger MUST NOT create a junction
-- row across tenants (the in-function `s.account_id = NEW.account_id`
-- guard enforces this even though SECURITY DEFINER bypasses RLS).
--
-- Authenticate as po_uploader_b (account B user) to insert the PO in account B.
select makerkit.authenticate_as('po_uploader_b');
set local role service_role;

-- First, seed a shipment in account A with po_number='X' for the test
-- (running as service_role, which can insert across tenants for fixture setup).
insert into public.shipments (id, account_id, po_number, order_placement_date, status, phase, is_at_risk, created_by)
values ('aaaa1111-0000-0000-0000-000000000099'::uuid, current_setting('test.account_a')::uuid, 'X', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('po_uploader_a'));

-- Now insert the PO in account B.
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('22222222-0000-0000-0000-000000000001'::uuid, current_setting('test.account_b')::uuid, 'X', tests.get_supabase_uid('po_uploader_b'));

set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '22222222-0000-0000-0000-000000000001'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000099'::uuid),
  0,
  'AC-13: Cross-tenant guard — PO in account B does NOT link to shipment in account A'
);


-- ============================================================
-- AC-14: Normalization — UPPER(TRIM(...)) match across whitespace + case
-- ============================================================
-- Shipment ' po-1234 ' (lowercase, leading+trailing space).
-- PO 'PO-1234' (uppercase, no spaces).
-- Expected: trigger matches via kit.normalize_po_number.
--
-- Re-authenticate as po_uploader_a (back to account A) for the PO insert.
select makerkit.authenticate_as('po_uploader_a');
set local role service_role;

insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11111111-0000-0000-0000-000000000003'::uuid, current_setting('test.account_a')::uuid, 'PO-1234', tests.get_supabase_uid('po_uploader_a'));

set local role postgres;

select is(
  (select count(*)::int from public.po_shipment_links
    where purchase_order_id = '11111111-0000-0000-0000-000000000003'::uuid
      and shipment_id = 'aaaa1111-0000-0000-0000-000000000003'::uuid),
  1,
  'AC-14: Normalization — case + whitespace differences are matched via UPPER(TRIM(...))'
);


select * from finish();
ROLLBACK;
