BEGIN;
create extension if not exists "basejump-supabase_test_helpers" version '0.0.6';

select plan(2);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================
-- Three users in one account:
--   primary_owner: bypasses RLS via is_account_owner()
--   lsp_user: holds shipments.manage but NOT purchase_orders.manage
--             (the new OR-clause is what allows them to INSERT)
--   basic_member: has neither permission

select tests.create_supabase_user('primary_owner', 'primary_owner@test.com');
select tests.create_supabase_user('lsp_user', 'lsp_user@test.com');
select tests.create_supabase_user('basic_member', 'basic_member@test.com');

set local role service_role;

select public.create_team_account('PoShipLinksRlsTest'::text, tests.get_supabase_uid('primary_owner'));
select set_config('test.account_id', makerkit.get_account_id_by_slug('poshiplinksrlstest')::text, true);

-- ------------------------------------------------------------
-- Synthetic role + permission for the lsp_user fixture.
-- ------------------------------------------------------------
-- We avoid depending on whatever LSP role naming convention the project
-- seed uses (which has historically drifted across milestones). Instead,
-- this test creates `test_lsp_role_42` with shipments.manage but NOT
-- purchase_orders.manage — exactly the permission set the new OR-clause
-- is designed to authorize. The role + permission rows are reverted with
-- the rest of the test via the BEGIN/ROLLBACK envelope.

-- public.roles and public.role_permissions revoke all from service_role and
-- only grant SELECT back (schemas/04-roles.sql, 06-roles-permissions.sql).
-- Switch to postgres for fixture inserts — same pattern as
-- account-permissions.test.sql.
set local role postgres;

insert into public.roles (name, hierarchy_level)
values ('test_lsp_role_42', 50)
on conflict (name) do nothing;

insert into public.role_permissions (role, permission)
values ('test_lsp_role_42', 'shipments.manage'::public.app_permissions)
on conflict (role, permission) do nothing;

-- (Note: NO insert of 'test_lsp_role_42' with 'purchase_orders.manage' — that's the point.)

-- Membership: assign the LSP user to the test account with the synthetic role.
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('lsp_user'), current_setting('test.account_id')::uuid, 'test_lsp_role_42')
on conflict (user_id, account_id) do update set account_role = 'test_lsp_role_42';

-- basic_member: assigned to the seeded `member` role which holds neither
-- `shipments.manage` nor `purchase_orders.manage` (verified against
-- schemas/53-inaudit-roles-seed.sql + schemas/75-purchase-orders-permission-seeding.sql).
-- Rule 1 deviation: plan text referenced `lsp_viewer` which does not exist
-- in this codebase; `member` is the canonical least-privilege seeded role.
insert into public.accounts_memberships (account_id, user_id, account_role)
values (current_setting('test.account_id')::uuid, tests.get_supabase_uid('basic_member'), 'member');

-- Seed: one shipment + one PO with the same po_number, both in this account.
insert into public.shipments (id, account_id, po_number, order_placement_date, status, phase, is_at_risk, created_by)
values ('aaaa1111-0000-0000-0000-000000000001'::uuid, current_setting('test.account_id')::uuid, 'RLS-LINK-1', '2026-04-01', 'created', 'origin', false, tests.get_supabase_uid('primary_owner'));

-- Insert the PO normally; the trigger will create one junction row.
-- Delete it so the user-INSERT path can target a fresh pair without unique-constraint masking.
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('11111111-0000-0000-0000-000000000001'::uuid, current_setting('test.account_id')::uuid, 'RLS-LINK-1', tests.get_supabase_uid('primary_owner'));

delete from public.po_shipment_links
  where purchase_order_id = '11111111-0000-0000-0000-000000000001'::uuid;

set local role postgres;


-- ============================================================
-- AC-15: LSP user with shipments.manage CAN insert (additive OR clause)
-- ============================================================
select makerkit.authenticate_as('lsp_user');

select lives_ok(
  $$ insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
     values (
       current_setting('test.account_id')::uuid,
       '11111111-0000-0000-0000-000000000001'::uuid,
       'aaaa1111-0000-0000-0000-000000000001'::uuid
     ) $$,
  'AC-15: LSP user with shipments.manage CAN insert into po_shipment_links (additive OR clause)'
);


-- ============================================================
-- AC-16: User with neither permission CANNOT insert
-- ============================================================
-- Clean up the AC-15 row so AC-16's INSERT does not fail on the unique
-- constraint (which would mask the RLS denial).
set local role postgres;
delete from public.po_shipment_links
  where purchase_order_id = '11111111-0000-0000-0000-000000000001'::uuid;

select makerkit.authenticate_as('basic_member');

-- PgTAP throws_ok() with a non-SQLSTATE text arg performs an exact-match
-- against the full Postgres error message — which here includes the
-- ` for table "po_shipment_links"` suffix. Pin both the SQLSTATE (42501,
-- insufficient_privilege — what RLS WITH CHECK violations always raise)
-- and the full message text using the 4-arg form for defense-in-depth.
select throws_ok(
  $$ insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
     values (
       current_setting('test.account_id')::uuid,
       '11111111-0000-0000-0000-000000000001'::uuid,
       'aaaa1111-0000-0000-0000-000000000001'::uuid
     ) $$,
  '42501',
  'new row violates row-level security policy for table "po_shipment_links"',
  'AC-16: User with neither shipments.manage nor purchase_orders.manage is BLOCKED by RLS WITH CHECK'
);


select * from finish();
ROLLBACK;
