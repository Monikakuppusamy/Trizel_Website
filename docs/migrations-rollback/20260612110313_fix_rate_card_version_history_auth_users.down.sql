/*
 * -------------------------------------------------------
 * ROLLBACK for 20260612110313_fix_rate_card_version_history_auth_users.sql
 *
 * Restores the PRIOR view definition (which joined auth.users). Note: that prior
 * version is the broken one — app (authenticated) queries against it fail with
 * "permission denied for table users". Provided only for exact reversibility.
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
    u.email as created_by_email,
    coalesce(parent.rate_card_name, rc.rate_card_name) as original_rate_card_name,
    rc.vendor_name,
    rc.effective_from,
    rc.effective_to
  from public.rate_cards rc
    left join auth.users u on rc.created_by = u.id
    left join public.rate_cards parent on rc.parent_rate_card_id = parent.id
  where rc.version_number > 1
     or exists (
       select 1 from public.rate_cards child
       where child.parent_rate_card_id = rc.id
     )
  order by coalesce(rc.parent_rate_card_id, rc.id), rc.version_number;

grant select on public.rate_card_version_history to authenticated, anon, service_role;
