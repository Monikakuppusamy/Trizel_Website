-- ============================================================================
-- dom136 · TRZ-032 · the platform's member role change checks the role being GRANTED · pgTAP
-- ============================================================================
-- THE CLAIM. public.update_account_member_role, which AccountMembersService.updateMemberRole now calls as the
-- signed-in user, refuses a new role above the caller's own level, on top of the platform's own check on the
-- member (can_action_account_member). It still lets a seat grant at or below its level, on an LSP account and on
-- a shipper account alike, and still lets the primary owner grant any role that is not an outside party's.
--
-- It also refuses a role that belongs to a party OUTSIDE the account (RC-12..14, RC-21), whatever its rank: the
-- set is trz_outside_party_role (dom080), reached through trz_outside_party_grant_refused (dom135). A caller
-- who holds no seat on the account is refused with 42501 (RC-18, RC-19). Only the primary owner grants `owner`:
-- another seat holding the `owner` role is refused (RC-22) while it can still make other changes (RC-23), and the
-- primary owner keeps the ability (RC-24, RC-25).
--
-- WHAT FAILS WITHOUT dom136. Every case: the function does not exist. What it replaces is the admin-client
-- write, which GAP-01/02 in rol_membership_authority.test.sql show checked the member and never the role.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(27);

select tests.create_supabase_user('rc_owner',   'rc_owner@test.com');
select tests.create_supabase_user('rc_mgmt',    'rc_mgmt@test.com');
select tests.create_supabase_user('rc_driver',  'rc_driver@test.com');
select tests.create_supabase_user('rc_s_owner', 'rc_s_owner@test.com');
select tests.create_supabase_user('rc_owner2',  'rc_owner2@test.com');
select tests.create_supabase_user('rc_s_am',    'rc_s_am@test.com');
select tests.create_supabase_user('rc_s_aud',   'rc_s_aud@test.com');
set local role postgres;

select public.create_team_account('RcLsp'::text, tests.get_supabase_uid('rc_owner'));
select public.create_team_account('RcShp'::text, tests.get_supabase_uid('rc_s_owner'));
update public.accounts set account_type = 'lsp' where slug = 'rclsp';

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rc_mgmt'),   makerkit.get_account_id_by_slug('rclsp'), 'lsp_management'),
  (tests.get_supabase_uid('rc_driver'), makerkit.get_account_id_by_slug('rclsp'), 'lsp_driver'),
  (tests.get_supabase_uid('rc_owner2'), makerkit.get_account_id_by_slug('rclsp'), 'owner'),
  (tests.get_supabase_uid('rc_s_am'),   makerkit.get_account_id_by_slug('rcshp'), 'shipper_account_manager'),
  (tests.get_supabase_uid('rc_s_aud'),  makerkit.get_account_id_by_slug('rcshp'), 'shipper_auditor')
on conflict (user_id, account_id) do nothing;

-- ── the grants ─────────────────────────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated', 'public.update_account_member_role(uuid, uuid, varchar)', 'EXECUTE'),
  'GR-01: authenticated may call update_account_member_role');
select is(has_function_privilege('anon', 'public.update_account_member_role(uuid, uuid, varchar)', 'EXECUTE'), false,
  'GR-02: anon may not');

-- ── GAP-01, closed: management cannot hand out a role above its own ─────────────────────────────
select makerkit.authenticate_as('rc_mgmt');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'owner') $$,
  '42501', null,
  'RC-01: lsp_management (16) cannot make a driver `owner` - the escalation GAP-01 measured on the admin-client path');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'lsp_account_manager') $$,
  '42501', null,
  'RC-02: nor `lsp_account_manager` (11), which holds permissions management does not');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'not-a-role') $$,
  '22023', null,
  'RC-03: nor a role that does not exist');

set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rclsp')
              and user_id = tests.get_supabase_uid('rc_driver')), 'lsp_driver',
  'RC-04: after all three refusals the driver is still a driver');

-- ── what must keep working ──────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('rc_mgmt');
select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'lsp_airport_staff') $$,
  'RC-05: management can move the driver to another role it out-ranks');

set local role postgres;
select is((select account_role::text || '/' || (updated_by = tests.get_supabase_uid('rc_mgmt'))::text
             from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rclsp')
              and user_id = tests.get_supabase_uid('rc_driver')), 'lsp_airport_staff/true',
  'RC-06: the change landed and records who made it, which the admin-client write could not');

-- The platform's own check on the member still runs first.
select makerkit.authenticate_as('rc_driver');
select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_mgmt'), 'lsp_driver') $$,
  'P0001', 'You do not have permission to action a member from this account',
  'RC-07: a seat without members.manage cannot change anybody (can_action_account_member refuses)');

-- A shipper account manages its own staff exactly as before: the shipper roles are not outside parties HERE.
select makerkit.authenticate_as('rc_s_am');
select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rcshp'),
                                           tests.get_supabase_uid('rc_s_aud'), 'shipper_operations_coordinator') $$,
  'RC-08: on a shipper account, shipper_account_manager (19) can move an auditor (23) to operations coordinator (21)');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rcshp'),
                                           tests.get_supabase_uid('rc_s_aud'), 'owner') $$,
  '42501', null,
  'RC-09: ... and cannot make them `owner`');

-- The primary owner out-ranks every role, as the platform intends.
select makerkit.authenticate_as('rc_s_owner');
select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rcshp'),
                                           tests.get_supabase_uid('rc_s_am'), 'shipper_auditor') $$,
  'RC-10: the primary owner can change a manager''s role');

set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rcshp')
              and user_id = tests.get_supabase_uid('rc_s_am')), 'shipper_auditor',
  'RC-11: and it landed');

-- ── an outside-party role is refused whatever its rank, and another tenant's user is refused ────────
-- State here: rc_driver is lsp_airport_staff on RcLsp, rc_s_aud is shipper_operations_coordinator on RcShp.
select makerkit.authenticate_as('rc_mgmt');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'customer') $$,
  '42501', 'You cannot grant ''customer'' on this account: it belongs to a party outside the account.',
  'RC-12: lsp_management (16) cannot turn a seat into `customer` (24), which carries invoices.approve and invoices.create it does not hold');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'vendor') $$,
  '42501', 'You cannot grant ''vendor'' on this account: it belongs to a party outside the account.',
  'RC-13: nor into `vendor`, which carries settings.manage and rate_cards.create');

select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'shipper_auditor') $$,
  '42501', 'You cannot grant ''shipper_auditor'' on this account: it belongs to a party outside the account.',
  'RC-14: nor into a shipper role on an operator account');

set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rclsp')
              and user_id = tests.get_supabase_uid('rc_driver')), 'lsp_airport_staff',
  'RC-15: after the three refusals the seat is unchanged');

select makerkit.authenticate_as('rc_mgmt');
select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'lsp_driver') $$,
  'RC-16: a change between inside roles the caller out-ranks still succeeds');

set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rclsp')
              and user_id = tests.get_supabase_uid('rc_driver')), 'lsp_driver',
  'RC-17: and it landed');

-- The primary owner of ANOTHER tenant holds members.manage-level authority on their own account and none here.
select makerkit.authenticate_as('rc_s_owner');
select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'lsp_airport_staff') $$,
  '42501', 'You do not have permission to action a member from this account',
  'RC-18: another tenant''s owner cannot change a role on this account, even to a role that is otherwise legal');

select makerkit.authenticate_as('rc_owner');
select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rcshp'),
                                           tests.get_supabase_uid('rc_s_aud'), 'shipper_auditor') $$,
  '42501', null,
  'RC-19: and the same the other way round');

set local role postgres;
select is((select d.account_role::text || '/' || a.account_role::text
             from public.accounts_memberships d, public.accounts_memberships a
            where d.account_id = makerkit.get_account_id_by_slug('rclsp') and d.user_id = tests.get_supabase_uid('rc_driver')
              and a.account_id = makerkit.get_account_id_by_slug('rcshp') and a.user_id = tests.get_supabase_uid('rc_s_aud')),
  'lsp_driver/shipper_operations_coordinator',
  'RC-20: neither refused call changed a seat');

-- On a shipper account the shipper roles stay inside (RC-08); the roles of parties outside it do not.
select makerkit.authenticate_as('rc_s_owner');
select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rcshp'),
                                           tests.get_supabase_uid('rc_s_aud'), 'customer') $$,
  '42501', 'You cannot grant ''customer'' on this account: it belongs to a party outside the account.',
  'RC-21: not even the primary owner of a shipper account can make a member `customer`');

-- `owner` comes only from the primary owner. rc_owner2 holds the `owner` role on RcLsp but is not its primary owner.
select makerkit.authenticate_as('rc_owner2');
select throws_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'owner') $$,
  '42501', 'Only the primary owner of the account can grant the owner role. Ownership is otherwise transferred.',
  'RC-22: a seat holding the `owner` role who is not the primary owner cannot make a member `owner`');

select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'lsp_airport_staff') $$,
  'RC-23: ... but can still make a change it is entitled to, so the refusal is the owner rule and not a lack of authority');

select makerkit.authenticate_as('rc_owner');
select lives_ok($$
  select public.update_account_member_role(makerkit.get_account_id_by_slug('rclsp'),
                                           tests.get_supabase_uid('rc_driver'), 'owner') $$,
  'RC-24: the primary owner can still grant `owner`, as before');

set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rclsp')
              and user_id = tests.get_supabase_uid('rc_driver')), 'owner',
  'RC-25: and it landed');

select * from finish();
ROLLBACK;
