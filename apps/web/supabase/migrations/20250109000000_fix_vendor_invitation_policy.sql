-- Fix vendor invitation policy to allow shipper users to invite vendors
-- Vendors have a special role that doesn't follow the normal hierarchy

-- Drop the existing policy
DROP POLICY IF EXISTS invitations_create_self ON public.invitations;

-- Create new policy that allows vendor invitations regardless of hierarchy
CREATE POLICY invitations_create_self ON public.invitations 
FOR INSERT TO authenticated
WITH CHECK (
    public.is_set('enable_team_accounts')
    AND public.has_permission(
        auth.uid(),
        account_id,
        'invites.manage'::public.app_permissions
    )
    AND (
        -- Special case: allow inviting vendors regardless of hierarchy
        role = 'vendor'
        OR 
        -- Normal case: check role hierarchy for non-vendor roles
        (
            role != 'vendor' 
            AND (
                public.has_more_elevated_role(auth.uid(), account_id, role) 
                OR public.has_same_role_hierarchy_level(auth.uid(), account_id, role)
            )
        )
    )
);

-- Also update the update policy to handle vendor role
DROP POLICY IF EXISTS invitations_update ON public.invitations;

CREATE POLICY invitations_update ON public.invitations
FOR UPDATE TO authenticated 
USING (
    public.has_permission(auth.uid(), account_id, 'invites.manage'::public.app_permissions)
    AND (
        role = 'vendor'
        OR public.has_more_elevated_role(auth.uid(), account_id, role)
    )
)
WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'invites.manage'::public.app_permissions)
    AND (
        role = 'vendor'
        OR public.has_more_elevated_role(auth.uid(), account_id, role)
    )
);