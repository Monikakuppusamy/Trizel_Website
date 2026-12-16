-- 080 · TRZ-ROL · AT-PLT-013 · the READ half of role management: who holds which seat, which
-- invitations are outstanding, and which roles THIS caller may actually hand out.
--
-- WHY THIS FILE EXISTS AT ALL, given that migration 061 already made the five domestic roles real
-- platform roles. Because a role that exists and cannot be ASSIGNED by the client is a role we
-- assign for them, and Broekman cannot run their own UAT that way. Measured on
-- trizel_cleanroom_142815 before this lane:
--
--   packages/features/team-accounts/src/components/members/roles-data-provider.tsx
--   hard-codes, for an `lsp` account, the list
--     owner · lsp_account_manager · lsp_owner · lsp_operations_manager ·
--     lsp_billing_specialist · lsp_viewer · customer
--   NONE of the five roles migration 061 created is in it. The platform's own member-management
--   screen therefore cannot put anybody into lsp_management, lsp_accounts, lsp_driver,
--   lsp_airport_staff or lsp_delivery_staff — the five seats the client's brief §21 names.
--
-- The fix is not a longer hard-coded list. It is to DERIVE the list from the same hierarchy the
-- platform's own policies compare against, so a role added by a later migration is assignable the
-- day it exists and a role the caller does not out-rank is never offered.
--
-- WHAT IS REUSED AND NOT RE-INVENTED (this file adds no second answer to any of them):
--   public.roles / public.role_permissions          the matrix                     (platform)
--   public.accounts_memberships                     who holds what                 (platform)
--   public.invitations                              outstanding invitations        (platform)
--   public.has_permission / public.trz_has_any      "may this caller"              (platform / 061)
--   public.has_more_elevated_role
--   public.has_same_role_hierarchy_level            the hierarchy comparison       (platform)
--   public.can_action_account_member                "may I action this member"     (platform)
--   public.trz_personas_for_role                    role -> demo persona           (062)
--   public.trz_domestic_roles                       the client's own words         (061)
--
-- SECURITY DEFINER, DELIBERATELY, AND GATED INSIDE. These functions read auth.users for the email
-- address, which `authenticated` cannot select. Every one of them therefore asks
-- public.trz_has_any() for a membership-administration permission FIRST and raises 42501 naming the
-- permission when the caller does not hold it. A definer function that forgets its own gate is a
-- hole with a nice name, so migrations/tests/rol_membership_authority.test.sql asserts the refusal
-- for each of the five field roles rather than assuming it.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0 · THE PERMISSION SET, STATED ONCE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Reading the member directory is `members.manage` OR `roles.manage`: the two permissions the
-- platform itself uses for this surface (can_action_account_member asks members.manage; the invite
-- policy asked invites.manage). Both are on lsp_management and on no field role — migration 061
-- put them there precisely so Broekman can administer their own tenant.
create or replace function public.trz_membership_admin_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['members.manage','roles.manage']::text[] $$;
comment on function public.trz_membership_admin_permissions() is
  'AT-PLT-013 · the permissions that gate the member directory and the role-change path, named once so a route, a policy and a test cannot drift apart.';
revoke all on function public.trz_membership_admin_permissions() from public;
grant execute on function public.trz_membership_admin_permissions() to authenticated, service_role;

-- The refusal, in one place, in the sentence packages/domain/src/authz.ts already produces for the
-- HTTP layer: "You need one of a, b on this account to <what>." One shape, so the negative suite
-- asserts one pattern and an operator reads one kind of sentence whether the refusal came from a
-- route or from the database underneath it.
create or replace function public.trz_require_any(p_account uuid, p_permissions text[], p_what text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.trz_has_any(p_account, p_permissions) then
    raise exception using
      errcode = '42501',
      message = format('You need one of %s on this account to %s.',
                       array_to_string(p_permissions, ', '), p_what);
  end if;
end $$;
comment on function public.trz_require_any(uuid, text[], text) is
  'AT-PLT-013 · the database-side twin of packages/domain/src/authz.ts requireAny: raises 42501 with a sentence that NAMES the permission, so a refusal from a policy reads like a refusal from a route.';
revoke all on function public.trz_require_any(uuid, text[], text) from public;
grant execute on function public.trz_require_any(uuid, text[], text) to authenticated, service_role;

-- THE SAME RULE, APPLIED TO THE CALLER RATHER THAN THE TARGET.
--
-- Found by measurement after TRZ-CFG reported that `settings.manage` is held by ten roles including
-- `vendor` and `subcontractor` - two lanes having now found a permission whose NAME implies a
-- boundary its grant list does not enforce. The obvious next question was whether the three
-- permissions THIS surface gates on are in the same state. They are:
--
--   members.manage  ->  owner · invoice_admin · lsp_account_manager · lsp_owner · lsp_management
--                       · shipper_account_manager (19)
--   roles.manage    ->  owner · lsp_account_manager · lsp_owner · lsp_management
--                       · shipper_account_manager (19)
--   invites.manage  ->  owner · member (2) · lsp_account_manager · lsp_owner · lsp_management
--                       · shipper_account_manager (19) · shipper_procurement_manager (20)
--
-- `shipper_account_manager` holds ALL THREE. So a permission check alone is not the whole rule: a
-- seat holding that role on the operator's account would pass it, and could then grant the three
-- field roles (25-27, the only ones a level-19 seat out-ranks) and invite people into them. The
-- outside-party rule above stops such a seat being CREATED through this surface; it cannot stop one
-- that already exists, because this lane deliberately does not change the platform's own
-- role-change path (see migration 081's header - leaving it intact is what keeps the measurement
-- there reproducible).
--
-- So the gate asks TWO questions, not one: does the caller hold the permission, AND is the caller
-- on the inside. Neither implies the other, and the second is the one the grant lists do not carry.
create or replace function public.trz_require_membership_admin(
  p_account uuid, p_permissions text[], p_what text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_role text;
begin
  select m.account_role into v_role
    from public.accounts_memberships m
   where m.account_id = p_account and m.user_id = (select auth.uid());

  if v_role is not null and public.trz_outside_party_role(v_role) then
    raise exception using
      errcode = '42501',
      message = format(
        'Your seat on this account is %L, a role held by a party OUTSIDE the logistics operator. It may not %s, whatever permissions that role happens to carry on this platform.',
        v_role, p_what);
  end if;

  perform public.trz_require_any(p_account, p_permissions, p_what);
end $$;
comment on function public.trz_require_membership_admin(uuid, text[], text) is
  'AT-PLT-013 · the membership-administration gate: the caller must hold the permission AND not be an outside party. shipper_account_manager holds members.manage, roles.manage AND invites.manage on this platform, so the permission check alone is not the rule.';
revoke all on function public.trz_require_membership_admin(uuid, text[], text) from public;
grant execute on function public.trz_require_membership_admin(uuid, text[], text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0b · A PARTY OUTSIDE THE OPERATOR DOES NOT GET A SEAT INSIDE IT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- HANDED TO THIS LANE BY TRZ-VEN, wave 7, and verified here before acting on it. Measured on
-- trizel_cleanroom_142815:
--
--   select permission from role_permissions where role='customer'
--     -> analytics.view · rate_cards.view · vendors.view
--
-- and every cost gate in migration 064 accepts `vendors.view`. So a seat holding the platform role
-- `customer` ON THE OPERATOR'S OWN ACCOUNT reads partner_vendors, vendor_rates, lr_cost_lines,
-- rpt_cost_facts and trz_vendor_detail - the entire buy side, which is the one thing docs/01 §10
-- and AT-COM-017 say a customer must never reach. The same probe finds THREE MORE in the same
-- state, which TRZ-VEN's report did not name:
--
--   shipper_account_manager (19) · shipper_procurement_manager (20) ·
--   shipper_operations_coordinator (21) · customer (24)
--
-- It is not a live leak today: no portal principal holds a membership on the LSP's account at all
-- (ADR-013 - a customer principal holds `owner` on its OWN account), so nothing currently sits in
-- that seat. The data layout is covering for the model. What makes it this lane's problem is that
-- the seat is ONE INVITE AWAY from the screen being built here: `customer` is hierarchy level 24
-- and `lsp_management` is 16, so before this function the invite path and the role-change path both
-- answered "yes, you may grant that". Measured, before this block existed: trz_assignable_roles
-- returned assignable=true for customer and for all five shipper_* roles.
--
-- WHAT THIS CLOSES AND WHAT IT DOES NOT. It closes the door this lane opened: no outside-party role
-- is grantable through this surface, and the refusal is PROVED rather than the option hidden - the
-- role is still returned by trz_assignable_roles, marked not-assignable with the reason, and the
-- write path raises 42501 whether or not any screen ever read that flag.
-- It does NOT narrow migration 064's permission arrays, which is the root fix. See the follow-up
-- note in migration 081 for the measurement that makes that fix safe.
--
-- The SET is not invented here. It is the same set migration 061's AT-COM-017 apply-time guard
-- names when it refuses to let costs.view reach a customer-facing role, and
-- migrations/tests/rol_membership_authority.test.sql asserts the two agree, so they cannot drift.
create or replace function public.trz_outside_party_role(p_role text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_role in ('customer','partner','subcontractor','vendor')
      or p_role like 'shipper\_%';
$$;
comment on function public.trz_outside_party_role(text) is
  'AT-PLT-013 / AT-COM-017 · true for a role held by a party OUTSIDE the logistics operator. Such a role is never a seat on the operator''s own account (ADR-013): a customer principal holds `owner` on its own account and no membership here. The same set migration 061''s AT-COM-017 guard names.';
revoke all on function public.trz_outside_party_role(text) from public;
grant execute on function public.trz_outside_party_role(text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0c · MAY THIS CALLER GRANT THIS ROLE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Split out from the write so it is askable by a screen, by a test and by the write itself, and
-- so the three cannot disagree. Returns the refusal SENTENCE, or null when the answer is yes.
create or replace function public.trz_role_grant_refusal(p_account uuid, p_role text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.roles where name = p_role) then
    return format('%L is not a role on this platform.', p_role);
  end if;
  -- `owner` is the account-owner seat. The platform moves it with
  -- public.transfer_team_account_ownership behind a one-time code (transferOwnershipAction), and it
  -- is the seat kit.prevent_account_owner_membership_delete exists to protect. Granting it through
  -- a role change would put a second owner-role holder on the account without any of that, so this
  -- path refuses it outright - for the primary owner too, who has the proper path available.
  if p_role = 'owner' then
    return 'Ownership is transferred, not granted. Use the platform''s ownership transfer, which requires a one-time code; this path will not hand out the owner role.';
  end if;
  -- A PARTY OUTSIDE THE OPERATOR DOES NOT GET A SEAT INSIDE IT (see trz_outside_party_role above).
  -- This is checked BEFORE the hierarchy question on purpose: `customer` is level 24 and every LSP
  -- desk role out-ranks it, so the hierarchy question answers "yes, go ahead" and would hand a seat
  -- that reads the whole buy side to an outside party. Hierarchy is about seniority; this is about
  -- which side of the counter somebody stands on, and no amount of seniority converts one into the
  -- other.
  if public.trz_outside_party_role(p_role) then
    return format(
      'You cannot seat anybody as %L on this account: that role belongs to a party OUTSIDE the logistics operator. A customer principal holds `owner` on their OWN account and no membership here (ADR-013), and on this platform %L carries vendors.view, which every cost policy accepts - so the seat would read the partner network, the buy rates and the cost lines.',
      p_role, p_role);
  end if;
  -- THE PLATFORM'S OWN INVITE PREDICATE, applied to the role change. Both halves are the platform's
  -- functions, unmodified.
  if public.has_more_elevated_role((select auth.uid()), p_account, p_role::varchar) then
    return null;
  end if;
  if public.has_same_role_hierarchy_level((select auth.uid()), p_account, p_role::varchar) then
    return null;
  end if;
  return format(
    'You cannot grant %L: it sits at hierarchy level %s and your own seat is at level %s. A seat may only grant a role at or below its own level.',
    p_role,
    (select hierarchy_level from public.roles where name = p_role),
    coalesce((select r.hierarchy_level from public.accounts_memberships m
                join public.roles r on r.name = m.account_role
               where m.account_id = p_account and m.user_id = (select auth.uid()))::text,
             'none (you hold no seat on this account)'));
end $$;
comment on function public.trz_role_grant_refusal(uuid, text) is
  'AT-PLT-013 · null when the caller may grant this role, otherwise the sentence saying why not. The predicate is the platform''s own invite predicate (has_more_elevated_role OR has_same_role_hierarchy_level) applied to the role-change path, which the platform leaves unchecked.';
revoke all on function public.trz_role_grant_refusal(uuid, text) from public;
grant execute on function public.trz_role_grant_refusal(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE MEMBER DIRECTORY
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `can_action` is the platform's own can_action_account_member, captured per row rather than left
-- for the screen to guess: it is the function the platform's role-change path calls, so a row that
-- says "you cannot action this person" is stating the same fact the write path will state.
-- It RAISES rather than returning false, so it is called inside a sub-block and the reason kept.
create or replace function public.trz_account_members(p_account uuid)
returns table (
  user_id           uuid,
  email             text,
  display_name      text,
  account_role      text,
  hierarchy_level   int,
  role_display_name text,
  persona           public.field_persona,
  accepted_personas public.field_persona[],
  persona_agrees    boolean,
  permission_count  int,
  is_primary_owner  boolean,
  is_self           boolean,
  can_action        boolean,
  cannot_action_because text,
  member_since      timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
  v_can boolean;
  v_why text;
begin
  perform public.trz_require_membership_admin(p_account, public.trz_membership_admin_permissions(),
                                             'see who holds which seat');
  for r in
    select m.user_id as uid, m.account_role as role, m.created_at as since,
           u.email::text as mail,
           fp.display_name as fp_name, fp.persona as fp_persona,
           ro.hierarchy_level as lvl,
           d.display_name as role_label,
           (a.primary_owner_user_id = m.user_id) as prim
      from public.accounts_memberships m
      join public.accounts a               on a.id = m.account_id
      join public.roles ro                 on ro.name = m.account_role
      left join auth.users u               on u.id = m.user_id
      left join public.trz_domestic_roles d on d.role_name = m.account_role
      left join public.field_personas fp    on fp.user_id = m.user_id and fp.account_id = m.account_id
     where m.account_id = p_account
     order by ro.hierarchy_level, coalesce(fp.display_name, u.email::text)
  loop
    begin
      v_can := public.can_action_account_member(p_account, r.uid);
      v_why := null;
    exception when others then
      v_can := false;
      v_why := sqlerrm;
    end;

    user_id           := r.uid;
    email             := r.mail;
    -- A seat with no field persona is a real and unremarkable state (the account owner, typically).
    -- Fall back to the email local part rather than to a uuid: an identifier in a person-picker is
    -- noise, and PLT's /plt/roles already established the "coalesce to a sentence" habit.
    display_name      := coalesce(r.fp_name, split_part(coalesce(r.mail,'unknown'), '@', 1));
    account_role      := r.role;
    hierarchy_level   := r.lvl;
    role_display_name := r.role_label;
    persona           := r.fp_persona;
    accepted_personas := public.trz_personas_for_role(r.role);
    -- null persona is not disagreement: there is nothing to disagree. It is `true` only when a
    -- persona exists AND the role accepts it.
    persona_agrees    := r.fp_persona is null
                         or r.fp_persona = any (public.trz_personas_for_role(r.role));
    permission_count  := (select count(*)::int from public.role_permissions rp where rp.role = r.role);
    is_primary_owner  := r.prim;
    is_self           := (r.uid = (select auth.uid()));
    can_action        := v_can;
    cannot_action_because := v_why;
    member_since      := r.since;
    return next;
  end loop;
end $$;
comment on function public.trz_account_members(uuid) is
  'AT-PLT-013 · every seat on the account with the role it holds, the persona that role projects to, and the platform''s OWN verdict (can_action_account_member) on whether the caller may change it. Gated on members.manage / roles.manage; raises 42501 naming the permission.';
revoke all on function public.trz_account_members(uuid) from public;
grant execute on function public.trz_account_members(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · WHAT THIS CALLER MAY ACTUALLY HAND OUT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- EVERY role is returned, with a verdict and a reason, not just the assignable ones. A picker that
-- silently omits `owner` teaches nobody why; one that shows it greyed out with "ownership is
-- transferred, not granted" answers the question before it is asked. It is also the honest shape
-- for a screen whose whole subject is authority.
--
-- The predicate is the platform's own, and deliberately the one the platform applies to INVITES:
--     has_more_elevated_role(caller, account, role) OR has_same_role_hierarchy_level(caller, account, role)
-- Same level is allowed because the platform allows it on the invite path (20221215192558_schema.sql
-- invitations_create_self) and a management seat that cannot appoint a second management seat cannot
-- cover its own leave. What the platform does NOT apply this predicate to is the ROLE CHANGE path -
-- see migration 081, which is where that gap is closed and measured.
-- NOTE ON ORDER: the body calls public.trz_role_grant_refusal, which migration 081 creates.
-- Postgres does not resolve function bodies at CREATE time for language sql with a body string, but
-- it DOES for a standard-conforming SQL body, so this is written as a quoted body deliberately and
-- migration 081 must apply before this function is CALLED. The clean-room applies 080 then 081 in
-- one ordered pass (SESSIONS.md rule 9), and rol_membership_authority.test.sql calls it, so a
-- broken order fails there rather than in production.
create or replace function public.trz_assignable_roles(p_account uuid)
returns table (
  role_name        text,
  hierarchy_level  int,
  display_name     text,
  client_source    text,
  surface          text,
  is_domestic      boolean,
  permission_count int,
  people           int,
  assignable       boolean,
  reason           text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- RAISES rather than returning an empty list, and the difference was found by deliberately
  -- removing the route-level check (SESSIONS.md rule 12) and watching GET /rol/invitations answer a
  -- driver 200 with an empty body. No data leaked - the filter held - but the STATUS was wrong, and
  -- a surface where some functions refuse and others quietly return nothing is one where the two
  -- layers cannot be checked against each other. Every function on this surface now refuses the
  -- same way, so the database alone is a sufficient gate and the route check is the explanation.
  perform public.trz_require_membership_admin(p_account, public.trz_membership_admin_permissions(),
                                             'see which roles you may assign');
  -- Explicit ::text casts, and they are not decoration: public.roles.name is varchar(50), the OUT
  -- column is text, and `language sql` coerced that silently while plpgsql's RETURN QUERY refuses
  -- with "structure of query does not match function result type". Stricter is better here.
  return query
  select r.name::text,
         r.hierarchy_level,
         coalesce(d.display_name, r.name::text),
         d.client_source,
         d.surface,
         (d.role_name is not null),
         (select count(*)::int from public.role_permissions rp where rp.role = r.name),
         (select count(*)::int from public.accounts_memberships m
           where m.account_id = p_account and m.account_role = r.name),
         -- One expression, not two: the flag and the sentence are the same decision, and
         -- public.trz_role_grant_refusal is what both of them and the WRITE path ask, so a screen
         -- can never offer something the write would refuse.
         (public.trz_role_grant_refusal(p_account, r.name) is null),
         coalesce(public.trz_role_grant_refusal(p_account, r.name),
                  case when public.has_same_role_hierarchy_level((select auth.uid()), p_account, r.name::varchar)
                       then 'Same level as your own seat, which the platform permits on the invite path.'
                       else 'Your seat out-ranks this role.' end)
    from public.roles r
    left join public.trz_domestic_roles d on d.role_name = r.name
   order by r.hierarchy_level;
end $$;
comment on function public.trz_assignable_roles(uuid) is
  'AT-PLT-013 · every platform role with this caller''s own verdict on whether they may assign it, DERIVED from the hierarchy the platform''s policies compare against - not a hard-coded list. Returns no rows at all to a caller with no membership-administration permission.';
revoke all on function public.trz_assignable_roles(uuid) from public;
grant execute on function public.trz_assignable_roles(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · OUTSTANDING INVITATIONS
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- public.invitations carries a SELECT policy (`invitations_read_self`: has_role_on_account) which
-- would let any seat on the account - including a driver - read every pending invitation and its
-- role. This function is the surface the admin screen uses and it asks for a membership permission
-- first, so the screen is narrower than the table. It does NOT return invite_token: a token is a
-- credential, and a directory is not the place to hand one out.
create or replace function public.trz_account_invitations(p_account uuid)
returns table (
  id            int,
  email         text,
  role          text,
  role_display  text,
  hierarchy_level int,
  invited_by    text,
  created_at    timestamptz,
  expires_at    timestamptz,
  is_expired    boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.trz_require_membership_admin(p_account, public.trz_membership_admin_permissions(),
                                             'read the outstanding invitations');
  return query
  select i.id, i.email::text, i.role::text,
         coalesce(d.display_name, i.role::text),
         ro.hierarchy_level,
         coalesce(fp.display_name, split_part(coalesce(u.email::text,'unknown'), '@', 1)),
         i.created_at, i.expires_at,
         (i.expires_at < now())
    from public.invitations i
    join public.roles ro                  on ro.name = i.role
    left join public.trz_domestic_roles d on d.role_name = i.role
    left join auth.users u                on u.id = i.invited_by
    left join public.field_personas fp     on fp.user_id = i.invited_by and fp.account_id = i.account_id
   where i.account_id = p_account
   order by i.created_at desc;
end $$;
comment on function public.trz_account_invitations(uuid) is
  'AT-PLT-013 · the outstanding invitations for an account, WITHOUT invite_token (a token is a credential). Returns no rows to a caller without members.manage / roles.manage, which is narrower than the platform''s own invitations_read_self policy.';
revoke all on function public.trz_account_invitations(uuid) from public;
grant execute on function public.trz_account_invitations(uuid) to authenticated, service_role;
