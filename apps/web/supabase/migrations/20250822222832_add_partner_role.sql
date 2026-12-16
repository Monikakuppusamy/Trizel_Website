-- Add partner role to the roles table
-- Partners are LSPs that have a relationship with a primary LSP
-- They have limited access compared to regular members

-- Insert the partner role with appropriate hierarchy level
-- Using hierarchy level 8 to place it between invoice roles and subcontractor
INSERT INTO public.roles (name, hierarchy_level, description)
VALUES ('partner', 8, 'Partner LSP with access to partner-specific resources')
ON CONFLICT (name) DO NOTHING;

-- Grant permissions to the partner role
-- Partners should be able to view invoices and rate cards relevant to them
INSERT INTO public.role_permissions (role, permission)
VALUES 
    ('partner', 'invoices.view'::app_permissions),
    ('partner', 'rate_cards.view'::app_permissions),
    ('partner', 'analytics.view'::app_permissions)
ON CONFLICT (role, permission) DO NOTHING;

-- Also ensure the partners.manage permission is granted to owner role (if not already)
INSERT INTO public.role_permissions (role, permission)
SELECT 'owner', 'partners.manage'::app_permissions
WHERE NOT EXISTS (
    SELECT 1 FROM public.role_permissions 
    WHERE role = 'owner' AND permission = 'partners.manage'::app_permissions
);