-- Add member management permissions to the 'member' role
-- This allows members to manage other team members and their roles

-- Add roles.manage permission to member role
INSERT INTO public.role_permissions (role, permission)
VALUES ('member', 'roles.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Add members.manage permission to member role  
INSERT INTO public.role_permissions (role, permission)
VALUES ('member', 'members.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Note: With these permissions, members can:
-- 1. Update other members' roles (except owners)
-- 2. Remove other members from the team (except owners)
-- 3. Invite new members to the team