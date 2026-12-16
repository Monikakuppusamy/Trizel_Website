-- =====================================================================
-- PgTAP regression suite — Phase 46 Plan 08 (gap closure)
-- Proves that non-owner shipper_* and customer users can SELECT
-- purchase_orders in their own account once role_permissions has been
-- seeded with purchase_orders.view (this plan's migration).
-- =====================================================================
-- Bug closed:
--   Pre-migration, has_permission(uid, account_id, 'purchase_orders.view')
--   returned false for every member of the 5 shipper_* roles and the
--   customer role, so RLS policy purchase_orders_select returned 0 rows
--   for non-primary-owner users — even when querying their own account.
--
-- Truth assertions:
--   #1 shipper_account_manager (non-owner) on Account A sees Account A's PO
--   #2 shipper_account_manager on Account A does NOT see Account B's PO
--      (cross-account RLS isolation still holds — T-46-18 mitigation)
--   #3 customer (non-owner) on Account A sees Account A's PO
--   #4 shipper_account_manager on Account B does NOT see Account A's PO
--      (mirror cross-account isolation from foreign-account perspective)
--
-- Helper-call style mirrors apps/web/supabase/tests/resolve-po-mapping.test.sql
-- (basejump-supabase_test_helpers v0.0.6 — tests.create_supabase_user,
--  tests.get_supabase_uid, makerkit.authenticate_as,
--  makerkit.get_account_id_by_slug). NO new helper functions are introduced.
-- All work runs inside a single rolled-back transaction.
-- =====================================================================

BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(4);

-- =====================================================================
-- FIXTURE SETUP
-- =====================================================================
-- Three users:
--   alice  — primary owner of Account A (will be demoted to
--            shipper_account_manager so the assertion exercises the
--            has_permission code path, NOT the is_account_owner bypass).
--   bob    — primary owner of Account B (will be demoted to
--            shipper_account_manager — foreign-account fixture).
--   carol  — member of Account A with role 'customer' (non-owner).
--
-- Account A seeds: PO 'LOV-2026-A-001'
-- Account B seeds: PO 'LOV-2026-B-001'
--
-- Both account primary-owner demotions are necessary because
-- can_view_purchase_orders() short-circuits to TRUE for primary owners
-- via is_account_owner(). To prove the seeded grant is what's letting
-- alice and bob see POs, we must remove the owner bypass — but
-- prevent_account_owner_membership_delete blocks deleting the owner row,
-- so we instead use bob's account membership as the demotion subject by
-- transferring primary ownership first… Actually the simpler path that
-- mirrors resolve-po-mapping.test.sql is: demote the membership ROLE
-- (allowed by prevent_memberships_update which only blocks non-role
-- updates) while leaving primary_owner_user_id alone. Since
-- is_account_owner() reads accounts.primary_owner_user_id directly,
-- alice would still bypass. Workaround: seed extra non-owner users.
--
-- Final user roster:
--   alice   — primary owner of Account A (used only to create the account
--             and seed the PO; never asserted against).
--   bob     — primary owner of Account B (same role: account+PO seeding).
--   dave    — member of Account A with role shipper_account_manager,
--             NOT primary owner — the principal under test (#1, #2).
--   carol   — member of Account A with role customer, NOT primary owner
--             (#3).
--   eve     — member of Account B with role shipper_account_manager,
--             NOT primary owner (#4).

select tests.create_supabase_user('alice', 'alice@a.test');
select tests.create_supabase_user('bob',   'bob@b.test');
select tests.create_supabase_user('dave',  'dave@a.test');
select tests.create_supabase_user('carol', 'carol@a.test');
select tests.create_supabase_user('eve',   'eve@b.test');

set local role service_role;

select public.create_team_account('PoShipperRlsTestA'::text, tests.get_supabase_uid('alice'));
select public.create_team_account('PoShipperRlsTestB'::text, tests.get_supabase_uid('bob'));

select set_config('test.account_a', makerkit.get_account_id_by_slug('poshipperrlstesta')::text, true);
select set_config('test.account_b', makerkit.get_account_id_by_slug('poshipperrlstestb')::text, true);

set local role postgres;

-- Add dave as a non-owner shipper_account_manager on Account A.
insert into public.accounts_memberships (account_id, user_id, account_role)
values (current_setting('test.account_a')::uuid,
        tests.get_supabase_uid('dave'),
        'shipper_account_manager')
on conflict (user_id, account_id) do update set account_role = 'shipper_account_manager';

-- Add carol as a non-owner customer on Account A.
insert into public.accounts_memberships (account_id, user_id, account_role)
values (current_setting('test.account_a')::uuid,
        tests.get_supabase_uid('carol'),
        'customer')
on conflict (user_id, account_id) do update set account_role = 'customer';

-- Add eve as a non-owner shipper_account_manager on Account B.
insert into public.accounts_memberships (account_id, user_id, account_role)
values (current_setting('test.account_b')::uuid,
        tests.get_supabase_uid('eve'),
        'shipper_account_manager')
on conflict (user_id, account_id) do update set account_role = 'shipper_account_manager';

-- ---------------------------------------------------------------------
-- Seed POs. Use service_role to bypass RLS for fixture writes.
-- ---------------------------------------------------------------------
set local role service_role;

insert into public.purchase_orders (id, account_id, po_number, created_by)
values
  ('11111111-0000-0000-0000-000000000001'::uuid,
   current_setting('test.account_a')::uuid,
   'LOV-2026-A-001',
   tests.get_supabase_uid('alice')),
  ('22222222-0000-0000-0000-000000000001'::uuid,
   current_setting('test.account_b')::uuid,
   'LOV-2026-B-001',
   tests.get_supabase_uid('bob'));

set local role postgres;


-- =====================================================================
-- ASSERTIONS
-- =====================================================================

-- ---------------------------------------------------------------------
-- #1: dave (shipper_account_manager on A, NOT primary owner) sees
-- Account A's PO. THIS IS THE BUG-FIX TRUTH — pre-migration this would
-- be 0 (no purchase_orders.view grant for the role). Post-migration: 1.
-- ---------------------------------------------------------------------
select makerkit.authenticate_as('dave');

select is(
    (select count(*)::int
       from public.purchase_orders
      where account_id = current_setting('test.account_a')::uuid),
    1,
    '#1: shipper_account_manager (non-owner) can SELECT POs in own account'
);

-- ---------------------------------------------------------------------
-- #2: dave does NOT see Account B's PO (cross-account isolation —
-- T-46-18 mitigation: granting the role does not bypass account scoping
-- because has_permission joins through accounts_memberships).
-- ---------------------------------------------------------------------
select is(
    (select count(*)::int
       from public.purchase_orders
      where account_id = current_setting('test.account_b')::uuid),
    0,
    '#2: shipper_account_manager cannot SELECT POs in foreign account (RLS isolation holds)'
);


-- ---------------------------------------------------------------------
-- #3: carol (customer on A, NOT primary owner) sees Account A's PO.
-- ---------------------------------------------------------------------
select makerkit.authenticate_as('carol');

select is(
    (select count(*)::int
       from public.purchase_orders
      where account_id = current_setting('test.account_a')::uuid),
    1,
    '#3: customer role (non-owner) can SELECT POs in own account'
);


-- ---------------------------------------------------------------------
-- #4: eve (shipper_account_manager on B, NOT primary owner) does NOT
-- see Account A's PO — cross-account isolation from foreign perspective.
-- ---------------------------------------------------------------------
select makerkit.authenticate_as('eve');

select is(
    (select count(*)::int
       from public.purchase_orders
      where account_id = current_setting('test.account_a')::uuid),
    0,
    '#4: shipper_account_manager from foreign account cannot SELECT POs in Account A'
);


-- =====================================================================
-- TEARDOWN
-- =====================================================================
select * from finish();
ROLLBACK;
