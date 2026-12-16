/*
 * -------------------------------------------------------
 * Section: InAudit Roles and Permissions Seed
 * Seeds the InAudit-specific roles and their permissions
 * -------------------------------------------------------
 */

-- Insert InAudit-specific roles (in addition to the default owner, member roles)
insert into public.roles (name, hierarchy_level, description) values
    ('invoice_admin', 2, 'Invoice Administrator - Full invoice management capabilities'),
    ('invoice_approver', 3, 'Invoice Approver - Can approve and dispute invoices'),
    ('invoice_processor', 4, 'Invoice Processor - Can process and validate invoices'),
    ('invoice_viewer', 5, 'Invoice Viewer - Read-only access to invoices and reports')
on conflict (name) do update set
    hierarchy_level = excluded.hierarchy_level,
    description = excluded.description;

-- Permission mappings for InAudit roles
-- Invoice Admin - full invoice and rate card management
insert into public.role_permissions (role, permission) values
    -- Existing core permissions
    ('invoice_admin', 'members.manage'),
    ('invoice_admin', 'settings.manage'),
    -- Invoice permissions
    ('invoice_admin', 'invoices.view'),
    ('invoice_admin', 'invoices.process'),
    ('invoice_admin', 'invoices.approve'),
    ('invoice_admin', 'invoices.admin'),
    -- Rate card permissions
    ('invoice_admin', 'rate_cards.view'),
    ('invoice_admin', 'rate_cards.manage'),
    -- Master data permissions
    ('invoice_admin', 'carriers.view'),
    ('invoice_admin', 'carriers.manage'),
    ('invoice_admin', 'organizations.view'),
    ('invoice_admin', 'organizations.manage'),
    -- Email and reports
    ('invoice_admin', 'email_settings.view'),
    ('invoice_admin', 'email_settings.manage'),
    ('invoice_admin', 'reports.view'),
    ('invoice_admin', 'reports.export')
on conflict (role, permission) do nothing;

-- Invoice Approver - can approve invoices and manage some master data
insert into public.role_permissions (role, permission) values
    ('invoice_approver', 'invoices.view'),
    ('invoice_approver', 'invoices.approve'),
    ('invoice_approver', 'rate_cards.view'),
    ('invoice_approver', 'carriers.view'),
    ('invoice_approver', 'carriers.manage'),
    ('invoice_approver', 'organizations.view'),
    ('invoice_approver', 'organizations.manage'),
    ('invoice_approver', 'email_settings.view'),
    ('invoice_approver', 'reports.view'),
    ('invoice_approver', 'reports.export')
on conflict (role, permission) do nothing;

-- Invoice Processor - can process invoices and view rate cards
insert into public.role_permissions (role, permission) values
    ('invoice_processor', 'invoices.view'),
    ('invoice_processor', 'invoices.process'),
    ('invoice_processor', 'rate_cards.view'),
    ('invoice_processor', 'carriers.view'),
    ('invoice_processor', 'organizations.view'),
    ('invoice_processor', 'email_settings.view'),
    ('invoice_processor', 'reports.view')
on conflict (role, permission) do nothing;

-- Invoice Viewer - read-only access
insert into public.role_permissions (role, permission) values
    ('invoice_viewer', 'invoices.view'),
    ('invoice_viewer', 'rate_cards.view'),
    ('invoice_viewer', 'carriers.view'),
    ('invoice_viewer', 'organizations.view'),
    ('invoice_viewer', 'reports.view')
on conflict (role, permission) do nothing;

-- Owner role gets all permissions (add missing InAudit permissions)
insert into public.role_permissions (role, permission) values
    ('owner', 'invoices.view'),
    ('owner', 'invoices.process'),
    ('owner', 'invoices.approve'),
    ('owner', 'invoices.admin'),
    ('owner', 'rate_cards.view'),
    ('owner', 'rate_cards.manage'),
    ('owner', 'carriers.view'),
    ('owner', 'carriers.manage'),
    ('owner', 'organizations.view'),
    ('owner', 'organizations.manage'),
    ('owner', 'email_settings.view'),
    ('owner', 'email_settings.manage'),
    ('owner', 'reports.view'),
    ('owner', 'reports.export')
on conflict (role, permission) do nothing;

-- Member role gets basic viewing permissions
insert into public.role_permissions (role, permission) values
    ('member', 'invoices.view'),
    ('member', 'carriers.view'),
    ('member', 'organizations.view'),
    ('member', 'reports.view')
on conflict (role, permission) do nothing;

-- Refresh role hierarchy if needed (ensure proper ordering)
update public.roles set hierarchy_level = 1 where name = 'owner';
update public.roles set hierarchy_level = 2 where name = 'invoice_admin';
update public.roles set hierarchy_level = 3 where name = 'invoice_approver';
update public.roles set hierarchy_level = 4 where name = 'invoice_processor';
update public.roles set hierarchy_level = 5 where name = 'invoice_viewer';
update public.roles set hierarchy_level = 6 where name = 'member';
