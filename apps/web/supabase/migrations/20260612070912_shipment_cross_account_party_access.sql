/*
 * -------------------------------------------------------
 * Section: Shipment cross-account "party" access (Model 2, Phase 1)
 *
 * Lets BOTH parties of a shipment — the shipper (owner) and the LSP linked via
 * vendor_relationship_id — view and manage that shipment, and ONLY those two
 * accounts (strict). Existing single-account behaviour is unchanged: all of this
 * is ADDITIVE (new helper + new, separately-named permissive policies). Existing
 * policies are not modified.
 *
 * Also aligns shipper roles' shipment permissions so shipper operational users
 * can actually view/manage shipments (today they only hold create/track).
 *
 * Rollback: docs/migrations-rollback/20260612070912_shipment_cross_account_party_access.down.sql
 * -------------------------------------------------------
 */


-- ========================================================
-- Authorization helper: is the current user a provisioned party of a shipment?
-- "party" = the shipment's owner account, OR either account of its
-- vendor_relationship (shipper_account_id / vendor_account_id). p_level selects
-- the required capability: 'view' -> can_view_shipments, 'manage' -> can_manage.
-- ========================================================
create or replace function public.is_shipment_party (
  p_account_id uuid,
  p_vendor_relationship_id uuid,
  p_level text
) returns boolean
language plpgsql
security definer
set search_path = '' as $$
declare
  v_shipper uuid;
  v_vendor uuid;
begin
  -- Owner account
  if p_level = 'manage' then
    if public.can_manage_shipments(p_account_id) then
      return true;
    end if;
  else
    if public.can_view_shipments(p_account_id) then
      return true;
    end if;
  end if;

  -- Counterpart(s) via the shipment's vendor relationship
  if p_vendor_relationship_id is not null then
    select shipper_account_id, vendor_account_id
      into v_shipper, v_vendor
      from public.vendor_relationships
      where id = p_vendor_relationship_id;

    if p_level = 'manage' then
      if public.can_manage_shipments(v_shipper)
         or public.can_manage_shipments(v_vendor) then
        return true;
      end if;
    else
      if public.can_view_shipments(v_shipper)
         or public.can_view_shipments(v_vendor) then
        return true;
      end if;
    end if;
  end if;

  return false;
end;
$$;

grant execute on function public.is_shipment_party (uuid, uuid, text) to authenticated, service_role;


-- ========================================================
-- Additive RLS: shipments
-- ========================================================
create policy "shipments_select_party" on public.shipments
  for select to authenticated using (
    public.is_shipment_party(account_id, vendor_relationship_id, 'view')
  );

create policy "shipments_update_party" on public.shipments
  for update to authenticated using (
    public.is_shipment_party(account_id, vendor_relationship_id, 'manage')
  ) with check (
    public.is_shipment_party(account_id, vendor_relationship_id, 'manage')
  );


-- ========================================================
-- Additive RLS: shipment_eta_history (party of the parent shipment)
-- INSERT requires the child row's account_id to equal the parent shipment's
-- account_id (integrity), and the caller to be a managing party.
-- ========================================================
create policy "shipment_eta_history_select_party" on public.shipment_eta_history
  for select to authenticated using (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_eta_history.shipment_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'view')
    )
  );

create policy "shipment_eta_history_insert_party" on public.shipment_eta_history
  for insert to authenticated with check (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_eta_history.shipment_id
        and shipment_eta_history.account_id = s.account_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  );


-- ========================================================
-- Additive RLS: shipment_audit_log (party of the parent shipment)
-- ========================================================
create policy "shipment_audit_log_select_party" on public.shipment_audit_log
  for select to authenticated using (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_audit_log.shipment_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'view')
    )
  );

create policy "shipment_audit_log_insert_party" on public.shipment_audit_log
  for insert to authenticated with check (
    exists (
      select 1 from public.shipments s
      where s.id = shipment_audit_log.shipment_id
        and shipment_audit_log.account_id = s.account_id
        and public.is_shipment_party(s.account_id, s.vendor_relationship_id, 'manage')
    )
  );


-- ========================================================
-- Permission alignment: shipper roles can view/manage shipments.
-- (Today they only hold shipments.create / shipments.track.) This gives shipper
-- operational users a working baseline; future role changes (e.g. view-only)
-- are then a simple role_permissions edit.
-- ========================================================
-- Defensive: ensure the identity sequence is ahead of any explicitly-seeded ids
-- (seed data may insert explicit ids, leaving the identity sequence behind).
select setval(
  pg_get_serial_sequence('public.role_permissions', 'id'),
  greatest((select coalesce(max(id), 1) from public.role_permissions), 1)
);

insert into public.role_permissions (role, permission)
select p.role, p.permission::public.app_permissions
from (
  values
    ('shipper_account_manager', 'shipments.view'),
    ('shipper_procurement_manager', 'shipments.view'),
    ('shipper_operations_coordinator', 'shipments.view'),
    ('shipper_finance_controller', 'shipments.view'),
    ('shipper_auditor', 'shipments.view'),
    ('shipper_account_manager', 'shipments.manage'),
    ('shipper_operations_coordinator', 'shipments.manage')
) as p(role, permission)
join public.roles r on r.name = p.role
on conflict (role, permission) do nothing;
