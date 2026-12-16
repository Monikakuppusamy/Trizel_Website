-- dom174 · TRZ-318 · an account's type is set when the account is made, and a signed-in seat cannot change it.
--
-- THE STATE BEFORE THIS FILE. public.accounts.account_type ('lsp', 'shipper', ...) decides which side of the counter a role
-- stands on: dom135's trz_outside_party_grant_refused exempts a shipper account's own shipper_* roles, and dom141's
-- trz_outside_role_on_account reads shipper_* as outside only on an account typed 'lsp'. Nothing stopped a signed-in seat
-- rewriting it. The accounts_self_update policy (20260412043215_fix_owner_role_rls_alignment.sql) admits an UPDATE from the
-- primary owner OR any seat holding settings.manage, and kit.protect_account_fields (20221215192558_schema.sql) guards id,
-- is_personal_account, primary_owner_user_id and email, not account_type. settings.manage is held by outside roles too
-- (vendor, subcontractor, shipper_account_manager), so a party seated on an LSP's account from another tenant could retype
-- that account 'shipper' and turn every shipper_* seat on it from outside to inside: back above the LSP's own drivers on
-- dom141's ladder, and past dom135's invitation exemption.
--
-- THE RULE. A change of account_type from a signed-in session (current_user authenticated or anon, the same test
-- kit.protect_account_fields makes) is refused, unless the session is a super admin (public.is_super_admin(), which needs
-- the super-admin claim AND an aal2 session). Every other writer is untouched: service_role (the application's admin
-- client), the table owner, a migration, and a SECURITY DEFINER function running as its owner.
--
-- WHAT LEGITIMATELY SETS IT, read from the tree on 14 Nov 2026, so the rule breaks none of it:
--   * onboarding INSERTs the type with the admin client: create-account-from-application.ts, the shipper and LSP
--     application status routes (apps/web/app/api/admin/applications/{shipper,lsp}/[id]/status/route.ts);
--   * the SECURITY DEFINER functions create_lsp_account and create_account_for_business INSERT it as their owner;
--   * migrations backfill it (20250708120001, 20250722030000) as the table owner.
-- All of those are INSERTs or owner-role writes, and this is a BEFORE UPDATE trigger that looks only at a changed
-- account_type from authenticated or anon. No application path UPDATEs account_type from a user's session: the session-side
-- .update() calls on accounts write settings, picture_url, name, public_data and base_currency.
--
-- WHY A SEPARATE TRIGGER AND NOT A LINE IN kit.protect_account_fields. That function is the platform's; replacing it from a
-- domestic file would leave it redefined after this file's reverse, as dom141's platform functions are (CLEANROOM.md). A
-- trigger function of this file's own is dropped by this file's own reverse, cascade, and the trigger with it.
--
-- AND A CHECK ON public.roles. dom141's trz_role_rank puts a role outside an account's family at 1000 + hierarchy_level,
-- which ranks it below every inside role only while every hierarchy_level is below 1000. The catalogue tops out at 27; the
-- CHECK makes the premise a constraint instead of an observation. No row is written. The generated reverse leaves the
-- CHECK in place (it does not drop constraints on a platform table); it constrains nothing the catalogue holds.
--
-- WHAT DOES NOT CHANGE. No policy, no grant, no row, no platform function. accounts_self_update still admits the same seats
-- for every other column. It is the first trz trigger on public.accounts, and it fires on UPDATE only, so the decision
-- rdy_tenant_provisioning ST-03 pins (tenant provisioning is an explicit call, never a trigger on account creation) holds;
-- ST-03 now names this trigger and its type exactly instead of asserting there is none.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · account_type is not writable from a signed-in session
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_protect_account_type()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- current_user, as kit.protect_account_fields reads it: the role the UPDATE runs as. A definer function running as its
  -- owner, service_role and the table owner are not refused here.
  if new.account_type is distinct from old.account_type
     and current_user in ('authenticated', 'anon')
     and not coalesce(public.is_super_admin(), false) then
    raise exception using errcode = '42501',
      message = 'The account type cannot be changed from a signed-in session. It is set when the account is created, and only the platform administration changes it.';
  end if;
  return new;
end $$;

comment on function public.trz_protect_account_type() is
  'TRZ-318 (dom174). BEFORE UPDATE on public.accounts: refuses a change of account_type when current_user is authenticated or anon, unless public.is_super_admin(). account_type decides which roles stand outside an account (dom135, dom141), and accounts_self_update admits any settings.manage seat, outside roles included. service_role, the table owner and definer functions running as their owner are not affected.';

revoke all on function public.trz_protect_account_type() from public, anon, authenticated;

drop trigger if exists trz_protect_account_type_trg on public.accounts;
create trigger trz_protect_account_type_trg
  before update on public.accounts
  for each row execute function public.trz_protect_account_type();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · the premise of dom141's 1000 offset, as a constraint
-- ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.roles drop constraint if exists roles_hierarchy_level_below_outside_offset;
alter table public.roles
  add constraint roles_hierarchy_level_below_outside_offset check (hierarchy_level < 1000);

comment on constraint roles_hierarchy_level_below_outside_offset on public.roles is
  'TRZ-318 (dom174). dom141 trz_role_rank ranks a role outside an account''s family at 1000 + hierarchy_level, below every inside role only while every hierarchy_level is below 1000.';
