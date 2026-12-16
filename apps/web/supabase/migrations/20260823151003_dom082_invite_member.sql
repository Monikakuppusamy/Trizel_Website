-- 082 · TRZ-ROL · AT-PLT-013 · inviting a person into a named seat, and putting the invite gate
-- back into the database.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHAT THE PLATFORM ACTUALLY HAS, MEASURED RATHER THAN ASSUMED (trizel_cleanroom_142815, 23 Aug).
--
-- The base schema shipped an INSERT policy on public.invitations that stated the whole rule:
--
--     create policy invitations_create_self on public.invitations for insert to authenticated
--       with check (
--         public.is_set('enable_team_accounts')
--         and public.has_permission(auth.uid(), account_id, 'invites.manage')
--         and (public.has_more_elevated_role(auth.uid(), account_id, role)
--              or public.has_same_role_hierarchy_level(auth.uid(), account_id, role)));
--
-- Migration 20260107093634_secure-invitations-function.sql (7 Jan 2026) DROPS it, revokes
-- add_invitations_to_account from `authenticated`, grants it to service_role only, and says why:
--   "Permission and role hierarchy checks are now enforced in the server action.
--    Invitations are created through server actions using admin client."
--
-- So, on this build today:
--   select policyname, cmd from pg_policies where tablename='invitations'
--     -> invitations_read_self (SELECT) · invitations_update (UPDATE) · invitations_delete (DELETE)
--        · super_admins_access_invitations (SELECT) · restrict_mfa_invitations (RESTRICTIVE, ALL)
--   THERE IS NO INSERT POLICY. RLS is enabled, so `authenticated` cannot create an invitation at
--   all, and every gate on who may be invited into which role now lives in TypeScript, in
--   packages/features/team-accounts/src/server/actions/team-invitations-server-actions.ts
--   (checkInvitationPermissions), which does replicate the three checks correctly - today.
--
-- That is a legitimate architecture and this file does not overturn it. But a domestic module whose
-- authorisation story is "the database is the authority, because it is the layer no code path can
-- skip" (migration 061's own words) cannot have its one privilege-granting write gated only by a
-- caller that remembers to check. So this file restores the dropped predicate IN THE DATABASE, as a
-- SECURITY DEFINER function that cannot be bypassed by forgetting to call something, and leaves the
-- platform's server action exactly where it is.
--
-- A SECOND MEASUREMENT, worth recording because it means nobody has ever exercised either path
-- here: public.invitations_id_seq grants USAGE to NEITHER `authenticated` NOR `service_role` on a
-- clean-room build (4 of the 5 sequences in public are in that state). A real Supabase project
-- grants them through its bootstrap ALTER DEFAULT PRIVILEGES; migrations/grants/GRANT-BRIDGE.sql
-- bridges TABLE privileges only. So an invite INSERT from either role fails with
-- "permission denied for sequence invitations_id_seq" BEFORE any policy is consulted. This module's
-- function is SECURITY DEFINER and therefore unaffected, and the gap is asserted as a known fact in
-- migrations/tests/rol_membership_authority.test.sql (SEQ-01) rather than quietly patched: closing
-- it changes what every other feature on every other tenant of this platform may write, and this
-- lane has no way to test that blast radius. It is the same call TRZ-PLT made about
-- public.locations being globally writable.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE INVITE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- It writes to public.invitations - the PLATFORM's table, with the platform's token scheme, the
-- platform's 7-day expiry and the platform's unique (email, account_id) - so
-- public.accept_invitation() consumes it unchanged and the invitee lands in accounts_memberships by
-- the platform's own route. There is deliberately no second invitation table and no second accept.
create or replace function public.trz_invite_member(
  p_account uuid,
  p_email   text,
  p_role    text,
  p_note    text default null
)
returns table (
  id            int,
  email         text,
  role          text,
  role_display  text,
  persona       public.field_persona,
  invite_token  text,
  expires_at    timestamptz,
  audit_id      bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email   text := lower(trim(p_email));
  v_refusal text;
  v_token   text;
  v_row     public.invitations;
  v_audit   bigint;
begin
  -- ── gate 1 · the platform's own permission for this act ────────────────────────────────────
  -- invites.manage, not the members.manage/roles.manage pair: inviting is a different act from
  -- re-seating somebody who is already here, and the platform names it separately. lsp_management
  -- holds all three (migration 061); no field role holds any of them.
  perform public.trz_require_membership_admin(p_account, array['invites.manage']::text[],
                                             'invite somebody into this account');

  -- ── gate 2 · the enable_team_accounts flag the dropped policy read first ────────────────────
  if not public.is_set('enable_team_accounts') then
    raise exception using errcode = '42501',
      message = 'Team accounts are switched off for this deployment, so nobody can be invited to one.';
  end if;

  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using errcode = '23514',
      message = format('%L is not an email address.', p_email);
  end if;

  -- ── gate 3 · THE DROPPED PREDICATE, restored ───────────────────────────────────────────────
  -- Same function migration 081 uses for the role change, so an invite and a promotion cannot
  -- disagree about who may hand out what.
  v_refusal := public.trz_role_grant_refusal(p_account, p_role);
  if v_refusal is not null then
    raise exception using errcode = '42501', message = v_refusal;
  end if;

  -- ── gate 4 · the two states an invite must not create ──────────────────────────────────────
  -- The platform checks the first of these in TypeScript (AccountInvitationsService.validateInvitation)
  -- and lets the database's unique (email, account_id) answer the second with a constraint name.
  if exists (select 1 from public.accounts_memberships m
               join auth.users u on u.id = m.user_id
              where m.account_id = p_account and lower(u.email::text) = v_email) then
    raise exception using errcode = '23505',
      message = format('%s already holds a seat on this account. Change their role instead of inviting them.', v_email);
  end if;
  if exists (select 1 from public.invitations i
              where i.account_id = p_account and lower(i.email::text) = v_email) then
    raise exception using errcode = '23505',
      message = format('%s already has an invitation to this account. Revoke it first, or change its role.', v_email);
  end if;

  v_token := extensions.uuid_generate_v4()::text;   -- exactly what add_invitations_to_account uses
  insert into public.invitations (email, account_id, invited_by, role, invite_token)
  values (v_email, p_account, (select auth.uid()), p_role, v_token)
  returning * into v_row;

  -- `returning trz_membership_audit.id`, qualified: this function's OUT parameter is also called
  -- `id`, and an unqualified `returning id` is ambiguous between the plpgsql variable and the
  -- column. Postgres refuses it outright ("column reference \"id\" is ambiguous") rather than
  -- picking one silently, which is the good case and is how this was found.
  insert into public.trz_membership_audit
    (account_id, actor_user_id, actor_email, target_user_id, target_email, action, from_role, to_role, note)
  values (p_account, (select auth.uid()),
          (select u.email::text from auth.users u where u.id = (select auth.uid())),
          null, v_email, 'invited', null, p_role, p_note)
  returning trz_membership_audit.id into v_audit;

  id := v_row.id; email := v_row.email::text; role := v_row.role::text;
  role_display := coalesce((select d.display_name from public.trz_domestic_roles d where d.role_name = v_row.role), v_row.role::text);
  persona := public.trz_persona_for_role(v_row.role::text);
  -- The token IS returned. No mail leaves this build (nerv/SESSIONS.md rule 7 · ASM), so the
  -- operator hands the link over themselves, and a screen that created a credential it will not
  -- show has created nothing usable. It is returned by this call only; public.trz_account_invitations
  -- deliberately does not carry it, because a directory is not a place to leave credentials lying.
  invite_token := v_row.invite_token::text; expires_at := v_row.expires_at; audit_id := v_audit;
  return next;
end $$;
comment on function public.trz_invite_member(uuid, text, text, text) is
  'AT-PLT-013 · invite a person into a named role on this account. Writes the PLATFORM''s public.invitations row, with the platform''s token scheme and expiry, so public.accept_invitation consumes it unchanged. Restores in the database the has_more_elevated_role/has_same_role_hierarchy_level predicate that 20260107093634 moved out of RLS and into a server action.';
revoke all on function public.trz_invite_member(uuid, text, text, text) from public;
grant execute on function public.trz_invite_member(uuid, text, text, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- REVOKING ONE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The platform HAS kept a DELETE policy on invitations (`invitations_delete`: has_role_on_account
-- AND has_permission invites.manage), so this could have been a plain delete through RLS. It is a
-- function anyway, for one reason: the audit row. A revoked invitation that leaves no trace is the
-- half of the history that hides a mistake.
create or replace function public.trz_revoke_invitation(p_account uuid, p_invitation int)
returns table (id int, email text, role text, audit_id bigint)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare v_row public.invitations; v_audit bigint;
begin
  perform public.trz_require_membership_admin(p_account, array['invites.manage']::text[],
                                             'revoke an invitation');
  delete from public.invitations i
   where i.id = p_invitation and i.account_id = p_account
  returning * into v_row;
  if v_row.id is null then
    raise exception using errcode = 'P0002', message = 'That invitation is not on this account.';
  end if;
  insert into public.trz_membership_audit
    (account_id, actor_user_id, actor_email, target_user_id, target_email, action, from_role, to_role, note)
  values (p_account, (select auth.uid()),
          (select u.email::text from auth.users u where u.id = (select auth.uid())),
          null, v_row.email::text, 'invite_revoked', v_row.role::text, null, null)
  returning trz_membership_audit.id into v_audit;
  id := v_row.id; email := v_row.email::text; role := v_row.role::text; audit_id := v_audit;
  return next;
end $$;
comment on function public.trz_revoke_invitation(uuid, int) is
  'AT-PLT-013 · revoke an outstanding invitation, with an audit row. The platform''s own invitations_delete policy would permit the bare delete; the function exists for the history.';
revoke all on function public.trz_revoke_invitation(uuid, int) from public;
grant execute on function public.trz_revoke_invitation(uuid, int) to authenticated, service_role;
