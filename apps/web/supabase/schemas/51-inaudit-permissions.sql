/*
 * -------------------------------------------------------
 * Section: InAudit RBAC and Permissions
 * Enhanced permissions and roles for InAudit freight management
 * -------------------------------------------------------
 */

-- Add InAudit-specific permissions to the app_permissions enum
-- We need to alter the existing enum to add new permissions
alter type public.app_permissions add value if not exists 'invoices.view';
alter type public.app_permissions add value if not exists 'invoices.process';
alter type public.app_permissions add value if not exists 'invoices.approve';
alter type public.app_permissions add value if not exists 'invoices.admin';
alter type public.app_permissions add value if not exists 'rate_cards.view';
alter type public.app_permissions add value if not exists 'rate_cards.manage';
alter type public.app_permissions add value if not exists 'carriers.view';
alter type public.app_permissions add value if not exists 'carriers.manage';
alter type public.app_permissions add value if not exists 'organizations.view';
alter type public.app_permissions add value if not exists 'organizations.manage';
alter type public.app_permissions add value if not exists 'email_settings.view';
alter type public.app_permissions add value if not exists 'email_settings.manage';
alter type public.app_permissions add value if not exists 'reports.view';
alter type public.app_permissions add value if not exists 'reports.export';

-- Create InAudit-specific roles (these will be seeded later)
-- Note: We don't create the roles here, just the permissions mapping
-- The actual roles will be created in the seed file

-- Permission mappings for InAudit roles will be:
-- 'owner' (already exists): All permissions
-- 'invoice_admin': All invoice and rate card permissions
-- 'invoice_approver': Can approve invoices and view/manage carriers/organizations
-- 'invoice_processor': Can process invoices, view rate cards
-- 'invoice_viewer': Can only view invoices and reports

-- Function to check if user has specific invoice permission
create or replace function public.has_invoice_permission(
  target_account_id uuid,
  permission_name public.app_permissions
) returns boolean
set search_path = '' as $$
begin
    -- Check if user has the specific permission
    return public.has_permission(auth.uid(), target_account_id, permission_name);
end;
$$ language plpgsql security definer;

grant execute on function public.has_invoice_permission(uuid, public.app_permissions) 
to authenticated, service_role;

-- Function to check if user can manage invoices (either processor, approver, or admin)
create or replace function public.can_manage_invoices(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.process'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_invoices(uuid) 
to authenticated, service_role;

-- Function to check if user can approve invoices
create or replace function public.can_approve_invoices(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_approve_invoices(uuid) 
to authenticated, service_role;

-- Function to check if user can manage rate cards
create or replace function public.can_manage_rate_cards(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'rate_cards.manage'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_rate_cards(uuid) 
to authenticated, service_role;

-- Function to check if user can export reports
create or replace function public.can_export_reports(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'reports.export'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_export_reports(uuid) 
to authenticated, service_role;
