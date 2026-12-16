-- dom177 · TRZ-032 (part) · partner invitations have a capped expiry, outside-party seats do not read them, and a renewal
-- issues a new token.
--
-- public.partner_invitations (20250820213810_rename_subcontractor_to_partner.sql) is written from the signed-in user's
-- client: the partners invite route (apps/web/app/api/team-accounts/[accountId]/partners/invite/route.ts) inserts, and
-- resendPartnerInvitationAction (apps/web/app/home/[account]/partners/_lib/server/partner-actions.ts) renews by UPDATE of
-- invitation_token and expires_at. Who may write is decided by the permissive FOR ALL policy "Partner invitations
-- manageable by LSP with permission" (partners.manage), who may read by that policy and by "Partner invitations viewable
-- by LSP members" (has_role_on_account). This file leaves both as they are. It adds restrictive policies, which AND onto
-- them and so can only take access away, and one BEFORE UPDATE trigger that refuses a renewal outside the rules. Each of
-- the three rules below holds in the database on its own, whatever the application sends.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · the expiry a signed-in session may write
--
-- THE RULE NOW. A new partner invitation, and a renewal (an UPDATE that changes expires_at), must expire later than now
-- and no later than now plus 7 days, with ten minutes allowed for the application server's clock running ahead of the
-- database's. That is the bound dom175 put on public.invitations (invitations_update_expiry_cap), in the same words,
-- applied to this table.
--   * partner_invitations_insert_expiry_cap   restrictive policy, for insert to authenticated: the bound on a new row.
--   * trz_partner_invitation_renewal_trg      BEFORE UPDATE trigger, for a row whose expires_at changes, when the UPDATE
--     runs as authenticated or anon: the bound on a renewal. An UPDATE that leaves expires_at as it was (a cancellation,
--     which sets status and declined_at) does not fire it, whether or not the invitation has run out, and whatever expiry
--     an older row carries.
--
-- WHERE 7 DAYS COMES FROM. The app already uses it for partner invitations, in both writers: the invite route and the
-- renew action each set the expiry 7 days ahead, and the column's own default is `now() + interval '7 days'`. Nothing in
-- the repository writes a longer partner expiry, so 7 days is the cap; 30 days, the bound dom138 gave the sign-up hook for
-- all three invitation tables, is the longest any invitation kind lives (vendor invitations), not this one's lifetime.
--
-- WHY FROM NOW AND NOT FROM created_at. As in dom175: a renewal exists to bring back an invitation that has run out, so a
-- bound of created_at + 7 days would refuse every renewal; and created_at is an ordinary column the writer can set, so it
-- would bound nothing. The bound is one lifetime from the moment of the write.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · a renewal issues a new token
--
-- THE RULE NOW. The same trigger refuses a renewal that leaves invitation_token as it was. The link sent before the
-- renewal then matches no row, so it stops working (accept_partner_invitation, dom175, looks the invitation up by token).
-- The renew action already generates a new token with the same generator a new invitation uses; this makes the database
-- require it. An UPDATE that leaves expires_at as it was is not affected, and a token may be replaced without a renewal.
--
-- WHY A TRIGGER AND NOT A POLICY FOR THE RENEWAL. Both renewal rules compare the new row with the old one. A policy can
-- reach the old row only through a subquery on partner_invitations itself (dom175 does that on public.invitations), and
-- here that subquery would be planned under this table's own SELECT policies, which after section 3 contain a sublink:
-- Postgres refuses that as infinite recursion in policy (42P17), measured on a clean-room build of this tree. A BEFORE UPDATE trigger has
-- OLD and NEW directly. Its scope is written to match the insert policy's: it binds an UPDATE running as authenticated or
-- anon, read from current_user the way dom174's trz_protect_account_type does, and the function is SECURITY INVOKER with
-- search_path pinned to the empty string, and no role may execute it directly.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · seats held by an outside party do not reach the account's partner invitations
--
-- THE RULE NOW. A seat whose role the domestic module calls an outside party's on the inviting account (customer, vendor,
-- partner, subcontractor and the five shipper_* roles: public.trz_outside_party_role, dom080) does not read that account's
-- partner_invitations rows, and cannot insert, update or delete them either, whatever permission the role holds. Every
-- other seat is evaluated exactly as before: an inside seat still reads through has_role_on_account, and a holder of
-- partners.manage (owner and lsp_account_manager today, both inside roles) still manages.
--
-- ONE MECHANISM, NOT A SECOND RULE. The policies are dom150's containment, with this table's tenant column:
--
--     not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[]))
--
-- trz_outside_party_accounts() (dom150) is the list of accounts on which the CALLER holds an outside role, computed once
-- per statement as an InitPlan, empty for every staff seat, never the caller's own personal account, and SECURITY DEFINER
-- so a session that fails the MFA policy on accounts_memberships cannot read an empty list and fail open. The set of roles
-- is trz_outside_party_role's, the one place "outside" is decided. The question is asked per account: a person who is an
-- outside party on one account and staff on another reads the second account's invitations as before.
--
-- WHY THE POLICY NAMES ARE partner_invitations_outside_seat_<cmd>. dom150's `<table>_outside_party_<cmd>` names belong to
-- the domestic tenant tables, keyed on account_id, and sec_outside_party_seat.test.sql (REG-03) and
-- outsidePartyContainment.integration.test.ts hold exactly that set to exactly that expression. This is a platform table
-- with a different tenant column, so it carries the same predicate under a name of its own, and the domestic census is
-- unchanged. plt_partner_invitation_limits.test.sql pins these four.
--
-- WHAT IS NOT BOUND. service_role and the table owner bypass row security and are not authenticated or anon, so the admin
-- client and the SECURITY DEFINER functions are not affected by any of the rules above: the accept and decline routes look
-- the invitation up by token with the admin client and keep working, and accept_partner_invitation (dom175), which sets
-- status and never expires_at, is unchanged. The sign-up hook's own 30-day bound (dom138) still covers a row such a path
-- writes.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THIS FILE'S REVERSE (generated). It drops the five policies, the trigger and its function, which puts the table back
-- exactly: this file creates no table or grant and changes no existing policy or function. The four containment policies
-- depend on dom150's trz_outside_party_accounts(); dom150's own reverse drops that function with CASCADE, which removes
-- them as well if it ever runs first.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · the expiry a signed-in session may write on a new invitation
-- ─────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists partner_invitations_insert_expiry_cap on public.partner_invitations;

create policy partner_invitations_insert_expiry_cap on public.partner_invitations
  as restrictive
  for insert to authenticated
  with check (
    expires_at > now()
    and expires_at <= now() + interval '7 days' + interval '10 minutes'
  );

comment on policy partner_invitations_insert_expiry_cap on public.partner_invitations is
  'dom177 · TRZ-032. Restrictive: a new partner invitation must expire later than now and no later than now + 7 days (the '
  'column default and the lifetime the invite route writes) + 10 minutes of clock allowance. Does not change who may insert.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 and 2 · a renewal from a signed-in session: capped expiry and a new token
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_partner_invitation_renewal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- current_user, as dom174's trz_protect_account_type and kit.protect_account_fields read it: the role the UPDATE runs
  -- as. service_role, the table owner and definer functions running as their owner are not affected. The trigger's WHEN
  -- clause has already established that expires_at changes.
  if current_user in ('authenticated', 'anon') then
    if not (new.expires_at > now() and new.expires_at <= now() + interval '7 days' + interval '10 minutes') then
      raise exception using errcode = '42501',
        message = 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.';
    end if;
    if new.invitation_token is not distinct from old.invitation_token then
      raise exception using errcode = '42501',
        message = 'Renewing a partner invitation must issue a new invitation token.';
    end if;
  end if;
  return new;
end $$;

comment on function public.trz_partner_invitation_renewal() is
  'TRZ-032 (dom177). BEFORE UPDATE on public.partner_invitations, for a row whose expires_at changes (a renewal): when '
  'current_user is authenticated or anon, the new expiry must be later than now and no later than now + 7 days (the lifetime '
  'the renew action writes) + 10 minutes of clock allowance, and invitation_token must change, so the link sent before the '
  'renewal matches no row. service_role, the table owner and definer functions running as their owner are not affected.';

revoke all on function public.trz_partner_invitation_renewal() from public, anon, authenticated;

drop trigger if exists trz_partner_invitation_renewal_trg on public.partner_invitations;
create trigger trz_partner_invitation_renewal_trg
  before update on public.partner_invitations
  for each row
  when (new.expires_at is distinct from old.expires_at)
  execute function public.trz_partner_invitation_renewal();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · seats held by an outside party do not reach the account's partner invitations (dom150's containment)
-- ─────────────────────────────────────────────────────────────────────────────────────────────
drop policy if exists partner_invitations_outside_seat_select on public.partner_invitations;
drop policy if exists partner_invitations_outside_seat_insert on public.partner_invitations;
drop policy if exists partner_invitations_outside_seat_update on public.partner_invitations;
drop policy if exists partner_invitations_outside_seat_delete on public.partner_invitations;

create policy partner_invitations_outside_seat_select on public.partner_invitations
  as restrictive
  for select to authenticated
  using (not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

create policy partner_invitations_outside_seat_insert on public.partner_invitations
  as restrictive
  for insert to authenticated
  with check (not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

create policy partner_invitations_outside_seat_update on public.partner_invitations
  as restrictive
  for update to authenticated
  using (not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  with check (not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

create policy partner_invitations_outside_seat_delete on public.partner_invitations
  as restrictive
  for delete to authenticated
  using (not (primary_lsp_account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

comment on policy partner_invitations_outside_seat_select on public.partner_invitations is
  'dom177 · TRZ-032. Restrictive: a seat holding an outside-party role on the inviting account (trz_outside_party_role, '
  'dom080) does not read its partner invitations. dom150''s containment predicate on this table''s tenant column.';
comment on policy partner_invitations_outside_seat_insert on public.partner_invitations is
  'dom177 · TRZ-032. Restrictive: a seat holding an outside-party role on the inviting account does not insert its partner '
  'invitations, whatever permission the role holds. dom150''s containment predicate.';
comment on policy partner_invitations_outside_seat_update on public.partner_invitations is
  'dom177 · TRZ-032. Restrictive: a seat holding an outside-party role on the inviting account does not update its partner '
  'invitations, whatever permission the role holds. dom150''s containment predicate.';
comment on policy partner_invitations_outside_seat_delete on public.partner_invitations is
  'dom177 · TRZ-032. Restrictive: a seat holding an outside-party role on the inviting account does not delete its partner '
  'invitations, whatever permission the role holds. dom150''s containment predicate.';
