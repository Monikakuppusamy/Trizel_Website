/*
 * -------------------------------------------------------
 * Section: Shipment Tracking RLS Policies
 * Row Level Security for multi-tenant shipment data
 * -------------------------------------------------------
 */


-- ========================================================
-- ENABLE RLS
-- ========================================================

alter table public.shipments enable row level security;
alter table public.shipment_containers enable row level security;
alter table public.shipment_eta_history enable row level security;
alter table public.shipment_audit_log enable row level security;
alter table public.shipment_lead_time_config enable row level security;


-- ========================================================
-- GRANT PERMISSIONS
-- ========================================================

grant select, insert, update, delete on table public.shipments to authenticated, service_role;
grant select, insert, update, delete on table public.shipment_containers to authenticated, service_role;
grant select, insert, update, delete on table public.shipment_eta_history to authenticated, service_role;
grant select, insert, update, delete on table public.shipment_audit_log to authenticated, service_role;
grant select, insert, update, delete on table public.shipment_lead_time_config to authenticated, service_role;


-- ========================================================
-- RLS POLICIES
-- ========================================================

-- --------------------------------------------------------
-- Shipments — core functionality
-- --------------------------------------------------------

-- NOTE: the blanket has_role_on_account(account_id) clause deliberately
-- excludes the 'vendor' role — a vendor-role member must NOT see every
-- shipment on the shipper's account. Vendor visibility is instead granted
-- narrowly by "shipments_select_vendor_role" below (permissive policies OR
-- together, so all other roles are unaffected).
-- See migration 20260707130346_tighten_vendor_po_shipment_visibility.sql.
create policy "shipments_select" on public.shipments
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::app_permissions) or
    (
      public.has_role_on_account(account_id)
      and not public.has_role_on_account(account_id, 'vendor')
    )
  );

-- Scoped shipment visibility for vendor-role members: only shipments tied to
-- a vendor_relationship where they hold the 'vendor' role on the shipper
-- account (vendor_relationship_id is set from an accepted po_lsp_assignment).
create policy "shipments_select_vendor_role" on public.shipments
  for select to authenticated using (
    vendor_relationship_id is not null
    and exists (
      select 1
      from public.vendor_relationships vr
      where vr.id = shipments.vendor_relationship_id
        and vr.shipper_account_id = shipments.account_id
        and public.has_role_on_account(vr.shipper_account_id, 'vendor')
    )
  );

create policy "shipments_insert" on public.shipments
  for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'shipments.manage'::app_permissions) or
    public.is_account_owner(account_id)
  );

create policy "shipments_update" on public.shipments
  for update to authenticated using (
    public.can_manage_shipments(account_id)
  ) with check (
    public.can_manage_shipments(account_id)
  );

create policy "shipments_delete" on public.shipments
  for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.admin'::app_permissions) or
    public.is_account_owner(account_id)
  );


-- --------------------------------------------------------
-- Shipment Containers
-- --------------------------------------------------------

create policy "shipment_containers_select" on public.shipment_containers
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::app_permissions) or
    public.has_role_on_account(account_id)
  );

create policy "shipment_containers_insert" on public.shipment_containers
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );

create policy "shipment_containers_update" on public.shipment_containers
  for update to authenticated using (
    public.can_manage_shipments(account_id)
  );

create policy "shipment_containers_delete" on public.shipment_containers
  for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.admin'::app_permissions) or
    public.is_account_owner(account_id)
  );


-- --------------------------------------------------------
-- Shipment ETA History (append-only)
-- --------------------------------------------------------

create policy "shipment_eta_history_select" on public.shipment_eta_history
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::app_permissions) or
    public.has_role_on_account(account_id)
  );

create policy "shipment_eta_history_insert" on public.shipment_eta_history
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );

-- No update/delete — history is append-only


-- --------------------------------------------------------
-- Shipment Audit Log (append-only)
-- --------------------------------------------------------

create policy "shipment_audit_log_select" on public.shipment_audit_log
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::app_permissions) or
    public.has_role_on_account(account_id)
  );

create policy "shipment_audit_log_insert" on public.shipment_audit_log
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );

-- No update/delete — audit log is append-only


-- --------------------------------------------------------
-- Shipment Lead Time Config (admin-only writes)
-- --------------------------------------------------------

create policy "shipment_lead_time_config_select" on public.shipment_lead_time_config
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::app_permissions) or
    public.has_role_on_account(account_id)
  );

create policy "shipment_lead_time_config_insert" on public.shipment_lead_time_config
  for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'shipments.admin'::app_permissions) or
    public.is_account_owner(account_id)
  );

create policy "shipment_lead_time_config_update" on public.shipment_lead_time_config
  for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.admin'::app_permissions) or
    public.is_account_owner(account_id)
  );

-- No delete — config is upserted, not deleted
