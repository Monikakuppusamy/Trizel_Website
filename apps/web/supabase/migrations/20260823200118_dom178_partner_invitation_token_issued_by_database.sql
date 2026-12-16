-- dom178 · TRZ-032 (part) · the database issues every partner invitation token a signed-in caller's write needs, and a
-- revival into 'pending' counts as a renewal.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- THE RULE NOW. A new BEFORE INSERT OR UPDATE trigger on public.partner_invitations,
-- trz_partner_invitation_issue_token_trg, applies when the write runs as a signed-in caller (authenticated or anon):
--   * INSERT: invitation_token is set by the database (gen_random_uuid()), whatever the caller sent. The caller reads it
--     back with RETURNING.
--   * UPDATE that changes invitation_token: refused. A signed-in caller never sets or changes the token directly, so an
--     earlier token can never be written back and a token cannot be changed ahead of a renewal.
--   * UPDATE that is a renewal: expires_at changes, or status moves into 'pending' from any other status (a declined,
--     cancelled or expired row brought back). The new expiry must be later than now and no later than now + 7 days + 10
--     minutes (dom177's cap, in the same words), and the database replaces invitation_token with a new random one, so
--     every link sent before the renewal matches no row.
--   * Any other UPDATE (a cancellation, a message change) is not affected and keeps the token.
-- INSERT ... ON CONFLICT DO UPDATE is covered by the same two branches: the INSERT branch issues the proposed row's token,
-- and the conflict's UPDATE is an UPDATE like any other (EXCLUDED carries the database-issued token, so a SET of
-- invitation_token from it is a change and is refused).
--
-- HOW IT SITS BESIDE dom177. dom177's partner_invitations_insert_expiry_cap policy and its trz_partner_invitation_renewal_trg
-- are left exactly as they are. Postgres fires BEFORE triggers of the same event in name order, and
-- trz_partner_invitation_issue_token_trg sorts before trz_partner_invitation_renewal_trg, so on a renewal this trigger
-- has already issued the new token when dom177's runs: dom177's "the token must change" check is then always met, and its
-- expiry check repeats this one. The order is asserted at the end of this file and by
-- plt_partner_invitation_limits.test.sql, so a rename that would reverse it fails the build instead of every renewal.
--
-- WHY A TRIGGER AND NOT A COLUMN PRIVILEGE. Revoking INSERT and UPDATE on invitation_token alone does nothing while
-- authenticated holds INSERT and UPDATE on the whole table, which it does here and which GRANT-BRIDGE.sql re-grants on
-- every row-secured table; the column-level form would need the table-level privileges revoked and every other column
-- granted one by one, and any later table-level grant would reopen it without a sound. The trigger holds whatever the
-- grants are, and it is also what issues the token on a renewal, which no privilege can do.
--
-- WHO IS BOUND, BY ROLE NAME. Like dom174's trz_protect_account_type and dom177's trigger, this reads current_user, the
-- role the write runs as, and binds authenticated and anon. service_role, the table owner and SECURITY DEFINER functions
-- running as their owner are not bound: accept_partner_invitation (dom175) and the decline route's admin client set status
-- and never the token or the expiry. A future definer function, or any service-role path, that writes expires_at, status
-- or invitation_token from a caller's input is not covered by this trigger and must apply the same rules itself.
--
-- EXISTING ROWS. No row is changed by this file. Rows written before it keep their token and expiry until their next
-- renewal.
--
-- THIS FILE'S REVERSE (generated). It drops the trigger and its function, which puts the table back exactly as dom177
-- left it.

create or replace function public.trz_partner_invitation_issue_token()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Signed-in callers only, by role name (see the file header): service_role, the table owner and definer functions
  -- running as their owner are not bound, and must apply these rules themselves if they write these columns from input.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.invitation_token := gen_random_uuid();
    return new;
  end if;

  if new.invitation_token is distinct from old.invitation_token then
    raise exception using errcode = '42501',
      message = 'A partner invitation''s token is issued by the database and cannot be set or changed directly.';
  end if;

  if new.expires_at is distinct from old.expires_at
     or (new.status = 'pending' and old.status is distinct from 'pending') then
    if not (new.expires_at > now() and new.expires_at <= now() + interval '7 days' + interval '10 minutes') then
      raise exception using errcode = '42501',
        message = 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.';
    end if;
    new.invitation_token := gen_random_uuid();
  end if;

  return new;
end $$;

comment on function public.trz_partner_invitation_issue_token() is
  'TRZ-032 (dom178). BEFORE INSERT OR UPDATE on public.partner_invitations, for writes running as authenticated or anon: '
  'an INSERT gets a database-issued invitation_token; an UPDATE may not change invitation_token; a renewal (expires_at '
  'changes, or status moves into pending) must expire later than now and no later than now + 7 days + 10 minutes and gets '
  'a new database-issued token. service_role, the table owner and definer functions running as their owner are not bound.';

revoke all on function public.trz_partner_invitation_issue_token() from public, anon, authenticated;

drop trigger if exists trz_partner_invitation_issue_token_trg on public.partner_invitations;
create trigger trz_partner_invitation_issue_token_trg
  before insert or update on public.partner_invitations
  for each row
  execute function public.trz_partner_invitation_issue_token();

-- The token trigger must fire before dom177's renewal trigger (BEFORE triggers of one event fire in name order).
do $$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.partner_invitations'::regclass
                    and t.tgname = 'trz_partner_invitation_renewal_trg') then
    raise exception 'dom178: dom177''s trz_partner_invitation_renewal_trg is not on public.partner_invitations';
  end if;
  if not ('trz_partner_invitation_issue_token_trg' collate "C" < 'trz_partner_invitation_renewal_trg' collate "C") then
    raise exception 'dom178: the token trigger would not fire before the renewal trigger';
  end if;
end $$;
