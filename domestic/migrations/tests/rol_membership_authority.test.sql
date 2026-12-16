-- ============================================================================
-- AT-PLT-013 · who may change whose seat · pgTAP
-- ============================================================================
-- The API refusing is not enough. Migration 061's own comment says a field handset "must never be
-- able to change anybody's membership", and a route that returns 403 proves that about the route.
-- This file asks the database directly, with RLS in force, on fixtures of its own.
--
-- FOUR THINGS ARE ASSERTED HERE THAT ARE NOT ASSERTIONS ABOUT THIS MODULE AT ALL. They are
-- measurements of the PLATFORM, written down so they are known facts rather than assumptions, in
-- the shape TRZ-PLT used for LOC-01: each one FAILS the day somebody changes it, at which point the
-- assertion is deleted and the change is recorded.
--   RLS-01/02  public.accounts_memberships has no UPDATE policy and no INSERT policy
--   RLS-06     public.invitations has no INSERT policy (dropped by 20260107093634)
--   GAP-01/02  can_action_account_member takes no new-role argument and answers TRUE for
--              management -> driver, so the platform's role-change path is gated on the target's
--              CURRENT role only (the platform path itself is closed by dom136, see
--              plt_member_role_change_gate.test.sql)
--   SELF-01    a field seat CAN delete its OWN membership (the platform's "leave team")
--   SEQ-01     public.invitations_id_seq NOW grants USAGE (GATE10 granted it; see the assertion)
--
-- Runs before the demo seed; every fixture below is its own (nerv/SESSIONS.md rule 11).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(79);

select tests.create_supabase_user('rl_owner',    'rl_owner@test.com');
select tests.create_supabase_user('rl_mgmt',     'rl_mgmt@test.com');
select tests.create_supabase_user('rl_accts',    'rl_accts@test.com');
select tests.create_supabase_user('rl_ops',      'rl_ops@test.com');
select tests.create_supabase_user('rl_driver',   'rl_driver@test.com');
select tests.create_supabase_user('rl_airport',  'rl_airport@test.com');
select tests.create_supabase_user('rl_delivery', 'rl_delivery@test.com');
select tests.create_supabase_user('rl_invitee',  'rl_invitee@test.com');
select tests.create_supabase_user('rl_other',    'rl_other@test.com');
set local role postgres;

select public.create_team_account('RlTeam'::text,  tests.get_supabase_uid('rl_owner'));
select public.create_team_account('RlOther'::text, tests.get_supabase_uid('rl_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rl_owner'),    makerkit.get_account_id_by_slug('rlteam'),  'owner'),
  (tests.get_supabase_uid('rl_mgmt'),     makerkit.get_account_id_by_slug('rlteam'),  'lsp_management'),
  (tests.get_supabase_uid('rl_accts'),    makerkit.get_account_id_by_slug('rlteam'),  'lsp_accounts'),
  (tests.get_supabase_uid('rl_ops'),      makerkit.get_account_id_by_slug('rlteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('rl_driver'),   makerkit.get_account_id_by_slug('rlteam'),  'lsp_driver'),
  (tests.get_supabase_uid('rl_airport'),  makerkit.get_account_id_by_slug('rlteam'),  'lsp_airport_staff'),
  (tests.get_supabase_uid('rl_delivery'), makerkit.get_account_id_by_slug('rlteam'),  'lsp_delivery_staff'),
  (tests.get_supabase_uid('rl_other'),    makerkit.get_account_id_by_slug('rlother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- ── 0 · THE MODEL · which roles hold the three membership permissions ───────────────────────
select is((select count(*)::int from public.role_permissions
            where role in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff')
              and permission::text in ('members.manage','roles.manage','invites.manage')), 0,
  'PERM-01: not one of the three FIELD roles holds members.manage, roles.manage or invites.manage - the model-level claim everything below depends on');
select is((select count(*)::int from public.role_permissions
            where role = 'lsp_management'
              and permission::text in ('members.manage','roles.manage','invites.manage')), 3,
  'PERM-02: and lsp_management holds all three, which is what lets Broekman run their own UAT');
select is((select count(*)::int from public.role_permissions
            where role = 'lsp_accounts'
              and permission::text in ('members.manage','roles.manage','invites.manage')), 0,
  'PERM-03: the ACCOUNTS seat holds none of them either - invoicing is not administration');
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')), 7,
  'FIX-01: there ARE seven seats on this account - the counts below are not zero because the table is empty');

-- ── 1 · WHAT THE PLATFORM ACTUALLY ENFORCES · measured, not assumed ─────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='accounts_memberships' and cmd='UPDATE'), 0,
  'RLS-01: KNOWN FACT - public.accounts_memberships has NO UPDATE policy. RLS is enabled, so an UPDATE by `authenticated` matches no row and reports UPDATE 0 SILENTLY, which is not an error. That is why the platform''s own service reaches for the admin client, and why this module''s write is a SECURITY DEFINER function with the checks on the inside.');
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='accounts_memberships' and cmd='INSERT'), 0,
  'RLS-02: KNOWN FACT - and no INSERT policy either, so adding a member by hand raises rather than no-ops. The two failure modes differ, which is worth knowing before writing either.');
select is((select string_agg(policyname, ', ' order by policyname) from pg_policies
            where schemaname='public' and tablename='accounts_memberships'),
  'accounts_memberships_delete, accounts_memberships_read, restrict_mfa_accounts_memberships, super_admins_access_accounts_memberships',
  'RLS-03: the FOUR that do exist, named rather than counted - a SELECT, a DELETE, a super-admin SELECT and an MFA restrictive - and this module alters none of them. Naming them is deliberate: a count of 4 would still pass if somebody swapped one for an UPDATE policy, which is the exact change RLS-01 exists to notice.');
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='invitations' and cmd='INSERT'), 0,
  'RLS-06: KNOWN FACT - public.invitations has NO INSERT policy. 20260107093634_secure-invitations-function.sql dropped invitations_create_self and moved the whole gate into a server action, so nothing in the DATABASE refuses an invitation into any role. Migration 082 restores that predicate as a function.');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='trz_set_member_role' and p.prosecdef), 1,
  'RLS-04: and this module''s write IS security definer, or the checks inside it would be decoration on top of an UPDATE 0');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='trz_invite_member' and p.prosecdef), 1,
  'RLS-05: as is the invite');

-- the consequence of RLS-01, demonstrated rather than inferred
select makerkit.authenticate_as('rl_mgmt');
select lives_ok($$
  update public.accounts_memberships set account_role = 'owner'
   where account_id = makerkit.get_account_id_by_slug('rlteam')
     and user_id = tests.get_supabase_uid('rl_driver') $$,
  'RLS-07: a raw UPDATE by a MANAGEMENT session does not raise...');
select is((select account_role from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')
              and user_id = tests.get_supabase_uid('rl_driver')), 'lsp_driver',
  'RLS-08: ...and changes nothing. Silent. An application that does not count rows reads this as success.');
select throws_ok($$
  insert into public.accounts_memberships (user_id, account_id, account_role)
  values (tests.get_supabase_uid('rl_invitee'), makerkit.get_account_id_by_slug('rlteam'), 'lsp_driver') $$,
  '42501', null,
  'RLS-09: a raw INSERT by the same session raises instead - so a member cannot be added by hand at all');

-- ── 2 · THE THREE FIELD SEATS · refused, six ways each ──────────────────────────────────────
select makerkit.authenticate_as('rl_driver');
select throws_ok($$ select * from public.trz_account_members(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null, 'DRV-01: a driver cannot read the seat directory');
select throws_ok($$ select * from public.trz_assignable_roles(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null,
  'DRV-02: and is refused the ROLE LIST too, rather than handed an empty one. The difference was found by deliberately removing the route-level check (rule 12): a function that quietly returns nothing leaks no data but answers 200, and a surface where some functions refuse and others return empty cannot be checked against its own routes.');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_airport'), 'lsp_driver') $$,
  '42501', null, 'DRV-03: cannot change anybody''s role');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_management') $$,
  '42501', null, 'DRV-04: including his OWN, which is the escalation a handset would actually try');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'),
                                         'driver-invented@test.com', 'lsp_driver') $$,
  '42501', null, 'DRV-05: cannot invite anybody');
select lives_ok($$
  update public.accounts_memberships set account_role='owner'
   where account_id = makerkit.get_account_id_by_slug('rlteam')
     and user_id = tests.get_supabase_uid('rl_driver') $$,
  'DRV-06a: the raw UPDATE on his OWN row does not raise either...');
select is((select account_role from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')
              and user_id = tests.get_supabase_uid('rl_driver')), 'lsp_driver',
  'DRV-06b: ...and changes nothing. There is NO update policy on this table for ANYBODY, not even for the row''s own holder, so every membership UPDATE by `authenticated` is a silent no-op - the driver''s attempt fails exactly the way management''s did at RLS-07/08. What separates them is not RLS; it is which of them can reach a function that is allowed to write.');
-- ...and he is not simply locked out, which is what makes the six above mean something.
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')), 7,
  'DRV-07: he still READS all seven memberships (the platform''s accounts_memberships_read policy) - so the refusals are about changing, not about a broken session');

select makerkit.authenticate_as('rl_airport');
select throws_ok($$ select * from public.trz_account_members(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null, 'AIR-01: an airport seat cannot read the seat directory');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_delivery_staff') $$,
  '42501', null, 'AIR-02: cannot change a role');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'),
                                         'airport-invented@test.com', 'lsp_airport_staff') $$,
  '42501', null, 'AIR-03: cannot invite');

select makerkit.authenticate_as('rl_delivery');
select throws_ok($$ select * from public.trz_account_members(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null, 'DEL-01: a delivery seat cannot read the seat directory');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_delivery_staff') $$,
  '42501', null, 'DEL-02: cannot change a role');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'),
                                         'delivery-invented@test.com', 'lsp_delivery_staff') $$,
  '42501', null, 'DEL-03: cannot invite');

-- the accounts seat is on the same side of this line, and it is worth stating because it is the
-- one desk role a reader would guess administers people.
select makerkit.authenticate_as('rl_accts');
select throws_ok($$ select * from public.trz_account_members(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null, 'ACC-01: the ACCOUNTS seat is refused too - invoicing is not administration');

-- ── 3 · MANAGEMENT · what it may do, and where it stops ─────────────────────────────────────
select makerkit.authenticate_as('rl_mgmt');
select lives_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_delivery_staff',
                                           'pgTAP: the positive case') $$,
  'MGT-01: management CAN re-seat a driver as delivery - the refusals above are about the permission, not about the path being inert');
select is((select account_role from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')
              and user_id = tests.get_supabase_uid('rl_driver')), 'lsp_delivery_staff',
  'MGT-02: and the row actually moved, which RLS-08 shows a raw UPDATE does not');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'owner') $$,
  '42501', 'Ownership is transferred, not granted. Use the platform''s ownership transfer, which requires a one-time code; this path will not hand out the owner role.',
  'ESC-01: management cannot hand out `owner`. The platform''s own path did until dom136 - see GAP-01/02.');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_account_manager') $$,
  '42501', null,
  'ESC-02: nor lsp_account_manager (level 11 against management''s 16), which carries 42 permissions - 19 of them ones management does not hold');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_operations_manager') $$,
  '42501', null,
  'ESC-03: nor lsp_operations_manager - a DOMESTIC role, but at level 13 it out-ranks management''s 16, so management cannot seat an ops person. That is a consequence of migration 061''s hierarchy, not of this file, and it is recorded here because the client''s brief calls management the senior seat.');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_ops'), 'lsp_driver') $$,
  'P0001', 'You do not have permission to action a member from this account',
  'ESC-04: nor DEMOTE the ops desk - the platform''s can_action_account_member refuses, in its own words');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_mgmt'), 'lsp_accounts') $$,
  'P0001', 'You cannot update your own account membership with this function',
  'ESC-05: nor re-seat ITSELF at all, in either direction - the platform refuses self-action before any hierarchy question is asked');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_owner'), 'lsp_driver') $$,
  'P0001', 'The primary account owner cannot be actioned',
  'ESC-06: nor touch the primary owner');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlother'),
                                           tests.get_supabase_uid('rl_other'), 'lsp_driver') $$,
  '42501', null,
  'ESC-07: and none of it on ANOTHER TENANT - the permission layer ANDs onto tenant isolation rather than replacing it');
select is((select trz_role_grant_refusal from public.trz_role_grant_refusal(makerkit.get_account_id_by_slug('rlteam'), 'lsp_management')), null,
  'ESC-08: a role at management''s OWN level is grantable, because the platform permits same-level on its invite path and a seat that cannot appoint its own cover is not an administrator');

-- ── 3b · THE OUTSIDE-PARTY SEAT · handed to this lane by TRZ-VEN, verified here ─────────────
-- TRZ-VEN measured that a seat holding the platform role `customer` reads the whole buy side,
-- because 20250708232001_add_customer_role_permissions.sql grants ('customer','vendors.view') and
-- every cost gate in migration 064 accepts vendors.view. It is not a live leak - no portal
-- principal holds a membership on the operator's account (ADR-013) - but it was ONE INVITE away
-- from the screen this lane builds, because `customer` is level 24 and every desk role out-ranks
-- it. These assertions are the closure and the measurement, in that order.
select is((select count(*)::int from public.role_permissions
            where role='customer' and permission::text='vendors.view'), 1,
  'VEN-01: KNOWN AND UNFIXED AT THE ROOT - the platform grants `customer` the permission vendors.view, and migration 064''s cost policies accept it. WHEN SOMEBODY REMOVES THAT GRANT OR NARROWS THOSE POLICIES, THIS ASSERTION FAILS: delete it and say so.');
select is((select string_agg(r.name, ', ' order by r.hierarchy_level) from public.roles r
            where public.trz_outside_party_role(r.name)
              and exists (select 1 from public.role_permissions rp where rp.role=r.name
                           and rp.permission::text = any(array['costs.view','vendors.view','vendors.manage','partners.manage']))),
  'shipper_account_manager, shipper_procurement_manager, shipper_operations_coordinator, customer',
  'VEN-02: and it is FOUR roles, not one - the three shipper_* seats are in the same state as `customer`, which the handover did not name');
select is((select string_agg(r.name, ',' order by r.name) from public.roles r where public.trz_outside_party_role(r.name)),
          (select string_agg(r.name, ',' order by r.name) from public.roles r
            where r.name in ('customer','partner','subcontractor','vendor') or r.name like 'shipper\_%'),
  'VEN-03: trz_outside_party_role names EXACTLY the set migration 061''s AT-COM-017 apply-time guard names. Two lists that must agree and are written in two files is how they drift; this is the assertion instead of a third list.');
select is((select count(*)::int from public.trz_assignable_roles(makerkit.get_account_id_by_slug('rlteam'))
            where assignable and public.trz_outside_party_role(role_name)), 0,
  'VEN-04: management is offered NONE of them...');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'customer') $$,
  '42501', null,
  'VEN-05: ...and the WRITE refuses it independently, so hiding the option is not what is doing the work');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'outsider@test.com', 'customer') $$,
  '42501', null, 'VEN-06: the invite path refuses it too');
-- the coordinator's specific worry: an OWNER out-ranks everything, so hierarchy alone stops nobody.
select makerkit.authenticate_as('rl_owner');
select ok((select public.has_more_elevated_role(tests.get_supabase_uid('rl_owner'),
                                                makerkit.get_account_id_by_slug('rlteam'), 'customer'::varchar)),
  'VEN-07: an OWNER out-ranks `customer` - so the hierarchy predicate alone answers "yes, go ahead", which is exactly why the outside-party rule is checked BEFORE it');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'customer') $$,
  '42501', null,
  'VEN-08: and the owner is refused anyway. Seniority does not convert an outside party into an inside one.');
select is((select string_agg(r.name, ', ' order by r.hierarchy_level) from public.roles r
            where exists (select 1 from public.role_permissions rp where rp.role=r.name and rp.permission::text='vendors.view')
              and not exists (select 1 from public.role_permissions rp where rp.role=r.name
                               and rp.permission::text = any(array['costs.view','vendors.manage','partners.manage']))),
  'member, shipper_operations_coordinator, customer',
  'VEN-09: THE MEASUREMENT FOR THE ROOT FIX, recorded here so whoever takes it does not have to re-derive it. Dropping `vendors.view` from migration 064''s cost gates would remove cost visibility from exactly these three roles and no others - the platform default `member` (which is what a field seat WAS before migration 061, and how a driver read 122 cost lines), and two outside parties. All nine roles that should see cost hold costs.view / vendors.manage / partners.manage and keep it. That is the blast radius, and it is the three roles that ARE the defect.');
select makerkit.authenticate_as('rl_mgmt');

-- ── 3c · THE SAME RULE, APPLIED TO THE CALLER ───────────────────────────────────────────────
-- TRZ-CFG reported that `settings.manage` is held by ten roles including `vendor` and
-- `subcontractor`. That prompted the obvious question about the three permissions THIS surface
-- gates on, and the answer is the same shape: a permission's NAME implies a boundary its grant list
-- does not enforce.
set local role postgres;
select is((select string_agg(r.name, ', ' order by r.hierarchy_level) from public.roles r
            where public.trz_outside_party_role(r.name)
              and exists (select 1 from public.role_permissions rp where rp.role=r.name
                           and rp.permission::text in ('members.manage','roles.manage','invites.manage'))),
  'shipper_account_manager, shipper_procurement_manager',
  'CLR-01: KNOWN AND UNFIXED AT THE ROOT - two OUTSIDE-PARTY roles hold membership-administration permissions on this platform. shipper_account_manager (19) holds members.manage AND roles.manage AND invites.manage; shipper_procurement_manager (20) holds invites.manage. So a permission check alone is not the rule for this surface.');
select is((select count(*)::int from public.role_permissions
            where role='shipper_account_manager'
              and permission::text in ('members.manage','roles.manage','invites.manage')), 3,
  'CLR-02: shipper_account_manager holds all three');
-- ...so the gate asks a second question. Seat an outside party by hand - which this surface will
-- not do, but the platform's own path still will - and it is refused for WHO IT IS, not for what
-- it holds.
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('rl_invitee'), makerkit.get_account_id_by_slug('rlteam'), 'shipper_account_manager')
on conflict (user_id, account_id) do update set account_role = 'shipper_account_manager';
select ok((select public.has_permission(tests.get_supabase_uid('rl_invitee'),
                                        makerkit.get_account_id_by_slug('rlteam'),
                                        'members.manage'::public.app_permissions)),
  'CLR-03: that seat DOES hold members.manage - the platform says so');
select makerkit.authenticate_as('rl_invitee');
select throws_ok($$ select * from public.trz_account_members(makerkit.get_account_id_by_slug('rlteam')) $$,
  '42501', null,
  'CLR-04: ...and is refused the directory anyway, for being an outside party rather than for lacking a permission');
select throws_ok($$
  select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('rlteam'),
                                           tests.get_supabase_uid('rl_driver'), 'lsp_driver') $$,
  '42501', null,
  'CLR-05: cannot change a role - which without this rule it could, for the three field roles at levels 25-27 that a level-19 seat out-ranks');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'outsider2@test.com', 'lsp_driver') $$,
  '42501', null, 'CLR-06: and cannot invite anybody into them either');
set local role postgres;
delete from public.accounts_memberships
 where account_id = makerkit.get_account_id_by_slug('rlteam')
   and user_id = tests.get_supabase_uid('rl_invitee');
select makerkit.authenticate_as('rl_mgmt');

-- ── 4 · THE PLATFORM GAP THIS LANE CLOSES, recorded as a fact ───────────────────────────────
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='public' and p.proname='can_action_account_member' and p.pronargs = 2), 1,
  'GAP-01: KNOWN FACT - can_action_account_member takes exactly TWO arguments (account, target user). There is nowhere to pass the role being granted, so the platform''s role-change path cannot check it. Measured consequence before dom136: management -> driver -> `owner` succeeded through that path. Closed by dom136 (TRZ-032), which routes the platform''s role change through update_account_member_role and checks the new role there (plt_member_role_change_gate.test.sql RC-01). The two-argument shape is still a fact, so this stays pinned.');
select ok((select public.can_action_account_member(makerkit.get_account_id_by_slug('rlteam'),
                                                   tests.get_supabase_uid('rl_driver'))),
  'GAP-02: KNOWN FACT - and it answers TRUE for management against a driver, which was all the platform''s path asked before dom136');

-- ── 5 · INVITATIONS ─────────────────────────────────────────────────────────────────────────
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'esc@test.com', 'owner') $$,
  '42501', null, 'INV-01: management cannot invite anybody into `owner`');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'esc@test.com', 'lsp_account_manager') $$,
  '42501', null, 'INV-02: nor into a role above its own level');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'rl_driver@test.com', 'lsp_driver') $$,
  '23505', null, 'INV-03: nor somebody who already holds a seat here');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'), 'not-an-address', 'lsp_driver') $$,
  '23514', null, 'INV-04: nor a string that is not an email address');
select lives_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'),
                                         'rl_invitee@test.com', 'lsp_airport_staff', 'pgTAP') $$,
  'INV-05: and CAN invite into a role it out-ranks');
select is((select role::text from public.invitations
            where account_id = makerkit.get_account_id_by_slug('rlteam') and email='rl_invitee@test.com'),
  'lsp_airport_staff',
  'INV-06: the row lands in the PLATFORM''s public.invitations, with the named role - not in a second invitations table of our own');
select throws_ok($$
  select * from public.trz_invite_member(makerkit.get_account_id_by_slug('rlteam'),
                                         'rl_invitee@test.com', 'lsp_driver') $$,
  '23505', null, 'INV-07: and a second invitation to the same address is refused with a sentence rather than a constraint name');
select is((select count(*)::int from public.trz_account_invitations(makerkit.get_account_id_by_slug('rlteam'))), 1,
  'INV-08: the directory shows it');
-- the token is a credential; the directory must not carry it
select is((select count(*)::int from information_schema.columns
            where table_schema='public' and table_name='invitations' and column_name='invite_token'), 1,
  'INV-09: public.invitations DOES carry invite_token...');
select is((select count(*)::int from pg_proc p
            join pg_namespace n on n.oid = p.pronamespace
            where n.nspname='public' and p.proname='trz_account_invitations'
              and pg_get_function_result(p.oid) like '%invite_token%'), 0,
  'INV-10: ...and trz_account_invitations deliberately does not return it. A directory is not a place to leave credentials lying; since dom135 the call that creates the invitation does not hand it back either (plt_invitation_token_and_role_gate.test.sql TOK-05).');

-- the platform's own accept, unchanged, is what puts the invitee in the seat
set local role postgres;
select lives_ok($$
  select public.accept_invitation(
    (select invite_token from public.invitations
      where account_id = makerkit.get_account_id_by_slug('rlteam') and email='rl_invitee@test.com'),
    tests.get_supabase_uid('rl_invitee')) $$,
  'INV-11: public.accept_invitation - the PLATFORM''s function, not one of ours - consumes the row');
select is((select account_role from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('rlteam')
              and user_id = tests.get_supabase_uid('rl_invitee')), 'lsp_airport_staff',
  'INV-12: and the invitee lands on exactly the role they were invited into. That is the whole of AT-PLT-013''s invite half, proved end to end.');
select is((select count(*)::int from public.invitations
            where account_id = makerkit.get_account_id_by_slug('rlteam') and email='rl_invitee@test.com'), 0,
  'INV-13: the invitation is consumed, so the token cannot be replayed');

-- ── 6 · THE AUDIT TRAIL · and the proof that "zero rows" means refused ──────────────────────
select makerkit.authenticate_as('rl_mgmt');
select cmp_ok((select count(*)::int from public.trz_membership_audit
                where account_id = makerkit.get_account_id_by_slug('rlteam')), '>=', 2,
  'AUD-01: management reads the history - the role change from MGT-01 and the invitation from INV-05');
select is((select to_role from public.trz_membership_audit
            where account_id = makerkit.get_account_id_by_slug('rlteam') and action='role_changed'
            order by id desc limit 1), 'lsp_delivery_staff',
  'AUD-02: with the role that was granted');
select makerkit.authenticate_as('rl_driver');
select is((select count(*)::int from public.trz_membership_audit), 0,
  'AUD-03: and a field seat reads ZERO of it - which means something only because AUD-01 just proved the table is not empty');
select makerkit.authenticate_as('rl_other');
select is((select count(*)::int from public.trz_membership_audit), 0,
  'AUD-04: as does the other tenant''s owner');

-- ── 7 · THE PERSONA FOLLOWS THE ROLE ────────────────────────────────────────────────────────
-- Migration 062 made field_personas a projection of the platform role and put a trigger on it that
-- refuses a contradiction. A role change that left the persona behind would produce drift; this is
-- the assertion that it does not.
set local role postgres;
insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash)
values (makerkit.get_account_id_by_slug('rlteam'), tests.get_supabase_uid('rl_airport'), 'airport',
        'Rl Airport', 'rl_airport_persona', encode(digest('x','sha256'),'hex'));
select makerkit.authenticate_as('rl_mgmt');
select is((select persona_after::text from public.trz_set_member_role(
             makerkit.get_account_id_by_slug('rlteam'), tests.get_supabase_uid('rl_airport'),
             'lsp_delivery_staff', 'pgTAP: persona follows role')), 'delivery',
  'PSN-01: re-seating an airport hand as delivery moves the demo persona with them...');
set local role postgres;
select is((select persona::text from public.field_personas
            where user_id = tests.get_supabase_uid('rl_airport')), 'delivery',
  'PSN-02: ...in the field_personas row itself');
-- The account is NAMED, and the `set local role postgres` above is the reason it has to be: that
-- statement changes the role and does NOT clear request.jwt.claims, so auth.uid() is still rl_mgmt
-- and dom114's gate sees an end-user session. rl_mgmt is lsp_management, which holds members.manage
-- and roles.manage (dom061), so this is the real administrative call rather than a test-only escape.
select is((select count(*)::int from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('rlteam'))
            where account_id = makerkit.get_account_id_by_slug('rlteam')), 0,
  'PSN-03: so the change creates no drift. Without this the screen would manufacture, on every use, exactly the state migration 062 exists to detect.');

-- ── 8 · TWO PLATFORM FACTS THIS LANE DOES NOT CHANGE ────────────────────────────────────────
-- SELF-01..03 · the one membership change a handset CAN make, and the defect underneath it.
--
-- The policy is  using (user_id = (select auth.uid()) OR can_action_account_member(account_id, user_id))
-- and can_action_account_member RAISES instead of returning false. A raising function inside an OR
-- in a USING clause makes the VERDICT DEPEND ON THE PLAN: RLS quals are security-barrier quals and
-- run before the caller's own WHERE clause UNLESS that clause is leakproof, in which case the
-- planner may push it down first. So the same delete, of the same row, by the same caller, succeeds
-- or dies according to how the row was named. Measured on one seeded database, one session:
--     delete ... where user_id = '<literal uuid>'              -> DELETE 1   (uuid_eq is leakproof)
--     delete ... where user_id = tests.get_supabase_uid('ravi')-> ERROR      (plpgsql fn is not)
-- and the error is "You do not have permission to action a member from this account", which is
-- about a DIFFERENT member - the policy having been evaluated against somebody else's row first.
select makerkit.authenticate_as('rl_driver');
select lives_ok($$
  delete from public.accounts_memberships
   where account_id = (select id from public.accounts where slug='rlteam')
     and user_id = (select auth.uid()) $$,
  'SELF-01: KNOWN AND UNCHANGED - a driver CAN delete his own membership when the row is named by a predicate the planner may push below the RLS barrier. The platform''s accounts_memberships_delete policy reads `user_id = auth.uid() OR can_action_account_member(...)`, and the first clause is Makerkit''s "leave team". It is not an escalation - it strictly reduces his authority - but it IS a membership change made from a handset, and a driver who leaves the tenant mid-shift is a support call. The demo API exposes no route for it and this lane does not close it: a restrictive policy on a PLATFORM table shared with every other tenant is not blast-testable here. WHEN SOMEBODY CLOSES THIS, THIS ASSERTION FAILS: delete it and say so.');
select throws_ok($$
  delete from public.accounts_memberships
   where account_id = makerkit.get_account_id_by_slug('rlteam')
     and user_id = tests.get_supabase_uid('rl_driver') $$,
  'P0001', 'You do not have permission to action a member from this account',
  'SELF-02: KNOWN DEFECT - and the SAME delete, of the SAME row, by the SAME session, DIES when the row is named with a non-leakproof predicate. can_action_account_member RAISES rather than returning false, and it sits in an OR inside a USING clause, so the policy is evaluated against other members'' rows before the caller''s own filter can exclude them. The verdict is a property of the query plan, not of the authorisation model.');
select is((select p.proleakproof from pg_proc p join pg_namespace n on n.oid=p.pronamespace
            where n.nspname='tests' and p.proname='get_supabase_uid'), false,
  'SELF-03: ...and here is the only difference between SELF-01 and SELF-02: tests.get_supabase_uid is not leakproof, so it cannot be pushed below the security barrier, while uuid_eq against a constant can. Nothing about authority changed between the two statements.');
set local role postgres;
-- SEQ-01 fired, exactly as it was armed to. It was written in wave 8 asserting that
-- public.invitations_id_seq granted USAGE to NEITHER authenticated NOR service_role, and it ended
-- with its own trigger: "WHEN THE BRIDGE OR THE SHIM GRANTS IT, THIS ASSERTION FAILS."
--
-- Wave 10 granted it. TRZ-GATE10 added `grant usage, select on all sequences in schema public to
-- anon, authenticated, service_role` to the clean-room's step 5, because the platform's own 26
-- suites could not run without it - four of them insert into tables whose sequences were never
-- granted. That is a legitimate harness change and this assertion noticing it, two waves later
-- and from a different lane, is the assertion doing its whole job.
--
-- So it is rewritten to the new truth rather than deleted, and it keeps a trigger of its own in
-- the other direction. What the change UNBLOCKED is the part worth carrying: wave 8's finding was
-- that "neither the platform's invite path nor its dropped policy has ever once been exercised in
-- this clean-room", because the INSERT died on the sequence before any policy was consulted. That
-- is no longer true. The invite path is now reachable, which means its policy behaviour is newly
-- testable and, as of this wave, still untested.
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relkind='S' and c.relname='invitations_id_seq'
              and has_sequence_privilege('authenticated', c.oid, 'USAGE')
              and has_sequence_privilege('service_role',  c.oid, 'USAGE')), 1,
  'SEQ-01: CHANGED 23 Aug BY TRZ-GATE10, and this assertion is the inverse of the one it replaces. It used to read "public.invitations_id_seq grants USAGE to NEITHER authenticated NOR service_role on a from-scratch build", and ended "WHEN THE BRIDGE OR THE SHIM GRANTS IT, THIS ASSERTION FAILS." The harness now grants it: cleanroom-verify.sh step 5 does `grant usage, select on all sequences in schema public to anon, authenticated, service_role`, which is what a real Supabase project does through its bootstrap ALTER DEFAULT PRIVILEGES and what the old text named as the missing piece. The reason it was granted is that TWO of the platform''s own suites died on `permission denied for sequence invitations_id_seq` before their first assertion (AT-CRIT-015). The knowledge the old assertion carried is worth keeping and is why this is inverted rather than deleted: a plain INSERT into public.invitations hits the SEQUENCE before any policy is consulted, so if this grant is ever withdrawn the platform''s invite path stops being exercised at all and nothing else in the build would notice. GRANT-BRIDGE.sql still bridges TABLE privileges only; the sequence half lives in the harness. Migration 082''s function is SECURITY DEFINER and was unaffected either way. WHEN SOMEBODY WITHDRAWS THE GRANT, THIS ASSERTION FAILS.');

set local role postgres;
select * from finish();
ROLLBACK;
