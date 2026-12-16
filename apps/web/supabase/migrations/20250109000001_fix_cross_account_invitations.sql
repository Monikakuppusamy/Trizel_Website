-- Fix invitation policy to allow cross-account type invitations
-- When inviting between different account types (LSP <-> Shipper), hierarchy doesn't apply

-- First, let's create a helper function to check if an invitation is cross-account type
CREATE OR REPLACE FUNCTION public.is_cross_account_type_invitation(
    inviting_account_id uuid,
    role_name text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    inviting_account_type text;
    is_lsp_role boolean;
    is_shipper_role boolean;
BEGIN
    -- Get the account type of the inviting account
    SELECT account_type INTO inviting_account_type
    FROM public.accounts
    WHERE id = inviting_account_id;
    
    -- Check if the role belongs to LSP category
    is_lsp_role := role_name IN ('vendor', 'lsp_owner', 'lsp_account_manager', 'lsp_operations_manager', 'lsp_billing_specialist', 'lsp_viewer');
    
    -- Check if the role belongs to Shipper category  
    is_shipper_role := role_name IN ('owner', 'shipper_account_manager', 'shipper_procurement_manager', 'shipper_operations_coordinator', 'shipper_finance_controller', 'shipper_auditor', 'member');
    
    -- If inviting account is LSP and role is shipper role, it's cross-account
    IF inviting_account_type = 'lsp' AND is_shipper_role THEN
        RETURN true;
    END IF;
    
    -- If inviting account is shipper and role is LSP role (including vendor), it's cross-account
    IF inviting_account_type = 'shipper' AND is_lsp_role THEN
        RETURN true;
    END IF;
    
    -- Otherwise, it's same account type invitation
    RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_cross_account_type_invitation(uuid, text) TO authenticated;

-- Drop the existing policies
DROP POLICY IF EXISTS invitations_create_self ON public.invitations;
DROP POLICY IF EXISTS invitations_update ON public.invitations;

-- Create new policy that allows cross-account invitations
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
        -- Allow cross-account type invitations (LSP inviting shipper roles or vice versa)
        public.is_cross_account_type_invitation(account_id, role)
        OR 
        -- Normal case: check role hierarchy for same account type
        (
            NOT public.is_cross_account_type_invitation(account_id, role)
            AND (
                public.has_more_elevated_role(auth.uid(), account_id, role) 
                OR public.has_same_role_hierarchy_level(auth.uid(), account_id, role)
            )
        )
    )
);

-- Update policy for updates
CREATE POLICY invitations_update ON public.invitations
FOR UPDATE TO authenticated 
USING (
    public.has_permission(auth.uid(), account_id, 'invites.manage'::public.app_permissions)
    AND (
        public.is_cross_account_type_invitation(account_id, role)
        OR public.has_more_elevated_role(auth.uid(), account_id, role)
    )
)
WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'invites.manage'::public.app_permissions)
    AND (
        public.is_cross_account_type_invitation(account_id, role)
        OR public.has_more_elevated_role(auth.uid(), account_id, role)
    )
);