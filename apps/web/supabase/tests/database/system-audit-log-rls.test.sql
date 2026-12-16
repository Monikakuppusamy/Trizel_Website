BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(14);

-- ============================================================
-- public.system_audit_log must not be readable across tenants.
--
-- THE DEFECT. system_audit_log_select (20251122051943_fix_invoice_
-- deletion_constraints.sql) allowed a read to any user who held
-- invoices.admin on ANY account:
--
--   is_super_admin() OR EXISTS (
--     select 1 from accounts_memberships am
--       join role_permissions rp on am.account_role = rp.role
--      where am.user_id = auth.uid() and rp.permission = 'invoices.admin')
--
-- The EXISTS never relates the membership to the row, and every
-- team owner holds invoices.admin, so every team owner could read
-- every tenant's audit rows, including entity_snapshot, which
-- deleteInvoiceAction fills with the deleted invoice's file_path
-- and extracted_data.
--
-- THE TABLE HAS NO ACCOUNT COLUMN. deleteInvoiceAction (the only
-- writer) records the owning account in metadata.account_id and in
-- entity_snapshot.account_id. 20261021130100_system_audit_log_
-- select_scope_to_account.sql scopes the SELECT to super admin OR a
-- member holding invoices.admin on the account named by
-- metadata.account_id (falling back to entity_snapshot.account_id).
-- A row that names no account is readable by a super admin only.
--
-- The comparison is made as TEXT, never by casting the JSON value
-- to uuid: the INSERT policy only checks performed_by, so the
-- metadata is caller-controlled, and a cast of a malformed value
-- inside a SELECT policy would make every audit read fail.
--
-- ENVIRONMENT NOTE. The behavioural part needs the table grants the
-- clean room's GRANT-BRIDGE.sql or a real Supabase stack supply.
-- The super admin is simulated with the JWT claim plus an aal2 row
-- in auth.sessions named by the JWT's session_id claim, which is
-- what public.is_super_admin() reads (dom176).
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'system_audit_log'
      and policyname = 'system_audit_log_select' and cmd = 'SELECT'),
  1,
  'AL-01: exactly one SELECT policy system_audit_log_select exists'
);

select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename = 'system_audit_log'
      and cmd in ('SELECT', 'ALL')),
  1,
  'AL-02: no other policy grants SELECT on the table, so nothing can OR the scoping away'
);

-- ============================================================
-- PART 2: BEHAVIOURAL
-- Tenants A and B (owner + plain member each), a super admin, and
-- four audit rows: one per tenant, one that names no account, and
-- one whose metadata is not a uuid at all.
-- ============================================================

select tests.create_supabase_user('sal_a_owner',  'sal_a_owner@test.com');
select tests.create_supabase_user('sal_a_member', 'sal_a_member@test.com');
select tests.create_supabase_user('sal_b_owner',  'sal_b_owner@test.com');
select tests.create_supabase_user('sal_super',    'sal_super@test.com');

set local role service_role;
select public.create_team_account('SalTenantA'::text, tests.get_supabase_uid('sal_a_owner'));
select public.create_team_account('SalTenantB'::text, tests.get_supabase_uid('sal_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('saltenanta')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('saltenantb')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('sal_a_member'), 'member');

-- is_super_admin() wants the JWT role claim AND the aal2 session row the JWT's session_id names.
insert into auth.sessions (id, user_id, aal)
values ('5a100000-0000-4000-8000-000000000001', tests.get_supabase_uid('sal_super'), 'aal2');

-- The audit rows, written as the owner. Shape follows deleteInvoiceAction exactly.
insert into public.system_audit_log (id, action, entity_type, entity_id, entity_snapshot, performed_by, metadata) values
  ('a1000000-0000-0000-0000-00000000000a', 'invoice_deleted', 'invoice', gen_random_uuid(),
   jsonb_build_object('account_id', current_setting('test.a'),
                      'file_path', current_setting('test.a') || '/2026-10-01/secret-a.pdf',
                      'extracted_data', jsonb_build_object('marker', 'tenant-a-secret')),
   tests.get_supabase_uid('sal_a_owner'),
   jsonb_build_object('account_id', current_setting('test.a'))),
  ('a1000000-0000-0000-0000-00000000000b', 'invoice_deleted', 'invoice', gen_random_uuid(),
   jsonb_build_object('account_id', current_setting('test.b'),
                      'file_path', current_setting('test.b') || '/2026-10-01/secret-b.pdf'),
   tests.get_supabase_uid('sal_b_owner'),
   jsonb_build_object('account_id', current_setting('test.b'))),
  ('a1000000-0000-0000-0000-0000000000c0', 'invoice_deleted', 'invoice', gen_random_uuid(),
   null, null, null),
  ('a1000000-0000-0000-0000-0000000000d0', 'invoice_deleted', 'invoice', gen_random_uuid(),
   null, tests.get_supabase_uid('sal_b_owner'),
   jsonb_build_object('account_id', 'not-a-uuid'));

-- ------------------------------------------------------------
-- Tenant B's owner: the exploit. Holds invoices.admin on B.
-- ------------------------------------------------------------

select makerkit.authenticate_as('sal_b_owner');

select is(
  (select count(*)::int from public.system_audit_log
    where id = 'a1000000-0000-0000-0000-00000000000a'),
  0,
  'AL-03: tenant B''s owner cannot read tenant A''s audit row'
);

select is(
  (select count(*)::int from public.system_audit_log
    where entity_snapshot ->> 'file_path' like current_setting('test.a') || '/%'),
  0,
  'AL-04: and no row carrying tenant A''s file_path is visible to B by any filter'
);

select is(
  (select count(*)::int from public.system_audit_log
    where id = 'a1000000-0000-0000-0000-00000000000b'),
  1,
  'AL-05: tenant B''s owner still reads tenant B''s own audit row'
);

select is(
  (select count(*)::int from public.system_audit_log),
  1,
  'AL-06: and that is all B sees: not the A row, not the account-less row, not the malformed one'
);

-- ------------------------------------------------------------
-- Tenant A.
-- ------------------------------------------------------------

select makerkit.authenticate_as('sal_a_owner');

select is(
  (select count(*)::int from public.system_audit_log
    where id = 'a1000000-0000-0000-0000-00000000000a'),
  1,
  'AL-07: tenant A''s own invoices.admin holder still reads tenant A''s audit row'
);

select is(
  (select count(*)::int from public.system_audit_log
    where id = 'a1000000-0000-0000-0000-00000000000b'),
  0,
  'AL-08: and cannot read tenant B''s'
);

select lives_ok(
  $$ select count(*) from public.system_audit_log $$,
  'AL-09: a malformed metadata.account_id in the table does not make the read raise'
);

select is(
  (select count(*)::int from public.system_audit_log),
  1,
  'AL-10: A sees exactly its one row (the account-less and malformed rows stay hidden)'
);

-- deleteInvoiceAction writes its row through the user's own client, which needs INSERT on the
-- table for `authenticated`. No platform migration grants that (20251122051943 grants SELECT
-- only; a stock Supabase project supplies it through default privileges), so the clean room
-- cannot exercise the INSERT policy and this suite does not pretend to. The write is made here
-- as the owner, in the exact shape the action produces, and what is asserted is that the
-- account's admin reads back a row written after the policy change.
reset role;
insert into public.system_audit_log
  (action, entity_type, entity_id, entity_snapshot, performed_by, metadata)
values ('invoice_deleted', 'invoice', gen_random_uuid(),
        jsonb_build_object('account_id', current_setting('test.a')),
        tests.get_supabase_uid('sal_a_owner'),
        jsonb_build_object('account_id', current_setting('test.a')));
select makerkit.authenticate_as('sal_a_owner');

select is(
  (select count(*)::int from public.system_audit_log),
  2,
  'AL-11: a further row written in deleteInvoiceAction''s shape is read back by the account''s admin'
);

-- ------------------------------------------------------------
-- A plain member of A holds no invoices.admin anywhere.
-- ------------------------------------------------------------

select makerkit.authenticate_as('sal_a_member');

select is(
  (select count(*)::int from public.system_audit_log),
  0,
  'AL-12: a plain member of tenant A (no invoices.admin) reads no audit rows'
);

-- ------------------------------------------------------------
-- Super admin still reads everything, including rows that name no account.
-- ------------------------------------------------------------

select makerkit.authenticate_as('sal_super');
select makerkit.set_super_admin();
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('session_id', '5a100000-0000-4000-8000-000000000001'))::text, true);

select is(
  public.is_super_admin(),
  true,
  'AL-13: premise: the fixture session is recognised as a super admin'
);

select is(
  (select count(*)::int from public.system_audit_log
    where id in ('a1000000-0000-0000-0000-00000000000a',
                 'a1000000-0000-0000-0000-00000000000b',
                 'a1000000-0000-0000-0000-0000000000c0',
                 'a1000000-0000-0000-0000-0000000000d0')),
  4,
  'AL-14: a super admin still reads all four seeded rows, account-less and malformed included'
);

-- ============================================================
-- DONE
-- ============================================================

select * from finish();

ROLLBACK;
