-- dom182 · TRZ-319 (part 1 of 4) · a portal grant on a relationship, the record that will replace a guest's seat.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHY (ADR-021, domestic/docs/adr/ADR-021-portal-grants-replace-guest-seats.md)
--
-- The platform seats an outside party on the INVITING company's own account: `customer` and `partner` on an LSP's
-- account, `vendor` on a shipper's account, `subcontractor` on an LSP's account. The relationship each seat stands for is
-- already recorded on its own (customer_relationships, vendor_relationships, partner_relationships,
-- subcontractor_relationships); the seat is a second copy of that fact, and it carries the role's permissions onto the
-- host's account (`customer` holds invoices.approve and rate_cards.approve, `vendor` holds settings.manage). dom135, dom141
-- and dom150 each fenced one consequence. TRZ-319 removes the cause: a guest holds a GRANT on the relationship, not a seat.
--
-- WHAT THIS FILE DOES (part 1 of 4: nothing reads the grant yet, so no user sees a change)
--   1. public.trz_portal_grants: one row per (relationship, person, host, guest), at most one of them active. The relationship is a typed foreign key, one of four;
--      account_id (the HOST, whose data a portal reads) and guest_account_id (the guest company's OWN account) are copied
--      from the relationship by a trigger and never taken from the caller.
--      A grant's kind, relationship and person never change after it is written (the same trigger refuses it). Nor do the
--      host and guest it was written for: when its relationship row is re-pointed at another host or guest company, the
--      grant is REVOKED and keeps the companies it named (section 2b). It never moves to the new company; whoever works
--      there is granted on their own. (Before Sai's review on 16 Nov the grant followed the relationship, which let a
--      guest move its grant to another account by re-pointing the vendor relationship it hangs on.) The person whose
--      relationship was re-pointed may be granted again on the new companies: the old row does not block it.
--   2. public.trz_holds_seat_on(user, account, kind): "works for that company": the user's own personal account, an
--      account they own, or a membership held in a role INSIDE that account's family. A guest seat is not working for a
--      company: a vendor or subcontractor seat on another firm (dom141 trz_outside_role_on_account) must not make someone
--      that firm's person (independent review, 16 Nov). Nor does a shipper_* seat on a company that is an LSP, whatever
--      its account_type says: create_team_account leaves an LSP typed 'shipper' by default, and dom141 then reads a
--      shipper_* seat there as inside. So a shipper_* seat does not count when the grant is a vendor or subcontractor one
--      (its guest is an LSP by definition), or when the company acts as an LSP anywhere (it is the LSP of a customer or
--      subcontractor relationship, the LSP of a partner relationship, the vendor of a vendor relationship, or holds an lsp_*
--      seat). Sai's review, 16 Nov.
--   3. public.has_portal_grant(host, kind): the one question part 2 puts in place of has_role_on_account(host, '<guest role>').
--      True only while the grant is active AND the person still holds a seat on the guest's own account, so removing someone
--      from their own company also ends their portal.
--   4. public.trz_my_portal_grants(): the caller's own active grants, for the account switcher (part 2).
--   5. public.trz_issue_portal_grant / trz_revoke_portal_grant: the two functions a caller writes through. Issue is
--      service_role only in part 1 (part 3 calls it from the accept flows); revoke is open to host staff holding
--      members.manage who are not themselves an outside party on the host, to the grantee, and to a session whose role is
--      service_role (read from the session's role setting, never inferred from a missing user id). A refused or unknown
--      grant gets the same plain 'not permitted', so the answer says nothing about which grants exist. The backfill (6)
--      and the relationship trigger (section 2b) also write the table; `authenticated` writes it through none of these
--      but revoke.
--   6. The backfill, public.trz_backfill_portal_grants() (service_role only, idempotent): every guest-role seat on an account the person does not own gets the grant its relationship implies.
--      NO MEMBERSHIP IS REMOVED (that is part 4). A seat with no matching relationship gets no grant and is listed by the
--      view public.trz_guest_seats_without_grant for a decision (ADR-021 D6), never guessed.
--   7. Section 3b: a GUEST seat on a shipper (trz_guest_seat_accounts) may no longer insert, delete or re-point that
--      shipper's vendor relationships, nor change another vendor's row; it may still update its OWN vendor row's profile
--      columns, which is what the vendor onboarding and profile screens write through that seat. The shipper's own
--      shipper_* staff are not guests, and definer functions (merge_vendor_rate_cards_to_lsp) are not refused.
--   8. Section 2c: removing a guest seat from the host, or changing its role away from the guest role, revokes that
--      person's grants of that kind on that host.
--
-- WHAT IT DOES NOT DO
--   * No platform policy, function or app path changes, except section 3b (vendor_relationships writes by a guest seat,
--     see 7) and section 2c (a trigger on accounts_memberships, see 8). Every guest keeps reaching what it reaches today, through its seat.
--   * The relationship's own status is not consulted by has_portal_grant: today a seat works whatever that status, and
--     part 2 must not change what a guest sees while it swaps the mechanism. Whether a suspended relationship should close
--     the portal is a decision recorded in ADR-021 for part 2.
--
-- ISOLATION (domestic/docs/isolation-convention.md)
--   * section 1: account_id is the host. The grant belongs to the host's data, which is what a portal reads.
--   * section 2: RLS on; ONE permissive policy, select, for the grantee and for host staff holding members.manage.
--     `authenticated` holds SELECT only, so there is no write policy and no write gate (section 2.2 census: a table
--     authenticated cannot write needs none).
--   * section 2.3: the TRUNCATE revoke below the create table.
--   * section 2.4: the select containment policy, exactly as dom150 writes it. During parts 1 to 3 a guest still seated
--     on the host is an outside party there, so it cannot read grant rows through the table; it reads its own through
--     trz_my_portal_grants and is asked about through has_portal_grant, both definers. After part 4 no guest is seated on
--     a host and the policy simply holds.
--   * section 3: tenant-leading index on (account_id, kind, user_id).
--   * section 2.4 rule 5: the two definers that decide "is the caller staff here" refuse an outside party first.
--
-- FUNCTION PRIVILEGES. Every function here revokes EXECUTE from public, anon AND authenticated before granting it back to
-- whom it is meant for. `from public` alone is not enough on Supabase: the project's default privileges grant EXECUTE on
-- every new function straight to anon and authenticated. Measured on a built database (15 Nov 2026): with `from public`
-- only, all seven functions were executable by anon, trz_issue_portal_grant included. plt_portal_grants FN-02 pins
-- every function against anon, and every service-only one against authenticated.
--
-- LOCKING. Creating the follow triggers takes a SHARE ROW EXCLUSIVE lock on each of the four platform relationship tables,
-- and the backfill reads them. lock_timeout is set to 5s for the file, as dom173 does, and the value it found is put
-- back at its end, so a deploy behind a long transaction on one of those tables fails fast instead of queueing every
-- writer behind it. Session-level, because a runner may send the file statement by statement: the first version set it
-- transaction-local, and in the clean room the saved value was gone by the last statement.
-- statement_timeout is set to 60s for the file the same way: lock_timeout does not stop a statement that already holds
-- its locks, and the backfill is one statement over every guest seat, so a runner that sends the whole file in one
-- transaction still has the backfill fail rather than hold the relationship tables for long (Sai's third read, 17 Nov).
--
-- RACE WINDOWS, and what closes each:
--   * a relationship re-pointed between issue reading it and the grant going in: issue reads the relationship FOR SHARE,
--     so the re-point waits for the grant (and then revokes it, section 2b) or the grant waits for the re-point;
--   * a person leaving the guest company between the seat check and the insert, or a relationship changed under the
--     backfill: the derive trigger checks "works for the guest" again on every insert, against the relationship as it
--     reads it then, so no insert path can write a grant the rule would refuse;
--   * a person leaving the guest company after the grant is written: has_portal_grant checks it again on every read;
--   * two issues of the same grant at once: the partial unique indexes make one of them a no-op;
--   * a relationship re-pointed while the backfill reads it: each backfill statement reads its relationships FOR SHARE,
--     as issue does;
--   * a revoke racing an issue: revoke locks the row FOR UPDATE, and issue only re-activates a row that is revoked when
--     its update runs, so the last one to commit wins and the row is never half of each. Revoke decides who is asking
--     BEFORE it locks, so a caller who may not revoke never waits on (or holds up) a grant someone else is working on;
--   * a BEFORE trigger re-pointing a relationship (validate_vendor_relationship): the follow triggers name no columns, so
--     they fire on the final row whatever the statement named.
--
-- REVERSE. The generated per-file reverse drops the four follow triggers, the seat trigger on accounts_memberships, the
-- vendor_relationships guard trigger and its three guest_vendor policies, the view, the table and the twelve functions. Grants written by the backfill go with the
-- table; memberships were never touched, so nothing else needs restoring.
--
-- DEPLOYING. This file's timestamp, 20260823200122, sorts BEFORE dom186 and the platform's October and November
-- migrations. A database that already has those applied refuses it on a plain `supabase db push`; run
-- `supabase db push --include-all`, as every dom migration needs.
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- ─── 0 · lock and statement timeouts for this file (put back in section 9) ──────────────────────────────────

-- session-level, not transaction-local: a migration runner may send this file statement by statement outside one
-- transaction (the clean room does), and a local setting would then last a single statement
select set_config('trz.dom182_found_lock_timeout', current_setting('lock_timeout'), false);
select set_config('lock_timeout', '5s', false);
select set_config('trz.dom182_found_statement_timeout', current_setting('statement_timeout'), false);
select set_config('statement_timeout', '60s', false);

-- ─── 1 · the table ───────────────────────────────────────────────────────────────────────────

create table if not exists public.trz_portal_grants (
  id                             uuid primary key default extensions.uuid_generate_v4(),
  kind                           text not null check (kind in ('customer', 'vendor', 'partner', 'subcontractor')),
  customer_relationship_id       uuid references public.customer_relationships (id) on delete cascade,
  vendor_relationship_id         uuid references public.vendor_relationships (id) on delete cascade,
  partner_relationship_id        uuid references public.partner_relationships (id) on delete cascade,
  subcontractor_relationship_id  uuid references public.subcontractor_relationships (id) on delete cascade,
  account_id                     uuid not null references public.accounts (id) on delete cascade,
  guest_account_id               uuid not null references public.accounts (id) on delete cascade,
  user_id                        uuid not null references auth.users (id) on delete cascade,
  status                         text not null default 'active' check (status in ('active', 'revoked')),
  granted_by                     uuid references auth.users (id) on delete set null,
  granted_at                     timestamptz not null default now(),
  revoked_by                     uuid references auth.users (id) on delete set null,
  revoked_at                     timestamptz,
  constraint trz_portal_grants_one_relationship check (
    num_nonnulls(customer_relationship_id, vendor_relationship_id, partner_relationship_id, subcontractor_relationship_id) = 1),
  constraint trz_portal_grants_kind_matches check (
       (kind = 'customer'      and customer_relationship_id      is not null)
    or (kind = 'vendor'        and vendor_relationship_id        is not null)
    or (kind = 'partner'       and partner_relationship_id       is not null)
    or (kind = 'subcontractor' and subcontractor_relationship_id is not null)),
  -- ADR-013 §2.1: a relationship of an account with itself is never a portal. Unconditional: a grant keeps the two
  -- companies it was written for, and a relationship later re-pointed at the host itself revokes it without moving it.
  constraint trz_portal_grants_not_self check (account_id <> guest_account_id),
  constraint trz_portal_grants_revocation_stamped check ((status = 'revoked') = (revoked_at is not null))
);

revoke truncate on table public.trz_portal_grants from anon, authenticated;

comment on table public.trz_portal_grants is
  'TRZ-319 / ADR-021: a person''s portal access to a host company through one relationship. Replaces the guest seat on the host''s account. Written by trz_issue_portal_grant, trz_revoke_portal_grant, trz_backfill_portal_grants and the relationship trigger trz_portal_grants_follow (which only revokes); signed-in sessions may only read it.';

-- One grant per relationship, person AND the two companies it names: a relationship re-pointed at other companies revokes
-- the old grant (section 2b), and the person may then be granted on the new ones without being locked out by the old
-- row, e.g. after merge_vendor_rate_cards_to_lsp moves a vendor from its personal account to its own LSP (Sai's review,
-- 16 Nov). At most one of them is active at a time.
create unique index if not exists trz_portal_grants_customer_user_companies_uq      on public.trz_portal_grants (customer_relationship_id, user_id, account_id, guest_account_id)      where customer_relationship_id is not null;
create unique index if not exists trz_portal_grants_vendor_user_companies_uq        on public.trz_portal_grants (vendor_relationship_id, user_id, account_id, guest_account_id)        where vendor_relationship_id is not null;
create unique index if not exists trz_portal_grants_partner_user_companies_uq       on public.trz_portal_grants (partner_relationship_id, user_id, account_id, guest_account_id)       where partner_relationship_id is not null;
create unique index if not exists trz_portal_grants_subcontractor_user_companies_uq on public.trz_portal_grants (subcontractor_relationship_id, user_id, account_id, guest_account_id) where subcontractor_relationship_id is not null;
create unique index if not exists trz_portal_grants_customer_user_active_uq      on public.trz_portal_grants (customer_relationship_id, user_id)      where customer_relationship_id is not null and status = 'active';
create unique index if not exists trz_portal_grants_vendor_user_active_uq        on public.trz_portal_grants (vendor_relationship_id, user_id)        where vendor_relationship_id is not null and status = 'active';
create unique index if not exists trz_portal_grants_partner_user_active_uq       on public.trz_portal_grants (partner_relationship_id, user_id)       where partner_relationship_id is not null and status = 'active';
create unique index if not exists trz_portal_grants_subcontractor_user_active_uq on public.trz_portal_grants (subcontractor_relationship_id, user_id) where subcontractor_relationship_id is not null and status = 'active';
create index if not exists trz_portal_grants_account_kind_user_idx on public.trz_portal_grants (account_id, kind, user_id);
create index if not exists trz_portal_grants_user_idx on public.trz_portal_grants (user_id) where status = 'active';

-- ─── 2 · host and guest come from the relationship, never from the caller ─────────────────────

create or replace function public.trz_portal_grant_derive_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host  uuid;
  v_guest uuid;
begin
  -- what a grant IS never changes: a different kind, relationship or person is a different grant, issued on its own
  -- (and checked on its own: the seat check in trz_issue_portal_grant would be skipped by an update of user_id)
  if tg_op = 'UPDATE' and (new.kind                          is distinct from old.kind
                        or new.customer_relationship_id      is distinct from old.customer_relationship_id
                        or new.vendor_relationship_id        is distinct from old.vendor_relationship_id
                        or new.partner_relationship_id       is distinct from old.partner_relationship_id
                        or new.subcontractor_relationship_id is distinct from old.subcontractor_relationship_id
                        or new.user_id                       is distinct from old.user_id) then
    raise exception 'portal_grant_immutable: a grant''s kind, relationship and person cannot change; revoke it and issue another'
      using errcode = '55000';
  end if;

  if new.kind = 'customer' then
    select r.lsp_account_id, r.customer_account_id into v_host, v_guest
      from public.customer_relationships r where r.id = new.customer_relationship_id;
  elsif new.kind = 'vendor' then
    select r.shipper_account_id, r.vendor_account_id into v_host, v_guest
      from public.vendor_relationships r where r.id = new.vendor_relationship_id;
  elsif new.kind = 'partner' then
    -- a partner relationship names a PERSON; their guest account is their personal account (accounts.id = user id)
    select r.primary_lsp_account_id, r.partner_user_id into v_host, v_guest
      from public.partner_relationships r where r.id = new.partner_relationship_id;
  elsif new.kind = 'subcontractor' then
    select r.primary_lsp_account_id, r.subcontractor_account_id into v_host, v_guest
      from public.subcontractor_relationships r where r.id = new.subcontractor_relationship_id;
  end if;

  if tg_op = 'UPDATE' then
    -- A grant stays tied to the host and guest it was written for. If its relationship now names another host or another
    -- guest (section 2b), the grant is revoked and KEEPS the companies it named: it is never carried to the new company,
    -- so re-pointing a relationship cannot move anyone's access, and no re-point is refused because of a grant (a partner
    -- re-pointed at a person with no personal account included, whose account the grant could not name).
    if v_host is distinct from old.account_id or v_guest is distinct from old.guest_account_id then
      new.account_id := old.account_id;
      new.guest_account_id := old.guest_account_id;
      if new.status = 'active' then
        new.status := 'revoked';
        new.revoked_at := now();
        new.revoked_by := null;
      end if;
      return new;
    end if;
    -- anything else (a revoke, an issue re-activating the row) keeps host and guest as written
    new.account_id := old.account_id;
    new.guest_account_id := old.guest_account_id;
    return new;
  end if;

  if v_host is null or v_guest is null then
    raise exception 'portal_grant_relationship_not_found: no % relationship for this grant', new.kind
      using errcode = 'P0002';
  end if;

  new.account_id := v_host;
  new.guest_account_id := v_guest;

  -- Every insert, whichever path wrote it (issue, the backfill, a fixture as the owner), is checked here against the
  -- relationship as it reads NOW: the person must work for the guest company. This closes the window between a caller's
  -- own check and the insert (a re-point or a departure in between), and makes this trigger the one place the rule lives.
  if not public.trz_holds_seat_on(new.user_id, v_guest, new.kind) then
    raise exception 'portal_grant_person_not_on_guest_account: the person does not work for the guest company'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.trz_portal_grant_derive_accounts() from public, anon, authenticated;

-- every insert and every update, whatever columns it names: on insert host and guest come from the relationship and the
-- person is checked; on update they never change, and a relationship that no longer names them revokes the grant
drop trigger if exists trz_portal_grants_derive_accounts on public.trz_portal_grants;
create trigger trz_portal_grants_derive_accounts
  before insert or update
  on public.trz_portal_grants
  for each row execute function public.trz_portal_grant_derive_accounts();

-- ─── 2b · a relationship re-pointed at another company ENDS its grants ────────────────────────
--
-- The relationship tables are writable on their company columns: merge_vendor_rate_cards_to_lsp (20250712002000) moves
-- vendor_relationships.vendor_account_id from a vendor's personal account to its LSP account, and holders of
-- customers.manage, partners.manage and subcontractors.manage may update their relationship rows through RLS. A grant
-- must not follow such a change: the first version re-derived host and guest here, so a guest who could re-point the
-- vendor relationship its grant hangs on could move its grant to another account (Sai's review, 16 Nov). Now this
-- trigger touches the dependent grants and the derive trigger above revokes each one whose relationship no longer names
-- the companies it was written for; the people of the new company are granted on their own (part 2's bridge, or part 3's
-- invitations). SECURITY DEFINER because the session that updates the relationship holds no write on grants.
--
-- The four triggers fire on EVERY update and decide in their WHEN clause, which sees the final row. They carry no
-- "update of <columns>" list: that list is matched against the columns the STATEMENT names, so a BEFORE trigger that
-- re-points the row would slip past it. validate_vendor_relationship does exactly that: an update of vendor_status on a
-- relationship whose vendor is a personal account moves vendor_account_id to the same person's LSP account, and with a
-- column list the grant would not have been revoked (Sai's review, 16 Nov; plt_portal_grants FOL-08).

create or replace function public.trz_portal_grants_follow_relationship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'customer_relationships' then
    update public.trz_portal_grants g set account_id = g.account_id where g.customer_relationship_id = new.id;
  elsif tg_table_name = 'vendor_relationships' then
    update public.trz_portal_grants g set account_id = g.account_id where g.vendor_relationship_id = new.id;
  elsif tg_table_name = 'partner_relationships' then
    update public.trz_portal_grants g set account_id = g.account_id where g.partner_relationship_id = new.id;
  elsif tg_table_name = 'subcontractor_relationships' then
    update public.trz_portal_grants g set account_id = g.account_id where g.subcontractor_relationship_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function public.trz_portal_grants_follow_relationship() from public, anon, authenticated;

drop trigger if exists trz_portal_grants_follow on public.customer_relationships;
create trigger trz_portal_grants_follow
  after update on public.customer_relationships
  for each row when (old.lsp_account_id is distinct from new.lsp_account_id
                  or old.customer_account_id is distinct from new.customer_account_id)
  execute function public.trz_portal_grants_follow_relationship();

drop trigger if exists trz_portal_grants_follow on public.vendor_relationships;
create trigger trz_portal_grants_follow
  after update on public.vendor_relationships
  for each row when (old.shipper_account_id is distinct from new.shipper_account_id
                  or old.vendor_account_id is distinct from new.vendor_account_id)
  execute function public.trz_portal_grants_follow_relationship();

drop trigger if exists trz_portal_grants_follow on public.partner_relationships;
create trigger trz_portal_grants_follow
  after update on public.partner_relationships
  for each row when (old.primary_lsp_account_id is distinct from new.primary_lsp_account_id
                  or old.partner_user_id is distinct from new.partner_user_id)
  execute function public.trz_portal_grants_follow_relationship();

drop trigger if exists trz_portal_grants_follow on public.subcontractor_relationships;
create trigger trz_portal_grants_follow
  after update on public.subcontractor_relationships
  for each row when (old.primary_lsp_account_id is distinct from new.primary_lsp_account_id
                  or old.subcontractor_account_id is distinct from new.subcontractor_account_id)
  execute function public.trz_portal_grants_follow_relationship();

-- ─── 2c · a guest seat removed from the host ENDS its grants ──────────────────────────────────
--
-- Until Part 4 a guest holds its seat on the host beside its grant, and the host manages the guest through the seat: the
-- members screen removes it, or changes its role. The grant must not outlive that decision, or the person would keep a
-- portal the host has just taken away. So when a seat in one of the four guest roles is deleted, or its account_role
-- changes away from that role, the person's active grants of that kind on that host are revoked, the same way
-- trz_revoke_portal_grant revokes (status, revoked_at, revoked_by), with the remover as revoked_by when there is one.
-- AFTER the change, one statement per seat; SECURITY DEFINER because the session that removes a seat holds no write on
-- grants (Sai's third read, 17 Nov; plt_portal_grants SEAT-05 to SEAT-08).

create or replace function public.trz_portal_grants_follow_seat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.account_role::text in ('customer', 'vendor', 'partner', 'subcontractor')
     and (tg_op = 'DELETE' or new.account_role is distinct from old.account_role) then
    update public.trz_portal_grants g
       set status = 'revoked', revoked_at = now(), revoked_by = (select auth.uid())
     where g.user_id = old.user_id
       and g.account_id = old.account_id
       and g.kind = old.account_role::text
       and g.status = 'active';
  end if;
  return null;
end;
$$;

revoke all on function public.trz_portal_grants_follow_seat() from public, anon, authenticated;

drop trigger if exists trz_portal_grants_follow_seat on public.accounts_memberships;
create trigger trz_portal_grants_follow_seat
  after delete or update of account_role on public.accounts_memberships
  for each row execute function public.trz_portal_grants_follow_seat();

-- ─── 3 · does a person hold a seat on an account ─────────────────────────────────────────────

create or replace function public.trz_holds_seat_on(p_user uuid, p_account uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and p_account is not null and (
       p_account = p_user
    or exists (select 1 from public.accounts a where a.id = p_account and a.primary_owner_user_id = p_user)
    -- a seat in a role inside the account's family only (dom141): a customer, vendor, partner or subcontractor seat on a
    -- company, or a shipper_* seat on an LSP, is a guest there and does not make the person that company's own
    or exists (select 1 from public.accounts_memberships m
                where m.account_id = p_account and m.user_id = p_user
                  and not public.trz_outside_role_on_account(m.account_id, m.account_role::text)
                  -- dom141 decides "is this an LSP" from account_type, and an LSP made by create_team_account is typed
                  -- 'shipper' by default, so on such an LSP it reads a shipper_* seat as inside. Here a shipper_* seat
                  -- counts only on a company that is not an LSP: the guest of a vendor or subcontractor grant is an LSP
                  -- by definition, and any company that acts as an LSP somewhere is treated as one
                  and not (m.account_role::text like 'shipper\_%' and (
                         p_kind in ('vendor', 'subcontractor')
                      or exists (select 1 from public.customer_relationships r      where r.lsp_account_id = p_account)
                      or exists (select 1 from public.vendor_relationships r        where r.vendor_account_id = p_account)
                      or exists (select 1 from public.subcontractor_relationships r where r.primary_lsp_account_id = p_account
                                                                                       or r.subcontractor_account_id = p_account)
                      -- an LSP that has only partners so far (Sai's review, 16 Nov; plt_portal_grants MIS-03)
                      or exists (select 1 from public.partner_relationships r       where r.primary_lsp_account_id = p_account)
                      or exists (select 1 from public.accounts_memberships x
                                  where x.account_id = p_account and x.account_role::text like 'lsp\_%'))))
  );
$$;

revoke all on function public.trz_holds_seat_on(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.trz_holds_seat_on(uuid, uuid, text) to service_role;

comment on function public.trz_holds_seat_on(uuid, uuid, text) is
  'TRZ-319: true when the user works for the guest company of a grant of this kind: it is their personal account, they own it, or they hold a seat on it in a role inside its family (dom141 trz_outside_role_on_account; a guest seat does not count), and a shipper_* seat counts only on a company that is not an LSP (never for a vendor or subcontractor grant, never on a company that acts as an LSP, whatever its account_type). service_role only; the session-facing helpers below call it for auth.uid() alone.';

-- ─── 3b · a guest seat on the shipper may not rewrite a vendor relationship ───────────────────
--
-- vendor_relationships_shipper_all (20250108121001) admits ANY member of the shipper to every write on the shipper's
-- vendor relationships, so a guest vendor seat could re-point a relationship (which, before section 2b, moved its
-- grant), change its status, insert one or delete one, and rewrite another vendor's row (Sai's review, 16 Nov).
--
-- Not "staff only", though: two app paths let a vendor complete its OWN row through that same seat, with the signed-in
-- client: auth/vendor-onboarding (vendor-onboarding-actions.ts) and home/[account]/vendor-onboarding
-- (update-vendor-profile.ts). They write the vendor's profile columns only. So, for a caller who holds a GUEST seat on
-- the shipper (trz_guest_seat_accounts below):
--   * insert and delete: refused (the onboarding insert runs with the admin client);
--   * update: only on its own vendor row (the vendor account is its personal account or a company it works for), and
--     only of the profile columns those two paths write. Everything else, the two company columns and the status
--     included, raises 42501.
--
-- Who counts as a guest here is a GUEST SEAT, not dom150's "outside party": trz_outside_party_role (dom080) counts every
-- shipper_* role as outside on any account, and on a shipper those are its own staff (shipper_account_manager and
-- shipper_procurement_manager hold vendors.manage). Keyed on trz_outside_party_accounts, their status updates changed no
-- row while the app reported success, and their inserts and deletes were refused (Sai's third read, 17 Nov). The
-- shipper's own staff, the service role, the admin client and definer functions are unaffected.

-- The accounts on which the CALLER holds a seat in one of the four guest roles. Modelled on trz_outside_party_accounts
-- (dom150); about the caller only; the caller's own personal account is never one of them.
create or replace function public.trz_guest_seat_accounts()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.account_id), '{}'::uuid[])
    from public.accounts_memberships m
   where m.user_id = (select auth.uid())
     and m.account_id <> (select auth.uid())
     and m.account_role in ('customer', 'vendor', 'partner', 'subcontractor');
$$;

revoke all on function public.trz_guest_seat_accounts() from public, anon, authenticated;
grant execute on function public.trz_guest_seat_accounts() to authenticated, service_role;

comment on function public.trz_guest_seat_accounts() is
  'TRZ-319 (dom182 section 3b): the accounts on which the caller holds a seat in a guest role (customer, vendor, partner, subcontractor). Unlike trz_outside_party_accounts it does not count shipper_* roles, which on a shipper are its own staff. About the caller only.';

create or replace function public.trz_caller_is_vendor_of(p_vendor_account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.trz_holds_seat_on((select auth.uid()), p_vendor_account, 'vendor');
$$;

revoke all on function public.trz_caller_is_vendor_of(uuid) from public, anon, authenticated;
grant execute on function public.trz_caller_is_vendor_of(uuid) to authenticated, service_role;

comment on function public.trz_caller_is_vendor_of(uuid) is
  'TRZ-319 (dom182 section 3b): the caller works for this vendor account (trz_holds_seat_on, vendor kind). About the caller only; used by the vendor_relationships guest_vendor policies.';

-- Named guest_vendor, not <table>_outside_party_<cmd>: that name is dom150's containment convention for the domestic
-- tenant tables, keyed on account_id, and sec_outside_party_seat REG-03 holds every policy so named to that shape.
drop policy if exists vendor_relationships_guest_vendor_insert on public.vendor_relationships;
create policy vendor_relationships_guest_vendor_insert on public.vendor_relationships
  as restrictive for insert to authenticated
  with check (not (shipper_account_id = any ((select public.trz_guest_seat_accounts())::uuid[])));

drop policy if exists vendor_relationships_guest_vendor_delete on public.vendor_relationships;
create policy vendor_relationships_guest_vendor_delete on public.vendor_relationships
  as restrictive for delete to authenticated
  using (not (shipper_account_id = any ((select public.trz_guest_seat_accounts())::uuid[])));

drop policy if exists vendor_relationships_guest_vendor_update on public.vendor_relationships;
create policy vendor_relationships_guest_vendor_update on public.vendor_relationships
  as restrictive for update to authenticated
  using (not (shipper_account_id = any ((select public.trz_guest_seat_accounts())::uuid[]))
         or public.trz_caller_is_vendor_of(vendor_account_id))
  with check (not (shipper_account_id = any ((select public.trz_guest_seat_accounts())::uuid[]))
              or public.trz_caller_is_vendor_of(vendor_account_id));

-- SECURITY INVOKER, so current_user is the role the UPDATE runs as (dom174's rule, as kit.protect_account_fields reads
-- it): it acts only for a signed-in session (authenticated or anon). A definer function running as its owner is not
-- refused, so merge_vendor_rate_cards_to_lsp, which moves a vendor's relationships from its personal account to its own
-- LSP for the signed-in owner of both, keeps working (Sai's third read, 17 Nov). As a definer this guard saw its own
-- owner as current_user and tested auth.uid() instead, which also caught that merge.
create or replace function public.trz_vendor_relationship_outside_party_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- the columns the two vendor-side app paths write; nothing else is the vendor's to change
  c_profile constant text[] := array['vendor_name', 'primary_contact_name', 'primary_contact_email', 'primary_contact_phone',
                                     'vendor_tax_id', 'vendor_tax_id_type', 'vendor_country_code', 'vendor_data',
                                     'updated_at', 'updated_by'];
begin
  if current_user in ('authenticated', 'anon')
     and old.shipper_account_id = any (public.trz_guest_seat_accounts())
     and (to_jsonb(new) - c_profile) is distinct from (to_jsonb(old) - c_profile) then
    raise exception 'vendor_relationship_outside_party: a vendor may change only its own profile on this relationship'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.trz_vendor_relationship_outside_party_guard() from public, anon, authenticated;

-- named to sort before validate_vendor_relationship, so it sees the row as the statement wrote it, before that trigger's
-- own personal-to-LSP correction (which section 2b follows)
drop trigger if exists trz_vendor_relationship_outside_party_guard on public.vendor_relationships;
create trigger trz_vendor_relationship_outside_party_guard
  before update on public.vendor_relationships
  for each row execute function public.trz_vendor_relationship_outside_party_guard();

-- ─── 4 · the question part 2 asks instead of has_role_on_account(host, '<guest role>') ────────

create or replace function public.has_portal_grant(p_host uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.trz_portal_grants g
     where g.account_id = p_host
       and g.kind = p_kind
       and g.user_id = (select auth.uid())
       and g.status = 'active'
       and public.trz_holds_seat_on(g.user_id, g.guest_account_id, g.kind)
  );
$$;

revoke all on function public.has_portal_grant(uuid, text) from public, anon, authenticated;
grant execute on function public.has_portal_grant(uuid, text) to authenticated, service_role;

comment on function public.has_portal_grant(uuid, text) is
  'TRZ-319 / ADR-021: does the signed-in person hold an active portal grant of this kind on this host, and still a seat on the guest company''s own account. Asks only about the caller.';

create or replace function public.trz_my_portal_grants()
returns table (grant_id uuid, kind text, account_id uuid, guest_account_id uuid, relationship_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.kind, g.account_id, g.guest_account_id,
         coalesce(g.customer_relationship_id, g.vendor_relationship_id, g.partner_relationship_id, g.subcontractor_relationship_id)
    from public.trz_portal_grants g
   where g.user_id = (select auth.uid())
     and g.status = 'active'
     and public.trz_holds_seat_on(g.user_id, g.guest_account_id, g.kind)
   order by g.kind, g.account_id;
$$;

revoke all on function public.trz_my_portal_grants() from public, anon, authenticated;
grant execute on function public.trz_my_portal_grants() to authenticated, service_role;

comment on function public.trz_my_portal_grants() is
  'TRZ-319 / ADR-021: the signed-in person''s own active portal grants (for the account switcher). Returns nothing about anyone else.';

-- ─── 5 · the only write paths ────────────────────────────────────────────────────────────────

create or replace function public.trz_issue_portal_grant(p_kind text, p_relationship_id uuid, p_user_id uuid, p_granted_by uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_host  uuid;
  v_guest uuid;
begin
  -- Who is calling, checked in the body as trz_revoke_portal_grant does with the session's role setting (current_user
  -- inside a definer is the owner): EXECUTE is granted to service_role only, and this also refuses an API session
  -- (anon, authenticated) if a later grant ever widens EXECUTE by mistake. service_role and owner sessions (fixtures,
  -- migrations) are admitted. Part 3 widens this on purpose for the accept flows (Vishnu's review, 19 Nov).
  if coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if p_kind not in ('customer', 'vendor', 'partner', 'subcontractor') then
    raise exception 'portal_grant_kind_invalid: % is not a portal grant kind', p_kind using errcode = '22023';
  end if;
  if p_relationship_id is null or p_user_id is null then
    raise exception 'portal_grant_arguments_missing' using errcode = '22004';
  end if;

  -- host and guest, read from the relationship the same way the trigger reads them, FOR SHARE: a concurrent re-point of
  -- this relationship waits until this grant is written (and then revokes it, section 2b), so the check below and the
  -- insert see the same companies
  if p_kind = 'customer' then
    select r.lsp_account_id, r.customer_account_id into v_host, v_guest
      from public.customer_relationships r where r.id = p_relationship_id for share;
  elsif p_kind = 'vendor' then
    select r.shipper_account_id, r.vendor_account_id into v_host, v_guest
      from public.vendor_relationships r where r.id = p_relationship_id for share;
  elsif p_kind = 'partner' then
    select r.primary_lsp_account_id, r.partner_user_id into v_host, v_guest
      from public.partner_relationships r where r.id = p_relationship_id for share;
  else
    select r.primary_lsp_account_id, r.subcontractor_account_id into v_host, v_guest
      from public.subcontractor_relationships r where r.id = p_relationship_id for share;
  end if;
  -- the guest must be an account: a partner_user_id with no personal account is a relationship this grant cannot hang
  -- on, so it is refused here with the same answer as a missing relationship, not left to the foreign key (23503)
  if v_host is null or v_guest is null or not exists (select 1 from public.accounts a where a.id = v_guest) then
    raise exception 'portal_grant_relationship_not_found: no % relationship %', p_kind, p_relationship_id using errcode = 'P0002';
  end if;

  -- ADR-013 §2.1, refused here and not left to the check constraint, so a revoked self-row is never re-activated
  if v_host = v_guest then
    raise exception 'portal_grant_self_relationship: a relationship of an account with itself is never a portal'
      using errcode = '23514';
  end if;

  -- a grant is given only to someone who works for the guest company
  if not public.trz_holds_seat_on(p_user_id, v_guest, p_kind) then
    raise exception 'portal_grant_person_not_on_guest_account: the person holds no seat on the guest company''s own account'
      using errcode = '42501';
  end if;

  insert into public.trz_portal_grants as g (kind, customer_relationship_id, vendor_relationship_id, partner_relationship_id,
                                         subcontractor_relationship_id, account_id, guest_account_id, user_id, granted_by)
  values (p_kind,
          case when p_kind = 'customer'      then p_relationship_id end,
          case when p_kind = 'vendor'        then p_relationship_id end,
          case when p_kind = 'partner'       then p_relationship_id end,
          case when p_kind = 'subcontractor' then p_relationship_id end,
          v_guest, v_guest,          -- placeholders: the trigger replaces both from the relationship
          p_user_id, p_granted_by)
  on conflict do nothing
  returning g.id into v_id;

  if v_id is null then
    -- already granted FOR THESE COMPANIES: re-activate it if revoked, leave it as it is if active. A grant this person
    -- held on the relationship when it named other companies is a different row (revoked by section 2b) and stays so.
    update public.trz_portal_grants g
       set status = 'active', revoked_at = null, revoked_by = null, granted_at = now(), granted_by = p_granted_by
     where g.user_id = p_user_id
       and g.kind = p_kind
       and coalesce(g.customer_relationship_id, g.vendor_relationship_id, g.partner_relationship_id, g.subcontractor_relationship_id) = p_relationship_id
       and g.account_id = v_host
       and g.guest_account_id = v_guest
       and g.status = 'revoked';
    select g.id into v_id
      from public.trz_portal_grants g
     where g.user_id = p_user_id
       and g.kind = p_kind
       and coalesce(g.customer_relationship_id, g.vendor_relationship_id, g.partner_relationship_id, g.subcontractor_relationship_id) = p_relationship_id
       and g.account_id = v_host
       and g.guest_account_id = v_guest
       and g.status = 'active';
    -- the insert conflicted, yet no grant for these companies is active: another one for this relationship and person
    -- is (the one-active index), which the FOR SHARE read above rules out unless the relationship changed under a
    -- caller that does not hold it; refuse rather than return a grant that is not this one
    if v_id is null then
      raise exception 'portal_grant_conflict: another active grant of this person on the relationship names other companies'
        using errcode = '55000';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.trz_issue_portal_grant(text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.trz_issue_portal_grant(text, uuid, uuid, uuid) to service_role;

comment on function public.trz_issue_portal_grant(text, uuid, uuid, uuid) is
  'TRZ-319 / ADR-021: give a person portal access through one relationship. service_role only in part 1; part 3 calls it from the accept flows. Idempotent; re-activates a revoked grant.';

create or replace function public.trz_revoke_portal_grant(p_grant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_grant   public.trz_portal_grants;
  v_caller  uuid := (select auth.uid());
  -- current_user inside a definer is the OWNER, so it cannot say who called; the session's role setting still can
  -- (measured 16 Nov: 'service_role' under `set local role service_role`, 'authenticated' for a signed-in session, with or
  -- without claims). A missing auth.uid() alone is NOT service_role: an authenticated session without claims has none.
  v_service boolean := coalesce(current_setting('role', true), '') = 'service_role';
begin
  -- Read WITHOUT a lock first, and decide who is asking before touching the row: a caller who may not revoke must not
  -- be able to queue behind, or hold up, a grant someone else is working on, nor learn from a wait that the id exists
  -- (Sai's review, 16 Nov). Who a grant belongs to (its person and host) never changes, so the decision stays true.
  select * into v_grant from public.trz_portal_grants g where g.id = p_grant_id;

  -- service_role, the grantee leaving, or host staff who may manage members and are not themselves an outside party on the
  -- host (isolation-convention section 2.4 rule 5: an outside role may carry members.manage-looking power).
  -- One plain refusal, the same for a grant that does not exist and one the caller may not touch, with no detail: the
  -- answer must not tell a caller which grant ids exist or why it was turned away (Sai's review, 16 Nov).
  if v_grant.id is null
     or (not v_service
         and (v_caller is null
              or (v_caller is distinct from v_grant.user_id
                  and not (public.has_permission(v_caller, v_grant.account_id, 'members.manage'::public.app_permissions)
                           and not public.trz_is_outside_party(v_grant.account_id))))) then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  -- only now, for a caller who may, lock the row and read it again (a revoke or a re-activation may have committed
  -- since the read above; a cascade from its relationship may have removed it)
  select * into v_grant from public.trz_portal_grants g where g.id = p_grant_id for update;
  if v_grant.id is null then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  if v_grant.status = 'revoked' then
    return false;
  end if;

  update public.trz_portal_grants g
     set status = 'revoked', revoked_at = now(), revoked_by = v_caller
   where g.id = p_grant_id;
  return true;
end;
$$;

revoke all on function public.trz_revoke_portal_grant(uuid) from public, anon, authenticated;
grant execute on function public.trz_revoke_portal_grant(uuid) to authenticated, service_role;

comment on function public.trz_revoke_portal_grant(uuid) is
  'TRZ-319 / ADR-021: end a portal grant. Allowed to the grantee, to host staff holding members.manage who are not an outside party on the host, and to service_role. Returns false when it was already revoked.';

-- ─── 6 · row level security ──────────────────────────────────────────────────────────────────

alter table public.trz_portal_grants enable row level security;

revoke all on table public.trz_portal_grants from anon, authenticated;
grant select on table public.trz_portal_grants to authenticated;
grant select, insert, update, delete on table public.trz_portal_grants to service_role;

drop policy if exists trz_portal_grants_select_policy on public.trz_portal_grants;
create policy trz_portal_grants_select_policy on public.trz_portal_grants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    -- has_role_on_account first: the canonical tenant clause the RLS coverage audit looks for. It changes nothing
    -- on its own, because has_permission already needs a membership on account_id; it keeps this table out of the
    -- audit's POLICY_PATTERN_MISMATCH count, which the clean room measured at +1 without it.
    or (public.has_role_on_account(account_id)
        and public.has_permission((select auth.uid()), account_id, 'members.manage'::public.app_permissions))
  );

-- isolation-convention section 2.4, exactly as dom150 writes it; select is the only command with a permissive policy
drop policy if exists trz_portal_grants_outside_party_select on public.trz_portal_grants;
create policy trz_portal_grants_outside_party_select on public.trz_portal_grants
  as restrictive for select to authenticated
  using (not (account_id = any ((select public.trz_outside_party_accounts())::uuid[])));

-- ─── 7 · the backfill: every guest seat gets the grant its relationship implies ──────────────
--
-- A guest seat is a membership in one of the four guest roles on an account the person does not own. Each is matched to
-- the relationship(s) between that host and a guest company the person works for; a person who works for two customer
-- companies of the same LSP gets a grant on each. Nothing is deleted. A function, not four bare statements, so the test
-- suite can prove it and so it can be run again on the real databases just before part 4 (it is idempotent).
-- Each statement reads its relationship rows AND the seat rows FOR SHARE: a re-point of a relationship waits until the
-- grant is written and then revokes it (section 2b), and a seat removed meanwhile waits too and then revokes it (section
-- 2c), instead of either slipping between the read and the insert. The derive trigger re-checks every insert as well
-- (Sai's reviews, 16 and 17 Nov).

create or replace function public.trz_backfill_portal_grants()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before integer;
  v_after  integer;
begin
  -- the same in-body caller check as trz_issue_portal_grant: an API session is refused; service_role and the owner
  -- session that runs this file's own backfill below are admitted
  if coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select count(*) into v_before from public.trz_portal_grants;

  insert into public.trz_portal_grants (kind, customer_relationship_id, account_id, guest_account_id, user_id, granted_by, granted_at)
  select 'customer', r.id, r.lsp_account_id, r.customer_account_id, m.user_id, m.created_by, m.created_at
    from public.accounts_memberships m
    join public.accounts host on host.id = m.account_id and host.primary_owner_user_id <> m.user_id
    join public.customer_relationships r on r.lsp_account_id = m.account_id and r.lsp_account_id <> r.customer_account_id
   where m.account_role = 'customer'
     and public.trz_holds_seat_on(m.user_id, r.customer_account_id, 'customer')
   for share of r, m
  on conflict do nothing;

  insert into public.trz_portal_grants (kind, vendor_relationship_id, account_id, guest_account_id, user_id, granted_by, granted_at)
  select 'vendor', r.id, r.shipper_account_id, r.vendor_account_id, m.user_id, m.created_by, m.created_at
    from public.accounts_memberships m
    join public.accounts host on host.id = m.account_id and host.primary_owner_user_id <> m.user_id
    -- no self rows, as the other three inserts: a self row would fail the CHECK, and ON CONFLICT does not catch a CHECK
    -- failure, so it would abort the whole migration rather than be skipped
    join public.vendor_relationships r on r.shipper_account_id = m.account_id and r.shipper_account_id <> r.vendor_account_id
   where m.account_role = 'vendor'
     and public.trz_holds_seat_on(m.user_id, r.vendor_account_id, 'vendor')
   for share of r, m
  on conflict do nothing;

  insert into public.trz_portal_grants (kind, partner_relationship_id, account_id, guest_account_id, user_id, granted_by, granted_at)
  select 'partner', r.id, r.primary_lsp_account_id, r.partner_user_id, m.user_id, m.created_by, m.created_at
    from public.accounts_memberships m
    join public.accounts host on host.id = m.account_id and host.primary_owner_user_id <> m.user_id
    join public.partner_relationships r on r.primary_lsp_account_id = m.account_id and r.partner_user_id = m.user_id
    -- the guest is the partner's personal account; a partner with none is skipped (and listed by the view below) rather
    -- than aborting the whole migration on the foreign key
    join public.accounts pa on pa.id = r.partner_user_id
   where m.account_role = 'partner'
     and r.primary_lsp_account_id <> r.partner_user_id
   for share of r, m
  on conflict do nothing;

  insert into public.trz_portal_grants (kind, subcontractor_relationship_id, account_id, guest_account_id, user_id, granted_by, granted_at)
  select 'subcontractor', r.id, r.primary_lsp_account_id, r.subcontractor_account_id, m.user_id, m.created_by, m.created_at
    from public.accounts_memberships m
    join public.accounts host on host.id = m.account_id and host.primary_owner_user_id <> m.user_id
    join public.subcontractor_relationships r on r.primary_lsp_account_id = m.account_id and r.primary_lsp_account_id <> r.subcontractor_account_id
   where m.account_role = 'subcontractor'
     and public.trz_holds_seat_on(m.user_id, r.subcontractor_account_id, 'subcontractor')
   for share of r, m
  on conflict do nothing;

  select count(*) into v_after from public.trz_portal_grants;
  return v_after - v_before;
end;
$$;

revoke all on function public.trz_backfill_portal_grants() from public, anon, authenticated;
grant execute on function public.trz_backfill_portal_grants() to service_role;

comment on function public.trz_backfill_portal_grants() is
  'TRZ-319 / ADR-021: give every guest seat the portal grant its relationship implies; returns how many were added. Idempotent, removes nothing. service_role only.';

select public.trz_backfill_portal_grants();

-- ─── 8 · the seats the backfill could not match, for a decision (ADR-021 D6) ─────────────────
--
-- Read on the real dev and production databases before part 4 deletes any seat. service_role only: it names people and
-- companies across tenants.

create or replace view public.trz_guest_seats_without_grant
with (security_invoker = true)
as
select m.user_id, m.account_id as host_account_id, host.name as host_name, m.account_role, m.created_at
  from public.accounts_memberships m
  join public.accounts host on host.id = m.account_id
 where m.account_role in ('customer', 'vendor', 'partner', 'subcontractor')
   and host.primary_owner_user_id <> m.user_id
   and not exists (
     select 1 from public.trz_portal_grants g
      where g.user_id = m.user_id and g.account_id = m.account_id and g.kind = m.account_role and g.status = 'active');

revoke all on table public.trz_guest_seats_without_grant from public, anon, authenticated;
grant select on table public.trz_guest_seats_without_grant to service_role;

comment on view public.trz_guest_seats_without_grant is
  'TRZ-319 / ADR-021 D6: guest seats on a host account that no active portal grant covers. Must be empty, or each row decided, before part 4 removes guest seats. service_role only.';

do $$
declare
  v_grants int;
  v_unmatched int;
begin
  select count(*) into v_grants from public.trz_portal_grants;
  select count(*) into v_unmatched from public.trz_guest_seats_without_grant;
  raise notice 'TRZ-319 dom182: % portal grant(s) backfilled from guest seats; % guest seat(s) matched no relationship (public.trz_guest_seats_without_grant)', v_grants, v_unmatched;
end
$$;

-- ─── 9 · put back the lock and statement timeouts this file found (section 0) ───────────────────────────────

select set_config('lock_timeout', current_setting('trz.dom182_found_lock_timeout'), false);
select set_config('statement_timeout', current_setting('trz.dom182_found_statement_timeout'), false);
