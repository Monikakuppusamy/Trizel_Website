-- dom136 · TRZ-032 (part) · the platform's member role change checks the role being GRANTED.
--
-- WHAT IS WRONG TODAY (GAP-01 in domestic/migrations/tests/rol_membership_authority.test.sql, measured in
-- dom081's header). packages/features/team-accounts AccountMembersService.updateMemberRole asks
-- can_action_account_member(account, user), which compares the caller with the member's CURRENT role, and then
-- writes the new role with the admin client. Nothing compares the NEW role with the caller's. So a seat holding
-- members.manage could give a member it out-ranks any role on the platform, `owner` included, and with it
-- permissions the caller does not hold itself. Because the write goes through the service role, no policy on
-- accounts_memberships could have stopped it.
--
-- WHAT THIS ADDS. public.update_account_member_role, called with the signed-in user's own client. It makes the
-- platform's checks from the inside, so no caller reaches the write without them:
--   0. the caller holds a seat on THIS account (another tenant's user is refused, 42501).
--   1. can_action_account_member(account, user): the platform's own check on the TARGET (members.manage, not
--      yourself, not the primary owner, and the caller out-ranks the member's current role). It raises with
--      its own wording.
--   2. the role being GRANTED is not an outside-party role: trz_outside_party_grant_refused (dom135), which asks
--      trz_outside_party_role (dom080), the list trz_role_grant_refusal refuses on. A role below the caller can
--      carry rights the caller does not hold (`customer` carries invoices.approve and invoices.create, `vendor`
--      carries settings.manage and rate_cards.create), so rank alone is not the rule.
--   2b. `owner` is granted only by the account's primary owner (trz_owner_grant_refused, dom135).
--   3. the role being GRANTED is at or below the caller's own level: has_more_elevated_role OR
--      has_same_role_hierarchy_level, the rule the platform's invite path has always applied
--      (invitations_create_self in the base schema, and checkInvitationPermissions today).
-- The service drops the admin client for this write, and the update now records who made it (updated_by),
-- which the service-role write could not.
--
-- WHAT THIS DOES NOT CHANGE.
--   · The primary owner out-ranks every role, so they can still grant `owner`, as the platform intends; a
--     non-primary seat cannot, including another seat holding the `owner` role (step 2b enforces it: rank
--     alone would have let it). Moving the primary owner itself stays with transfer_team_account_ownership.
--     Not even the primary owner grants an outside-party role.
--   · Shipper-side roles on a shipper account are granted exactly as before. trz_set_member_role (dom081) is
--     NOT reused: its trz_role_grant_refusal treats the shipper roles as outside parties on every account, which
--     is right on an LSP operator's account and would stop a shipper managing its own staff. The outside-party
--     check here is the same set with that one exemption (see trz_outside_party_grant_refused in dom135).
--   · The persona projection dom062 keeps for domestic seats is still only maintained by trz_set_member_role,
--     as it was before this file.
--
-- KNOWN RESIDUALS, not fixed here (the base has the same gaps; the full list is in dom135's header).
--   1. The gates compare rank, party family and `owner`, not full permission sets. A permission-subset rule is
--      open work (tracked in the security register, not described here).
--   2. The shipper_* exemption reads accounts.account_type, which operator accounts left at the default
--      'shipper' do not set until TRZ-318's backfill, so on such accounts shipper_* roles are not refused.
--   3. Apply this file before the app is deployed, with --include-all where later platform migrations are
--      already applied: the app calls this function for every role change and fails closed without it.
--
-- THIS FILE'S REVERSE drops the function. The service then fails closed (the RPC is missing) rather than
-- falling back to the admin-client write.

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
end $$;

comment on function public.update_account_member_role(uuid, uuid, varchar) is
  'dom136 · TRZ-032. Change a member''s role from the signed-in user''s session: the caller holds a seat here, can_action_account_member on the target, the new role is not an outside-party role, `owner` comes only from the primary owner, and it is at or below the caller''s own level. Replaces the admin-client write in AccountMembersService.updateMemberRole.';

revoke all on function public.update_account_member_role(uuid, uuid, varchar) from public;
-- The hosted project's default privileges grant EXECUTE to anon directly, not through PUBLIC.
revoke all on function public.update_account_member_role(uuid, uuid, varchar) from anon;
grant execute on function public.update_account_member_role(uuid, uuid, varchar) to authenticated, service_role;
