/*
 * -------------------------------------------------------
 * Fix: rate_card_version_history permission error for app users
 *
 * The view is security_invoker=true but joined auth.users (for created_by_email),
 * which the `authenticated` role cannot read — so every app query failed with
 * "permission denied for table users" (surfaced as an empty {} error client-side).
 *
 * Fix: source the creator email from public.accounts (the creator's personal
 * account, id = user id), which authenticated users may read under RLS. Email
 * resolves for visible creators and is NULL otherwise (graceful, no error).
 * security_invoker stays true so rate_cards RLS continues to scope the rows.
 *
 * Rollback: docs/migrations-rollback/20260612110313_fix_rate_card_version_history_auth_users.down.sql
 * -------------------------------------------------------
 */

drop view if exists public.rate_card_version_history;

create view public.rate_card_version_history
with (security_invoker = true) as
  select
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.version_number,
    rc.parent_rate_card_id,
    rc.is_latest_version,
    rc.approval_status,
    rc.created_at,
    rc.version_notes,
    rc.created_by,
    acc.email as created_by_email,
    coalesce(parent.rate_card_name, rc.rate_card_name) as original_rate_card_name,
    rc.vendor_name,
    rc.effective_from,
    rc.effective_to
  from public.rate_cards rc
    left join public.accounts acc
      on acc.id = rc.created_by and acc.is_personal_account = true
    left join public.rate_cards parent
      on rc.parent_rate_card_id = parent.id
  where rc.version_number > 1
     or exists (
       select 1 from public.rate_cards child
       where child.parent_rate_card_id = rc.id
     )
  order by coalesce(rc.parent_rate_card_id, rc.id), rc.version_number;

grant select on public.rate_card_version_history to authenticated, service_role;
