-- ============================================================================
-- AT-WEBQ-007 (SEC-01) -- RLS helper function conformance tests
-- ============================================================================
-- pgTAP tests for the three RLS helper functions every new policy relies on:
--   public.has_permission(user_id, account_id, permission_name)
--   public.is_account_owner(account_id)
--   public.has_role_on_account(account_id, account_role default null)
--
-- Style mirrors apps/web/supabase/tests/database/owner-role-rls.test.sql and
-- po-shipment-links-rls.test.sql from the export: tests.create_supabase_user
-- fixtures, makerkit.authenticate_as for session-dependent (auth.uid())
-- functions, plan()/finish(), whole file wrapped in BEGIN/ROLLBACK so nothing
-- persists.
--
-- BOUNDARY -- this file tests the three generic helper functions and the
-- shape of the canonical policy pattern only. It does not create, alter, or
-- assert anything about any domain table (purchase_orders, shipments, etc).
-- No Q-04..Q-12 open client question is touched or encoded here.
-- ============================================================================

BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(9);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================
-- Three users, one team account:
--   primary_owner : primary_owner_user_id of the account (is_account_owner -> true)
--   member_user   : holds the seeded 'member' role, which grants
--                   'settings.manage' and 'invites.manage' but NOT
--                   'billing.manage' (schemas/17-roles-seed.sql)
--   outsider      : never added to the account -- the non-member fixture
--                   used for every NEGATIVE case

select tests.create_supabase_user('primary_owner', 'primary_owner@test.com');
select tests.create_supabase_user('member_user', 'member_user@test.com');
select tests.create_supabase_user('outsider', 'outsider@test.com');

set local role service_role;
select public.create_team_account('RlsHelpersTest'::text, tests.get_supabase_uid('primary_owner'));
select set_config('test.account_id', makerkit.get_account_id_by_slug('rlshelperstest')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role)
values (
  current_setting('test.account_id')::uuid,
  tests.get_supabase_uid('member_user'),
  'member'
);

set local role postgres;

-- ============================================================
-- has_permission(user_id, account_id, permission_name)
-- ============================================================
-- Not session-dependent -- takes user_id as an explicit argument, so no
-- makerkit.authenticate_as() switch is needed to exercise it.

-- NEGATIVE: a user with no membership on the account has no permission
select is(
  public.has_permission(
    tests.get_supabase_uid('outsider'),
    current_setting('test.account_id')::uuid,
    'settings.manage'::public.app_permissions
  ),
  false,
  'HP-NEG-01: has_permission is false for a non-member account'
);

-- POSITIVE: member_user holds 'member', which grants settings.manage
select is(
  public.has_permission(
    tests.get_supabase_uid('member_user'),
    current_setting('test.account_id')::uuid,
    'settings.manage'::public.app_permissions
  ),
  true,
  'HP-POS-01: has_permission is true for a member holding the permission'
);

-- Bonus: a member without the specific permission still gets false --
-- proves has_permission checks the permission, not just membership.
-- 'member' does not carry 'billing.manage' (schemas/17-roles-seed.sql).
select is(
  public.has_permission(
    tests.get_supabase_uid('member_user'),
    current_setting('test.account_id')::uuid,
    'billing.manage'::public.app_permissions
  ),
  false,
  'HP-NEG-02: has_permission is false for a member lacking the specific permission'
);

-- ============================================================
-- is_account_owner(account_id)
-- ============================================================
-- Session-dependent (reads auth.uid() internally) -- authenticate first.

select makerkit.authenticate_as('outsider');

-- NEGATIVE: non-member is never the primary owner
select is(
  public.is_account_owner(current_setting('test.account_id')::uuid),
  false,
  'IAO-NEG-01: is_account_owner is false for a non-member account'
);

select makerkit.authenticate_as('primary_owner');

-- POSITIVE: the account's primary_owner_user_id
select is(
  public.is_account_owner(current_setting('test.account_id')::uuid),
  true,
  'IAO-POS-01: is_account_owner is true for the primary owner'
);

-- ============================================================
-- has_role_on_account(account_id, account_role default null)
-- ============================================================

select makerkit.authenticate_as('outsider');

-- NEGATIVE: non-member has no role on the account at all
select is(
  public.has_role_on_account(current_setting('test.account_id')::uuid),
  false,
  'HRA-NEG-01: has_role_on_account is false for a non-member account'
);

select makerkit.authenticate_as('member_user');

-- POSITIVE: member_user holds the 'member' role on the account
select is(
  public.has_role_on_account(current_setting('test.account_id')::uuid, 'member'),
  true,
  'HRA-POS-01: has_role_on_account is true for a member holding that role'
);

set local role postgres;

-- ============================================================
-- CONFORMANCE -- new policies wrap auth.uid() in a scalar SELECT
-- ============================================================
-- The canonical pattern (VERIFIED CONVENTIONS / AGENTS.md) is:
--
--   account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)
--
-- A bare `auth.uid()` in a policy re-evaluates per row; wrapping it in a
-- scalar `(SELECT auth.uid())` lets Postgres evaluate it once per statement
-- (the InitPlan optimization) instead. Prove the conformance check itself
-- is not vacuous by exercising it against one conformant and one
-- non-conformant fixture table+policy, created and rolled back inside this
-- same transaction -- no domain table is touched.

create table public.rls_conformance_fixture_good (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade not null
);
alter table public.rls_conformance_fixture_good enable row level security;

create policy "rls_conformance_fixture_good_select_policy"
  on public.rls_conformance_fixture_good
  for select using (
    account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)
  );

create table public.rls_conformance_fixture_bad (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade not null
);
alter table public.rls_conformance_fixture_bad enable row level security;

-- Deliberately non-conformant: bare auth.uid(), no scalar SELECT wrap.
create policy "rls_conformance_fixture_bad_select_policy"
  on public.rls_conformance_fixture_bad
  for select using (
    account_id = auth.uid() OR public.has_role_on_account(account_id)
  );

-- The schema prefix on auth.uid() is optional in this regex on purpose. Postgres's policy
-- deparser omits a function's schema qualifier whenever that schema is already on the
-- CONNECTING role's search_path at the moment pg_policies.qual is rendered -- not the
-- database's own default, which cleanroom-verify.sh sets to exclude auth. On a real Supabase
-- image, supabase_admin's own role-level search_path includes auth (baked into the image,
-- confirmed via pg_roles.rolconfig), so it wins, and every conformant policy deparses as
-- `uid()` rather than `auth.uid()`. The regex was validated only on homebrew Postgres, where
-- no role has that override, so it always saw the qualified form and never noticed it was
-- checking a rendering accident rather than the thing CONF-01/02 actually care about: whether
-- auth.uid() is wrapped in a scalar SELECT, not which schema prefix Postgres chose to print.
-- Found running this suite on a second machine on 23 Aug.
-- POSITIVE: the canonical-pattern policy passes the conformance check
select ok(
  (
    select qual ~* 'has_role_on_account'
       and qual ~* '\(\s*select\s+(?:auth\.)?uid\(\)'
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'rls_conformance_fixture_good'
      and policyname = 'rls_conformance_fixture_good_select_policy'
  ),
  'CONF-01: a policy wrapping auth.uid() in a scalar SELECT and calling has_role_on_account passes conformance'
);

-- NEGATIVE: the bare-auth.uid() policy fails the same conformance check --
-- proves CONF-01 is a real assertion, not a pattern that always matches.
select ok(
  not coalesce((
    select qual ~* 'has_role_on_account'
       and qual ~* '\(\s*select\s+(?:auth\.)?uid\(\)'
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'rls_conformance_fixture_bad'
      and policyname = 'rls_conformance_fixture_bad_select_policy'
  ), false),
  'CONF-02: a policy using bare auth.uid() (no scalar SELECT wrap) fails conformance'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
