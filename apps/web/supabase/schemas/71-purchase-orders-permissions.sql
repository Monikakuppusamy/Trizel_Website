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
-- Bodies use ::public.app_permissions because SECURITY DEFINER + SET search_path = ''
-- prevents Postgres from resolving an unqualified `app_permissions` type at runtime.
create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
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
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_purchase_orders(uuid)
  to authenticated, service_role;
