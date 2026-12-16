BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(113);

-- ============================================================
-- public.rate_card_approvals: no signed-in INSERT, UPDATE or DELETE, and no signed-in read of
-- approval_token.
--
-- BEFORE. The table carried these permissive policies for signed-in users:
--   rate_card_approvals_insert         FOR INSERT TO authenticated WITH CHECK (true)
--   rate_card_approvals_update         FOR UPDATE TO authenticated
--                                      USING (approver_user_id = auth.uid() OR has_permission(rate_cards.manage))
--   rate_card_approvals_shipper_all    FOR ALL USING and WITH CHECK account_id IN (the caller's memberships)
-- so any signed-in user could insert an approval row for any rate card, any member of the rate
-- card's account could insert and change that account's rows, and the named approver could
-- change their own row, including status, token, expiry, sequence, approver_user_id and
-- approver_email: the columns public.process_rate_card_approval decides on.
--
-- 20261127140000_restrict_rate_card_approvals_writes.sql adds three RESTRICTIVE policies, TO
-- PUBLIC (every role, anon included), AND-ed with the permissive ones:
--   rate_card_approvals_gate_insert    FOR INSERT WITH CHECK (false)
--   rate_card_approvals_gate_update    FOR UPDATE USING (false) WITH CHECK (false)
--   rate_card_approvals_gate_delete    FOR DELETE USING (false)
-- and withholds the token column from signed-in reads: table-level SELECT is revoked from
-- PUBLIC, anon and authenticated and SELECT is granted on every column except approval_token.
-- The view pending_rate_card_approvals is re-created without the token. Rows are visible as
-- before; only that column is not. Nothing signed-in writes this table through the table: the rows
-- are written by submit_rate_card_for_approval and update_rate_card_approvers (SECURITY DEFINER,
-- called as the signed-in user), process_rate_card_approval (SECURITY DEFINER, called with the
-- service role) and the expiry cron (service role).
--
-- THE SEATS, on three tenants:
--   A  the customer account that owns the rate cards: ra_a_owner (owner), ra_a_member (member)
--   V  the vendor account the cards are submitted by: ra_v_owner (owner), linked to A by a
--      vendor relationship
--   B  an unrelated tenant: ra_b_owner (owner)
--   ra_appr  a signed-in user who is the named approver on A's rows and is a member of no team
--
-- HOW TO READ THE RESULT. Every "cannot insert", "updates 0 rows" and "row is unchanged"
-- assertion for a seat that could write before fails on the old policies. Assertions marked
-- CONTROL pass before and after: they show the legitimate flows (the definer functions, the
-- service role, every read) and the seats that were already refused. The service role bypasses
-- row level security. The whole file rolls back.
--
-- GRANTS ON THIS HARNESS. The migration leaves authenticated column-level SELECT only, and the clean
-- room's GRANT-BRIDGE.sql deliberately skips a table granted column by column, so on a clean build
-- authenticated would hold no INSERT, UPDATE or DELETE here, and the write refusals below would show up
-- as permission errors instead of being refused by the policies. A Supabase project carries those
-- privileges through default privileges, so the file adds them (inside the transaction, rolled back)
-- to test the policies the way production meets them. The SELECT side is never granted here.
-- ============================================================

grant insert, update, delete on table public.rate_card_approvals to authenticated;
-- Supabase default privileges also give anon ALL on a new public table; the policies are what refuses it.
-- anon is given only what it needs to reach the policies here: write privileges and SELECT on the id column.
grant insert, update, delete on table public.rate_card_approvals to anon;
grant usage on schema public to anon;
grant select (id) on table public.rate_card_approvals to anon;
-- shipper_all (no TO clause) also applies to anon and reads accounts_memberships in its expression.
grant select (user_id, account_id) on table public.accounts_memberships to anon;

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select ok(
  (select relrowsecurity from pg_class where oid = 'public.rate_card_approvals'::regclass),
  'RA-S1: row level security is enabled on rate_card_approvals'
);

select ok(
  (select count(*) = 3
      and count(distinct cmd) = 3
      and bool_and(roles = '{public}')
      and bool_and(case cmd
            when 'INSERT' then with_check = 'false'
            when 'UPDATE' then qual = 'false' and with_check = 'false'
            when 'DELETE' then qual = 'false'
            else false end)
     from pg_policies
    where schemaname = 'public' and tablename = 'rate_card_approvals' and permissive = 'RESTRICTIVE'),
  'RA-S2: exactly three RESTRICTIVE policies, TO PUBLIC: INSERT is WITH CHECK false, UPDATE is USING false WITH CHECK false, DELETE is USING false'
);

select is(
  (select array_agg(policyname::text order by policyname::text) from pg_policies
    where schemaname = 'public' and tablename = 'rate_card_approvals' and permissive = 'PERMISSIVE'),
  array['rate_card_approvals_approver_view', 'rate_card_approvals_insert', 'rate_card_approvals_select',
        'rate_card_approvals_shipper_all', 'rate_card_approvals_update', 'rate_card_approvals_vendor_view'],
  'RA-S3: the six original permissive policies are all still there (nothing was widened, replaced or dropped)'
);

select ok(
  not exists (select 1 from pg_policies
               where schemaname = 'public' and tablename = 'rate_card_approvals'
                 and permissive = 'RESTRICTIVE' and cmd not in ('INSERT', 'UPDATE', 'DELETE')),
  'RA-S4: no restrictive policy touches SELECT or ALL: which rows are visible is as before'
);

select ok(
  (select count(*) = 3 and bool_and(prosecdef)
          and bool_and(proowner = (select c.relowner from pg_class c where c.oid = 'public.rate_card_approvals'::regclass))
     from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('submit_rate_card_for_approval', 'update_rate_card_approvers', 'process_rate_card_approval')),
  'RA-S5: the three functions that write approval rows are SECURITY DEFINER and owned by the role that owns the table, so the table policies do not apply inside them'
);

select ok(
  not (select relforcerowsecurity from pg_class where oid = 'public.rate_card_approvals'::regclass),
  'RA-S6: the table is not FORCE ROW LEVEL SECURITY, so the owner (the definer functions, foreign key actions) bypasses the policies'
);

-- CONTROL, NOT A TEST OF THE MIGRATION on this harness: nothing here ever granted TRUNCATE to anon or
-- authenticated (the grant bridge gives CRUD only), so this passes with or without the migration's
-- REVOKE. On a database that carries a Supabase project's default privileges it fails before the
-- migration and passes after.
select ok(
  not has_table_privilege('anon', 'public.rate_card_approvals', 'TRUNCATE')
    and not has_table_privilege('authenticated', 'public.rate_card_approvals', 'TRUNCATE'),
  'RA-S7: CONTROL that cannot fail on this harness: neither anon nor authenticated holds TRUNCATE on rate_card_approvals'
);

select ok(
  not has_table_privilege('authenticated', 'public.rate_card_approvals', 'SELECT')
    and not has_table_privilege('anon', 'public.rate_card_approvals', 'SELECT')
    and not has_column_privilege('authenticated', 'public.rate_card_approvals', 'approval_token', 'SELECT')
    and not has_column_privilege('anon', 'public.rate_card_approvals', 'approval_token', 'SELECT'),
  'RA-S8: neither authenticated nor anon can SELECT approval_token, at table level or column level'
);

select ok(
  (select count(*) > 0 and bool_and(has_column_privilege('authenticated', 'public.rate_card_approvals', a.attname, 'SELECT'))
     from pg_attribute a
    where a.attrelid = 'public.rate_card_approvals'::regclass and a.attnum > 0 and not a.attisdropped
      and a.attname <> 'approval_token'),
  'RA-S9: authenticated can SELECT every other column (and a column added later without a grant makes this fail, on purpose)'
);

select ok(
  has_table_privilege('service_role', 'public.rate_card_approvals', 'SELECT')
    and has_column_privilege('service_role', 'public.rate_card_approvals', 'approval_token', 'SELECT'),
  'RA-S10: CONTROL: the service role still reads the whole table, token included'
);

select ok(
  not exists (select 1 from pg_attribute where attrelid = 'public.pending_rate_card_approvals'::regclass
                 and attnum > 0 and not attisdropped and attname = 'approval_token')
    and (select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.pending_rate_card_approvals'::regclass)
    and has_table_privilege('authenticated', 'public.pending_rate_card_approvals', 'SELECT')
    and not has_table_privilege('anon', 'public.pending_rate_card_approvals', 'SELECT'),
  'RA-S11: pending_rate_card_approvals has no approval_token column, is still security_invoker, is readable by authenticated and not by anon'
);

select ok(
  (select count(*) = 0 from pg_attribute where attrelid = 'public.customer_rate_cards_with_vendor'::regclass
      and attnum > 0 and not attisdropped and attname = 'approval_token'),
  'RA-S12: CONTROL: customer_rate_cards_with_vendor never carried the token and still does not'
);

-- Table-level SELECT, read from the ACL itself: no grant of SELECT on the table to authenticated, anon or
-- PUBLIC. It covers a direct table grant to any of those three (a GRANT ALL, a GRANT SELECT ON TABLE, a
-- default-privilege grant that reached the table). It does not follow role membership: a role the
-- signed-in role inherits is caught by RA-S8, which asks has_column_privilege.
select ok(
  not exists (
    select 1
      from pg_class c,
           lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
     where c.oid = 'public.rate_card_approvals'::regclass
       and a.privilege_type = 'SELECT'
       and (a.grantee = 0 or a.grantee in ('authenticated'::regrole::oid, 'anon'::regrole::oid))),
  'RA-S13: the table ACL holds no table-level SELECT for authenticated, anon or PUBLIC (a column-by-column grant is the only read a signed-in role has)'
);

-- ============================================================
-- PART 2: FIXTURE
-- ============================================================

-- Runs the statement as the current (signed-in) role and returns the rows it would change, or
-- -1 when row level security or a missing privilege refuses it (SQLSTATE 42501), or -2 on any other
-- error (a constraint, which is never the answer an assertion expects). The statement is
-- rolled back in a sub-transaction, so a probe never changes what a later assertion sees.
create or replace function tests.ra_try(p_sql text) returns int
language plpgsql as $$
declare n int := 0;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception 'probe rolled back' using errcode = 'P0777';
  exception when sqlstate 'P0777' then
    null;
  end;
  return n;
exception when insufficient_privilege then
  return -1;
when others then
  return -2;
end $$;
grant execute on function tests.ra_try(text) to anon, authenticated, service_role;

-- Runs the statement as the current role, rolls it back, and returns the SQLSTATE it raised, or
-- 'none' when it ran without error. (throws_ok would leave a statement that succeeds in place.)
create or replace function tests.ra_sqlstate(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'probe rolled back' using errcode = 'P0777';
exception
  when sqlstate 'P0777' then return 'none';
  when others then return sqlstate;
end $$;
grant execute on function tests.ra_sqlstate(text) to anon, authenticated, service_role;

-- Runs the statement for real as the current role and swallows any error, so that on the old policies
-- (where the statement succeeds, or fails on a constraint) the file still reaches its assertions.
create or replace function tests.ra_exec(p_sql text) returns void
language plpgsql as $$
begin
  execute p_sql;
exception when others then
  null;
end $$;
grant execute on function tests.ra_exec(text) to authenticated, service_role;

select tests.create_supabase_user('ra_a_owner',  'ra_a_owner@test.com');
select tests.create_supabase_user('ra_a_member', 'ra_a_member@test.com');
select tests.create_supabase_user('ra_v_owner',  'ra_v_owner@test.com');
select tests.create_supabase_user('ra_b_owner',  'ra_b_owner@test.com');
select tests.create_supabase_user('ra_appr',     'ra_appr@test.com');
select tests.create_supabase_user('ra_gone',     'ra_gone@test.com');

set local role service_role;
select public.create_team_account('Ra Tenant A'::text, tests.get_supabase_uid('ra_a_owner'));
select public.create_team_account('Ra Tenant V'::text, tests.get_supabase_uid('ra_v_owner'));
select public.create_team_account('Ra Tenant B'::text, tests.get_supabase_uid('ra_b_owner'));
reset role;

select set_config('test.a', makerkit.get_account_id_by_slug('ra-tenant-a')::text, true);
select set_config('test.v', makerkit.get_account_id_by_slug('ra-tenant-v')::text, true);
select set_config('test.b', makerkit.get_account_id_by_slug('ra-tenant-b')::text, true);

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (current_setting('test.a')::uuid, tests.get_supabase_uid('ra_a_member'), 'member');

-- The vendor relationship that lets V's members read A's approval rows for cards V submitted.
insert into public.vendor_relationships (id, shipper_account_id, vendor_account_id, vendor_name) values
  ('d1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, current_setting('test.v')::uuid, 'Ra Vendor V');

-- Rate cards. rc1 carries the main fixture and the read assertions, rc2 the direct-write
-- attempts, rc3 a rejection through the function, rcS the submit function, rcU the approver-update function,
-- rcX the foreign key cascade, rc5 the sequence check after a refused delete, rc4 the expiry sweep and the approver-login deletion (no earlier
-- assertion touches it), rcB tenant B's own card. rc3 carries the rejection through the function.
insert into public.rate_cards (id, account_id, rate_card_id, rate_card_name, vendor_relationship_id, vendor_account_id, approval_status) values
  ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'RA-RC1', 'Ra card 1', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid, 'RA-RC2', 'Ra card 2', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid, 'RA-RC3', 'Ra card 3', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-0000000000a5', current_setting('test.a')::uuid, 'RA-RCS', 'Ra card S', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'draft'),
  ('c1000000-0000-0000-0000-0000000000a6', current_setting('test.a')::uuid, 'RA-RCU', 'Ra card U', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-0000000000a7', current_setting('test.a')::uuid, 'RA-RCX', 'Ra card X', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'draft'),
  ('c1000000-0000-0000-0000-000000000005', current_setting('test.a')::uuid, 'RA-RC5', 'Ra card 5', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid, 'RA-RC4', 'Ra card 4', 'd1000000-0000-0000-0000-000000000001', current_setting('test.v')::uuid, 'submitted'),
  ('c1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'RA-RCB', 'Ra card B', null, null, 'submitted');

-- Approval rows, written as the owner (the way the definer functions write them).
insert into public.rate_card_approvals
  (id, rate_card_id, account_id, approver_user_id, approver_email, approver_name, approval_sequence, is_final_approver,
   approval_status, approval_token, token_expires_at) values
  ('a1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid,
   tests.get_supabase_uid('ra_appr'), 'ra_appr@test.com', 'Ra Approver', 1, false,
   'pending', '11111111-1111-1111-1111-111111111111', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid,
   null, 'ra_second@example.test', 'Ra Second', 2, true,
   'pending', '22222222-2222-2222-2222-222222222222', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000002', current_setting('test.a')::uuid,
   tests.get_supabase_uid('ra_appr'), 'ra_appr@test.com', 'Ra Approver', 1, true,
   'pending', '33333333-3333-3333-3333-333333333333', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000003', current_setting('test.a')::uuid,
   null, 'ra_third@example.test', 'Ra Third', 1, true,
   'pending', '44444444-4444-4444-4444-444444444444', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid,
   tests.get_supabase_uid('ra_gone'), 'ra_gone@test.com', 'Ra Gone', 1, true,
   'pending', '55555555-5555-5555-5555-555555555555', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000051', 'c1000000-0000-0000-0000-000000000005', current_setting('test.a')::uuid,
   null, 'ra_seq1@example.test', 'Ra Seq One', 1, false,
   'pending', 'cccccccc-cccc-cccc-cccc-cccccccccc01', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-000000000052', 'c1000000-0000-0000-0000-000000000005', current_setting('test.a')::uuid,
   null, 'ra_seq2@example.test', 'Ra Seq Two', 2, true,
   'pending', 'cccccccc-cccc-cccc-cccc-cccccccccc02', now() + interval '7 days'),
  ('a1000000-0000-0000-0000-0000000000a7', 'c1000000-0000-0000-0000-0000000000a7', current_setting('test.a')::uuid,
   null, 'ra_x@example.test', 'Ra X', 1, true,
   'pending', '77777777-7777-7777-7777-777777777777', now() + interval '7 days'),
  ('b1000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid,
   null, 'ra_b_approver@example.test', 'Ra B Approver', 1, true,
   'pending', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', now() + interval '7 days');

-- ============================================================
-- PART 3: SIGNED-IN UPDATES ARE REFUSED
-- The named approver on rc1 seq 1 (row ...0001): the old rate_card_approvals_update let them
-- change their own row.
-- ============================================================

select makerkit.authenticate_as('ra_appr');

select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-01: the named approver cannot change their own row''s status'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_token = gen_random_uuid() where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-02: the named approver cannot change their own row''s token'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set token_expires_at = now() + interval '10 years' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-03: the named approver cannot change their own row''s token expiry'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_sequence = 0 where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-04: the named approver cannot change their own row''s sequence'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approver_user_id = null where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-05: the named approver cannot change who the approver user is'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approver_email = 'someone-else@example.test' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-06: the named approver cannot change the approver email'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set is_final_approver = true where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-07: the named approver cannot mark their own row final'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set comments = 'x' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-08: the named approver cannot change any other column of their row either (comments)'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000002'$q$),
  0, 'RA-09: CONTROL: the named approver on seq 1 could not change the seq 2 row of the same card before either (not their row, not their account)'
);

-- Members of the rate card's account, through rate_card_approvals_shipper_all.
select makerkit.authenticate_as('ra_a_member');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-10: a plain member of the rate card''s account cannot change an approval row''s status'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set token_expires_at = now() + interval '10 years' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-11: a plain member of the rate card''s account cannot change token expiry on the card''s rows'
);

select makerkit.authenticate_as('ra_a_owner');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000002'$q$),
  0, 'RA-12: the owner of the rate card''s account cannot change an approval row''s status'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_sequence = approval_sequence + 10, approver_email = 'x' || approval_sequence || '@example.test' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-13: the owner of the rate card''s account cannot change sequence or approver on the card''s rows'
);

-- The vendor that submitted the card: reads through rate_card_approvals_vendor_view, never wrote.
select makerkit.authenticate_as('ra_v_owner');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-14: CONTROL: the vendor account''s owner could not change the rows of a card it submitted before either'
);

-- Another tenant.
select makerkit.authenticate_as('ra_b_owner');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-15: CONTROL: another tenant''s owner cannot change tenant A''s approval rows (before or after)'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'b1000000-0000-0000-0000-00000000000b'$q$),
  0, 'RA-16: another tenant''s owner cannot change even their own tenant''s approval row from a user session'
);

-- ============================================================
-- PART 4: SIGNED-IN INSERTS ARE REFUSED (-1: the policy refuses the row)
-- The row each seat tries to write is a pre-approved final approval, the shape that would stand
-- in for a real decision.
-- ============================================================

select makerkit.authenticate_as('ra_appr');
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_appr@test.com', 9, 'approved', true)$q$),
  -1, 'RA-17: the named approver (a member of no team) cannot insert an approval row for the card'
);

select makerkit.authenticate_as('ra_a_member');
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_member@test.com', 9, 'approved', true)$q$),
  -1, 'RA-18: a plain member of the rate card''s account cannot insert an approval row'
);

select makerkit.authenticate_as('ra_a_owner');
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_owner@test.com', 9, 'approved', true)$q$),
  -1, 'RA-19: the owner of the rate card''s account cannot insert an approval row'
);

select makerkit.authenticate_as('ra_v_owner');
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_vendor@test.com', 9, 'approved', true)$q$),
  -1, 'RA-20: the vendor account''s owner cannot insert an approval row for the card it submitted'
);

select makerkit.authenticate_as('ra_b_owner');
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_b@test.com', 9, 'approved', true)$q$),
  -1, 'RA-21: another tenant''s owner cannot insert an approval row for tenant A''s rate card, A''s account named'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.b')::uuid, 'ra_b@test.com', 9, 'approved', true)$q$),
  -1, 'RA-22: nor with their own account named on tenant A''s rate card (the insert policy checked nothing)'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence, approval_status, is_final_approver)
                  values ('c1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'ra_b2@test.com', 9, 'approved', true)$q$),
  -1, 'RA-23: nor for their own tenant''s rate card from a user session'
);

select is(
  tests.ra_sqlstate($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
     values ('c1000000-0000-0000-0000-00000000000b', current_setting('test.b')::uuid, 'ra_b3@test.com', 8)$q$),
  '42501',
  'RA-24: the refusal is a row level security error (42501), not a constraint failure'
);

-- ============================================================
-- PART 5: READS ARE UNCHANGED (CONTROL: these pass before and after)
-- Counted over this file's own rate cards only, so a seeded database does not move them. They run
-- BEFORE the one block that writes for real (PART 6), so each is measured on the fixture as built.
-- ============================================================

select makerkit.authenticate_as('ra_appr');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id in
     ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b')),
  2, 'RA-25: CONTROL: the named approver (no team) still reads exactly their own two rows (rc1 seq 1 and rc2)'
);

select makerkit.authenticate_as('ra_a_member');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id in
     ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b')),
  4, 'RA-26: CONTROL: a member of the rate card''s account still reads the account''s four approval rows and not tenant B''s'
);

select makerkit.authenticate_as('ra_a_owner');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id in
     ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b')),
  4, 'RA-27: CONTROL: the owner of the rate card''s account still reads the account''s four approval rows'
);
select is(
  (select count(*)::int from public.rate_card_approvals where id = 'b1000000-0000-0000-0000-00000000000b'),
  0, 'RA-28: CONTROL: tenant A''s owner does not read tenant B''s approval row'
);

select makerkit.authenticate_as('ra_v_owner');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id in
     ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b')),
  4, 'RA-29: CONTROL: the vendor account''s owner still reads the four rows of the three cards it submitted (through the vendor relationship) and not tenant B''s'
);

select makerkit.authenticate_as('ra_b_owner');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id in
     ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b')),
  1, 'RA-30: CONTROL: another tenant''s owner reads only their own approval row'
);
select is(
  (select count(*)::int from public.rate_card_approvals where id in
     ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000004')),
  0, 'RA-31: CONTROL: and none of tenant A''s rows, by id'
);

-- The views the application reads through (security_invoker) follow the same policies.
select makerkit.authenticate_as('ra_a_owner');
select ok(
  (select count(*) >= 0 from public.pending_rate_card_approvals),
  'RA-32: CONTROL: the pending_rate_card_approvals view still answers for a signed-in user'
);

-- ------------------------------------------------------------
-- THE TOKEN COLUMN. Each seat that could read approval_token before (a plain member, the owner of the
-- rate card's account, the vendor account that submitted the card, the named approver) cannot, and can
-- still select every other column. An approval row is shown to a seat by the policies as before.
-- ------------------------------------------------------------

select makerkit.authenticate_as('ra_a_member');
select is(
  array[tests.ra_sqlstate($q$select approval_token from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select * from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals where approval_token = '11111111-1111-1111-1111-111111111111'$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals order by approval_token$q$)],
  array['42501', '42501', '42501', '42501'],
  'RA-33: a plain member of the rate cards account cannot read the token: not by name, not by *, not as a filter, not as a sort key'
);
select is(
  tests.ra_sqlstate($q$select id, rate_card_id, account_id, approval_type, approval_status, approver_user_id, approver_email, approver_name, approval_role, approval_context, comments, approved_at, rejected_at, rejection_reason, token_expires_at, approval_sequence, is_final_approver, created_at, created_by, updated_at, updated_by, email_sent from public.rate_card_approvals$q$),
  'none',
  'RA-34: CONTROL: a plain member of the rate cards account can still select every other column'
);
select makerkit.authenticate_as('ra_a_owner');
select is(
  array[tests.ra_sqlstate($q$select approval_token from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select * from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals where approval_token = '11111111-1111-1111-1111-111111111111'$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals order by approval_token$q$)],
  array['42501', '42501', '42501', '42501'],
  'RA-35: the owner of the rate cards account cannot read the token: not by name, not by *, not as a filter, not as a sort key'
);
select is(
  tests.ra_sqlstate($q$select id, rate_card_id, account_id, approval_type, approval_status, approver_user_id, approver_email, approver_name, approval_role, approval_context, comments, approved_at, rejected_at, rejection_reason, token_expires_at, approval_sequence, is_final_approver, created_at, created_by, updated_at, updated_by, email_sent from public.rate_card_approvals$q$),
  'none',
  'RA-36: CONTROL: the owner of the rate cards account can still select every other column'
);
select makerkit.authenticate_as('ra_v_owner');
select is(
  array[tests.ra_sqlstate($q$select approval_token from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select * from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals where approval_token = '11111111-1111-1111-1111-111111111111'$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals order by approval_token$q$)],
  array['42501', '42501', '42501', '42501'],
  'RA-37: the owner of the vendor account that submitted the card cannot read the token: not by name, not by *, not as a filter, not as a sort key'
);
select is(
  tests.ra_sqlstate($q$select id, rate_card_id, account_id, approval_type, approval_status, approver_user_id, approver_email, approver_name, approval_role, approval_context, comments, approved_at, rejected_at, rejection_reason, token_expires_at, approval_sequence, is_final_approver, created_at, created_by, updated_at, updated_by, email_sent from public.rate_card_approvals$q$),
  'none',
  'RA-38: CONTROL: the owner of the vendor account that submitted the card can still select every other column'
);
select makerkit.authenticate_as('ra_appr');
select is(
  array[tests.ra_sqlstate($q$select approval_token from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select * from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals where approval_token = '11111111-1111-1111-1111-111111111111'$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals order by approval_token$q$)],
  array['42501', '42501', '42501', '42501'],
  'RA-39: the named approver cannot read the token: not by name, not by *, not as a filter, not as a sort key'
);
select is(
  tests.ra_sqlstate($q$select id, rate_card_id, account_id, approval_type, approval_status, approver_user_id, approver_email, approver_name, approval_role, approval_context, comments, approved_at, rejected_at, rejection_reason, token_expires_at, approval_sequence, is_final_approver, created_at, created_by, updated_at, updated_by, email_sent from public.rate_card_approvals$q$),
  'none',
  'RA-40: CONTROL: the named approver can still select every other column'
);
select makerkit.authenticate_as('ra_b_owner');
select is(
  array[tests.ra_sqlstate($q$select approval_token from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select * from public.rate_card_approvals$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals where approval_token = '11111111-1111-1111-1111-111111111111'$q$),
        tests.ra_sqlstate($q$select id from public.rate_card_approvals order by approval_token$q$)],
  array['42501', '42501', '42501', '42501'],
  'RA-41: another tenants owner cannot read the token: not by name, not by *, not as a filter, not as a sort key'
);
select is(
  tests.ra_sqlstate($q$select id, rate_card_id, account_id, approval_type, approval_status, approver_user_id, approver_email, approver_name, approval_role, approval_context, comments, approved_at, rejected_at, rejection_reason, token_expires_at, approval_sequence, is_final_approver, created_at, created_by, updated_at, updated_by, email_sent from public.rate_card_approvals$q$),
  'none',
  'RA-42: CONTROL: another tenants owner can still select every other column'
);

-- The screens' own queries, without the token, answer as they did.
select makerkit.authenticate_as('ra_a_owner');
select is(
  (select count(*)::int from (
     select id, approver_email, approver_name, approval_role, approval_sequence, is_final_approver, approval_status, created_at, approved_at, comments
       from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001') x),
  2, 'RA-43: CONTROL: the rate card detail screen''s approver list (its columns, without the token) still returns the card''s two approvers'
);
select is(
  (select count(*)::int from (select * from public.pending_rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001') x),
  2, 'RA-44: CONTROL: the pending approvals list (select * from the view) still returns the card''s two pending rows to the account owner'
);
select makerkit.authenticate_as('ra_appr');
select is(
  (select count(*)::int from public.rate_card_approvals
    where approver_email = 'ra_appr@test.com' and approval_status = 'pending'),
  2, 'RA-45: CONTROL: the named approver''s own pending-approval lookup (customer rate cards screen) still finds their two rows'
);
select is(
  tests.ra_sqlstate($q$select * from public.pending_rate_card_approvals$q$),
  'none', 'RA-46: CONTROL: the pending approvals view raises no error for the named approver'
);
select makerkit.authenticate_as('ra_v_owner');
select is(
  tests.ra_sqlstate($q$select * from public.pending_rate_card_approvals$q$),
  'none', 'RA-47: CONTROL: nor for the vendor account''s owner'
);
select makerkit.authenticate_as('ra_a_member');
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001' and approval_status = 'pending'),
  2, 'RA-48: CONTROL: the vendor dashboard''s pending count query shape still counts the card''s two pending rows for a member'
);
reset role;

-- ============================================================
-- PART 6: THE ROWS THE REFUSED WRITES WOULD HAVE CHANGED ARE UNCHANGED
-- Direct, not probed: the statements run for real, then the rows are read back as the owner.
-- rc2's row ...0003 is the approver's own row.
-- ============================================================

select makerkit.authenticate_as('ra_appr');
select tests.ra_exec($q$update public.rate_card_approvals
   set approval_status = 'approved', token_expires_at = now() + interval '10 years', approval_sequence = 0,
       approval_token = '99999999-9999-9999-9999-999999999999'
 where id = 'a1000000-0000-0000-0000-000000000003'$q$);

select makerkit.authenticate_as('ra_a_member');
select tests.ra_exec($q$update public.rate_card_approvals
   set approver_email = 'taken-over@example.test', approver_user_id = tests.get_supabase_uid('ra_a_member')
 where id = 'a1000000-0000-0000-0000-000000000003'$q$);

select makerkit.authenticate_as('ra_a_owner');
select tests.ra_exec($q$update public.rate_card_approvals set approval_status = 'approved' where rate_card_id = 'c1000000-0000-0000-0000-000000000002'$q$);
reset role;

select is(
  (select approval_status::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'),
  'pending', 'RA-49: after the direct attempts by the approver, a member and the owner, the status is still pending'
);
select is(
  (select approval_token::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'),
  '33333333-3333-3333-3333-333333333333', 'RA-50: the token is unchanged'
);
select ok(
  (select token_expires_at < now() + interval '8 days' from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'),
  'RA-51: the token expiry is unchanged'
);
select is(
  (select approval_sequence from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'),
  1, 'RA-52: the sequence is unchanged'
);
select is(
  (select approver_email::text || ':' || (approver_user_id = tests.get_supabase_uid('ra_appr'))::text
     from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'),
  'ra_appr@test.com:true', 'RA-53: the approver (email and user) is unchanged'
);

-- A refused insert leaves no row behind.
select makerkit.authenticate_as('ra_a_owner');
select tests.ra_exec($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                        values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_ghost@test.com', 7)$q$);
reset role;
select is(
  (select count(*)::int from public.rate_card_approvals where approver_email = 'ra_ghost@test.com'),
  0, 'RA-54: no row written by a refused signed-in insert exists'
);

-- ============================================================
-- PART 7: THE LEGITIMATE WRITERS STILL WORK (CONTROL: these pass before and after)
-- ============================================================

-- submit_rate_card_for_approval, called as the signed-in vendor owner: inserts the approval row
-- inside the definer function.
select makerkit.authenticate_as('ra_v_owner');
select is(
  (select (public.submit_rate_card_for_approval(
     'c1000000-0000-0000-0000-0000000000a5',
     '[{"email":"ra_s1@example.test","name":"Ra S One","role":"approver","sequence":1,"is_final":false},
       {"email":"ra_s2@example.test","name":"Ra S Two","role":"approver","sequence":2,"is_final":true}]'::jsonb) ->> 'success')::boolean),
  true, 'RA-55: CONTROL: submit_rate_card_for_approval, called as the signed-in vendor owner, still succeeds'
);
reset role;
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a5' and approval_status = 'pending'),
  2, 'RA-56: CONTROL: and it wrote its two pending approval rows through the definer function'
);
select ok(
  (select bool_and(approval_token is not null and token_expires_at > now() and created_by = tests.get_supabase_uid('ra_v_owner'))
     from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a5'),
  'RA-57: CONTROL: with a token, a future expiry and the submitting user as created_by'
);

-- update_rate_card_approvers, called as the signed-in owner of the rate card's account.
select makerkit.authenticate_as('ra_a_owner');
select is(
  (select (public.update_rate_card_approvers(
     'c1000000-0000-0000-0000-0000000000a6',
     '[{"email":"ra_u1@example.test","name":"Ra U One","role":"approver","sequence":1,"is_final":true}]'::jsonb) ->> 'success')::boolean),
  true, 'RA-58: CONTROL: update_rate_card_approvers, called as the signed-in account owner, still succeeds'
);
reset role;
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a6' and approver_email = 'ra_u1@example.test'),
  1, 'RA-59: CONTROL: and it wrote the approver row'
);

-- Resubmission replaces the rows: the definer function's DELETE and INSERT both still work.
select makerkit.authenticate_as('ra_v_owner');
select is(
  (select (public.submit_rate_card_for_approval(
     'c1000000-0000-0000-0000-0000000000a5',
     '[{"email":"ra_s3@example.test","name":"Ra S Three","role":"approver","sequence":1,"is_final":true}]'::jsonb) ->> 'success')::boolean),
  true, 'RA-60: CONTROL: a resubmission by the signed-in vendor owner still succeeds'
);
reset role;
select is(
  (select array_agg(approver_email::text order by approver_email::text) from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a5'),
  array['ra_s3@example.test'], 'RA-61: CONTROL: and replaced the earlier rows with the new one'
);

-- The foreign key actions run as the table owner: a rate card delete still removes its approval rows
-- (run here as the harness owner: the cascade itself is performed as the table owner either way).
delete from public.rate_cards where id = 'c1000000-0000-0000-0000-0000000000a7';
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a7'),
  0, 'RA-62: CONTROL: deleting a rate card still cascades to its approval rows'
);

-- The service role (the admin client): the approval function, the expiry sweep.
select tests.authenticate_as_service_role();
select is(
  (select count(*)::int from public.rate_card_approvals
    where id in ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000003')
      and approval_token is not null),
  3, 'RA-63: CONTROL: the service role (the admin client) still reads the approval tokens'
);
select is(
  (select (public.process_rate_card_approval('11111111-1111-1111-1111-111111111111'::uuid, 'approve', 'ok') ->> 'success')::boolean),
  true, 'RA-64: CONTROL: process_rate_card_approval with the service role approves the seq 1 token'
);
select is(
  (select approval_status::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000001'),
  'approved', 'RA-65: CONTROL: and the row''s status moved to approved (the function writes as its owner)'
);
select is(
  (select approval_status::text from public.rate_cards where id = 'c1000000-0000-0000-0000-000000000001'),
  'under_review', 'RA-66: CONTROL: and the rate card moved to under_review, as the non-final approver path does'
);
select is(
  (select (public.process_rate_card_approval('22222222-2222-2222-2222-222222222222'::uuid, 'approve', 'ok') ->> 'success')::boolean),
  true, 'RA-67: CONTROL: the final approver''s token then approves, in sequence'
);
select is(
  (select approval_status::text || ':' || is_active::text from public.rate_cards where id = 'c1000000-0000-0000-0000-000000000001'),
  'approved:true', 'RA-68: CONTROL: and the rate card is approved and active'
);
select is(
  (select (public.process_rate_card_approval('44444444-4444-4444-4444-444444444444'::uuid, 'reject', 'no') ->> 'success')::boolean),
  true, 'RA-69: CONTROL: a rejection through the function with the service role works'
);
select is(
  (select approval_status::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000004'),
  'rejected', 'RA-70: CONTROL: and the row is rejected'
);

-- A service role direct UPDATE of pending rows, as the expiry sweep's second update does (it matches no
-- row once the round-closing trigger has marked them expired, and is kept for a deploy of the app before
-- that migration). A control that the service role is not gated.
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'rejected', comments = 'expired', approved_at = now()
                  where rate_card_id = 'c1000000-0000-0000-0000-000000000004' and approval_status = 'pending'$q$),
  1, 'RA-71: CONTROL: a service role direct UPDATE of pending rows still updates the pending row'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                  values ('c1000000-0000-0000-0000-000000000004', current_setting('test.a')::uuid, 'ra_svc@example.test', 5)$q$),
  1, 'RA-72: CONTROL: the service role can still insert (it bypasses row level security)'
);
reset role;

-- ============================================================
-- PART 8: THE GATES HOLD AGAINST A PERMISSIVE POLICY THAT ADMITS EVERYTHING
-- A restrictive policy is AND-ed with every permissive one, including any a deploy or a hand
-- edit adds later. Here one that admits every row is added and the refusals are re-asserted.
-- ============================================================

create policy ra_test_open on public.rate_card_approvals
  for all to authenticated using (true) with check (true);
-- and one that admits anon: the restrictive gates are TO PUBLIC, so they bind anon as well.
create policy ra_test_open_anon on public.rate_card_approvals
  for all to anon using (true) with check (true);

select makerkit.authenticate_as('ra_appr');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-73: with a permissive USING (true) policy added, the approver still cannot update their row'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_open1@test.com', 9)$q$),
  -1, 'RA-74: and still cannot insert'
);

select makerkit.authenticate_as('ra_a_owner');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-75: the account owner still cannot update'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_open2@test.com', 9)$q$),
  -1, 'RA-76: and still cannot insert'
);

select makerkit.authenticate_as('ra_b_owner');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-77: another tenant''s owner still cannot update tenant A''s rows'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_open3@test.com', 9)$q$),
  -1, 'RA-78: and still cannot insert for tenant A''s card'
);
select tests.clear_authentication();
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'approved' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-79: with a permissive policy that admits anon, anon still cannot update'
);
select is(
  tests.ra_try($q$insert into public.rate_card_approvals (rate_card_id, account_id, approver_email, approval_sequence)
                  values ('c1000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ra_open4@test.com', 9)$q$),
  -1, 'RA-80: anon still cannot insert'
);
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-81: anon still cannot delete'
);

select makerkit.authenticate_as('ra_a_member');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-82: a member still cannot delete the card''s rows either'
);
select makerkit.authenticate_as('ra_b_owner');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-83: nor can another tenant''s owner'
);
reset role;

-- ============================================================
-- PART 9: THE LEGITIMATE FLOWS AGAIN, WITH THE OPEN POLICY STILL IN PLACE
-- The definer functions and the service role do not depend on any policy.
-- ============================================================

select makerkit.authenticate_as('ra_v_owner');
select is(
  (select (public.submit_rate_card_for_approval(
     'c1000000-0000-0000-0000-0000000000a5',
     '[{"email":"ra_s4@example.test","name":"Ra S Four","role":"approver","sequence":1,"is_final":true}]'::jsonb) ->> 'success')::boolean),
  true, 'RA-84: CONTROL: submit_rate_card_for_approval still succeeds as the signed-in vendor owner'
);
reset role;
select is(
  (select array_agg(approver_email::text) from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-0000000000a5'),
  array['ra_s4@example.test'], 'RA-85: CONTROL: and wrote its row'
);

-- ============================================================
-- PART 10: THE TWO ROUTES TOGETHER (the function hardening and this gate)
-- A function that refuses expired, decided and out-of-sequence tokens only means something if the
-- table cannot be written around it. These run on whichever version of the function the database
-- holds: with the hardened function the first assertion is a refusal of a decided token; with
-- the older function a decided token is also refused (status must be pending), so both pass.
-- ============================================================

select tests.authenticate_as_service_role();
select is(
  (select (public.process_rate_card_approval('11111111-1111-1111-1111-111111111111'::uuid, 'approve', 'again') ->> 'success')::boolean),
  false, 'RA-86: CONTROL: a token already decided is refused by the function'
);
reset role;

-- The approver tries to reopen their own decided row, so the token can be used again.
select makerkit.authenticate_as('ra_appr');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'pending' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-87: the approver cannot reopen their own decided row'
);
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'pending', token_expires_at = now() + interval '30 days' where id = 'a1000000-0000-0000-0000-000000000003'$q$),
  0, 'RA-88: nor reopen a row and extend its expiry in one statement'
);
reset role;
drop policy ra_test_open on public.rate_card_approvals;
drop policy ra_test_open_anon on public.rate_card_approvals;

select makerkit.authenticate_as('ra_appr');
select is(
  tests.ra_try($q$update public.rate_card_approvals set approval_status = 'pending' where id = 'a1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-89: with the extra policy dropped again, still not'
);
reset role;

select is(
  (select approval_status::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000001'),
  'approved', 'RA-90: CONTROL: the decided row is still approved'
);
select tests.authenticate_as_service_role();
select is(
  (select (public.process_rate_card_approval('11111111-1111-1111-1111-111111111111'::uuid, 'reject', 'flip') ->> 'success')::boolean),
  false, 'RA-91: CONTROL: and its token still cannot be used for a second decision'
);
reset role;

-- DELETE: refused to every signed-in seat. (Before, a member of the row's account could delete its rows.)
select makerkit.authenticate_as('ra_a_member');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000002'$q$),
  0, 'RA-92: a plain member of the account cannot delete an approval row (0 rows)'
);
select makerkit.authenticate_as('ra_a_owner');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000001'$q$),
  0, 'RA-93: nor can the owner of the account delete the card''s approval rows'
);
select makerkit.authenticate_as('ra_appr');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000003'$q$),
  0, 'RA-94: CONTROL: nor can the named approver delete their own row (not a member, never could)'
);
select makerkit.authenticate_as('ra_b_owner');
select is(
  tests.ra_try($q$delete from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000002'$q$),
  0, 'RA-95: CONTROL: another tenant''s owner cannot delete tenant A''s approval row'
);
reset role;

-- The sequence cannot be skipped by deleting the earlier approver. rc5 has a seq 1 and a seq 2 approver,
-- both pending. A member and the owner try to remove the seq 1 row; then the seq 2 token is used with
-- the service role. The rows must still be there, and where the hardened function
-- (20261127130000) is installed the seq 2 token must be refused and the card must not be approved.
select makerkit.authenticate_as('ra_a_member');
select tests.ra_exec($q$delete from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000051'$q$);
select makerkit.authenticate_as('ra_a_owner');
select tests.ra_exec($q$delete from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000005'$q$);
reset role;
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = 'c1000000-0000-0000-0000-000000000005'),
  2, 'RA-96: after the member''s and the owner''s delete attempts, both approval rows of the card are still there'
);
select tests.authenticate_as_service_role();
select public.process_rate_card_approval('cccccccc-cccc-cccc-cccc-cccccccccc02'::uuid, 'approve', 'skip');
reset role;
select ok(
  not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
                 and proname = 'process_rate_card_approval' and prosrc ilike '%previous approver%')
  or (select approval_status::text from public.rate_cards where id = 'c1000000-0000-0000-0000-000000000005') <> 'approved'
     and (select approval_status::text from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000052') = 'pending',
  'RA-97: where the hardened approval function is installed, the seq 2 token cannot approve the card once a delete of the seq 1 row was attempted (trivially true where it is not installed)'
);

-- The approver's login deleted: the foreign key action still sets approver_user_id to null.
select is(
  (select count(*)::int from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000005' and approver_user_id is not null),
  1, 'RA-98: CONTROL: before the login is deleted, the approver user is set on the row'
);
delete from auth.users where id = (select tests.get_supabase_uid('ra_gone'));
select is(
  (select count(*)::int from public.rate_card_approvals where id = 'a1000000-0000-0000-0000-000000000005' and approver_user_id is null),
  1, 'RA-99: CONTROL: after it, approver_user_id is null (ON DELETE SET NULL runs as the table owner)'
);

select is(
  (select count(*)::int from public.rate_card_approvals where approver_email = 'ra_ghost@test.com'),
  0, 'RA-100: no row from a refused signed-in insert exists at the end'
);

select * from finish();
ROLLBACK;
