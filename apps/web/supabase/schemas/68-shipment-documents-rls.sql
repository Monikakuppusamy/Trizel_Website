/*
 * -------------------------------------------------------
 * Section: Shipment Documents RLS Policies
 * Row Level Security for multi-tenant document data
 * Reuses can_view_shipments / can_manage_shipments from
 * 64-shipment-tracking-permissions.sql
 * -------------------------------------------------------
 */


-- ========================================================
-- ENABLE RLS
-- ========================================================

alter table public.shipment_documents enable row level security;


-- ========================================================
-- GRANT PERMISSIONS
-- ========================================================

revoke all on public.shipment_documents from authenticated, service_role;
grant select, insert, update, delete on table public.shipment_documents to authenticated, service_role;


-- ========================================================
-- RLS POLICIES
-- ========================================================

-- --------------------------------------------------------
-- SELECT — read documents
-- Regular users can only see non-deleted documents they have access to.
-- Super admin can see all rows including soft-deleted ones.
-- --------------------------------------------------------

create policy "shipment_documents_select" on public.shipment_documents
  for select to authenticated using (
    (deleted_at is null and public.can_view_shipments(account_id))
    or public.is_super_admin()
  );


-- --------------------------------------------------------
-- INSERT — upload new documents
-- Requires shipments.manage permission or account owner.
-- --------------------------------------------------------

create policy "shipment_documents_insert" on public.shipment_documents
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );


-- --------------------------------------------------------
-- UPDATE — supersede / version documents
-- Regular managers can update non-deleted documents they can manage.
-- Super admin can update any row (including setting deleted_at for soft delete).
-- --------------------------------------------------------

create policy "shipment_documents_update" on public.shipment_documents
  for update to authenticated using (
    (deleted_at is null and public.can_manage_shipments(account_id))
    or public.is_super_admin()
  ) with check (
    public.can_manage_shipments(account_id)
    or public.is_super_admin()
  );


-- --------------------------------------------------------
-- DELETE — hard delete restricted to super admin only
-- Regular users must use soft delete (setting status = 'deleted' via UPDATE).
-- --------------------------------------------------------

create policy "shipment_documents_delete" on public.shipment_documents
  for delete to authenticated using (
    public.is_super_admin()
  );
