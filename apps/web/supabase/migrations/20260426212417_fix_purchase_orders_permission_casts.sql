/*
 * Fix: can_view_purchase_orders and can_manage_purchase_orders fail at runtime
 * because SECURITY DEFINER + SET search_path = '' means bare ::app_permissions
 * casts cannot resolve the type. The error surfaces inside confirm_po_upload_one
 * (and any other write to purchase_orders / purchase_order_line_items) because
 * the INSERT/UPDATE RLS policies invoke can_manage_purchase_orders, which then
 * raises 'type "app_permissions" does not exist'.
 *
 * Fix: qualify ::app_permissions with ::public.app_permissions inside the
 * function bodies. Mirrors precedent migration
 * 20260310142209_fix_permission_functions_cast_batch2.sql, which patched the
 * analogous inaudit / email / banking helpers.
 *
 * Source schema kept in sync: schemas/71-purchase-orders-permissions.sql
 */

-- 1. public.can_view_purchase_orders — qualify both bare ::app_permissions casts
create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::public.app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$;

grant execute on function public.can_view_purchase_orders(uuid)
  to authenticated, service_role;

-- 2. public.can_manage_purchase_orders — qualify the bare ::app_permissions cast
create or replace function public.can_manage_purchase_orders(target_account_id uuid)
  returns boolean
  language plpgsql
  security definer
  set search_path = ''
as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::public.app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$;

grant execute on function public.can_manage_purchase_orders(uuid)
  to authenticated, service_role;
