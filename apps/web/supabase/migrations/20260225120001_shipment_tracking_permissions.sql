/*
 * -------------------------------------------------------
 * Section: Shipment Tracking RBAC and Permissions
 * Enhanced permissions and roles for Shipment Tracking
 * -------------------------------------------------------
 */

-- Add Shipment-specific permissions to the app_permissions enum
alter type public.app_permissions add value if not exists 'shipments.view';
alter type public.app_permissions add value if not exists 'shipments.manage';
alter type public.app_permissions add value if not exists 'shipments.admin';

-- Permission mappings for Shipment Tracking roles will be:
-- 'owner' (already exists): All permissions
-- 'shipments.admin': All shipment permissions + config
-- 'shipments.manage': Can create/update shipments, upload templates
-- 'shipments.view': Can only view shipments and reports

-- Function to check if user can view shipments
create or replace function public.can_view_shipments(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'shipments.view'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.manage'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.admin'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_view_shipments(uuid)
  to authenticated, service_role;

-- Function to check if user can manage shipments (create, update, upload)
create or replace function public.can_manage_shipments(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'shipments.manage'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'shipments.admin'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_shipments(uuid)
  to authenticated, service_role;
