-- dom135 · TRZ-032 (part) · an invitation token is a credential, and an invitation's role obeys the
-- role hierarchy when it is changed as well as when it is created.
--
-- WHAT IS WRONG TODAY, THREE THINGS ON ONE TABLE.
--
-- 1. A signed-in member can read every pending invitation's invite_token. The base schema grants
--    `authenticated` table-level SELECT on public.invitations and invitations_read_self admits any
--    member of the account (has_role_on_account), so the token rides along with every row. The token
--    is what the emailed link carries and what the accept path trusts, so it is a credential: whoever
--    holds it is treated as the person it was sent to. dom080 already said so ("a token is a
--    credential") and kept it out of trz_account_invitations, but the table itself never withheld it,
--    and trz_invite_member (dom082) hands it back to the inviter.
--
-- 2. invitations_update (20250109000001) waives the role hierarchy for any role
--    is_cross_account_type_invitation calls "cross-account". That list includes `owner` on an LSP
--    account, and `lsp_owner` and `vendor` on a shipper account. So a seat that may invite could
--    change a pending invitation's role to one far above its own, which the insert path
--    (checkInvitationPermissions in the server action) would never have let it create.
--
-- 3. `authenticated` holds table-level UPDATE, so the same seat could also rewrite a pending
--    invitation's invite_token or email. The product changes only two columns from a signed-in session:
--    role (updateInvitationAction) and expires_at (renewInvitationAction).
--
-- WHAT THIS CHANGES IN ACCESS.
--   · `authenticated` keeps SELECT on every column except invite_token, and UPDATE on role and
--     expires_at only. A `select *` or a PostgREST .select() with no column list on this table is now
--     refused with 42501 for a signed-in session. Nothing in apps/web, packages or domestic does that:
--     every read of the token (join, claim-business, customer and vendor invitations, the webhook)
--     goes through the service role, and the members page reads get_account_invitations, which never
--     returned the token.
--   · `anon` loses every privilege on the table. No policy names anon, so it read nothing already;
--     the hosted project's default privileges may still have granted it the table, and this makes
--     the empty answer a refusal instead.
--   · invitations_update requires invites.manage AND that the caller out-ranks or equals both the
--     role the invitation has (USING) and the role it is changed to (WITH CHECK), the same rule the
--     insert path applies. There is no cross-account exception. Renewing an invitation at or below
--     your own level is unchanged.
--   · A role below the caller can still carry rights the caller does not hold (`customer` carries
--     invoices.approve and invoices.create, `vendor` carries settings.manage and rate_cards.create). So
--     the role an invitation is CHANGED to must also not be an outside-party role. That is
--     public.trz_outside_party_role (dom080), the one list the domestic write paths already refuse on,
--     asked through trz_outside_party_grant_refused below so the policy, update_account_member_role
--     (dom136) and the app's checkInvitationPermissions all call the same thing. An invitation that
--     already holds such a role (the customer and vendor invitation flows write them) can still be
--     renewed: the check is on a role that CHANGES.
--   · `owner` is granted only by the account's primary owner (trz_owner_grant_refused). The platform let any
--     seat at the owner's level grant it, which dom080 says is wrong: ownership is transferred, not granted.
--     The primary owner keeps the ability they had.
--   · trz_invite_member no longer returns invite_token. The demo build sends no email, so the desk
--     used to show the operator the link to hand over; it now cannot, by design. The invitation still
--     lands in public.invitations and is consumed by public.accept_invitation as before.
--
-- KNOWN RESIDUALS, not fixed here (the base has the same gaps).
--   1. The gates compare rank, party family and `owner`, not full permission sets. A permission-subset rule is
--      open work (tracked in the security register, not described here).
--   2. The shipper_* exemption reads accounts.account_type. Operator accounts left at the default 'shipper' do not
--      set it until TRZ-318's backfill, so on such accounts shipper_* roles are not refused.
--   3. dom135 and dom136 carry timestamps earlier than platform migrations already on the base, so
--      `supabase db push` needs --include-all on environments that already applied those. Apply them BEFORE
--      the app is deployed: an app deployed first calls functions that do not exist and refuses every invite
--      and role change (it fails closed, which is an outage).
--   4. A seat that holds invites.manage and outranks the role can renew an invitation's expiry without an
--      upper bound.
--
-- ORDER, AND WHY A REVOKE THEN A GRANT. A table-level REVOKE also clears column-level grants of the
-- same privilege (see dom128), so the columns are granted straight after. Idempotent and safe to re-run.
--
-- THE RESULT IS CHECKED. A REVOKE removes only grants made by the role running it, so the last block
-- asks the catalogue, which counts PUBLIC and other grantors too, and stops the migration if the token
-- is still readable or writable by `authenticated`.
--
-- TO PUT IT BACK (not recommended): grant select, update on table public.invitations to authenticated;
-- and restore invitations_update from 20250109000001.
--
-- THIS FILE'S REVERSE. It drops trz_outside_party_grant_refused and trz_owner_grant_refused (so dom136's reverse must run before it,
-- which the reverse order already does), drops invitations_update and puts nothing back, so after a rollback a signed-in
-- session can no longer update or renew an invitation at all until the policy is recreated. It does not
-- re-grant the SELECT and UPDATE it revoked, and trz_invite_member belongs to dom082's reverse, so the
-- narrowed signature stays. Every one of those leaves less access, never more, which is the only
-- direction a rollback here is allowed to be wrong in. The per-file rehearsal of this one file is
-- therefore expected to report those differences, as it does for dom128.

-- ── 1 · the token column ────────────────────────────────────────────────────────────────────────
revoke select, update on table public.invitations from authenticated;

grant select (id, email, account_id, invited_by, role, created_at, updated_at, expires_at,
              invitation_type, metadata)
  on table public.invitations to authenticated;

grant update (role, expires_at) on table public.invitations to authenticated;

revoke all on table public.invitations from anon;

-- ── 2 · the role hierarchy on update ─────────────────────────────────────────────────────────────
-- WHEN IS AN OUTSIDE-PARTY ROLE REFUSED. trz_outside_party_role (dom080) is the set. trz_role_grant_refusal
-- refuses it on any account, because it serves the logistics operator's own desk. The platform's member
-- and invitation paths also serve a shipper account managing its own staff, whose shipper_* roles are not
-- outside parties THERE, so this is the only difference: a shipper_* role on a shipper account is allowed.
-- Everything else in the set (customer, partner, subcontractor, vendor, and shipper_* on an operator
-- account) is refused, and the set itself is never restated. It runs as the caller, so an account the
-- caller cannot see is not a shipper account to them and the exemption does not apply: it fails closed.
create or replace function public.trz_outside_party_grant_refused(p_account uuid, p_role text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select public.trz_outside_party_role(p_role)
     and not exists (select 1 from public.accounts a
                      where a.id = p_account
                        and a.account_type = 'shipper'
                        and p_role like 'shipper\_%');
$$;
comment on function public.trz_outside_party_grant_refused(uuid, text) is
  'dom135 · TRZ-032. True when the role may not be granted on this account because it belongs to a party outside the account. Asks trz_outside_party_role (dom080), the one list; a shipper account''s own shipper_* roles are the single exemption.';
revoke all on function public.trz_outside_party_grant_refused(uuid, text) from public;
revoke all on function public.trz_outside_party_grant_refused(uuid, text) from anon;
grant execute on function public.trz_outside_party_grant_refused(uuid, text) to authenticated, service_role;

-- WHO MAY GRANT `owner`. dom080's trz_role_grant_refusal says ownership is transferred, not granted. The
-- platform's own rule is looser: any seat at the owner's level may grant it. Here only the account's primary
-- owner may, which is what the platform already allowed them and nobody else is now allowed. Runs as the
-- caller, like trz_outside_party_grant_refused, so a caller who cannot see the account is refused.
create or replace function public.trz_owner_grant_refused(p_account uuid, p_role text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select p_role = 'owner'
     and not exists (select 1 from public.accounts a
                      where a.id = p_account
                        and a.primary_owner_user_id = (select auth.uid()));
$$;
comment on function public.trz_owner_grant_refused(uuid, text) is
  'dom135 · TRZ-032. True when the role is `owner` and the caller is not the primary owner of the account. The primary owner keeps the ability the platform already gave them.';
revoke all on function public.trz_owner_grant_refused(uuid, text) from public;
revoke all on function public.trz_owner_grant_refused(uuid, text) from anon;
grant execute on function public.trz_owner_grant_refused(uuid, text) to authenticated, service_role;

drop policy if exists invitations_update on public.invitations;

create policy invitations_update on public.invitations
  for update to authenticated
  using (
    public.has_permission((select auth.uid()), account_id, 'invites.manage'::public.app_permissions)
    and (public.has_more_elevated_role((select auth.uid()), account_id, role)
         or public.has_same_role_hierarchy_level((select auth.uid()), account_id, role))
  )
  with check (
    public.has_permission((select auth.uid()), account_id, 'invites.manage'::public.app_permissions)
    and (public.has_more_elevated_role((select auth.uid()), account_id, role)
         or public.has_same_role_hierarchy_level((select auth.uid()), account_id, role))
    -- Not an outside-party role and not `owner` unless the caller is the primary owner, unless it is the
    -- role the row already holds (a renewal). The subquery reads the row as it was before this statement.
    and ((not public.trz_outside_party_grant_refused(account_id, role)
          and not public.trz_owner_grant_refused(account_id, role))
         or role = (select i.role from public.invitations i where i.id = invitations.id))
  );

comment on policy invitations_update on public.invitations is
  'dom135 · TRZ-032. invites.manage, and the caller out-ranks or equals both the current and the new role, and the new role is not an outside-party role (trz_outside_party_grant_refused) and is not `owner` unless the caller is the primary owner (trz_owner_grant_refused), unless it is unchanged. No cross-account exception.';

-- ── 3 · trz_invite_member stops handing the token back ───────────────────────────────────────────
-- The return type changes, so the function is dropped and created. Everything except the token is
-- exactly dom082's.
drop function if exists public.trz_invite_member(uuid, text, text, text);

create function public.trz_invite_member(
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
  v_row     public.invitations;
  v_audit   bigint;
begin
  perform public.trz_require_membership_admin(p_account, array['invites.manage']::text[],
                                             'invite somebody into this account');

  if not public.is_set('enable_team_accounts') then
    raise exception using errcode = '42501',
      message = 'Team accounts are switched off for this deployment, so nobody can be invited to one.';
  end if;

  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using errcode = '23514',
      message = format('%L is not an email address.', p_email);
  end if;

  v_refusal := public.trz_role_grant_refusal(p_account, p_role);
  if v_refusal is not null then
    raise exception using errcode = '42501', message = v_refusal;
  end if;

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

  insert into public.invitations (email, account_id, invited_by, role, invite_token)
  values (v_email, p_account, (select auth.uid()), p_role, extensions.uuid_generate_v4()::text)
  returning * into v_row;

  insert into public.trz_membership_audit
    (account_id, actor_user_id, actor_email, target_user_id, target_email, action, from_role, to_role, note)
  values (p_account, (select auth.uid()),
          (select u.email::text from auth.users u where u.id = (select auth.uid())),
          null, v_email, 'invited', null, p_role, p_note)
  returning trz_membership_audit.id into v_audit;

  id := v_row.id; email := v_row.email::text; role := v_row.role::text;
  role_display := coalesce((select d.display_name from public.trz_domestic_roles d where d.role_name = v_row.role), v_row.role::text);
  persona := public.trz_persona_for_role(v_row.role::text);
  -- No invite_token. This function only creates the invitation; the link is sent from the platform's
  -- Members page with Resend, which reads the token with the service role.
  expires_at := v_row.expires_at; audit_id := v_audit;
  return next;
end $$;

comment on function public.trz_invite_member(uuid, text, text, text) is
  'AT-PLT-013 · invite a person into a named role on this account. Writes the PLATFORM''s public.invitations row, with the platform''s token scheme and expiry, so public.accept_invitation consumes it unchanged. Restores in the database the has_more_elevated_role/has_same_role_hierarchy_level predicate that 20260107093634 moved out of RLS. dom135: does not return invite_token, which is a credential.';
revoke all on function public.trz_invite_member(uuid, text, text, text) from public;
grant execute on function public.trz_invite_member(uuid, text, text, text) to authenticated, service_role;

-- ── 4 · the result, from the catalogue ───────────────────────────────────────────────────────────
do $$ begin
  if has_column_privilege('authenticated', 'public.invitations', 'invite_token', 'SELECT') then
    raise exception 'dom135: authenticated can still SELECT public.invitations.invite_token after the revoke. It comes from another grantor, from PUBLIC, or from a role authenticated inherits. Find it with \dp and revoke it there.'
      using errcode = '42501';
  end if;
  if has_column_privilege('authenticated', 'public.invitations', 'invite_token', 'UPDATE')
     or has_column_privilege('authenticated', 'public.invitations', 'email', 'UPDATE') then
    raise exception 'dom135: authenticated can still UPDATE invite_token or email on public.invitations after the revoke. Find the grant with \dp and revoke it there.'
      using errcode = '42501';
  end if;
end $$;
