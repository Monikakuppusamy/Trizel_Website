/*
 * -------------------------------------------------------
 * Section: Purchase Orders RLS Policies
 * Row Level Security for multi-tenant PO data
 * -------------------------------------------------------
 */

-- Enable RLS
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_line_items enable row level security;

-- Grant permissions
revoke all on public.purchase_orders from authenticated, service_role;
revoke all on public.purchase_order_line_items from authenticated, service_role;

grant select, insert, update, delete on table public.purchase_orders to authenticated, service_role;
grant select, insert, update, delete on table public.purchase_order_line_items to authenticated, service_role;


-- --------------------------------------------------------
-- purchase_orders policies
-- --------------------------------------------------------

create policy "purchase_orders_select" on public.purchase_orders
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "purchase_orders_insert" on public.purchase_orders
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "purchase_orders_update" on public.purchase_orders
  for update to authenticated using (
    public.can_manage_purchase_orders(account_id)
  ) with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "purchase_orders_delete" on public.purchase_orders
  for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'purchase_orders.manage'::app_permissions)
    or public.is_account_owner(account_id)
  );

-- Scoped PO visibility for vendor-role members: only POs assigned to this
-- shipper's vendor(s) via po_lsp_assignments (additive — OR'd with
-- purchase_orders_select above, so shipper-side access is unchanged).
-- See migration 20260707130346_tighten_vendor_po_shipment_visibility.sql.
create policy "purchase_orders_select_vendor_role" on public.purchase_orders
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_orders.id
        and a.shipper_account_id = purchase_orders.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
  );

-- Additive: an assigned LSP (vendor) can read the PO from its own account
-- context too, regardless of role name on the shipper account.
-- See migration 20260610191246_create_po_lsp_assignments.sql.
create policy "purchase_orders_select_assigned_lsp" on public.purchase_orders
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_orders.id
        and public.has_role_on_account(a.lsp_account_id)
    )
  );


-- --------------------------------------------------------
-- purchase_order_line_items policies
-- (account_id denormalized on line items for direct RLS without JOIN)
-- --------------------------------------------------------

create policy "po_line_items_select" on public.purchase_order_line_items
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_line_items_insert" on public.purchase_order_line_items
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_line_items_update" on public.purchase_order_line_items
  for update to authenticated using (
    public.can_manage_purchase_orders(account_id)
  ) with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_line_items_delete" on public.purchase_order_line_items
  for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'purchase_orders.manage'::app_permissions)
    or public.is_account_owner(account_id)
  );

-- Scoped line-item visibility for vendor-role members — mirrors
-- purchase_orders_select_vendor_role above.
create policy "po_line_items_select_vendor_role" on public.purchase_order_line_items
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_order_line_items.purchase_order_id
        and a.shipper_account_id = purchase_order_line_items.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
  );

-- Additive: an assigned LSP (vendor) can read line items for POs assigned
-- to it, regardless of role name on the shipper account.
create policy "po_line_items_select_assigned_lsp" on public.purchase_order_line_items
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_order_line_items.purchase_order_id
        and public.has_role_on_account(a.lsp_account_id)
    )
  );
