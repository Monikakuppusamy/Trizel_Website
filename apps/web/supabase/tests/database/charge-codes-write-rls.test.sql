BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(62);

-- ============================================================
-- public.charge_codes is the GLOBAL billing-line vocabulary every
-- tenant's rate cards and invoice audit read. docs/business/
-- 06-charge-codes-templates-tax.md section 2 says only a super
-- admin may change it.
--
-- 20250617120015_make_service_types_charge_codes_global.sql created
--
--   charge_codes_insert_global  FOR INSERT TO authenticated WITH CHECK (true)
--   charge_codes_update_global  FOR UPDATE TO authenticated USING (true)
--
-- so the rule was enforced only in the admin server actions. Any
-- signed-in user, from any team or LSP account, could add a code or
-- rewrite the name, segment or number of an existing one straight
-- through PostgREST, and every tenant's rate cards and invoice
-- audit would read the change.
--
-- 20261021140000_restrict_charge_codes_writes_to_super_admin.sql
-- replaces both policies with public.is_super_admin() checks, adds
-- three RESTRICTIVE policies (INSERT, UPDATE, DELETE, TO public) that
-- AND with every permissive policy, and revokes TRUNCATE (which RLS
-- does not govern) from anon and authenticated.
--
-- Why restrictive: the production grants and policies on this table
-- were applied by hand and cannot be read from the repository. If
-- production holds a hand-made permissive policy (for example FOR ALL
-- TO public USING (true)) it would OR with the two permissive
-- super-admin policies and keep the hole open. PART 9 simulates
-- exactly that inside the transaction and asserts that every write by
-- a non-super-admin is still refused.
--
-- This has to be a database test: the guarantee is enforced by the
-- planner against the session role, and a mocked client returns
-- whatever it is told to.
--
-- Fixture notes
--   * public.is_super_admin() needs the app_metadata role claim in
--     the JWT AND the auth.sessions row named by the JWT's own
--     session_id claim at aal2 (dom176; it reads the session table,
--     not the JWT aal claim). The role claim is set with
--     makerkit.set_super_admin(), the session row is inserted below
--     as the table owner with a fixed id, and that id is added to the
--     claims after each makerkit.set_super_admin().
--   * Every row this file touches uses a charge_code in the
--     9000000 range, so nothing depends on which catalogue the
--     database was seeded with.
--   * Every attack has its OWN victim row, so on the old policies
--     one successful attack cannot make a later assertion fail for
--     the wrong reason.
--   * Super-admin DELETE is deliberately not asserted: this fix does
--     not change DELETE grants (authenticated has none on this harness,
--     which is built from migrations alone; a Supabase project normally
--     has it through default privileges) and a delete cascades into other
--     tables. The ordinary-user DELETE attempts are asserted as
--     refused, and the fixture grants DELETE to authenticated (inside
--     the transaction) first, so it is the POLICY that refuses them
--     and not a missing grant.
--   * The whole file is one transaction and rolls back.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- Read the catalogue, which is what the migrations built.
-- ============================================================

select ok(
  (select c.relrowsecurity
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'charge_codes'),
  'CC-01: row level security is enabled on public.charge_codes'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and not ((coalesce(with_check, '') || coalesce(qual, '')) ~ 'is_super_admin')),
  0,
  'CC-02: no write policy of any kind (permissive or restrictive; INSERT, UPDATE, DELETE or ALL) on charge_codes lacks an is_super_admin() check'
);

select ok(
  (select bool_and(with_check ~ 'is_super_admin') and count(*) = 1
     from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes' and cmd = 'INSERT'
      and permissive = 'PERMISSIVE'),
  'CC-03: the single PERMISSIVE INSERT policy gates WITH CHECK on is_super_admin()'
);

select ok(
  (select bool_and(qual ~ 'is_super_admin' and with_check ~ 'is_super_admin') and count(*) = 1
     from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes' and cmd = 'UPDATE'
      and permissive = 'PERMISSIVE'),
  'CC-04: the single PERMISSIVE UPDATE policy gates both USING and WITH CHECK on is_super_admin()'
);

-- The restrictive policies are what keep the guarantee true when production carries a
-- hand-made permissive policy this repository cannot see (PART 9 proves the behaviour).
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes' and permissive = 'RESTRICTIVE'),
  3,
  'CC-05: exactly three RESTRICTIVE policies exist on charge_codes'
);

select ok(
  (select count(*) = 1 and bool_and(with_check ~ 'is_super_admin' and roles = '{public}')
     from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and permissive = 'RESTRICTIVE' and cmd = 'INSERT'
      and policyname = 'charge_codes_insert_restrictive_super_admin'),
  'CC-06: exactly one RESTRICTIVE INSERT policy, TO public, gating WITH CHECK on is_super_admin()'
);

select ok(
  (select count(*) = 1 and bool_and(qual ~ 'is_super_admin' and with_check ~ 'is_super_admin' and roles = '{public}')
     from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and permissive = 'RESTRICTIVE' and cmd = 'UPDATE'
      and policyname = 'charge_codes_update_restrictive_super_admin'),
  'CC-07: exactly one RESTRICTIVE UPDATE policy, TO public, gating USING and WITH CHECK on is_super_admin()'
);

select ok(
  (select count(*) = 1 and bool_and(qual ~ 'is_super_admin' and roles = '{public}')
     from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and permissive = 'RESTRICTIVE' and cmd = 'DELETE'
      and policyname = 'charge_codes_delete_restrictive_super_admin'),
  'CC-08: exactly one RESTRICTIVE DELETE policy, TO public, gating USING on is_super_admin()'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and cmd = 'SELECT' and qual = 'true' and roles = '{authenticated}'),
  1,
  'CC-09: the catalogue stays readable to every authenticated user'
);

-- The admin server actions run on the signed-in user's own client (getSupabaseServerClient),
-- not the service role, so the super admin reaches the table through the authenticated grants
-- and the policies above are the only gate. Revoking these would break /admin/charge-codes.
select ok(
  has_table_privilege('authenticated', 'public.charge_codes', 'INSERT')
    and has_table_privilege('authenticated', 'public.charge_codes', 'UPDATE')
    and has_table_privilege('authenticated', 'public.charge_codes', 'SELECT'),
  'CC-10: authenticated keeps INSERT, UPDATE and SELECT (the admin action depends on them)'
);

-- RLS does not govern TRUNCATE, so a grant of it would let any signed-in user empty the catalogue.
-- What this proves: in the end state of this database neither role holds TRUNCATE. What it does
-- NOT prove: that the migration's REVOKE did anything. This harness never granted TRUNCATE to
-- either role, so the check passes identically with or without the REVOKE. A Supabase project
-- normally grants it through default privileges, which is where the REVOKE matters. Whether
-- production held the privilege cannot be read from here.
select ok(
  not has_table_privilege('anon', 'public.charge_codes', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.charge_codes', 'TRUNCATE'),
  'CC-11: end state only: neither anon nor authenticated holds TRUNCATE (true on this harness with or without the REVOKE, so it does not prove the REVOKE ran)'
);

-- ============================================================
-- PART 2: FIXTURE
-- ============================================================

select tests.create_supabase_user('cc_shipper_member', 'cc-shipper-member@test.dev');
select tests.create_supabase_user('cc_lsp_member',     'cc-lsp-member@test.dev');
select tests.create_supabase_user('cc_super',          'cc-super@test.dev');

-- A normal shipper team account and an LSP team account, each owned by one user.
set local role service_role;
select public.create_team_account('CC Shipper Team', tests.get_supabase_uid('cc_shipper_member'), 'cc-shipper-team');
select public.create_team_account('CC Lsp Team',     tests.get_supabase_uid('cc_lsp_member'),     'cc-lsp-team');
set local role postgres;

update public.accounts set account_type = 'shipper' where slug = 'cc-shipper-team';
update public.accounts set account_type = 'lsp'     where slug = 'cc-lsp-team';

-- The super admin's aal2 session, which is what is_super_admin() reads (the one the token's
-- session_id claim names).
insert into auth.sessions (id, user_id, aal)
values ('cc000000-0000-4000-8000-000000000001', tests.get_supabase_uid('cc_super'), 'aal2');

-- What a real Supabase project gives anon, so the anon assertions below prove the POLICIES
-- refuse it and not merely the absence of a grant. The migration-built harness gives anon
-- nothing. Rolled back with the rest of the file. No TRUNCATE (CC-11 ran above).
grant usage on schema public to anon;
grant select, insert, update on public.charge_codes to anon;
-- The restrictive policies are TO public, so they call is_super_admin() for anon too. A real
-- project lets anon execute it; make that explicit here so no assertion below depends on it.
grant execute on function public.is_super_admin() to anon;

-- Migrations grant authenticated INSERT, UPDATE and SELECT but never DELETE, so without this
-- the ordinary-user DELETE checks would pass on a missing grant whether or not the DELETE
-- policy exists. With it, the POLICY is what refuses them. Rolled back with the rest of the file.
grant delete on public.charge_codes to authenticated;

-- One victim per attack.
insert into public.charge_codes (charge_code, charge_name, segment, category) values
  (9000001, 'CC-TEST shipper rename victim',   'MGMT', 'Other'),
  (9000002, 'CC-TEST shipper renumber victim', 'MGMT', 'Other'),
  (9000003, 'CC-TEST lsp update victim',       'MGMT', 'Other'),
  (9000004, 'CC-TEST anon update victim',      'MGMT', 'Other'),
  (9000005, 'CC-TEST admin update victim',     'MGMT', 'Other'),
  (9000007, 'CC-TEST shipper upsert victim',   'MGMT', 'Other'),
  (9000008, 'CC-TEST shipper delete victim',   'MGMT', 'Other'),
  (9000010, 'CC-TEST admin upsert victim',     'MGMT', 'Other'),
  (9000011, 'CC-TEST aal1 update victim',      'MGMT', 'Other'),
  (9000013, 'CC-TEST older-aal2 update victim', 'MGMT', 'Other'),
  (9000012, 'CC-TEST read canary',             'MGMT', 'Other');

select ok(
  (select count(*) = 2 from public.accounts
    where slug in ('cc-shipper-team', 'cc-lsp-team')
      and account_type = case slug when 'cc-lsp-team' then 'lsp' else 'shipper' end),
  'CC-12: fixture has one shipper team account and one LSP team account'
);

select makerkit.authenticate_as('cc_shipper_member');

select is(
  (select public.is_super_admin()),
  false,
  'CC-13: the shipper team member is not a super admin'
);

-- ============================================================
-- PART 3: an ordinary member of a normal (shipper) team account
-- ============================================================

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000101, 'CC-TEST planted by shipper member', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-14: a team member cannot INSERT a charge code'
);

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000007, 'CC-TEST hijacked by upsert', 'MGMT')
     on conflict (charge_code) do update set charge_name = excluded.charge_name $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-15: a team member cannot overwrite a charge code through INSERT ... ON CONFLICT DO UPDATE'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed by shipper member'
        where charge_code = 9000001 returning id)
     select id from u $$,
  'CC-16: a team member UPDATE of a charge code name changes zero rows'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_code = 9000999
        where charge_code = 9000002 returning id)
     select id from u $$,
  'CC-17: a team member cannot renumber a charge code'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000001),
  'CC-TEST shipper rename victim',
  'CC-18: the rename victim is unchanged'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000002),
  'CC-TEST shipper renumber victim',
  'CC-19: the renumber victim still carries its original number and name'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000007),
  'CC-TEST shipper upsert victim',
  'CC-20: the upsert victim is unchanged'
);

select is(
  (select count(*)::int from public.charge_codes where charge_code = 9000012),
  1,
  'CC-21: SELECT stays open to the team member'
);

-- DELETE is limited to the super admin by policy. The fixture above granted DELETE to
-- authenticated, so a refusal here is the policy at work: zero rows are deleted.
select is_empty(
  $$ with d as (
       delete from public.charge_codes where charge_code = 9000008 returning id)
     select id from d $$,
  'CC-22: a team member DELETE of a charge code removes zero rows (DELETE is granted, the policy refuses)'
);

select is(
  (select count(*)::int from public.charge_codes where charge_code = 9000008),
  1,
  'CC-23: the delete victim still exists after the team member DELETE attempt'
);

-- ============================================================
-- PART 4: a user in an LSP account
-- ============================================================

select makerkit.authenticate_as('cc_lsp_member');

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000102, 'CC-TEST planted by lsp member', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-24: an LSP account user cannot INSERT a charge code'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed by lsp member', segment = 'DEST'
        where charge_code = 9000003 returning id)
     select id from u $$,
  'CC-25: an LSP account user UPDATE of a charge code changes zero rows'
);

select is(
  (select charge_name || '/' || segment from public.charge_codes where charge_code = 9000003),
  'CC-TEST lsp update victim/MGMT',
  'CC-26: the row the LSP user targeted is unchanged'
);

select is(
  (select count(*)::int from public.charge_codes where charge_code = 9000012),
  1,
  'CC-27: SELECT stays open to the LSP account user'
);

-- ============================================================
-- PART 5: the anonymous role, holding the grants a real Supabase project gives it
-- ============================================================

select tests.clear_authentication();

-- Honest note: the three anonymous checks below prove nothing about this fix on their own. The
-- original INSERT and UPDATE policies were TO authenticated, so anon matched no policy and was
-- refused by default deny before this migration too. They stay as a baseline. What makes anon
-- meaningful is PART 9, where a permissive policy that DOES match anon is present.
select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000103, 'CC-TEST planted by anon', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-28: the anonymous role cannot INSERT a charge code (the policy refuses it, not a missing grant)'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed by anon'
        where charge_code = 9000004 returning id)
     select id from u $$,
  'CC-29: the anonymous role UPDATE of a charge code changes zero rows'
);

set local role postgres;

select is(
  (select charge_name from public.charge_codes where charge_code = 9000004),
  'CC-TEST anon update victim',
  'CC-30: the row the anonymous role targeted is unchanged'
);

-- ============================================================
-- PART 6: a super admin (claim plus own session at aal2) keeps full write control
-- ============================================================

select makerkit.authenticate_as('cc_super');
select makerkit.set_session_aal('aal2');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'cc000000-0000-4000-8000-000000000001'))::text, true);

select is(
  (select public.is_super_admin()),
  true,
  'CC-31: the fixture super admin is recognised by is_super_admin()'
);

select lives_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000104, 'CC-TEST added by super admin', 'MGMT') $$,
  'CC-32: a super admin can INSERT a charge code'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000104),
  'CC-TEST added by super admin',
  'CC-33: the inserted charge code is there'
);

select isnt_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed by super admin'
        where charge_code = 9000005 returning id)
     select id from u $$,
  'CC-34: a super admin can UPDATE a charge code (a row is changed)'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000005),
  'CC-TEST renamed by super admin',
  'CC-35: the updated charge code carries the new name'
);

select lives_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000010, 'CC-TEST upserted by super admin', 'MGMT')
     on conflict (charge_code) do update set charge_name = excluded.charge_name $$,
  'CC-36: a super admin can INSERT ... ON CONFLICT DO UPDATE'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000010),
  'CC-TEST upserted by super admin',
  'CC-37: the upsert changed the existing row'
);

select is(
  (select count(*)::int from public.charge_codes where charge_code = 9000012),
  1,
  'CC-38: SELECT stays open to the super admin'
);

-- ============================================================
-- PART 7: the super-admin role claim without an aal2 session is not enough
-- ============================================================

-- Same user, same claim, but the caller's own session row is now aal1.
set local role postgres;
update auth.sessions set aal = 'aal1' where user_id = tests.get_supabase_uid('cc_super');

select makerkit.authenticate_as('cc_super');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'cc000000-0000-4000-8000-000000000001'))::text, true);

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000105, 'CC-TEST planted at aal1', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-39: the super-admin claim with its own session at aal1 cannot INSERT a charge code'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed at aal1'
        where charge_code = 9000011 returning id)
     select id from u $$,
  'CC-40: the super-admin claim with its own session at aal1 cannot UPDATE a charge code'
);

-- ============================================================
-- PART 7b: another session. is_super_admin() reads the session the token names, so a
-- different aal2 session of the same user, here the NEWEST one, does not help a request made
-- in the aal1 session.
-- ============================================================

set local role postgres;
update auth.sessions
   set created_at = now() - interval '1 hour'
 where id = 'cc000000-0000-4000-8000-000000000001';
insert into auth.sessions (id, user_id, aal, created_at)
values ('cc000000-0000-4000-8000-000000000002', tests.get_supabase_uid('cc_super'), 'aal2', now());

select makerkit.authenticate_as('cc_super');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'cc000000-0000-4000-8000-000000000001'))::text, true);

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000106, 'CC-TEST planted with older aal2 session', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy for table "charge_codes"',
  'CC-41: the super-admin claim in its aal1 session cannot INSERT a charge code while a newer session is at aal2'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST renamed with older aal2 session'
        where charge_code = 9000013 returning id)
     select id from u $$,
  'CC-42: the super-admin claim in its aal1 session cannot UPDATE a charge code while a newer session is at aal2'
);

-- ============================================================
-- PART 8: nothing an unprivileged actor tried has landed
-- ============================================================

set local role postgres;

select is(
  (select count(*)::int from public.charge_codes where charge_code in (9000101, 9000102, 9000103, 9000105, 9000106)),
  0,
  'CC-43: none of the rows the non-admin actors tried to INSERT exist'
);

select is(
  (select count(*)::int from public.charge_codes
    where charge_name in ('CC-TEST hijacked by upsert', 'CC-TEST renamed by shipper member',
                          'CC-TEST renamed by lsp member', 'CC-TEST renamed by anon',
                          'CC-TEST renamed at aal1', 'CC-TEST renamed with older aal2 session')
       or charge_code = 9000999),
  0,
  'CC-44: none of the rewrites the non-admin actors tried to UPDATE are visible'
);

-- ============================================================
-- PART 9: production may hold a hand-made PERMISSIVE write policy and write grants that this
-- repository cannot see. Simulate that and prove the RESTRICTIVE policies still hold.
-- ============================================================

-- As the table owner, create what a hand-applied production change could look like: a permissive
-- policy that lets every role do everything, and write grants for authenticated and anon.
-- TRUNCATE is left out: RLS does not govern it.
set local role postgres;

create policy "cc_hidden_permissive_all" on public.charge_codes
  as permissive for all to public
  using (true) with check (true);

grant insert, update, delete on public.charge_codes to authenticated, anon;

-- One victim per attack, as above.
insert into public.charge_codes (charge_code, charge_name, segment, category) values
  (9000021, 'CC-TEST hidden shipper update victim', 'MGMT', 'Other'),
  (9000022, 'CC-TEST hidden shipper delete victim', 'MGMT', 'Other'),
  (9000023, 'CC-TEST hidden lsp update victim',     'MGMT', 'Other'),
  (9000024, 'CC-TEST hidden lsp delete victim',     'MGMT', 'Other'),
  (9000025, 'CC-TEST hidden anon update victim',    'MGMT', 'Other'),
  (9000026, 'CC-TEST hidden anon delete victim',    'MGMT', 'Other'),
  (9000027, 'CC-TEST hidden admin update victim',   'MGMT', 'Other');

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'charge_codes'
      and policyname = 'cc_hidden_permissive_all'
      and permissive = 'PERMISSIVE' and cmd = 'ALL' and roles = '{public}'
      and qual = 'true' and with_check = 'true'),
  1,
  'CC-45: the simulated hand-made permissive FOR ALL TO public USING (true) policy is in place'
);

select ok(
  has_table_privilege('authenticated', 'public.charge_codes', 'INSERT')
    and has_table_privilege('authenticated', 'public.charge_codes', 'UPDATE')
    and has_table_privilege('authenticated', 'public.charge_codes', 'DELETE')
    and has_table_privilege('anon', 'public.charge_codes', 'INSERT')
    and has_table_privilege('anon', 'public.charge_codes', 'UPDATE')
    and has_table_privilege('anon', 'public.charge_codes', 'DELETE'),
  'CC-46: the simulated production state grants authenticated and anon INSERT, UPDATE and DELETE'
);

-- ---- ordinary member of a normal (shipper) team account
select makerkit.authenticate_as('cc_shipper_member');

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000201, 'CC-TEST hidden-policy plant by shipper member', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy "charge_codes_insert_restrictive_super_admin" for table "charge_codes"',
  'CC-47: with a permissive allow-all policy present, a team member still cannot INSERT a charge code'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST hidden-policy rename by shipper member'
        where charge_code = 9000021 returning id)
     select id from u $$,
  'CC-48: with a permissive allow-all policy present, a team member UPDATE changes zero rows'
);

select is_empty(
  $$ with d as (
       delete from public.charge_codes where charge_code = 9000022 returning id)
     select id from d $$,
  'CC-49: with a permissive allow-all policy present, a team member DELETE removes zero rows'
);

-- ---- a user in an LSP account
select makerkit.authenticate_as('cc_lsp_member');

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000202, 'CC-TEST hidden-policy plant by lsp member', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy "charge_codes_insert_restrictive_super_admin" for table "charge_codes"',
  'CC-50: with a permissive allow-all policy present, an LSP account user still cannot INSERT a charge code'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST hidden-policy rename by lsp member'
        where charge_code = 9000023 returning id)
     select id from u $$,
  'CC-51: with a permissive allow-all policy present, an LSP account user UPDATE changes zero rows'
);

select is_empty(
  $$ with d as (
       delete from public.charge_codes where charge_code = 9000024 returning id)
     select id from d $$,
  'CC-52: with a permissive allow-all policy present, an LSP account user DELETE removes zero rows'
);

-- ---- the anonymous role. This is where anon becomes meaningful: the hand-made policy is TO
-- public, so it DOES match anon, and only the restrictive policies can be refusing it.
select tests.clear_authentication();

select throws_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000203, 'CC-TEST hidden-policy plant by anon', 'MGMT') $$,
  '42501',
  'new row violates row-level security policy "charge_codes_insert_restrictive_super_admin" for table "charge_codes"',
  'CC-53: with a permissive allow-all policy present, the anonymous role still cannot INSERT a charge code'
);

select is_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST hidden-policy rename by anon'
        where charge_code = 9000025 returning id)
     select id from u $$,
  'CC-54: with a permissive allow-all policy present, the anonymous role UPDATE changes zero rows'
);

select is_empty(
  $$ with d as (
       delete from public.charge_codes where charge_code = 9000026 returning id)
     select id from d $$,
  'CC-55: with a permissive allow-all policy present, the anonymous role DELETE removes zero rows'
);

-- ---- nothing the three actors tried has landed (read as the owner, which sees every row)
set local role postgres;

select is(
  (select count(*)::int from public.charge_codes
    where charge_code in (9000021, 9000022, 9000023, 9000024, 9000025, 9000026)
      and charge_name in ('CC-TEST hidden shipper update victim', 'CC-TEST hidden shipper delete victim',
                          'CC-TEST hidden lsp update victim',     'CC-TEST hidden lsp delete victim',
                          'CC-TEST hidden anon update victim',    'CC-TEST hidden anon delete victim')),
  6,
  'CC-56: all six hidden-policy victims still exist with their original names'
);

select is(
  (select count(*)::int from public.charge_codes where charge_code in (9000201, 9000202, 9000203)),
  0,
  'CC-57: none of the rows the non-admin actors tried to INSERT under the hand-made policy exist'
);

-- ---- the super admin still writes under the same conditions. Its sessions go back to aal2
-- first: PART 7 left the one this token names at aal1.
update auth.sessions set aal = 'aal2' where user_id = tests.get_supabase_uid('cc_super');

select makerkit.authenticate_as('cc_super');
select makerkit.set_session_aal('aal2');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', 'cc000000-0000-4000-8000-000000000001'))::text, true);

select is(
  (select public.is_super_admin()),
  true,
  'CC-58: the fixture super admin is recognised by is_super_admin() again'
);

select lives_ok(
  $$ insert into public.charge_codes (charge_code, charge_name, segment)
     values (9000204, 'CC-TEST hidden-policy add by super admin', 'MGMT') $$,
  'CC-59: with a permissive allow-all policy present, a super admin can still INSERT a charge code'
);

select isnt_empty(
  $$ with u as (
       update public.charge_codes set charge_name = 'CC-TEST hidden-policy rename by super admin'
        where charge_code = 9000027 returning id)
     select id from u $$,
  'CC-60: with a permissive allow-all policy present, a super admin can still UPDATE a charge code'
);

set local role postgres;

select is(
  (select charge_name from public.charge_codes where charge_code = 9000204),
  'CC-TEST hidden-policy add by super admin',
  'CC-61: the super-admin INSERT under the hand-made policy is there'
);

select is(
  (select charge_name from public.charge_codes where charge_code = 9000027),
  'CC-TEST hidden-policy rename by super admin',
  'CC-62: the super-admin UPDATE under the hand-made policy changed the row'
);

select * from finish();
ROLLBACK;
