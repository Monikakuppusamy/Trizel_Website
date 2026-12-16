-- =====================================================
-- COMPREHENSIVE ROLE SYSTEM IMPLEMENTATION
-- Based on MARKETPLACE_ONBOARDING_IMPLEMENTATION_PLAN.md
-- =====================================================

-- First, remove the previous simple permission addition
DELETE FROM public.role_permissions WHERE role = 'member' AND permission IN ('roles.manage', 'members.manage');

-- Note: vendor role already exists at hierarchy level 10, we'll keep it there

-- =====================================================
-- LSP (VENDOR) ROLES
-- =====================================================

-- 1. LSP Account Manager (hierarchy level 11 - acts as owner for LSP accounts)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('lsp_account_manager', 11)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 11;

-- 2. LSP Owner (hierarchy level 12 - legacy role kept for compatibility)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('lsp_owner', 12)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 12;

-- 3. LSP Operations Manager (hierarchy level 13)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('lsp_operations_manager', 13)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 13;

-- 4. LSP Billing Specialist (hierarchy level 14)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('lsp_billing_specialist', 14)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 14;

-- 5. LSP Viewer (hierarchy level 15)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('lsp_viewer', 15)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 15;

-- =====================================================
-- SHIPPER (CUSTOMER) ROLES
-- =====================================================

-- Keep existing 'owner' with hierarchy level 1 (no change needed)

-- 1. Shipper Account Manager (hierarchy level 19 - acts as owner for Shipper accounts)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('shipper_account_manager', 19)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 19;

-- 2. Shipper Procurement Manager (hierarchy level 20)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('shipper_procurement_manager', 20)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 20;

-- 3. Shipper Operations Coordinator (hierarchy level 21)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('shipper_operations_coordinator', 21)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 21;

-- 4. Shipper Finance Controller (hierarchy level 22)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('shipper_finance_controller', 22)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 22;

-- 5. Shipper Auditor (hierarchy level 23)
INSERT INTO public.roles (name, hierarchy_level)
VALUES ('shipper_auditor', 23)
ON CONFLICT (name) DO UPDATE SET hierarchy_level = 23;

-- Keep existing 'member' role with hierarchy level 2 (no change needed)

-- =====================================================
-- ROLE PERMISSIONS - Using existing permissions only
-- =====================================================

-- LSP Account Manager permissions (full control - acts as owner)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_account_manager', 'roles.manage'),
  ('lsp_account_manager', 'billing.manage'),
  ('lsp_account_manager', 'settings.manage'),
  ('lsp_account_manager', 'members.manage'),
  ('lsp_account_manager', 'invites.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Owner permissions (kept for compatibility)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_owner', 'roles.manage'),
  ('lsp_owner', 'billing.manage'),
  ('lsp_owner', 'settings.manage'),
  ('lsp_owner', 'members.manage'),
  ('lsp_owner', 'invites.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Operations Manager permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_operations_manager', 'settings.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Billing Specialist permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_billing_specialist', 'billing.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- No specific permissions for LSP Viewer (read-only access)

-- Shipper Account Manager permissions (full control - acts as owner)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_account_manager', 'roles.manage'),
  ('shipper_account_manager', 'billing.manage'),
  ('shipper_account_manager', 'settings.manage'),
  ('shipper_account_manager', 'members.manage'),
  ('shipper_account_manager', 'invites.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Procurement Manager permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_procurement_manager', 'invites.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Finance Controller permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_finance_controller', 'billing.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Update member permissions to be more useful
DELETE FROM public.role_permissions WHERE role = 'member';
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('member', 'settings.manage'),
  ('member', 'invites.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- No specific permissions for vendor role (basic access only)

-- =====================================================
-- MIGRATION FOR EXISTING USERS
-- =====================================================

-- Update existing team members based on account type
-- This is a one-time migration to assign appropriate roles

-- For vendor accounts, change 'owner' to 'lsp_account_manager'
UPDATE public.accounts_memberships am
SET account_role = 'lsp_account_manager'
FROM public.accounts a
WHERE am.account_id = a.id
  AND a.is_personal_account = false
  AND am.account_role = 'owner'
  AND EXISTS (
    SELECT 1 FROM public.vendor_relationships vr
    WHERE vr.vendor_account_id = a.id
  );

-- For vendor accounts, change 'member' to 'lsp_operations_manager'
UPDATE public.accounts_memberships am
SET account_role = 'lsp_operations_manager'
FROM public.accounts a
WHERE am.account_id = a.id
  AND a.is_personal_account = false
  AND am.account_role = 'member'
  AND EXISTS (
    SELECT 1 FROM public.vendor_relationships vr
    WHERE vr.vendor_account_id = a.id
  );

-- For shipper accounts, optionally change 'owner' to 'shipper_account_manager' for new accounts
-- Note: Existing 'owner' accounts are kept for backward compatibility

-- Add comment explaining the role system
COMMENT ON TABLE public.roles IS 'Comprehensive role system with hierarchy levels. Lower numbers = higher authority. Owner (1), Member (2), Invoice roles (3-9), Vendor (10), LSP Account Manager (11 - acts as owner), LSP roles (12-15), Shipper Account Manager (19 - acts as owner), Shipper roles (20-23)';