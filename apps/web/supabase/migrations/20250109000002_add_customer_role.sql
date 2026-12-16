-- Add customer role for shippers invited to LSP accounts
-- This is the counterpart to the vendor role

-- Add customer role with hierarchy level 24 (after shipper roles)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('customer', 24)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 24;

-- Add basic permissions for customer role (only those that exist)
DO $$
BEGIN
    -- Only insert permissions that exist in the enum
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'rate_cards.view' AND enumtypid = 'public.app_permissions'::regtype) THEN
        INSERT INTO public.role_permissions (role, permission)
        VALUES ('customer', 'rate_cards.view')
        ON CONFLICT (role, permission) DO NOTHING;
    END IF;
    
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'invoices.view' AND enumtypid = 'public.app_permissions'::regtype) THEN
        INSERT INTO public.role_permissions (role, permission)
        VALUES ('customer', 'invoices.view')
        ON CONFLICT (role, permission) DO NOTHING;
    END IF;
    
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'analytics.view' AND enumtypid = 'public.app_permissions'::regtype) THEN
        INSERT INTO public.role_permissions (role, permission)
        VALUES ('customer', 'analytics.view')
        ON CONFLICT (role, permission) DO NOTHING;
    END IF;
END $$;

-- Update the is_cross_account_type_invitation function to include customer role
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
    
    -- Check if the role belongs to Shipper category (including customer role)
    is_shipper_role := role_name IN ('customer', 'owner', 'shipper_account_manager', 'shipper_procurement_manager', 'shipper_operations_coordinator', 'shipper_finance_controller', 'shipper_auditor', 'member');
    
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

-- Add comment explaining the role
COMMENT ON TABLE public.roles IS 'Comprehensive role system with hierarchy levels. Lower numbers = higher authority. Owner (1), Member (2), Invoice roles (3-9), Vendor (10), LSP Account Manager (11), LSP roles (12-15), Shipper Account Manager (19), Shipper roles (20-23), Customer (24)';