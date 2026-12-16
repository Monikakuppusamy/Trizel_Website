-- dom141 · TRZ-318 · each tenant family keeps its own role ladder, so an outside party can never outrank a seat inside it.
--
-- THE RULE. On any account, a role held by a party outside that account's family ranks below every role inside it, and
-- roles on the same side keep the order they always had. public.roles.hierarchy_level is ONE global ladder (lower is more
-- senior) shared by every kind of account; the clean-room catalogue (3 Nov 2026) reads:
--     1 owner · 2 member · 4-7 invoice_* · 8 partner · 9 subcontractor · 10 vendor · 11-17 lsp_* desk seats
--     · 19-23 shipper_* · 24 customer · 25-27 lsp_driver, lsp_airport_staff, lsp_delivery_staff
-- and which side of the counter a role stands on depends on the ACCOUNT it is held on, which one global number cannot say.
-- So the platform's hierarchy checks now compare a rank read on the account (THE FIX, below) instead of the raw level.
--
-- WHERE THE RULE HOLDS TODAY. Fully on accounts typed 'lsp'. On an LSP tenant left with the default type 'shipper' (the
-- domestic demo tenant `Broekman Demo` among them), shipper_* roles cannot be told apart from a real shipper's own seats,
-- so they keep their raw level there (next paragraph). The rule reaches those tenants once they carry account_type 'lsp';
-- that is tenant provisioning and TRZ-071, not this file.
--
-- THE FIX. A role's rank is now read on a given account, by public.trz_role_rank(account, role):
--   * a role INSIDE the account's family keeps its hierarchy_level, unchanged;
--   * a role OUTSIDE it ranks 1000 + hierarchy_level: below every inside seat, in the same order among themselves.
-- Outside, per public.trz_outside_role_on_account:
--   customer, partner, subcontractor, vendor   on every account: relationship roles, held only by a party from another
--                                              tenant, whatever the account (dom080's outside set, less shipper_*);
--   shipper_*                                  on an account whose account_type is 'lsp'.
--
-- WHY NOT lsp_* ON A 'shipper' ACCOUNT, which is the mirror case. Because 'shipper' does not reliably mean a shipper:
-- accounts.account_type is NOT NULL DEFAULT 'shipper' (20250708120001), and an account made by create_team_account takes
-- the default. Measured in the clean room (3 Nov 2026): the domestic demo tenant `Broekman Demo` is created that way, so it
-- is an LSP tenant typed 'shipper', and the first draft of this file, which treated lsp_* as outside on a 'shipper'
-- account, demoted every LSP seat on it below `member` and the invoice roles (rolNegativePaths, step 8j). 'lsp', by
-- contrast, is only ever set on purpose (create_lsp_account, the create_lsp_account_policy INSERT check). So the shipper
-- half of the ladder is read from the relationship roles alone until LSP tenants carry account_type 'lsp'; then the
-- mirror rule can be added here in one line. That data fix belongs with tenant provisioning and TRZ-071.
--
-- WHAT USES IT. The four platform functions that compare ranks are re-pointed at trz_role_rank, keeping their signatures,
-- their grants and every other line of their bodies:
--   has_more_elevated_role, has_same_role_hierarchy_level   (invitation policies, dom080 trz_role_grant_refusal, dom081/082)
--   can_action_account_member                                (the membership delete policy, the members screen's actions)
--   get_account_members, team_account_workspace              (the role_hierarchy_level the members screen compares)
--   and, through has_more_elevated_role / has_same_role_hierarchy_level, dom135 invitations_update and dom136
--   update_account_member_role, which landed after this file was first written
-- so every existing caller gets the per-family ladder without being edited. can_action_account_member also keeps an
-- OUTSIDE caller (dom080's trz_outside_party_role, the set dom150 contains) to the comparison it made before this file, so
-- no outside seat gains removal power from the ladder, and it refuses a rank it cannot read. Sections 3, 3b and 4 amend
-- three domestic functions:
--   update_account_member_role (dom136)   a seat held in an outside role is not re-roled (trz_outside_seat_role_change_refused)
--   trz_set_member_role (dom081)           the same, through the same function
--   trz_role_grant_refusal (dom080)        quotes the rank it decided on, not the raw level
--
-- WHAT DOES NOT CHANGE. No row is written: public.roles, accounts_memberships and invitations are untouched, and
-- hierarchy_level keeps every value it had. Any two roles on the same side of an account compare exactly as before, so a
-- membership between inside seats (or between outside seats) is decided as it was. Only an inside-versus-outside
-- comparison changes, and always in the inside seat's favour. dom080's trz_outside_party_role (who may be SEATED on an
-- operator account) is a different question and is not touched. The mapping onto the seven generic roles is TRZ-071.
--
-- WHAT AN INSIDE SEAT GAINS, and what it does not. Ranking outside seats lower lets an inside seat with members.manage
-- remove a partner, subcontractor, vendor or customer seated on its own account (BEH-02, DEL-06), which it ranked below
-- before. It does not let it change such a seat's role: sections 3 and 3b refuse a role change on a seat held in an
-- outside role to every caller but the primary owner, on both role-change paths, so another tenant's user is never turned
-- into one of this account's own seats (REG-01, REG-04, SET-01 to SET-03; the primary owner, REG-02). An OUTSIDE caller
-- gains nothing: on an LSP tenant typed 'shipper' a shipper_* seat reads as inside on the ladder, so
-- can_action_account_member also holds it to the global comparison (BEH-09, DEL-01 to DEL-05).
-- Inviting into an outside role is unchanged in effect: dom135 refuses partner, subcontractor and vendor on every account,
-- and customer and shipper_* on an operator account, on the platform invite path and in invitations_update, and dom080
-- refuses them on the domestic paths.
--
-- The three new functions are SECURITY INVOKER with search_path pinned; every redefined function keeps the security mode it
-- had (team_account_workspace, update_account_member_role, trz_set_member_role and trz_role_grant_refusal stay SECURITY
-- DEFINER). trz_role_rank and trz_outside_role_on_account read only public.roles and the caller-visible account_type of
-- public.accounts; trz_outside_seat_role_change_refused reads the target's seat as well.
--
-- REVERSE. The generated reverse drops the three new functions only. It leaves the eight functions this file redefines: the
-- three domestic ones it attributes to dom136, dom081 and dom080 (their own reverses drop them), and the five platform ones
-- it lists as "unattributed", because the platform's functions are outside what it reads. Plpgsql bodies
-- record no dependency, so all eight stay and, with trz_role_rank gone, raise "function does not exist" on every call:
-- membership changes, invitations and the members screen fail CLOSED until the eight are restored. The rollback is
-- therefore: re-run their previous definitions (has_more_elevated_role, has_same_role_hierarchy_level,
-- can_action_account_member and get_account_members from 20221215192558_schema.sql; team_account_workspace from
-- 20250708120005_fix_all_type_mismatches.sql; update_account_member_role from dom136; trz_set_member_role from dom081;
-- trz_role_grant_refusal from dom080), THEN the generated reverse. Stated rather than discovered.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · WHICH SIDE OF THIS ACCOUNT A ROLE STANDS ON, AND ITS RANK HERE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_outside_role_on_account(p_account uuid, p_role text)
returns boolean
language sql
stable
set search_path = ''
as $$
  -- Fails CLOSED: an account the caller cannot see, or one with no account_type, is read as 'lsp', the family on which
  -- the most roles stand outside; and a null role is outside.
  select coalesce(
           p_role in ('customer', 'partner', 'subcontractor', 'vendor')
           or (p_role like 'shipper\_%' and (f.family is null or f.family = 'lsp')),
           true)
    from (select (select a.account_type from public.accounts a where a.id = p_account) as family) f;
$$;

comment on function public.trz_outside_role_on_account(uuid, text) is
  'TRZ-318 (dom141). True when p_role is held by a party outside the family of account p_account: customer, partner, '
  'subcontractor and vendor on every account; shipper_* on an account typed lsp, and on an account whose type the caller '
  'cannot read (fails closed). lsp_* on a shipper-typed account is not treated as outside, because shipper is the column '
  'default and LSP tenants made by create_team_account carry it.';

create or replace function public.trz_role_rank(p_account uuid, p_role text)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
           when public.trz_outside_role_on_account(p_account, r.name::text) then 1000 + r.hierarchy_level
           else r.hierarchy_level
         end
    from public.roles r
   where r.name = p_role;
$$;

comment on function public.trz_role_rank(uuid, text) is
  'TRZ-318 (dom141). The rank of p_role on account p_account (lower is more senior): hierarchy_level for a role inside the '
  'account''s family, 1000 + hierarchy_level for one outside it, null for a role that does not exist. Every platform '
  'hierarchy comparison reads this.';

revoke all on function public.trz_outside_role_on_account(uuid, text) from public, anon;
revoke all on function public.trz_role_rank(uuid, text) from public, anon;
grant execute on function public.trz_outside_role_on_account(uuid, text) to authenticated, service_role;
grant execute on function public.trz_role_rank(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE PLATFORM'S HIERARCHY CHECKS, RE-POINTED AT THE RANK ON THIS ACCOUNT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.has_more_elevated_role(target_user_id uuid, target_account_id uuid, role_name varchar)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
    is_primary_owner boolean;
    user_role_rank int;
    target_role_rank int;
begin
    -- The primary owner has the highest role and can perform any action.
    select exists (
        select 1 from public.accounts
         where id = target_account_id and primary_owner_user_id = target_user_id) into is_primary_owner;

    if is_primary_owner then
        return true;
    end if;

    -- The user's rank on THIS account (TRZ-318).
    select public.trz_role_rank(target_account_id, m.account_role::text) into user_role_rank
      from public.accounts_memberships m
     where m.account_id = target_account_id and m.user_id = target_user_id;

    if user_role_rank is null then
        return false;
    end if;

    -- The target role's rank on the same account.
    target_role_rank := public.trz_role_rank(target_account_id, role_name::text);

    if target_role_rank is null then
        return false;
    end if;

    return user_role_rank < target_role_rank;
end;
$$;

create or replace function public.has_same_role_hierarchy_level(target_user_id uuid, target_account_id uuid, role_name varchar)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
    is_primary_owner boolean;
    user_role_rank int;
    target_role_rank int;
begin
    select exists (
        select 1 from public.accounts
         where id = target_account_id and primary_owner_user_id = target_user_id) into is_primary_owner;

    if is_primary_owner then
        return true;
    end if;

    select public.trz_role_rank(target_account_id, m.account_role::text) into user_role_rank
      from public.accounts_memberships m
     where m.account_id = target_account_id and m.user_id = target_user_id;

    if user_role_rank is null then
        return false;
    end if;

    target_role_rank := public.trz_role_rank(target_account_id, role_name::text);

    if target_role_rank is null then
        return false;
    end if;

    return user_role_rank = target_role_rank;
end;
$$;

create or replace function public.can_action_account_member(target_team_account_id uuid, target_user_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
    permission_granted boolean;
    target_user_rank int;
    current_user_rank int;
    is_account_owner boolean;
    target_user_role varchar(50);
    current_user_role varchar(50);
    target_user_level int;
    current_user_level int;
begin
    if target_user_id = auth.uid() then
      raise exception 'You cannot update your own account membership with this function';
    end if;

    -- an account owner can action any member of the account
    if public.is_account_owner(target_team_account_id) then
      return true;
    end if;

    -- check the target user is the primary owner of the account
    select exists (
        select 1 from public.accounts
         where id = target_team_account_id and primary_owner_user_id = target_user_id) into is_account_owner;

    if is_account_owner then
        raise exception 'The primary account owner cannot be actioned';
    end if;

    -- validate the auth user has the required permission on the account to manage members of the account
    select public.has_permission(auth.uid(), target_team_account_id, 'members.manage'::public.app_permissions)
      into permission_granted;

    if not permission_granted then
      raise exception 'You do not have permission to action a member from this account';
    end if;

    -- the role of the target user, and its rank on this account (TRZ-318)
    select am.account_role, public.trz_role_rank(target_team_account_id, am.account_role::text)
      from public.accounts_memberships as am
     where am.account_id = target_team_account_id
       and am.user_id = target_user_id
      into target_user_role, target_user_rank;

    -- the role of the current user, and its rank on this account
    select am.account_role, public.trz_role_rank(target_team_account_id, am.account_role::text)
      from public.accounts_memberships as am
     where am.account_id = target_team_account_id
       and am.user_id = auth.uid()
      into current_user_role, current_user_rank;

    if target_user_role is null then
      raise exception 'The target user does not have a role on the account';
    end if;

    if current_user_role is null then
      raise exception 'The current user does not have a role on the account';
    end if;

    -- a rank that cannot be read refuses (TRZ-318): a null on either side never reaches the comparison below,
    -- where `null >= x` would not raise
    if current_user_rank is null or target_user_rank is null then
      raise exception 'You do not have permission to action a member from this account';
    end if;

    -- check the current user has a higher role than the target user
    if current_user_rank >= target_user_rank then
      raise exception 'You do not have permission to action a member from this account';
    end if;

    -- A caller seated in a role the domestic module calls an OUTSIDE party's gains nothing from the per-family ladder
    -- (TRZ-318). "Outside" here is dom080's trz_outside_party_role, the one set dom150's containment reads, which does
    -- not depend on account_type: on an LSP tenant typed 'shipper' the ladder above reads shipper_* as inside, and a
    -- shipper_account_manager seat would otherwise outrank, and so remove, the partner, subcontractor and vendor seated
    -- there. Such a caller must also outrank the target on the global hierarchy_level, the comparison this function
    -- made before dom141. Inside callers are decided by the ladder alone.
    if public.trz_outside_party_role(current_user_role::text) then
      select r.hierarchy_level into current_user_level from public.roles r where r.name = current_user_role;
      select r.hierarchy_level into target_user_level  from public.roles r where r.name = target_user_role;
      if current_user_level is null or target_user_level is null or current_user_level >= target_user_level then
        raise exception 'You do not have permission to action a member from this account';
      end if;
    end if;

    return true;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE RANK THE MEMBERS SCREEN COMPARES, FROM THE SAME FUNCTION
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- role_hierarchy_level keeps its name and type, so database.types.ts and every caller are unchanged; it now carries the
-- rank on this account, so the screen offers exactly the actions the database will allow.
create or replace function public.get_account_members(account_slug text)
returns table (
  id uuid,
  user_id uuid,
  account_id uuid,
  role varchar,
  role_hierarchy_level int,
  primary_owner_user_id uuid,
  name varchar,
  email varchar,
  picture_url varchar,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
set search_path = ''
as $$
begin
    return query
    select
        acc.id,
        am.user_id,
        am.account_id,
        am.account_role,
        public.trz_role_rank(am.account_id, am.account_role::text),
        a.primary_owner_user_id,
        acc.name,
        acc.email,
        acc.picture_url,
        am.created_at,
        am.updated_at
    from
        public.accounts_memberships am
        join public.accounts a on a.id = am.account_id
        join public.accounts acc on acc.id = am.user_id
        join public.roles r on r.name = am.account_role
    where
        a.slug = account_slug;
end;
$$;

create or replace function public.team_account_workspace(account_slug text)
returns table (
  id uuid,
  name varchar,
  slug text,
  picture_url varchar,
  role varchar,
  role_hierarchy_level integer,
  primary_owner_user_id uuid,
  subscription_status public.subscription_status,
  permissions public.app_permissions[],
  account_type text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_is_super_admin boolean;
begin
    -- Check if user is super admin
    v_is_super_admin := public.is_super_admin();

    return query
    select
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        coalesce(m.account_role, case when v_is_super_admin then 'owner'::varchar(50) else null end) as role,
        -- the caller's rank on THIS account (TRZ-318)
        coalesce(public.trz_role_rank(a.id, m.account_role::text), case when v_is_super_admin then 1 else null end) as role_hierarchy_level,
        a.primary_owner_user_id,
        coalesce(s.status, 'active'::public.subscription_status) as subscription_status,
        case
            when v_is_super_admin then
                -- Super admin gets all permissions
                array(select unnest(enum_range(null::public.app_permissions)))::public.app_permissions[]
            else
                array_agg(distinct rp.permission) filter (where rp.permission is not null)
        end as permissions,
        a.account_type
    from
        public.accounts a
        left join public.accounts_memberships m on a.id = m.account_id and m.user_id = auth.uid()
        left join public.roles r on m.account_role = r.name
        left join public.role_permissions rp on m.account_role = rp.role
        left join lateral (
            select sub.status
            from public.subscriptions sub
            where sub.account_id = a.id
            order by sub.created_at desc
            limit 1
        ) s on true
    where
        a.slug = account_slug
        and (
            -- User is a member of the account
            m.user_id = auth.uid()
            -- OR user is a super admin
            or v_is_super_admin = true
        )
    group by
        a.id,
        a.name,
        a.slug,
        a.picture_url,
        a.account_type,
        m.account_role,
        r.hierarchy_level,
        a.primary_owner_user_id,
        s.status,
        v_is_super_admin;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · A MEMBER SEATED BY AN OUTSIDE PARTY KEEPS ITS ROLE: THE SEAT IS REMOVED AND INVITED AGAIN
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Section 2 puts every outside seat below every inside seat, so can_action_account_member now lets an inside seat with
-- members.manage action a partner, subcontractor, vendor or customer seated on its account. Removing that seat is the
-- account's own business and is what section 2 intends. Changing its role is different: it would turn another tenant's
-- user into one of this account's own seats. So a member whose current role is outside the account
-- (trz_outside_role_on_account) keeps that role: no seat changes it, whatever it ranks, and the one exception is the
-- account's primary owner, who the platform already lets action any member. The rule is ONE function,
-- trz_outside_seat_role_change_refused, and BOTH role-change paths ask it: the platform's update_account_member_role
-- (dom136) and the domestic trz_set_member_role (dom081, the /rol/members/role route). The first version of this section
-- patched only the first, and the second then let an inside seat with members.manage re-role a partner, subcontractor or
-- vendor into an inside role such as lsp_viewer, because can_action_account_member no longer stopped it.
-- Every other line of both functions is dom136's and dom081's.
create or replace function public.trz_outside_seat_role_change_refused(p_account uuid, p_target uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  -- True when the target's seat on p_account is held in a role outside the account's family and the caller is not the
  -- primary owner. False when the target holds no seat here (the caller's own "no seat" refusal says so). Runs as the
  -- caller; both callers are SECURITY DEFINER, so it reads the rows as their owner.
  select coalesce(
           exists (select 1 from public.accounts_memberships t
                    where t.account_id = p_account
                      and t.user_id    = p_target
                      and public.trz_outside_role_on_account(p_account, t.account_role::text))
           and not public.is_account_owner(p_account),
           true);
$$;

comment on function public.trz_outside_seat_role_change_refused(uuid, uuid) is
  'TRZ-318 (dom141). True when p_target''s seat on p_account is held in a role outside the account''s family '
  '(trz_outside_role_on_account) and the caller is not the account''s primary owner: such a seat is removed and invited '
  'again, never re-roled. Asked by update_account_member_role and trz_set_member_role, the two role-change paths.';

revoke all on function public.trz_outside_seat_role_change_refused(uuid, uuid) from public, anon;
grant execute on function public.trz_outside_seat_role_change_refused(uuid, uuid) to authenticated, service_role;

create or replace function public.update_account_member_role(
  target_account_id uuid,
  target_user_id    uuid,
  new_role          varchar(50)
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- ── 0 · the caller holds a seat on this account. Another tenant's user, or no session, stops here. ──────
  if (select auth.uid()) is null
     or not exists (select 1 from public.accounts_memberships m
                     where m.account_id = target_account_id
                       and m.user_id    = (select auth.uid())) then
    raise exception using errcode = '42501',
      message = 'You do not have permission to action a member from this account';
  end if;

  -- ── 1 · the platform's own check on the target. Raises on its own for every refusal. ────────────────────
  if not public.can_action_account_member(target_account_id, target_user_id) then
    raise exception using errcode = '42501',
      message = 'You do not have permission to action a member from this account';
  end if;

  -- ── 1b · TRZ-318 · a target seated in an outside role keeps that role; only the primary owner changes it. ──
  if public.trz_outside_seat_role_change_refused(target_account_id, target_user_id) then
    raise exception using errcode = '42501',
      message = 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.';
  end if;

  if not exists (select 1 from public.roles r where r.name = new_role) then
    raise exception using errcode = '22023',
      message = format('%L is not a role on this platform.', new_role);
  end if;

  -- ── 2 · the role being granted is not an outside-party role. Checked before rank, as dom080 does: rank is
  --        about seniority, and `customer` sits below every desk role. ─────────────────────────────────────
  if public.trz_outside_party_grant_refused(target_account_id, new_role) then
    raise exception using errcode = '42501',
      message = format('You cannot grant %L on this account: it belongs to a party outside the account.', new_role);
  end if;

  -- ── 2b · `owner` only from the primary owner. A seat at the owner's level passes the rank check below. ────
  if public.trz_owner_grant_refused(target_account_id, new_role) then
    raise exception using errcode = '42501',
      message = 'Only the primary owner of the account can grant the owner role. Ownership is otherwise transferred.';
  end if;

  -- ── 3 · the role being granted is at or below the caller's own level ────────────────────────────────────
  if not (public.has_more_elevated_role((select auth.uid()), target_account_id, new_role)
          or public.has_same_role_hierarchy_level((select auth.uid()), target_account_id, new_role)) then
    raise exception using errcode = '42501',
      message = format('You cannot grant %L: it is above your own role on this account.', new_role);
  end if;

  update public.accounts_memberships m
     set account_role = new_role
   where m.account_id = target_account_id
     and m.user_id    = target_user_id;

  if not found then
    raise exception using errcode = 'P0002',
      message = 'The target user does not have a role on the account';
  end if;
end;
$$;

comment on function public.update_account_member_role(uuid, uuid, varchar) is
  'dom136 · TRZ-032, amended by dom141 · TRZ-318. Change a member''s role from the signed-in user''s session: the caller holds a seat here, can_action_account_member on the target, a target seated in an outside role is changed only by the primary owner (trz_outside_seat_role_change_refused), the new role is not an outside-party role, `owner` comes only from the primary owner, and it is at or below the caller''s own level.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3b · THE DOMESTIC ROLE CHANGE ASKS THE SAME QUESTION
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- trz_set_member_role (dom081) is the role change behind POST /rol/members/role. It is dom081's body with gate 2b added,
-- nothing else changed; `create or replace` keeps its EXECUTE grants (authenticated, service_role) and its owner.
create or replace function public.trz_set_member_role(
  p_account   uuid,
  p_user      uuid,
  p_new_role  text,
  p_note      text default null
)
returns table (
  user_id       uuid,
  display_name  text,
  from_role     text,
  to_role       text,
  persona_before public.field_persona,
  persona_after  public.field_persona,
  audit_id      bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_current   text;
  v_refusal   text;
  v_name      text;
  v_email     text;
  v_persona_before public.field_persona;
  v_persona_after  public.field_persona;
  v_accepted  public.field_persona[];
  v_audit     bigint;
begin
  -- ── gate 1 · does the caller administer memberships here at all ─────────────────────────────
  perform public.trz_require_membership_admin(p_account, public.trz_membership_admin_permissions(),
                                             'change a member''s role');

  select m.account_role into v_current
    from public.accounts_memberships m
   where m.account_id = p_account and m.user_id = p_user;
  if v_current is null then
    raise exception using errcode = 'P0002',
      message = 'That person does not hold a seat on this account.';
  end if;

  -- A no-op is refused HERE, with a sentence, rather than by kit.prevent_memberships_update(),
  -- whose message is "Only the account_role can be updated" - true, and useless to a person who
  -- just re-picked the role somebody already has. (That trigger RAISES when an UPDATE leaves
  -- account_role unchanged; the PLT seed carries the same note for the same reason.)
  if v_current = p_new_role then
    raise exception using errcode = '23514',
      message = format('%s already holds %L. Nothing to change.',
                       coalesce((select fp.display_name from public.field_personas fp
                                  where fp.user_id = p_user and fp.account_id = p_account),
                                'That person'), p_new_role);
  end if;

  -- ── gate 2 · the PLATFORM's own check on the target ─────────────────────────────────────────
  -- Raises on its own, with the platform's wording, for: the primary owner, a caller without
  -- members.manage, a target with no role, and a target whose role is at or above the caller's.
  perform public.can_action_account_member(p_account, p_user);

  -- ── gate 2b · TRZ-318 (dom141) · a seat held in an outside role is not re-roled ─────────────────
  -- can_action_account_member ranks an outside seat below every inside one since dom141, so on its own it no longer stops
  -- an inside seat with members.manage turning a partner, subcontractor or vendor into one of this account's seats. The
  -- same function update_account_member_role asks.
  if public.trz_outside_seat_role_change_refused(p_account, p_user) then
    raise exception using errcode = '42501',
      message = 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.';
  end if;

  -- ── gate 3 · THE CHECK THE PLATFORM DOES NOT MAKE ──────────────────────────────────────────
  v_refusal := public.trz_role_grant_refusal(p_account, p_new_role);
  if v_refusal is not null then
    raise exception using errcode = '42501', message = v_refusal;
  end if;

  select fp.display_name, fp.persona into v_name, v_persona_before
    from public.field_personas fp
   where fp.user_id = p_user and fp.account_id = p_account;
  select u.email::text into v_email from auth.users u where u.id = p_user;

  update public.accounts_memberships m
     set account_role = p_new_role,
         updated_at   = now(),
         updated_by   = (select auth.uid())
   where m.account_id = p_account and m.user_id = p_user;

  -- ── gate 4 · the persona follows the role ──────────────────────────────────────────────────
  -- Migration 062 made field_personas a PROJECTION of the platform role and put a trigger on it
  -- that refuses a persona the role does not accept. A role change that left the persona behind
  -- would therefore either (a) produce a row trz_persona_role_drift() reports, or (b) make the
  -- next edit of that persona row impossible. Neither is acceptable from a screen whose job is to
  -- move people between seats, so the canonical persona is written here, in the same transaction.
  if v_persona_before is not null then
    v_accepted := public.trz_personas_for_role(p_new_role);
    if cardinality(v_accepted) = 0 then
      -- The new role is not a domestic operational seat (member, lsp_viewer, a shipper_* role...).
      -- The persona row is DEACTIVATED rather than deleted or left contradicting: deleting loses the
      -- demo credential, and leaving it active is exactly the drift the census exists to report.
      update public.field_personas fp set is_active = false
       where fp.user_id = p_user and fp.account_id = p_account;
      v_persona_after := null;
    elsif v_persona_before = any (v_accepted) then
      -- Already acceptable under the new role (finance is held by two roles; supervisor and
      -- operations are byte-identical command lists). Leave it: changing it would rename a seat
      -- another lane's fixtures assert against, for no gain.
      v_persona_after := v_persona_before;
    else
      v_persona_after := v_accepted[1];
      update public.field_personas fp
         set persona = v_persona_after, is_active = true
       where fp.user_id = p_user and fp.account_id = p_account;
    end if;
  end if;

  insert into public.trz_membership_audit
    (account_id, actor_user_id, actor_email, target_user_id, target_email, action, from_role, to_role, note)
  values (p_account, (select auth.uid()),
          (select u.email::text from auth.users u where u.id = (select auth.uid())),
          p_user, v_email, 'role_changed', v_current, p_new_role, p_note)
  returning id into v_audit;

  user_id := p_user; display_name := coalesce(v_name, split_part(coalesce(v_email,'unknown'),'@',1));
  from_role := v_current; to_role := p_new_role;
  persona_before := v_persona_before; persona_after := v_persona_after; audit_id := v_audit;
  return next;
end $$;
comment on function public.trz_set_member_role(uuid, uuid, text, text) is
  'AT-PLT-013, amended by dom141 · TRZ-318 · change one member''s role. Five gates: members.manage/roles.manage, the platform''s can_action_account_member on the TARGET, a target seated in an outside role is changed only by the primary owner (trz_outside_seat_role_change_refused), this module''s trz_role_grant_refusal on the NEW ROLE (which the platform''s own path does not check), and the persona migration 062 binds to the role. Writes an audit row.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · THE REFUSAL SENTENCE QUOTES THE RANK IT DECIDED ON
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- dom080's trz_role_grant_refusal decides through has_more_elevated_role and has_same_role_hierarchy_level, which read
-- the rank on this account since section 2, but its sentence still quoted the raw hierarchy_level, so a refusal could
-- read as though the caller outranked the role. Only the closing sentence changes.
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
  -- A PARTY OUTSIDE THE OPERATOR DOES NOT GET A SEAT INSIDE IT (see trz_outside_party_role, dom080).
  -- Checked BEFORE the hierarchy question on purpose: hierarchy is about seniority; this is about
  -- which side of the counter somebody stands on.
  if public.trz_outside_party_role(p_role) then
    return format(
      'You cannot seat anybody as %L on this account: that role belongs to a party OUTSIDE the logistics operator. A customer principal holds `owner` on their OWN account and no membership here (ADR-013), and on this platform %L carries vendors.view, which every cost policy accepts - so the seat would read the partner network, the buy rates and the cost lines.',
      p_role, p_role);
  end if;
  -- THE PLATFORM'S OWN INVITE PREDICATE, applied to the role change.
  if public.has_more_elevated_role((select auth.uid()), p_account, p_role::varchar) then
    return null;
  end if;
  if public.has_same_role_hierarchy_level((select auth.uid()), p_account, p_role::varchar) then
    return null;
  end if;
  return format(
    'You cannot grant %L: on this account it ranks %s and your own seat ranks %s (a lower number is more senior). A seat may only grant a role at or below its own level.',
    p_role,
    public.trz_role_rank(p_account, p_role),
    coalesce((select public.trz_role_rank(p_account, m.account_role::text)
                from public.accounts_memberships m
               where m.account_id = p_account and m.user_id = (select auth.uid()))::text,
             'none (you hold no seat on this account)'));
end $$;

comment on function public.trz_role_grant_refusal(uuid, text) is
  'AT-PLT-013, amended by dom141 · TRZ-318 · null when the caller may grant this role, otherwise the sentence saying why not, quoting each role''s rank on this account. The predicate is the platform''s own invite predicate (has_more_elevated_role OR has_same_role_hierarchy_level) applied to the role-change path.';
