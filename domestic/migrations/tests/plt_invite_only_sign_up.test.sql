-- ============================================================================
-- dom137 · TRZ-316 · a new account is created only for an address that holds a valid invitation · pgTAP
-- ============================================================================
-- THE CLAIM. public.trz_before_user_created, the function Supabase Auth's before_user_created hook calls before it
-- inserts any user, allows the user only when the address (trimmed, any case) holds an open team/customer/claim
-- invitation, or a pending partner or vendor invitation, none of them expired and none expiring more than 30 days
-- ahead (dom138). Every other request is refused with http_code 403 and the message the sign-up form translates. Only
-- supabase_auth_admin can call it.
--
-- dom138 ALSO: writing a vendor invitation needs invites.manage on the inviting account. Membership alone (a read-only seat)
-- no longer writes one: the INSERT raises 42501 (new row violates row-level security policy), and an UPDATE or DELETE
-- matches no row and reports 0 rows without raising (WG-07 reads the row back). Cases WG-01 to WG-08.
-- A holder of invites.manage on account A cannot write account B's rows, and can cancel, resend and delete its own (WG-10 to WG-20).
--
-- RECORDED PRODUCT DECISION, NOT PROVEN PLAIN. The role literally named `member` holds invites.manage
-- (20250708230000_implement_planned_roles_system.sql lines 136 to 139: member = settings.manage + invites.manage). A seat with
-- that role therefore MAY write vendor invitations, and with them the right to sign up an address (dom137). This file does not
-- treat `member` as a read-only seat (the read-only seat tested here is lsp_viewer) and does not change the role. WG-09 pins the
-- fact. Whether `member` should keep invites.manage is a decision for the owner of the roles model.
--
-- WHAT FAILS WITHOUT dom137. Every case: the function does not exist, and Auth creates any account it is asked for.
-- WHAT FAILS WITHOUT dom138. SU-14 to SU-16 (a far-future row grants sign-up) and WG-03 and WG-07 (a read-only seat writes).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(42);

select tests.create_supabase_user('su_owner', 'su_owner@test.com');
select tests.create_supabase_user('su_viewer', 'su_viewer@test.com');
set local role postgres;

select public.create_team_account('SuLsp'::text, tests.get_supabase_uid('su_owner'));

-- A second account with its own owner and one vendor row, and a manager (lsp_management holds invites.manage) of the first.
select tests.create_supabase_user('su_owner_b', 'su_owner_b@test.com');
select tests.create_supabase_user('su_mgr', 'su_mgr@test.com');
select public.create_team_account('SuOther'::text, tests.get_supabase_uid('su_owner_b'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('su_mgr'), makerkit.get_account_id_by_slug('sulsp'), 'lsp_management')
on conflict (user_id, account_id) do nothing;
insert into public.vendor_invitations (shipper_account_id, vendor_email, status, expires_at) values
  (makerkit.get_account_id_by_slug('suother'), 'vendor.b@test.com', 'pending', now() + interval '1 day');

-- A member of the account whose role (lsp_viewer) holds no invites.manage.
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('su_viewer'), makerkit.get_account_id_by_slug('sulsp'), 'lsp_viewer')
on conflict (user_id, account_id) do nothing;

insert into public.invitations (email, account_id, invited_by, role, invite_token, expires_at) values
  ('team.invitee@test.com',   makerkit.get_account_id_by_slug('sulsp'), tests.get_supabase_uid('su_owner'), 'owner', 'su-open-token',    now() + interval '1 day'),
  ('expired.invitee@test.com', makerkit.get_account_id_by_slug('sulsp'), tests.get_supabase_uid('su_owner'), 'owner', 'su-expired-token', now() - interval '1 minute'),
  ('team.far@test.com',        makerkit.get_account_id_by_slug('sulsp'), tests.get_supabase_uid('su_owner'), 'owner', 'su-far-token',     now() + interval '10 years');

insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, status, expires_at) values
  (makerkit.get_account_id_by_slug('sulsp'), 'partner.invitee@test.com',  'Open Partner',     tests.get_supabase_uid('su_owner'), 'pending',  now() + interval '1 day'),
  (makerkit.get_account_id_by_slug('sulsp'), 'partner.accepted@test.com', 'Accepted Partner', tests.get_supabase_uid('su_owner'), 'accepted', now() + interval '1 day'),
  (makerkit.get_account_id_by_slug('sulsp'), 'partner.far@test.com',      'Far Partner',      tests.get_supabase_uid('su_owner'), 'pending',  now() + interval '10 years');

insert into public.vendor_invitations (shipper_account_id, vendor_email, status, expires_at) values
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.invitee@test.com', 'pending', now() + interval '1 day'),
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.expired@test.com', 'pending', now() - interval '1 minute'),
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.far@test.com',     'pending', now() + interval '10 years'),
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.day31@test.com',   'pending', now() + interval '31 days'),
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.week@test.com',    'pending', now() + interval '7 days'),
  (makerkit.get_account_id_by_slug('sulsp'), 'vendor.day29@test.com',   'pending', now() + interval '29 days');

-- The event Auth sends, with only the fields this function reads filled in.
create function pg_temp.ev(p_email text) returns jsonb language sql as $$
  select jsonb_build_object(
    'metadata', jsonb_build_object('name', 'before-user-created'),
    'user', jsonb_build_object('email', p_email, 'phone', '', 'is_anonymous', false))
$$;

-- ── who may call it ────────────────────────────────────────────────────────────────────────────
select ok(has_function_privilege('supabase_auth_admin', 'public.trz_before_user_created(jsonb)', 'EXECUTE'),
  'GR-01: supabase_auth_admin, the role the hook runs as, may call it');
select is(has_function_privilege('authenticated', 'public.trz_before_user_created(jsonb)', 'EXECUTE'), false,
  'GR-02: authenticated may not, so a signed-in user cannot ask whether an address was invited');
select is(has_function_privilege('anon', 'public.trz_before_user_created(jsonb)', 'EXECUTE'), false,
  'GR-03: anon may not');

-- The calls are made AS supabase_auth_admin, the role the hook runs as, which cannot see pgTAP's functions. So each answer is
-- kept in a transaction-local setting and asserted afterwards as postgres.
set local role supabase_auth_admin;
select set_config('su.none',       public.trz_before_user_created(pg_temp.ev('stranger@test.com'))::text, true),
       set_config('su.team_exp',   public.trz_before_user_created(pg_temp.ev('expired.invitee@test.com'))::text, true),
       set_config('su.partner_acc',public.trz_before_user_created(pg_temp.ev('partner.accepted@test.com'))::text, true),
       set_config('su.vendor_exp', public.trz_before_user_created(pg_temp.ev('vendor.expired@test.com'))::text, true),
       set_config('su.phone',      public.trz_before_user_created(jsonb_build_object('user',
                                     jsonb_build_object('email', '', 'phone', '15551234567', 'is_anonymous', false)))::text, true),
       set_config('su.anon',       public.trz_before_user_created(jsonb_build_object('user',
                                     jsonb_build_object('is_anonymous', true)))::text, true),
       set_config('su.suffix',     public.trz_before_user_created(pg_temp.ev('team.invitee@test.com.evil.example'))::text, true),
       set_config('su.team',       public.trz_before_user_created(pg_temp.ev('team.invitee@test.com'))::text, true),
       set_config('su.team_case',  public.trz_before_user_created(pg_temp.ev('  Team.Invitee@TEST.com '))::text, true),
       set_config('su.partner',    public.trz_before_user_created(pg_temp.ev('partner.invitee@test.com'))::text, true),
       set_config('su.vendor',     public.trz_before_user_created(pg_temp.ev('vendor.invitee@test.com'))::text, true),
       set_config('su.vendor_far', public.trz_before_user_created(pg_temp.ev('vendor.far@test.com'))::text, true),
       set_config('su.team_far',   public.trz_before_user_created(pg_temp.ev('team.far@test.com'))::text, true),
       set_config('su.partner_far',public.trz_before_user_created(pg_temp.ev('partner.far@test.com'))::text, true),
       set_config('su.vendor_31',  public.trz_before_user_created(pg_temp.ev('vendor.day31@test.com'))::text, true),
       set_config('su.vendor_7',   public.trz_before_user_created(pg_temp.ev('vendor.week@test.com'))::text, true),
       set_config('su.vendor_29',  public.trz_before_user_created(pg_temp.ev('vendor.day29@test.com'))::text, true);

-- An accepted team invitation is deleted, and with it the permission to sign up.
set local role postgres;
delete from public.invitations where invite_token = 'su-open-token';
set local role supabase_auth_admin;
select set_config('su.team_gone', public.trz_before_user_created(pg_temp.ev('team.invitee@test.com'))::text, true);
set local role postgres;

-- ── refused ────────────────────────────────────────────────────────────────────────────────────
select is(current_setting('su.none')::jsonb,
  '{"error": {"http_code": 403, "message": "Sign-up is by invitation only"}}'::jsonb,
  'SU-01: an address with no invitation is refused, with 403 and the message the sign-up form translates');
select ok(current_setting('su.team_exp')::jsonb ? 'error',
  'SU-02: an expired team invitation does not count');
select ok(current_setting('su.partner_acc')::jsonb ? 'error',
  'SU-03: a partner invitation that is no longer pending does not count');
select ok(current_setting('su.vendor_exp')::jsonb ? 'error',
  'SU-04: an expired vendor invitation does not count');
select ok(current_setting('su.phone')::jsonb ? 'error',
  'SU-05: a phone sign-up, which has no address to match, is refused');
select ok(current_setting('su.anon')::jsonb ? 'error',
  'SU-06: an anonymous sign-in is refused');
select ok(current_setting('su.suffix')::jsonb ? 'error',
  'SU-07: the match is on the whole address, not a prefix');

-- ── allowed ────────────────────────────────────────────────────────────────────────────────────
select is(current_setting('su.team')::jsonb, '{}'::jsonb,
  'SU-08: an open team invitation (the table customer and claim-business invitations also use) is allowed');
select is(current_setting('su.team_case')::jsonb, '{}'::jsonb,
  'SU-09: in any case and with surrounding spaces');
select is(current_setting('su.partner')::jsonb, '{}'::jsonb,
  'SU-10: a pending partner invitation is allowed');
select is(current_setting('su.vendor')::jsonb, '{}'::jsonb,
  'SU-11: a pending vendor invitation is allowed');
select ok(current_setting('su.team_gone')::jsonb ? 'error',
  'SU-12: once the invitation row is gone (accepting deletes it), the address is refused again');

select is((select prosecdef from pg_proc where oid = 'public.trz_before_user_created(jsonb)'::regprocedure), true,
  'SU-13: it runs as its owner, because supabase_auth_admin holds no grant on the invitation tables');

-- ── the 30-day bound (dom138) ──────────────────────────────────────────────────────────────────
select ok(current_setting('su.vendor_far')::jsonb ? 'error',
  'SU-14: a pending vendor row that expires in ten years does not allow sign-up');
select ok(current_setting('su.team_far')::jsonb ? 'error' and current_setting('su.partner_far')::jsonb ? 'error',
  'SU-15: nor does a team row or a pending partner row that expires in ten years');
select ok(current_setting('su.vendor_31')::jsonb ? 'error',
  'SU-16: the bound is 30 days: a row that expires in 31 days does not allow sign-up');
select is(current_setting('su.vendor_7')::jsonb, '{}'::jsonb,
  'SU-17: a normal 7-day vendor row still allows it');
select is(current_setting('su.vendor_29')::jsonb, '{}'::jsonb,
  'SU-18: and so does one 29 days from expiry, inside the bound');

-- ── who may write a vendor invitation (dom138) ─────────────────────────────────────────────────
select is((select count(*)::int from public.role_permissions where role = 'lsp_viewer' and permission::text = 'invites.manage'), 0,
  'WG-01: the model: the read-only seat lsp_viewer does not hold invites.manage');
select is((select count(*)::int from public.role_permissions where role = 'owner' and permission::text = 'invites.manage'), 1,
  'WG-02: and the account owner does');

-- Every case below is run as an authenticated session. A refusal that is only a missing table grant would also be 42501, so
-- WG-08 (the owner writes a row through the same grants) is what shows the grants exist and the policy is the difference.
select is((select count(*)::int from public.role_permissions where role = 'member' and permission::text = 'invites.manage'), 1,
  'WG-09: RECORDED DECISION: the role named member holds invites.manage, so it may write vendor invitations (not changed here)');

select makerkit.authenticate_as('su_viewer');

select throws_ok($$
  insert into public.vendor_invitations (shipper_account_id, vendor_email, status, expires_at)
  values (makerkit.get_account_id_by_slug('sulsp'), 'viewer.attempt@test.com', 'pending', now() + interval '10 years') $$,
  '42501', null,
  'WG-03: a member whose role lacks invites.manage cannot insert a vendor invitation (42501, new row violates row-level security)');

-- An UPDATE or DELETE that RLS filters out raises nothing: it reports 0 rows. So these two only run the statements, and WG-07
-- below reads the row back as postgres to show neither took effect.
select lives_ok($$
  update public.vendor_invitations set expires_at = now() + interval '10 years'
   where vendor_email = 'vendor.invitee@test.com' $$,
  'WG-04: an UPDATE by that member raises nothing and matches no row');

select lives_ok($$
  delete from public.vendor_invitations where vendor_email = 'vendor.invitee@test.com' $$,
  'WG-05: nor does a DELETE');

select isnt_empty($$ select id from public.vendor_invitations where vendor_email = 'vendor.invitee@test.com' $$,
  'WG-06: the same member still reads the account''s vendor invitations');

set local role postgres;
select is((select count(*)::int from public.vendor_invitations
            where vendor_email = 'vendor.invitee@test.com' and expires_at < now() + interval '2 days' and status = 'pending'), 1,
  'WG-07: the row is as it was (still there, expiry unchanged), so the UPDATE and DELETE took no effect');
select is((select count(*)::int from public.vendor_invitations where vendor_email = 'viewer.attempt@test.com'), 0,
  'WG-07b: and no row was written for the refused address');

select makerkit.authenticate_as('su_owner');
select lives_ok($$
  insert into public.vendor_invitations (shipper_account_id, vendor_email, status, expires_at)
  values (makerkit.get_account_id_by_slug('sulsp'), 'owner.wrote@test.com', 'pending', now() + interval '7 days') $$,
  'WG-08: a member whose role holds invites.manage inserts a vendor invitation');
set local role postgres;

-- ── a manager of account A, and account B's rows (dom138) ─────────────────────────────────────
-- su_mgr holds invites.manage on SuLsp (A) and is not a member of SuOther (B).
select is((select count(*)::int from public.role_permissions where role = 'lsp_management' and permission::text = 'invites.manage'), 1,
  'WG-10: the model: lsp_management holds invites.manage');

select makerkit.authenticate_as('su_mgr');

select throws_ok($$
  insert into public.vendor_invitations (shipper_account_id, vendor_email, status, expires_at)
  values (makerkit.get_account_id_by_slug('suother'), 'mgr.into.b@test.com', 'pending', now() + interval '7 days') $$,
  '42501', null,
  'WG-11: a manager of A cannot insert a vendor invitation into B (42501, new row violates row-level security)');

select throws_ok($$
  update public.vendor_invitations set shipper_account_id = makerkit.get_account_id_by_slug('suother')
   where vendor_email = 'vendor.invitee@test.com' $$,
  '42501', null,
  'WG-12: nor move one of A''s rows into B (42501: the new row fails the policy)');

select lives_ok($$
  update public.vendor_invitations set status = 'cancelled' where vendor_email = 'vendor.b@test.com' $$,
  'WG-13: an UPDATE of B''s row raises nothing and matches no row ...');

select lives_ok($$
  delete from public.vendor_invitations where vendor_email = 'vendor.b@test.com' $$,
  'WG-14: ... and neither does a DELETE of it');

set local role postgres;
select is(array[
    (select count(*)::int from public.vendor_invitations
      where vendor_email = 'vendor.b@test.com' and status = 'pending'
        and shipper_account_id = makerkit.get_account_id_by_slug('suother')),
    (select count(*)::int from public.vendor_invitations where vendor_email = 'mgr.into.b@test.com'),
    (select count(*)::int from public.vendor_invitations
      where vendor_email = 'vendor.invitee@test.com' and shipper_account_id = makerkit.get_account_id_by_slug('suother'))],
  array[1, 0, 0],
  'WG-15: B''s row is still there and pending, nothing was written into B, and A''s row did not move');

-- The paths the vendors page uses, as a manager of A: cancel, resend (new expiry) and delete, on A's own rows.
select makerkit.authenticate_as('su_mgr');

select lives_ok($$
  update public.vendor_invitations set status = 'cancelled', updated_at = now() where vendor_email = 'vendor.day31@test.com' $$,
  'WG-16: a manager cancels one of the account''s own vendor invitations');
select lives_ok($$
  update public.vendor_invitations set expires_at = now() + interval '7 days', updated_at = now() where vendor_email = 'vendor.day29@test.com' $$,
  'WG-17: and resends one (a new expiry)');
select lives_ok($$
  delete from public.vendor_invitations where vendor_email = 'vendor.far@test.com' $$,
  'WG-18: and deletes one');

set local role postgres;
select is((select count(*)::int from public.vendor_invitations
            where (vendor_email = 'vendor.day31@test.com' and status = 'cancelled')
               or (vendor_email = 'vendor.day29@test.com' and status = 'pending' and expires_at < now() + interval '8 days')), 2,
  'WG-19: the cancel and the resend took effect');
select is((select count(*)::int from public.vendor_invitations where vendor_email = 'vendor.far@test.com'), 0,
  'WG-20: and the delete took effect');

select * from finish();
ROLLBACK;
