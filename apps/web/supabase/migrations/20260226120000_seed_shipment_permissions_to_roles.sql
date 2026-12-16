-- =====================================================
-- SEED SHIPMENT PERMISSIONS INTO ROLE_PERMISSIONS
-- This migration seeds shipment tracking permissions that were missing from
-- the initial schema migration (20260225120001_shipment_tracking_permissions.sql).
-- The enum values shipments.view, shipments.manage, shipments.admin already exist
-- but were never inserted into role_permissions, so no role could pass has_permission()
-- checks in the shipments RLS policies.
-- =====================================================

-- owner: full shipment access
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('owner', 'shipments.view'),
  ('owner', 'shipments.manage'),
  ('owner', 'shipments.admin')
ON CONFLICT (role, permission) DO NOTHING;

-- member: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('member', 'shipments.view')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_owner: full shipment access
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_owner', 'shipments.view'),
  ('lsp_owner', 'shipments.manage'),
  ('lsp_owner', 'shipments.admin')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_account_manager: view and manage (no admin)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_account_manager', 'shipments.view'),
  ('lsp_account_manager', 'shipments.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_operations_manager: view and manage (no admin)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_operations_manager', 'shipments.view'),
  ('lsp_operations_manager', 'shipments.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_billing_specialist: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_billing_specialist', 'shipments.view')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_viewer: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_viewer', 'shipments.view')
ON CONFLICT (role, permission) DO NOTHING;

-- invoice_admin: view only (cross-reference to shipments for invoice context)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('invoice_admin', 'shipments.view')
ON CONFLICT (role, permission) DO NOTHING;

-- vendor: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('vendor', 'shipments.view')
ON CONFLICT (role, permission) DO NOTHING;
