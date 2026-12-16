-- dom175 · TRZ-032 (part) · accepting a partner invitation leaves an existing seat as it is and matches the invited
-- address; a renewed team invitation expires at most one normal lifetime from now.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · public.accept_partner_invitation
--
-- The function (previously 20250822223224_fix_accept_partner_invitation_function.sql) is SECURITY DEFINER and is reached
-- from apps/web/app/api/auth/partner-invitations/accept/route.ts with the signed-in user's client. This file restates the
-- rules it enforces on the seat and on the address. A seat on an account is changed only through the two role-change
-- paths (update_account_member_role and trz_set_member_role, dom136, dom081 and dom141), and dom141's rule for a seat
-- held in an outside role is that it is removed and invited again, never re-roled; accepting an invitation is not one of
-- those paths.
--
-- THE RULE NOW.
--   * A person who already holds ANY seat on the inviting account, or who is its primary owner (accounts.
--     primary_owner_user_id), is refused, with a sentence saying so, and nothing is written: the invitation stays pending
--     and the seat keeps the role it had. Refusal was chosen over "keep the seat and carry on" because a partner
--     relationship sitting beside a seat of another kind is a state no screen expects, and because the platform's own invite path (trz_invite_member, dom135) already refuses to invite somebody who holds
--     a seat. No application flow seats a partner before acceptance: the partners invite route
--     (apps/web/app/api/team-accounts/[accountId]/partners/invite/route.ts) writes only partner_invitations, and removing a
--     partner's seat leaves the relationship, which this function already refuses ("Partner relationship already
--     exists"). The seat is inserted without ON CONFLICT, so a concurrent insert fails on the unique key instead of being
--     overwritten.
--   * The address is compared case-insensitively and trimmed, the way dom137's sign-up gate reads partner_email. A NULL
--     or empty address on either side refuses.
--   * The invitation row is locked when it is read (FOR UPDATE), so a decline or a cancellation running at the same time
--     either completes first, and this call then finds no pending invitation, or waits until this call has finished.
--
-- WHAT DOES NOT CHANGE. The signature (p_invitation_token uuid) returns jsonb, SECURITY DEFINER, search_path pinned to
-- '', the owner, and the EXECUTE grants: `create or replace` keeps them, and this file grants nothing. Every other line
-- is the previous body: the pending and unexpired lookup (now locking the row), the duplicate relationship refusal, the
-- status update, the relationship insert and the returned object, with the same messages. The seat is still `partner`, which
-- trz_outside_role_on_account (dom141) reads as outside on every account and dom150's restrictive policies keep out of
-- the domestic tables, so a partner seated here is contained exactly as before.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · public.invitations · how far a renewal may move expires_at
--
-- dom135 limits a signed-in session to UPDATE of role and expires_at, and invitations_update decides WHO may update a row.
-- This file bounds the value a renewal may write (dom135's known residual 4).
--
-- THE RULE NOW. A new RESTRICTIVE policy, invitations_update_expiry_cap. It ANDs onto invitations_update, so it only
-- takes access away and does not change who may update. When an UPDATE from a signed-in session changes expires_at, the
-- new value must be later than now and no later than now plus the platform's invitation lifetime, 7 days, with ten
-- minutes allowed for the application server's clock running ahead of the database's. An UPDATE that leaves expires_at
-- as it was (a role change) is not affected by it, whether or not the invitation has expired.
--
-- WHERE 7 DAYS COMES FROM. The column's own default, `current_timestamp + interval '7 days'` (20221215192558_schema.sql),
-- and renewInvitation in packages/features/team-accounts/src/server/services/account-invitations.service.ts, which writes
-- addDays(new Date(), 7). That renewal is the only signed-in writer of expires_at, and it passes.
--
-- WHY FROM NOW AND NOT FROM created_at. A bound of created_at + 7 days would refuse every renewal, because a renewal is
-- always later than the invitation's creation and always sets now + 7 days; the Renew action exists to bring back an
-- invitation that has run out. So the bound is one lifetime from the moment of the change, which is the most the
-- product ever writes. created_at is not writable from a signed-in session (dom135 grants UPDATE on role and expires_at
-- only), so the bound cannot be moved by editing the row either.
--
-- WHAT IT DOES NOT COVER. service_role and the table owner bypass row security, so the admin client and the
-- SECURITY DEFINER functions are not bounded by it. No such path writes expires_at today.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THIS FILE'S REVERSE (generated). It drops invitations_update_expiry_cap, which puts section 2 back exactly. It leaves
-- accept_partner_invitation as this file wrote it, because the previous body is in a platform migration the generator
-- does not read (docs/CLEANROOM.md, "Files whose reverse puts nothing back"). That body is self-contained, so the
-- function keeps working after the reverse, with the stricter checks. To put the old body back as well (not
-- recommended), re-run 20250822223224_fix_accept_partner_invitation_function.sql.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · accepting a partner invitation
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.accept_partner_invitation(
  p_invitation_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation record;
  v_user_id uuid;
  v_user_email text;
  v_relationship_id uuid;
  v_result jsonb;
begin
  -- Get the current user ID
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'User not authenticated';
  end if;

  -- Get user email
  select email into v_user_email
  from auth.users
  where id = v_user_id;

  -- Get the invitation, locked until this call ends, so a concurrent decline or cancel is never overwritten to accepted.
  select * into v_invitation
  from public.partner_invitations
  where invitation_token = p_invitation_token
  and status = 'pending'
  and expires_at > now()
  for update;

  if not found then
    raise exception 'Invalid or expired invitation';
  end if;

  -- The address must be present on both sides and match, ignoring case and surrounding spaces.
  if nullif(btrim(coalesce(v_user_email, '')), '') is null
     or nullif(btrim(coalesce(v_invitation.partner_email, '')), '') is null
     or lower(btrim(v_user_email)) <> lower(btrim(v_invitation.partner_email)) then
    raise exception using errcode = '42501',
      message = 'This invitation was sent to a different email address';
  end if;

  -- Check if relationship already exists
  if exists (
    select 1 from public.partner_relationships
    where primary_lsp_account_id = v_invitation.primary_lsp_account_id
    and partner_user_id = v_user_id
  ) then
    raise exception 'Partner relationship already exists';
  end if;

  -- A seat already held on this account keeps its role: accepting is never a role change. The account's primary owner is
  -- refused too, with or without a membership row.
  if exists (
    select 1 from public.accounts_memberships m
    where m.account_id = v_invitation.primary_lsp_account_id
    and m.user_id = v_user_id
  ) or exists (
    select 1 from public.accounts a
    where a.id = v_invitation.primary_lsp_account_id
    and a.primary_owner_user_id = v_user_id
  ) then
    raise exception using errcode = '23505',
      message = 'You already hold a seat on this account, so a partner invitation cannot be accepted onto it. Your seat has not been changed. Ask the account to remove that seat first if you are meant to join as a partner.';
  end if;

  -- Update invitation status
  update public.partner_invitations
  set
    status = 'accepted',
    accepted_at = now(),
    updated_at = now(),
    updated_by = v_user_id
  where id = v_invitation.id;

  -- Add user as team member with partner role. No ON CONFLICT: a seat that appeared since the check above fails on
  -- the unique key rather than being overwritten.
  insert into public.accounts_memberships (
    account_id,
    user_id,
    account_role,
    created_by,
    updated_by
  ) values (
    v_invitation.primary_lsp_account_id,
    v_user_id,
    'partner',
    v_user_id,
    v_user_id
  );

  -- Create partner relationship with correct columns
  insert into public.partner_relationships (
    primary_lsp_account_id,
    partner_user_id,
    partner_code,
    markup_percentage,
    markup_type,
    status,
    created_by,
    updated_by,
    created_at,
    updated_at
  ) values (
    v_invitation.primary_lsp_account_id,
    v_user_id,
    coalesce(v_invitation.partner_code, 'PARTNER-' || substring(v_user_id::text, 1, 8)),
    coalesce(v_invitation.markup_percentage, 0.0),
    coalesce(v_invitation.markup_type, 'percentage'),
    'active',
    v_user_id,
    v_user_id,
    now(),
    now()
  )
  on conflict (primary_lsp_account_id, partner_user_id)
  do nothing
  returning id into v_relationship_id;

  v_result := jsonb_build_object(
    'success', true,
    'primary_lsp_account_id', v_invitation.primary_lsp_account_id,
    'relationship_id', v_relationship_id,
    'message', 'You have been successfully added as a partner.'
  );

  return v_result;
end;
$$;

comment on function public.accept_partner_invitation(uuid) is
  'dom175 · TRZ-032. Accepts a pending, unexpired partner invitation for the signed-in user: seats them as `partner` on the '
  'inviting account and records the partner relationship. Refuses a user whose email is missing or differs from the invited '
  'address (case and surrounding spaces ignored), and a user who already holds any seat on that account or is its primary '
  'owner, whose seat is left unchanged. Locks the invitation row while it runs.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · a renewal moves expires_at at most one invitation lifetime ahead
-- ─────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists invitations_update_expiry_cap on public.invitations;

create policy invitations_update_expiry_cap on public.invitations
  as restrictive
  for update to authenticated
  using (true)
  with check (
    -- Unchanged: the subquery reads the row as it was before this statement, as dom135's invitations_update does.
    expires_at = (select i.expires_at from public.invitations i where i.id = invitations.id)
    or (expires_at > now()
        and expires_at <= now() + interval '7 days' + interval '10 minutes')
  );

comment on policy invitations_update_expiry_cap on public.invitations is
  'dom175 · TRZ-032. Restrictive: an UPDATE that changes expires_at must set it later than now and no later than now + 7 '
  'days (the column default and the Renew action''s lifetime) + 10 minutes of clock allowance. Does not change who may update '
  '(invitations_update decides that).';
