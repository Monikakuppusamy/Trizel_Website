BEGIN;

-- Phase 32 — PgTAP coverage for Super Admin Delete User FK Migration (TRZ-7).
-- Verifies USR-01, USR-02, USR-04.
--
-- Covers 4 test classes per D-08:
--   1. CASCADE behavior — insert user + CASCADE-policy dependent rows,
--      delete auth.users row, assert dependent rows are gone.
--   2. SET NULL behavior — insert user + SET NULL-policy dependent rows,
--      delete auth.users row, assert rows still exist and FK columns are NULL.
--   3. Happy-path integration — insert user with rows across every class of
--      dependent table, delete auth.users, assert no 23503 raised and
--      auth.users row is gone.
--   4. Catalog assertion — pg_constraint query; mirrors the D-07 migration-time
--      assertion as a permanent regression guard.
--
-- Reference patterns:
--   - apps/web/supabase/tests/database/owner-role-rls.test.sql (structure)
--   - apps/web/supabase/tests/database/super-admin.test.sql (service_role + identity)
--
-- Pitfall 5 note: the Supabase Admin SDK method is NOT a SQL-callable function.
--                 Use direct `delete from auth.users where id = ...`.
-- Pitfall 4 note: on_auth_user_created trigger auto-creates a personal account.
--                 Test 1 accounts for this (CASCADE via accounts.primary_owner_user_id).
-- Pitfall 2 note: SET NULL on NOT NULL column raises NOT NULL violation on delete.
--                 Test 2 asserts is_null on SET NULL'd rows to prove DROP NOT NULL worked.

create extension "basejump-supabase_test_helpers" version '0.0.6';

-- plan(N) must match the count of select-assertion calls below.
-- Count:
--   Test 1 CASCADE:        4 assertions (2 pre + 2 post)
--   Test 2 SET NULL:       4 assertions (1 pre + 3 post)
--   Test 3 happy path:     2 assertions (lives_ok + is count=0)
--   Test 4 catalog:        1 assertion
--   TOTAL:                11
select plan(11);

-- ============================================================
-- FIXTURE SETUP
-- ============================================================

-- Create test users via the helper (auto-creates personal account via on_auth_user_created).
select tests.create_supabase_user('cascade_test_user',     'cascade-test@trizel.com');
select tests.create_supabase_user('setnull_test_user',     'setnull-test@trizel.com');
select tests.create_supabase_user('integration_test_user', 'integration-test@trizel.com');

-- Capture each user's UUID in a session variable BEFORE any delete operation.
-- After DELETE FROM auth.users, tests.get_supabase_uid('<label>') raises
-- 'User with identifier <label> not found' — so post-delete assertions must
-- reference the pre-captured UUIDs via current_setting().
select set_config('test.cascade_uid',     tests.get_supabase_uid('cascade_test_user')::text,     true);
select set_config('test.setnull_uid',     tests.get_supabase_uid('setnull_test_user')::text,     true);
select set_config('test.integration_uid', tests.get_supabase_uid('integration_test_user')::text, true);

-- All setup operations run as the superuser `postgres` role so we can INSERT
-- into audit_logs (service_role has INSERT grant but no SELECT, which prevents
-- the CTE-based id capture pattern; postgres has all grants).
set local role postgres;

-- ------------------------------------------------------------
-- Fixtures for Test 1 (CASCADE): user_preferences row for cascade_test_user.
--
-- user_preferences.user_id has ON DELETE CASCADE (unchanged by this migration —
-- verified-correct per D-02 case 2). Deleting the auth.users row MUST cascade
-- to this row.
-- ------------------------------------------------------------

insert into public.user_preferences (user_id)
values (current_setting('test.cascade_uid')::uuid);

-- ------------------------------------------------------------
-- Fixtures for Test 2 (SET NULL): audit_logs rows for setnull_test_user.
--
-- audit_logs.user_id will have ON DELETE SET NULL after this migration applies.
-- We capture the inserted row's primary-key id in a session variable so we can
-- query for the same row pre- and post-delete to prove (a) the row still
-- exists and (b) user_id is now NULL.
-- ------------------------------------------------------------

do $$
declare
  v_setnull_id   uuid;
  v_control_id   uuid;
begin
  insert into public.audit_logs (user_id, action, table_name, details)
  values (
    current_setting('test.setnull_uid')::uuid,
    'test_action',
    'test_table',
    '{"note":"phase-32 SET NULL fixture"}'::jsonb
  )
  returning id into v_setnull_id;
  perform set_config('test.setnull_audit_id', v_setnull_id::text, true);

  -- Control row for a DIFFERENT user — proves the delete only SETs NULL the matching row.
  insert into public.audit_logs (user_id, action, table_name, details)
  values (
    current_setting('test.integration_uid')::uuid,
    'control_action',
    'test_table',
    '{"note":"phase-32 SET NULL control"}'::jsonb
  )
  returning id into v_control_id;
  perform set_config('test.control_audit_id', v_control_id::text, true);
end $$;

-- ------------------------------------------------------------
-- Fixtures for Test 3 (happy-path integration): rows across both classes for
-- integration_test_user.
--
-- - accounts (personal account)        — CASCADE via primary_owner_user_id (auto-created by trigger)
-- - accounts_memberships (personal)    — CASCADE via user_id               (auto-created by trigger)
-- - user_preferences                   — CASCADE via user_id
-- - audit_logs                         — SET NULL via user_id                (inserted above as control)
-- - notification_preferences           — CASCADE via user_id
-- ------------------------------------------------------------

insert into public.user_preferences (user_id)
values (current_setting('test.integration_uid')::uuid);

-- notification_preferences has user_id CASCADE (per discovery) — add row if the
-- table exists. On this local DB it does; the insert is defensive via DO block
-- so the test tolerates environments without the table.
do $$
begin
  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'notification_preferences'
  ) then
    execute format(
      'insert into public.notification_preferences (user_id) values (%L) on conflict do nothing',
      current_setting('test.integration_uid')::uuid::text
    );
  end if;
end $$;

-- ============================================================
-- TEST 1: CASCADE behavior (D-08 step 1)
-- ============================================================

-- Pre-delete: personal account exists for cascade_test_user (created by
-- on_auth_user_created trigger → kit.setup_new_user).
select is(
  (select count(*)::int from public.accounts
    where primary_owner_user_id = current_setting('test.cascade_uid')::uuid),
  1,
  'CASCADE pre-condition: personal account exists for cascade_test_user'
);

-- Pre-delete: user_preferences row exists for cascade_test_user.
select is(
  (select count(*)::int from public.user_preferences
    where user_id = current_setting('test.cascade_uid')::uuid),
  1,
  'CASCADE pre-condition: user_preferences row exists for cascade_test_user'
);

-- Act: delete the user directly at SQL layer (equivalent to
-- auth.admin.deleteUser per Pitfall 5).
delete from auth.users where id = current_setting('test.cascade_uid')::uuid;

-- Post-delete: personal account gone (CASCADE via accounts.primary_owner_user_id).
select is(
  (select count(*)::int from public.accounts
    where primary_owner_user_id = current_setting('test.cascade_uid')::uuid),
  0,
  'CASCADE: personal account deleted with user'
);

-- Post-delete: user_preferences row gone (CASCADE via user_preferences.user_id).
select is(
  (select count(*)::int from public.user_preferences
    where user_id = current_setting('test.cascade_uid')::uuid),
  0,
  'CASCADE: user_preferences row deleted with user'
);

-- ============================================================
-- TEST 2: SET NULL behavior (D-08 step 2)
-- ============================================================

-- Pre-delete: audit_logs row exists and has user_id = setnull_test_user.
select is(
  (select user_id from public.audit_logs
    where id = current_setting('test.setnull_audit_id')::uuid),
  current_setting('test.setnull_uid')::uuid,
  'SET NULL pre-condition: audit_logs.user_id equals setnull_test_user'
);

-- Act: delete setnull_test_user.
delete from auth.users where id = current_setting('test.setnull_uid')::uuid;

-- Post-delete: audit_logs row still exists (row preserved, not cascaded).
select is(
  (select count(*)::int from public.audit_logs
    where id = current_setting('test.setnull_audit_id')::uuid),
  1,
  'SET NULL: audit_logs row preserved after user delete'
);

-- Post-delete: audit_logs.user_id is now NULL on the preserved row.
-- (Using ok(... IS NULL) instead of is_null() because this codebase's PgTAP
--  install (in extensions schema) ships only is/isnt/ok — not is_null/isnt_null.)
select ok(
  (select user_id from public.audit_logs
    where id = current_setting('test.setnull_audit_id')::uuid) is null,
  'SET NULL: audit_logs.user_id is null after user delete'
);

-- Post-delete: the CONTROL row (different user) still has its user_id non-null
-- — proves SET NULL is scoped to the deleted user, not a blanket wipe.
select ok(
  (select user_id from public.audit_logs
    where id = current_setting('test.control_audit_id')::uuid) is not null,
  'SET NULL scope: control row for a different user retains its user_id'
);

-- ============================================================
-- TEST 3: Happy-path integration (D-08 step 3)
-- ============================================================
-- Delete integration_test_user who has rows in multiple dependent-class tables:
--   - public.accounts (personal account, auto-created) — CASCADE
--   - public.accounts_memberships (personal account membership, auto-created) — CASCADE
--   - public.user_preferences — CASCADE (inserted above)
--   - public.notification_preferences — CASCADE (inserted above if table present)
--   - public.audit_logs (control row) — SET NULL
--
-- lives_ok asserts no exception (no SQLSTATE 23503).

select lives_ok(
  $$ delete from auth.users where id = current_setting('test.integration_uid')::uuid $$,
  'Happy path: delete auth.users row with dependents across every class does not raise 23503'
);

-- Post-delete: auth.users row gone.
select is(
  (select count(*)::int from auth.users
    where id = current_setting('test.integration_uid')::uuid),
  0,
  'Happy path: auth.users row gone after delete'
);

-- ============================================================
-- TEST 4: Catalog assertion (D-08 step 4)
--          Mirrors the migration-time D-07 assertion; permanent regression
--          guard — any new public.* FK to auth.users lacking explicit
--          ON DELETE action will trip this test.
-- ============================================================

select is(
  (select count(*)::int
   from pg_constraint c
   join pg_class t on t.oid = c.conrelid
   join pg_namespace n on n.oid = t.relnamespace
   where c.contype = 'f'
     and c.confrelid = 'auth.users'::regclass
     and n.nspname = 'public'
     and c.confdeltype in ('a', 'r')),  -- 'a' = NO ACTION, 'r' = RESTRICT
  0,
  'Catalog: no public.* FK to auth.users has implicit NO ACTION or RESTRICT'
);

select * from finish();
ROLLBACK;
