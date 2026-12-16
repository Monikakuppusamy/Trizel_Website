-- 081 · TRZ-ROL · AT-PLT-013 · changing a member's role, and the escalation check the platform
-- does not make.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THE MEASUREMENT THIS FILE EXISTS FOR. Taken on trizel_cleanroom_142815, 23 Aug, before this
-- migration, against the platform's own role-change path exactly as
-- packages/features/team-accounts/src/server/services/account-members.service.ts drives it:
--
--   step 1   can_action_account_member(broekman, ravi)  as deepa (lsp_management, level 16)  -> TRUE
--   step 2   the service action then writes the new role with getSupabaseServerAdminClient(),
--            i.e. as service_role, "since we do not set any RLS policies on the accounts_memberships
--            table for updating" (its own comment).
--
--   grant `owner`                to ravi:  UPDATE 1.  ravi now holds 46 permissions.
--   grant `lsp_account_manager`  to ravi:  UPDATE 1.  ravi now holds 42 permissions,
--                                          19 of which the GRANTER (lsp_management) does not hold.
--
-- can_action_account_member compares the caller's hierarchy level against the TARGET USER'S CURRENT
-- role. It takes no new-role argument and there is nothing else in the path that looks at one. So a
-- seat holding members.manage can hand out any role in the system, including the account-owner role
-- and including 19 permissions it does not itself have. Nothing is wrong with
-- can_action_account_member; it answers the question it is named for. The gap is that nobody asks
-- the second question.
--
-- The platform DOES ask it on the invite path - `invitations_create_self` in the base schema reads
--   has_more_elevated_role(uid, account, role) OR has_same_role_hierarchy_level(uid, account, role)
-- against the role being GRANTED. That predicate is the one this file applies to the role change.
-- It is not a new rule; it is the platform's own rule, applied to the path that lost it.
-- (That policy has since been dropped from the invite path too - see migration 082.)
-- ═════════════════════════════════════════════════════════════════════════════════════════════
--
-- WHY SECURITY DEFINER. public.accounts_memberships has RLS enabled and, measured on the same
-- database, exactly two policies: `accounts_memberships_read` (SELECT) and
-- `accounts_memberships_delete` (DELETE). There is no UPDATE policy and no INSERT policy. So:
--   · an UPDATE by `authenticated` matches no row and reports  UPDATE 0  - SILENTLY. Not an error.
--     An application that calls .update() on the user's own client and does not count rows sees
--     success and changes nothing. That is why the platform reaches for the admin client.
--   · an INSERT by `authenticated` raises "new row violates row-level security policy".
-- A definer function is therefore the only way to make the write happen at all, and it has one
-- advantage over the admin-client route it replaces: the checks are on the INSIDE. A caller cannot
-- reach the write without passing them, whereas a server action that forgets to call
-- can_action_account_member gets a service_role write with nothing in its way.
--
-- WHAT THIS FILE DOES NOT DO. It does not alter, drop or weaken one platform policy, function or
-- trigger. can_action_account_member, kit.prevent_memberships_update and
-- kit.prevent_account_owner_membership_delete all still run and are all still authoritative. The
-- platform's own path is left exactly as it was, so that the measurement above stays reproducible
-- and so that no other tenant on this platform changes behaviour because of a domestic module.

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- A NAMED FOLLOW-UP THIS LANE DOES NOT TAKE, with the measurement that makes it safe.
--
-- TRZ-VEN handed this lane a finding: the platform role `customer` holds `vendors.view`
-- (20250708232001_add_customer_role_permissions.sql:14) and every cost policy in migration 064
-- accepts `vendors.view`, so a `customer` seat on the operator's account would read the partner
-- network, the buy rates, 122 cost lines and the GP facts. Verified here, and it is FOUR roles, not
-- one: shipper_account_manager (19), shipper_procurement_manager (20),
-- shipper_operations_coordinator (21) and customer (24).
--
-- WHAT THIS LANE DID: closed its own door. public.trz_role_grant_refusal (migration 080) refuses
-- every outside-party role, before the hierarchy question, on both the role-change and the invite
-- path, for every caller INCLUDING the account owner. Assertions VEN-01..09 in
-- migrations/tests/rol_membership_authority.test.sql.
--
-- WHAT IT DID NOT DO, AND WHY: the root fix is to stop migration 064's cost gates accepting
-- `vendors.view`. That is AT-PLT-014's contract, it is five policies over five tables, and four
-- other suites assert against them (com_buyside_confidentiality VIEW-01c, plt_cost_visibility
-- DRV-01..07 and ACC-01..05, the RPT suites). Changing it from this range would be a lane passing
-- alone and the merged tree failing, which is what SESSIONS.md rule 10 is about. This lane's
-- migration range (080-083) is also fully spent.
--
-- THE MEASUREMENT WHOEVER TAKES IT NEEDS, so it does not have to be re-derived (asserted as VEN-09):
--   roles holding vendors.view and NOTHING ELSE the cost gate accepts:
--     member (2) · shipper_operations_coordinator (21) · customer (24)
--   roles that keep cost visibility either way (they hold costs.view / vendors.manage /
--     partners.manage):  9
-- So dropping `vendors.view` from the cost gates costs exactly three roles their cost visibility,
-- and all three are roles that must not have it: the platform default `member` - which is what
-- every field seat WAS before migration 061, and how a driver read 122 cost lines on 23 Aug - and
-- two outside parties. The blast radius IS the defect.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE AUDIT TRAIL
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- A role change is the one act in this system that changes what somebody else may do. It gets a
-- row. accounts_memberships keeps updated_at and updated_by but no history, so "who made the driver
-- an accounts seat, and when" is unanswerable without this.
create table if not exists public.trz_membership_audit (
  id            bigint generated by default as identity primary key,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  -- The actor's address is COPIED here, not joined at read time. Two reasons, both found the hard
  -- way: `authenticated` cannot select auth.users at all (the first version of GET /rol/audit
  -- joined it and answered 403 "permission denied for table users" to the one role that is
  -- supposed to read the history), and an audit row that resolves its actor by foreign key stops
  -- naming anybody the day that user is deleted - which is precisely when the history matters.
  target_user_id uuid references auth.users(id) on delete set null,
  actor_email   text,
  target_email  text,
  action        text not null check (action in ('role_changed','invited','invite_revoked')),
  from_role     text,
  to_role       text,
  note          text,
  occurred_at   timestamptz not null default now()
);
comment on table public.trz_membership_audit is
  'AT-PLT-013 · every role change and every invitation this module makes. accounts_memberships carries no history, so without this "who put a driver on the accounts seat" has no answer.';
create index if not exists ix_trz_membership_audit_account on public.trz_membership_audit (account_id, occurred_at desc);

-- Added after the table's first version, so an existing database picks it up on re-apply.
alter table public.trz_membership_audit add column if not exists actor_email text;

alter table public.trz_membership_audit enable row level security;

-- The four-policy isolation template every SVaaN table carries, narrowed by permission on the read
-- side. WRITES are policy-refused for everyone: the rows are written by the SECURITY DEFINER
-- functions below and by nothing else, so a hand-written INSERT cannot forge a history entry.
drop policy if exists "trz_membership_audit_select_policy" on public.trz_membership_audit;
create policy "trz_membership_audit_select_policy" on public.trz_membership_audit
  for select to authenticated
  using (public.trz_may_see(account_id, public.trz_membership_admin_permissions()));
grant select on table public.trz_membership_audit to authenticated;
grant select, insert on table public.trz_membership_audit to service_role;
-- The identity column needs its sequence to be usable by the definer functions' owner; service_role
-- is granted here for the same reason the grant bridge grants tables.
grant usage, select on sequence public.trz_membership_audit_id_seq to service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · MAY THIS CALLER GRANT THIS ROLE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- public.trz_role_grant_refusal lives in migration 080, beside trz_outside_party_role and
-- trz_assignable_roles, because the screen's dropdown and this write must ask ONE function or a
-- screen will eventually offer something the write refuses. It was written here first and moved
-- there when trz_assignable_roles started calling it: `language sql` bodies are parsed at CREATE,
-- so a function in 080 cannot call one that 081 has not created yet (SESSIONS.md rule 9, in the
-- direction people forget - a LOWER migration may not reference a HIGHER one either).

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE WRITE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FOUR gates, in this order, and the order is the point: the cheapest and most explanatory refusal
-- comes first, so an operator is told "you need members.manage" rather than "the target user does
-- not have a role on the account".
--   1. the caller holds members.manage / roles.manage on this account          (this module)
--   2. can_action_account_member: may the caller action THIS PERSON             (the platform's)
--   3. trz_role_grant_refusal:    may the caller grant THIS ROLE                (the gap, closed)
--   4. the persona the new role projects to is written too, or the change would create drift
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
  'AT-PLT-013 · change one member''s role. Four gates: members.manage/roles.manage, the platform''s can_action_account_member on the TARGET, this module''s trz_role_grant_refusal on the NEW ROLE (which the platform''s own path does not check), and the persona migration 062 binds to the role. Writes an audit row.';
revoke all on function public.trz_set_member_role(uuid, uuid, text, text) from public;
grant execute on function public.trz_set_member_role(uuid, uuid, text, text) to authenticated, service_role;
