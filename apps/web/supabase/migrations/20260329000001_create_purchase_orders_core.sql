/*
 * -------------------------------------------------------
 * Section: Purchase Orders RBAC and Permissions
 * Permissions and helper functions for PO access control
 * -------------------------------------------------------
 */

-- Add PO permissions to the app_permissions enum
alter type public.app_permissions add value if not exists 'purchase_orders.view';
alter type public.app_permissions add value if not exists 'purchase_orders.manage';

-- Function to check if user can view purchase orders
create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_view_purchase_orders(uuid)
  to authenticated, service_role;

-- Function to check if user can manage purchase orders (upload, edit)
create or replace function public.can_manage_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_purchase_orders(uuid)
  to authenticated, service_role;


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
-- Drop existing policies if they exist (idempotent)
drop policy if exists "purchase_orders_select" on public.purchase_orders;
drop policy if exists "purchase_orders_insert" on public.purchase_orders;
drop policy if exists "purchase_orders_update" on public.purchase_orders;
drop policy if exists "purchase_orders_delete" on public.purchase_orders;
drop policy if exists "po_line_items_select" on public.purchase_order_line_items;
drop policy if exists "po_line_items_insert" on public.purchase_order_line_items;
drop policy if exists "po_line_items_update" on public.purchase_order_line_items;
drop policy if exists "po_line_items_delete" on public.purchase_order_line_items;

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
    public.is_account_owner(account_id)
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
    public.is_account_owner(account_id)
  );
