BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(11);

-- ============================================================
-- TRZ-033 finding 1: public.vendor_invitations must not be
-- readable across tenants.
--
-- 20250108121001_vendor_management_system.sql line 187 created
-- vendor_invitations_token_view as
--
--   FOR SELECT USING (invitation_token IS NOT NULL)
--
-- with no TO clause, over a column declared NOT NULL at line 135
-- of the same file. The predicate was therefore unconditionally
-- true, and because permissive policies are OR'd it defeated both
-- narrower policies on the table. Every holder of the
-- authenticated role could read every row in every tenant,
-- including the live invitation_token that
-- acceptVendorInvitationAction treats as the capability.
--
-- 20261014094500_drop_vendor_invitations_token_view.sql drops it
-- and adds nothing, because the two rules the table actually needs
-- were already present: vendor_invitations_shipper_all for the
-- inviting shipper, and vendor_invitations_received_view for the
-- invited party.
--
-- 20260823200030_dom138_vendor_invitations_write_gate.sql later turned
-- vendor_invitations_shipper_all into the SELECT policy and added
-- _insert, _update and _delete, each requiring invites.manage, which
-- is why RLS-03 counts five.
--
-- This has to be a database test. No TypeScript test can prove an
-- RLS guarantee: the guarantee is enforced by the query planner
-- against the session role, not by any application code path, and
-- a mocked client will happily return whatever it is told to.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- Read the catalog, which is what the migrations actually built.
-- These assertions need no fixture, so they cannot pass for the
-- wrong reason if a fixture is wrong.
-- ============================================================

select ok(
  (select c.relrowsecurity
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'vendor_invitations'),
  'RLS-01: row level security is enabled on public.vendor_invitations'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_invitations'
      and policyname = 'vendor_invitations_token_view'),
  0,
  'RLS-02: the unconditional vendor_invitations_token_view policy is gone'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_invitations'),
  5,
  'RLS-03: exactly five policies remain on the table: the two reads, and the three permission-gated writes dom138 split out of vendor_invitations_shipper_all'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_invitations'
      and policyname = 'vendor_invitations_shipper_all'),
  1,
  'RLS-04: vendor_invitations_shipper_all survives, so the inviting shipper keeps its access'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_invitations'
      and policyname = 'vendor_invitations_received_view'),
  1,
  'RLS-05: vendor_invitations_received_view survives, so the invited party keeps its access'
);

-- The forward guard. Every remaining policy has to name the caller somewhere in each
-- clause it defines. It fails the day somebody adds another policy that does not, which is
-- the shape of the defect being fixed here.
--
-- qual and with_check are tested SEPARATELY and not through coalesce(qual, with_check):
-- coalesce only ever inspects with_check when qual is NULL, so a policy with a constrained
-- USING and an unconditionally true WITH CHECK would have passed.
--
-- Honest about its limits: this is a substring heuristic over the rendered predicate, not a
-- proof. A predicate of the form `invitation_token IS NOT NULL OR auth.uid() IS NOT NULL`
-- would satisfy it while being unconditionally true for any signed-in caller. It catches
-- the careless case, which is the one that actually happened here, and it is not a
-- substitute for reading a new policy.
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_invitations'
      and (
        (qual is not null
          and qual not like '%auth.uid()%'
          and qual not like '%has_role_on_account%'
          and qual not like '%get_current_user_email%')
        or
        (with_check is not null
          and with_check not like '%auth.uid()%'
          and with_check not like '%has_role_on_account%'
          and with_check not like '%get_current_user_email%')
      )),
  0,
  'RLS-06: every clause of every remaining policy constrains rows by the calling user'
);

-- Deliberately a schema-level assertion, not a table-grant one, and the reason is worth
-- stating because the obvious version of this assertion is harness-dependent.
--
-- The table-level revoke in 20221215192558_schema.sql lines 59 to 61 is point in time and
-- predates this table by two years, so it never covered vendor_invitations. A stock
-- Supabase project additionally carries bootstrap ALTER DEFAULT PRIVILEGES that grant
-- later-created tables to anon. That bootstrap is NOT in this repository, so nothing here
-- evidences it and this comment does not pretend otherwise: an earlier draft cited
-- 20260823151003_dom082_invite_member.sql line 40 for it, which was an over-read. That
-- passage is about public.invitations_id_seq and about authenticated and service_role; its
-- "grants them" is sequences, and its "bridges TABLE privileges only" describes
-- GRANT-BRIDGE.sql, not Supabase. It says nothing about anon.
--
-- So a count of anon table grants would pass vacuously in the clean room and fail against a
-- real Supabase stack, for a reason unrelated to this fix. What actually keeps anon out of
-- this table is that it holds no USAGE on the schema at all, which this repository does
-- establish (20221215192558_schema.sql lines 31 to 37, with usage granted only to
-- authenticated and service_role). That is asserted directly.
--
-- What this therefore no longer covers: a direct `grant select on public.vendor_invitations
-- to anon` combined with schema usage being restored. Accepted, because no portable
-- assertion covers both, and the schema-usage fact is the one that is true in every harness.
--
-- The OID form via pg_roles is deliberate. The NAME form of has_schema_privilege RAISES
-- `role "anon" does not exist` rather than returning false, which would abort the whole file
-- and take the remaining assertions with it. GRANT-BRIDGE.sql records the same hazard for
-- has_function_privilege. Absent anon reads as "not exposed", which is correct.
select ok(
  not coalesce(
    (select has_schema_privilege(r.oid, 'public', 'USAGE')
       from pg_roles r where r.rolname = 'anon'),
    false),
  'RLS-07: anon holds no USAGE on schema public, which is why anon was never part of this exposure'
);

-- ============================================================
-- PART 2: BEHAVIOURAL
-- Three parties, one invitation. Prove the exposure is closed for
-- the stranger and still open for the two legitimate parties, so
-- that the fix is not just a tightening that broke the feature.
--
-- ENVIRONMENT DEPENDENCY, unlike PART 1. These four assertions read the table AS
-- `authenticated`, and no migration in this repository grants `authenticated` any privilege
-- on public.vendor_invitations: there is no GRANT naming it, no `grant ... on all tables in
-- schema public`, and no ALTER DEFAULT PRIVILEGES for tables. The reads also traverse
-- public.accounts, whose own policy sub-selects customer_relationships and
-- vendor_relationships, which are equally ungranted. domestic/docs/SEC-finding-missing-grants.md
-- measured this and counted 68 such tables.
--
-- So on a bare migrations-only database the first behavioural read raises `permission denied
-- for table ...` INSIDE is_empty(), which aborts the transaction and the file, reporting 7 of
-- 11 rather than a clean failure. That is a missing-grant symptom, NOT a regression in the
-- policy set. Both real harnesses supply the grants: the clean room through
-- domestic/migrations/grants/GRANT-BRIDGE.sql, which grants select/insert/update/delete to
-- authenticated on every RLS-enabled public table lacking an authenticated SELECT, and a real
-- Supabase stack through its bootstrap default privileges. If PART 1 is green and PART 2
-- aborts, fix the grants, do not touch the policies.
--
-- NOTE ON ENROLMENT: this suite is picked up automatically by the clean-room gate.
-- domestic/scripts/cleanroom-verify.sh sets PLAT_DIR to this directory and globs *.test.sql,
-- and PLAT_KNOWN_RED does not list vendor-invitations-rls, so a failure here fails the whole
-- run. That register is not a mute list either: a suite in it that PASSES also fails the run.
-- ============================================================

select tests.create_supabase_user('shipper_owner', 'shipper_owner@test.com');
select tests.create_supabase_user('invited_vendor', 'invited_vendor@test.com');
select tests.create_supabase_user('foreigner', 'foreigner@test.com');

set local role service_role;

-- The shipper team account.
--
-- There IS an AFTER INSERT trigger on public.accounts_memberships,
-- create_vendor_relationship_on_membership, and it fires here. It no-ops, but not for the
-- reason an earlier draft of this comment gave: ordering is irrelevant. The trigger function
-- (20250801051251_fix_vendor_trigger_recreation.sql lines 22 to 26, the last of its
-- redefinitions) returns NEW at its first statement whenever NEW.account_role is not
-- 'vendor', and create_team_account seats the owner with get_upper_system_role(), which is
-- 'owner'.
--
-- TRAP FOR THE NEXT EDITOR: seat anybody on this shipper account with account_role 'vendor'
-- and the trigger will run in full and UPDATE this fixture's invitation row to
-- status = 'accepted', quietly changing what RLS-08 through RLS-11 are measuring.
select public.create_team_account('VendorInvRlsTest'::text, tests.get_supabase_uid('shipper_owner'));

select set_config(
  'test.shipper_account_id',
  makerkit.get_account_id_by_slug('vendorinvrlstest')::text,
  true
);

insert into public.vendor_invitations (
  id,
  shipper_account_id,
  vendor_email,
  vendor_name,
  invitation_token,
  invitation_message,
  created_by
) values (
  'e0000000-0000-0000-0000-000000000001'::uuid,
  current_setting('test.shipper_account_id')::uuid,
  'invited_vendor@test.com',
  'Invited Vendor Ltd',
  '11111111-2222-3333-4444-555555555555'::uuid,
  'Please join as our vendor',
  tests.get_supabase_uid('shipper_owner')
);

set local role postgres;

-- ------------------------------------------------------------
-- The stranger. Authenticated, holds no membership on the
-- shipper account, and is not the invited party.
-- ------------------------------------------------------------

select makerkit.authenticate_as('foreigner');

select is_empty(
  $$ select id from public.vendor_invitations $$,
  'RLS-08: an authenticated non-party reads no rows at all, which is the cross-tenant exposure closed'
);

-- The exploit shape stated literally. Under the dropped policy this
-- returned the row, and with it vendor_email, invitation_message,
-- shipper_account_id and the token itself.
select is_empty(
  $$ select id from public.vendor_invitations
      where invitation_token = '11111111-2222-3333-4444-555555555555'::uuid $$,
  'RLS-09: a non-party reads nothing even when it already supplies the exact invitation_token'
);

-- ------------------------------------------------------------
-- The inviting shipper. Must keep its access.
-- ------------------------------------------------------------

set local role postgres;
select makerkit.authenticate_as('shipper_owner');

select isnt_empty(
  $$ select id from public.vendor_invitations
      where id = 'e0000000-0000-0000-0000-000000000001'::uuid $$,
  'RLS-10: a member of the inviting shipper account still reads its own invitation (vendor_invitations_shipper_all)'
);

-- ------------------------------------------------------------
-- The invited party. Must keep its access, matched on
-- vendor_email, which is what makes the onboarding flow work
-- without the dropped policy.
-- ------------------------------------------------------------

set local role postgres;
select makerkit.authenticate_as('invited_vendor');

select isnt_empty(
  $$ select id from public.vendor_invitations
      where id = 'e0000000-0000-0000-0000-000000000001'::uuid $$,
  'RLS-11: the invited party still reads the invitation addressed to it (vendor_invitations_received_view)'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
