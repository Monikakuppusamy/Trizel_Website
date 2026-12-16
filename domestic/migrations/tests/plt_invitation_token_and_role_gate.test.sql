-- ============================================================================
-- dom135 · TRZ-032 · public.invitations · the token is a credential, and a role change obeys the hierarchy · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   TOK  A signed-in member reads every invitation column except invite_token, and cannot write the token
--        or the address; trz_invite_member does not hand the token back; anon holds nothing on the table.
--   UPD  A seat holding invites.manage cannot change a pending invitation's role to one above its own,
--        including the roles is_cross_account_type_invitation used to wave through (`owner` on an LSP
--        account, `lsp_owner` and `vendor` on a shipper account), nor to a role that belongs to a party
--        outside the account however low it ranks (`customer`, a shipper role on an operator account), and
--        can still renew one at its level, including an invitation that already holds such a role.
--
-- WHAT FAILS WITHOUT dom135. TOK-01..04 (the column grants and anon; TOK-03 only where anon held the table),
-- TOK-05 (the function still returns the token), UPD-01..03 (the cross-account branch admitted each change),
-- UPD-04 (UPDATE of invite_token was granted), UPD-09, UPD-10 and UPD-11 (an outside-party role passed on rank
-- alone), UPD-16 (a non-primary owner could grant `owner`). TOK-06, UPD-05..08, UPD-12 to UPD-15, UPD-17 and UPD-18 pass either way and pin that ordinary use keeps working.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(24);

select tests.create_supabase_user('it_lsp_owner', 'it_lsp_owner@test.com');
select tests.create_supabase_user('it_lsp_am',    'it_lsp_am@test.com');
select tests.create_supabase_user('it_lsp_owner2', 'it_lsp_owner2@test.com');
select tests.create_supabase_user('it_shp_owner', 'it_shp_owner@test.com');
select tests.create_supabase_user('it_shp_am',    'it_shp_am@test.com');
select tests.create_supabase_user('it_driver',    'it_driver@test.com');
set local role postgres;

select public.create_team_account('ItLsp'::text,  tests.get_supabase_uid('it_lsp_owner'));
select public.create_team_account('ItShp'::text,  tests.get_supabase_uid('it_shp_owner'));
update public.accounts set account_type = 'lsp'     where slug = 'itlsp';
update public.accounts set account_type = 'shipper' where slug = 'itshp';

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('it_lsp_am'), makerkit.get_account_id_by_slug('itlsp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('it_lsp_owner2'), makerkit.get_account_id_by_slug('itlsp'), 'owner'),
  (tests.get_supabase_uid('it_driver'), makerkit.get_account_id_by_slug('itlsp'), 'lsp_driver'),
  (tests.get_supabase_uid('it_shp_am'), makerkit.get_account_id_by_slug('itshp'), 'shipper_account_manager')
on conflict (user_id, account_id) do nothing;

-- One pending invitation per account, at a role the inviting seat out-ranks, written as the service would.
insert into public.invitations (email, account_id, invited_by, role, invite_token) values
  ('it_new_lsp@test.com', makerkit.get_account_id_by_slug('itlsp'), tests.get_supabase_uid('it_lsp_am'), 'lsp_driver', 'it-token-lsp'),
  ('it_new_shp@test.com', makerkit.get_account_id_by_slug('itshp'), tests.get_supabase_uid('it_shp_am'), 'shipper_auditor', 'it-token-shp');

-- ── TOK · the token column, from the catalogue ───────────────────────────────────────────────
select is(has_column_privilege('authenticated', 'public.invitations', 'invite_token', 'SELECT'), false,
  'TOK-01: authenticated cannot SELECT invite_token');

select is((select array_agg(a.attname::text order by a.attname::text)
             from pg_attribute a
            where a.attrelid = 'public.invitations'::regclass and a.attnum > 0 and not a.attisdropped
              and has_column_privilege('authenticated', 'public.invitations', a.attname, 'UPDATE')),
  array['expires_at', 'role'],
  'TOK-02: authenticated can UPDATE exactly role and expires_at, so neither the token nor the address can be rewritten');

select is((select count(*)::int from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
            where has_table_privilege('anon', 'public.invitations', p)), 0,
  'TOK-03: anon holds no privilege on public.invitations');

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'trz_invite_member'
              and pg_get_function_result(p.oid) like '%invite_token%'), 0,
  'TOK-05: trz_invite_member does not return invite_token');

-- ── TOK · the behaviour, as the lowest seat on the account ──────────────────────────────────────
select makerkit.authenticate_as('it_driver');

select throws_ok($$ select invite_token from public.invitations $$, '42501', null,
  'TOK-04: a member is refused the token column');

select is((select count(*)::int from public.invitations where email = 'it_new_lsp@test.com'), 1,
  'TOK-06: ... and still sees that the invitation exists, which is what the members page needs');

-- ── UPD · role changes against the hierarchy ────────────────────────────────────────────────────
select makerkit.authenticate_as('it_lsp_am');

select throws_ok($$
  update public.invitations set role = 'owner' where email = 'it_new_lsp@test.com' $$,
  '42501', null,
  'UPD-01: on an LSP account, lsp_account_manager cannot change an invitation to `owner`');

select makerkit.authenticate_as('it_shp_am');

select throws_ok($$
  update public.invitations set role = 'lsp_owner' where email = 'it_new_shp@test.com' $$,
  '42501', null,
  'UPD-02: on a shipper account, shipper_account_manager cannot change an invitation to `lsp_owner`');

select throws_ok($$
  update public.invitations set role = 'vendor' where email = 'it_new_shp@test.com' $$,
  '42501', null,
  'UPD-03: ... nor to `vendor`, which out-ranks it');

select throws_ok($$
  update public.invitations set invite_token = 'chosen-by-the-caller' where email = 'it_new_shp@test.com' $$,
  '42501', null,
  'UPD-04: ... nor set the token to a value it knows');

set local role postgres;
select is((select role::text || '/' || invite_token from public.invitations where email = 'it_new_shp@test.com'),
  'shipper_auditor/it-token-shp',
  'UPD-05: and after all four refusals the row is exactly as it was written');

-- ── UPD · what must keep working ────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('it_lsp_am');

select lives_ok($$
  update public.invitations set expires_at = now() + interval '7 days' where email = 'it_new_lsp@test.com' $$,
  'UPD-06: renewing an invitation the seat out-ranks still works');

select lives_ok($$
  update public.invitations set role = 'lsp_airport_staff' where email = 'it_new_lsp@test.com' $$,
  'UPD-07: and so does changing it to another role the seat out-ranks');

set local role postgres;
select is((select role::text from public.invitations where email = 'it_new_lsp@test.com'), 'lsp_airport_staff',
  'UPD-08: the permitted change landed');

select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'invitations' and policyname = 'invitations_update'
              and (qual like '%is_cross_account_type_invitation%' or with_check like '%is_cross_account_type_invitation%')), 0,
  'UPD-09: invitations_update has no cross-account exception left in it');

-- ── UPD · an outside-party role, whatever its rank ───────────────────────────────────────────────
-- A customer invitation as the customer flow writes it, one day from expiry.
insert into public.invitations (email, account_id, invited_by, role, invite_token, expires_at) values
  ('it_cust@test.com', makerkit.get_account_id_by_slug('itlsp'), tests.get_supabase_uid('it_lsp_am'), 'customer',
   'it-token-cust', now() + interval '1 day');

select makerkit.authenticate_as('it_lsp_am');

select throws_ok($$
  update public.invitations set role = 'customer' where email = 'it_new_lsp@test.com' $$,
  '42501', null,
  'UPD-10: lsp_account_manager (11) cannot change an invitation to `customer` (24), which carries rights it does not hold');

select throws_ok($$
  update public.invitations set role = 'shipper_auditor' where email = 'it_new_lsp@test.com' $$,
  '42501', null,
  'UPD-11: nor to a shipper role on an operator account');

select lives_ok($$
  update public.invitations set expires_at = now() + interval '7 days' where email = 'it_cust@test.com' $$,
  'UPD-12: renewing an invitation that already holds `customer` is not a role change and still runs');

-- A shipper account's own roles stay inside it: the helper reads accounts as the caller and finds a shipper account.
select makerkit.authenticate_as('it_shp_am');
select lives_ok($$
  update public.invitations set role = 'shipper_operations_coordinator' where email = 'it_new_shp@test.com' $$,
  'UPD-13: on a shipper account, shipper_account_manager can still change an invitation to another shipper role');

set local role postgres;
select is((select role::text from public.invitations where email = 'it_new_shp@test.com'),
  'shipper_operations_coordinator',
  'UPD-14: and it landed, so the policy let a shipper role through on a shipper account');

select is((select i.role::text || '/' || (i.expires_at > now() + interval '6 days')::text
             from public.invitations i where i.email = 'it_cust@test.com')
          || ' ' || (select role::text from public.invitations where email = 'it_new_lsp@test.com'),
  'customer/true lsp_airport_staff',
  'UPD-15: the renewal landed, and the refused changes left the other invitation as it was');

-- ── UPD · `owner` only from the primary owner ───────────────────────────────────────────────────
insert into public.invitations (email, account_id, invited_by, role, invite_token) values
  ('it_own@test.com', makerkit.get_account_id_by_slug('itlsp'), tests.get_supabase_uid('it_lsp_owner'), 'lsp_driver', 'it-token-own');

select makerkit.authenticate_as('it_lsp_owner2');
select throws_ok($$
  update public.invitations set role = 'owner' where email = 'it_own@test.com' $$,
  '42501', null,
  'UPD-16: a seat holding the `owner` role who is not the primary owner cannot change an invitation to `owner`');

select makerkit.authenticate_as('it_lsp_owner');
select lives_ok($$
  update public.invitations set role = 'owner' where email = 'it_own@test.com' $$,
  'UPD-17: the primary owner can, as before');

set local role postgres;
select is((select role::text from public.invitations where email = 'it_own@test.com'), 'owner',
  'UPD-18: and it landed, so the refusal above was the owner rule');

select * from finish();
ROLLBACK;
