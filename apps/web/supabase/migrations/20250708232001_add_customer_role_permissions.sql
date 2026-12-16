-- Ensure customer role has appropriate permissions
-- Customer role is for shippers accessing LSP accounts

-- Clear existing permissions for customer role to start fresh
DELETE FROM public.role_permissions WHERE role = 'customer';

-- Add appropriate permissions for customers in LSP accounts
INSERT INTO public.role_permissions (role, permission)
VALUES 
    -- View permissions
    ('customer', 'rate_cards.view'::public.app_permissions),
    ('customer', 'invoices.view'::public.app_permissions),
    ('customer', 'analytics.view'::public.app_permissions),
    ('customer', 'vendors.view'::public.app_permissions),
    
    -- Limited invoice capabilities
    ('customer', 'invoices.create'::public.app_permissions),
    ('customer', 'invoices.approve'::public.app_permissions)
ON CONFLICT (role, permission) DO NOTHING;

-- Add comment explaining customer permissions
COMMENT ON COLUMN public.roles.name IS 'Role names. Customer role is for shippers accessing LSP accounts with limited permissions to view rates, submit and approve invoices.';