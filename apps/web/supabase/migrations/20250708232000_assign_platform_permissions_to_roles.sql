-- =====================================================
-- ASSIGN NEW PERMISSIONS TO ROLES
-- This must run after the permissions are added to the enum
-- =====================================================

-- LSP Account Manager - Additional permissions (full control)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_account_manager', 'rate_cards.create'),
  ('lsp_account_manager', 'rate_cards.edit'),
  ('lsp_account_manager', 'rate_cards.approve'),
  ('lsp_account_manager', 'rate_cards.view'),
  ('lsp_account_manager', 'invoices.create'),
  ('lsp_account_manager', 'invoices.process'),
  ('lsp_account_manager', 'invoices.view'),
  ('lsp_account_manager', 'connections.approve'),
  ('lsp_account_manager', 'connections.manage'),
  ('lsp_account_manager', 'analytics.view'),
  ('lsp_account_manager', 'analytics.export')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Owner - Additional permissions (kept for compatibility)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_owner', 'rate_cards.create'),
  ('lsp_owner', 'rate_cards.edit'),
  ('lsp_owner', 'rate_cards.approve'),
  ('lsp_owner', 'rate_cards.view'),
  ('lsp_owner', 'invoices.create'),
  ('lsp_owner', 'invoices.process'),
  ('lsp_owner', 'invoices.view'),
  ('lsp_owner', 'connections.approve'),
  ('lsp_owner', 'connections.manage'),
  ('lsp_owner', 'analytics.view'),
  ('lsp_owner', 'analytics.export')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Operations Manager - Additional permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_operations_manager', 'rate_cards.create'),
  ('lsp_operations_manager', 'rate_cards.edit'),
  ('lsp_operations_manager', 'rate_cards.view'),
  ('lsp_operations_manager', 'rfq.manage'),
  ('lsp_operations_manager', 'analytics.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Note: LSP Account Manager permissions already added above with full control

-- LSP Billing Specialist - Additional permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_billing_specialist', 'invoices.create'),
  ('lsp_billing_specialist', 'invoices.process'),
  ('lsp_billing_specialist', 'invoices.view')
ON CONFLICT (role, permission) DO NOTHING;

-- LSP Viewer permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('lsp_viewer', 'rate_cards.view'),
  ('lsp_viewer', 'analytics.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Account Manager - Additional permissions (full control)
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_account_manager', 'vendors.manage'),
  ('shipper_account_manager', 'vendors.view'),
  ('shipper_account_manager', 'rate_cards.approve'),
  ('shipper_account_manager', 'rate_cards.view'),
  ('shipper_account_manager', 'invoices.approve'),
  ('shipper_account_manager', 'invoices.view'),
  ('shipper_account_manager', 'rfq.create'),
  ('shipper_account_manager', 'rfq.manage'),
  ('shipper_account_manager', 'connections.approve'),
  ('shipper_account_manager', 'connections.manage'),
  ('shipper_account_manager', 'shipments.create'),
  ('shipper_account_manager', 'shipments.track'),
  ('shipper_account_manager', 'analytics.view'),
  ('shipper_account_manager', 'analytics.export'),
  ('shipper_account_manager', 'audit.view'),
  ('shipper_account_manager', 'audit.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Procurement Manager - Additional permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_procurement_manager', 'rfq.create'),
  ('shipper_procurement_manager', 'rfq.manage'),
  ('shipper_procurement_manager', 'rate_cards.approve'),
  ('shipper_procurement_manager', 'connections.approve'),
  ('shipper_procurement_manager', 'vendors.manage'),
  ('shipper_procurement_manager', 'vendors.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Operations Coordinator permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_operations_coordinator', 'shipments.create'),
  ('shipper_operations_coordinator', 'shipments.track'),
  ('shipper_operations_coordinator', 'vendors.view'),
  ('shipper_operations_coordinator', 'rate_cards.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Finance Controller - Additional permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_finance_controller', 'invoices.approve'),
  ('shipper_finance_controller', 'invoices.view'),
  ('shipper_finance_controller', 'analytics.view'),
  ('shipper_finance_controller', 'analytics.export')
ON CONFLICT (role, permission) DO NOTHING;

-- Shipper Auditor permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('shipper_auditor', 'invoices.view'),
  ('shipper_auditor', 'audit.view'),
  ('shipper_auditor', 'audit.manage'),
  ('shipper_auditor', 'analytics.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Update member permissions with new permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('member', 'vendors.view'),
  ('member', 'rate_cards.view'),
  ('member', 'analytics.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Vendor permissions
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('vendor', 'rate_cards.create'),
  ('vendor', 'rate_cards.view'),
  ('vendor', 'invoices.view')
ON CONFLICT (role, permission) DO NOTHING;

-- Give owner role access to vendor management
INSERT INTO public.role_permissions (role, permission)
VALUES 
  ('owner', 'vendors.manage'),
  ('owner', 'vendors.view'),
  ('owner', 'rate_cards.approve'),
  ('owner', 'rate_cards.view')
ON CONFLICT (role, permission) DO NOTHING;