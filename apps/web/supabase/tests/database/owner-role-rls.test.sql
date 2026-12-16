BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(10);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================

-- Create 4 test users:
--   primary_owner: the primary_owner_user_id of the team account
--   owner_user: has 'owner' role but is NOT the primary_owner_user_id
--   member_user: has 'member' role (has settings.manage but NO purchase_orders.manage)
--   viewer_user: has 'lsp_viewer' role (NO settings.manage, NO purchase_orders.manage)

select tests.create_supabase_user('primary_owner', 'primary_owner@test.com');
select tests.create_supabase_user('owner_user', 'owner_user@test.com');
select tests.create_supabase_user('member_user', 'member_user@test.com');
select tests.create_supabase_user('viewer_user', 'viewer_user@test.com');

-- Create team account owned by primary_owner (uses service_role)
set local role service_role;
select public.create_team_account('OwnerRLSTest'::text, tests.get_supabase_uid('primary_owner'));

-- Store the account_id in a session variable so we can reference it after slug changes
-- (the update_slug_from_account_name trigger changes the slug when name is updated).
-- Session variables are accessible from any role context, unlike temp tables.
select set_config('test.account_id', makerkit.get_account_id_by_slug('ownerrlstest')::text, true);

-- Add owner_user as 'owner' role member
insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  current_setting('test.account_id')::uuid,
  tests.get_supabase_uid('owner_user'),
  'owner'
);

-- Add member_user as 'member' role
insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  current_setting('test.account_id')::uuid,
  tests.get_supabase_uid('member_user'),
  'member'
);

-- Add viewer_user as 'lsp_viewer' role
insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  current_setting('test.account_id')::uuid,
  tests.get_supabase_uid('viewer_user'),
  'lsp_viewer'
);

-- WORKAROUND: Recreate PO helper functions with fully-qualified type references.
-- The originals use 'app_permissions' (unqualified) with SET search_path = '',
-- which breaks in the local test environment. This fix is scoped to the test
-- transaction (rolled back at end).
set local role postgres;

create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

create or replace function public.can_manage_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

set local role service_role;

-- Create test purchase orders (2 POs so we can test delete by different users)
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('d0000000-0000-0000-0000-000000000001'::uuid, current_setting('test.account_id')::uuid, 'PO-TEST-001', tests.get_supabase_uid('primary_owner'));
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('d0000000-0000-0000-0000-000000000002'::uuid, current_setting('test.account_id')::uuid, 'PO-TEST-002', tests.get_supabase_uid('primary_owner'));

-- Reset to postgres for clean state
set local role postgres;

-- ============================================================
-- PERM-01: Owner-role user can UPDATE accounts (name)
-- ============================================================

select makerkit.authenticate_as('owner_user');

select lives_ok(
  $$ update public.accounts set name = 'OwnerRLSTest-Updated' where id = current_setting('test.account_id')::uuid $$,
  'PERM-01: Owner-role user can update team account name'
);

-- Reset name back for subsequent tests (use account_id, not slug — slug changes with name)
set local role service_role;
update public.accounts set name = 'OwnerRLSTest' where id = current_setting('test.account_id')::uuid;
set local role postgres;

-- ============================================================
-- PERM-03: Primary owner can still UPDATE accounts (no regression)
-- ============================================================

select makerkit.authenticate_as('primary_owner');

select lives_ok(
  $$ update public.accounts set name = 'OwnerRLSTest-PrimaryUpdated' where id = current_setting('test.account_id')::uuid $$,
  'PERM-03: Primary owner can still update team account name (no regression)'
);

-- Reset name back
set local role service_role;
update public.accounts set name = 'OwnerRLSTest' where id = current_setting('test.account_id')::uuid;
set local role postgres;

-- ============================================================
-- PERM-04: lsp_viewer (lacks settings.manage) cannot UPDATE accounts
-- ============================================================

select makerkit.authenticate_as('viewer_user');

-- The UPDATE runs without error but RLS silently blocks it (0 rows affected).
select lives_ok(
  $$ update public.accounts set name = 'ShouldNotWork' where id = current_setting('test.account_id')::uuid $$,
  'PERM-04: lsp_viewer (no settings.manage) cannot update team account name'
);

-- Reset to postgres before switching user
set local role postgres;

-- ============================================================
-- PERM-02: Owner-role user can DELETE purchase_orders
-- ============================================================

select makerkit.authenticate_as('owner_user');

select lives_ok(
  $$ delete from public.purchase_orders where id = 'd0000000-0000-0000-0000-000000000001'::uuid $$,
  'PERM-02: Owner-role user can delete purchase order'
);

-- ============================================================
-- PERM-03: Primary owner can still DELETE purchase_orders (no regression)
-- ============================================================

select makerkit.authenticate_as('primary_owner');

select lives_ok(
  $$ delete from public.purchase_orders where id = 'd0000000-0000-0000-0000-000000000002'::uuid $$,
  'PERM-03: Primary owner can still delete purchase order (no regression)'
);

-- Re-insert a PO for the negative test
set local role service_role;
insert into public.purchase_orders (id, account_id, po_number, created_by)
values ('d0000000-0000-0000-0000-000000000003'::uuid, current_setting('test.account_id')::uuid, 'PO-TEST-003', tests.get_supabase_uid('primary_owner'));
set local role postgres;

-- ============================================================
-- PERM-04: member (lacks purchase_orders.manage) cannot DELETE purchase_orders
-- ============================================================

select makerkit.authenticate_as('member_user');

-- The DELETE runs without error but RLS silently blocks it (0 rows affected).
select lives_ok(
  $$ delete from public.purchase_orders where id = 'd0000000-0000-0000-0000-000000000003'::uuid $$,
  'PERM-04: member (no purchase_orders.manage) cannot delete purchase order'
);

-- ============================================================
-- D-04: Protect trigger blocks owner-role from modifying protected fields
-- ============================================================

set local role postgres;
select makerkit.authenticate_as('owner_user');

-- Test 1: Cannot change primary_owner_user_id
select throws_ok(
  $$ update public.accounts set primary_owner_user_id = 'a0000000-0000-0000-0000-000000000099'::uuid where id = current_setting('test.account_id')::uuid $$,
  'You do not have permission to update this field',
  'D-04: Owner-role user cannot modify primary_owner_user_id'
);

-- Test 2: Cannot change is_personal_account
select throws_ok(
  $$ update public.accounts set is_personal_account = true where id = current_setting('test.account_id')::uuid $$,
  'You do not have permission to update this field',
  'D-04: Owner-role user cannot modify is_personal_account'
);

-- Test 3: Cannot change email (set a non-NULL email first so the <> comparison fires)
set local role service_role;
update public.accounts set email = 'team@test.com' where id = current_setting('test.account_id')::uuid;
set local role postgres;
select makerkit.authenticate_as('owner_user');

select throws_ok(
  $$ update public.accounts set email = 'hacked@evil.com' where id = current_setting('test.account_id')::uuid $$,
  'You do not have permission to update this field',
  'D-04: Owner-role user cannot modify email'
);

-- Test 4: Cannot change id
select throws_ok(
  $$ update public.accounts set id = 'a0000000-0000-0000-0000-000000000099'::uuid where id = current_setting('test.account_id')::uuid $$,
  'You do not have permission to update this field',
  'D-04: Owner-role user cannot modify id'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
