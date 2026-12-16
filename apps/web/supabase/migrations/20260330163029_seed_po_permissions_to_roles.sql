-- =====================================================
-- SEED PURCHASE ORDER PERMISSIONS INTO ROLE_PERMISSIONS
-- The enum values purchase_orders.view and purchase_orders.manage were added
-- in 71-purchase-orders-permissions.sql but never inserted into role_permissions.
-- Without these rows, has_permission() returns false for all non-owners,
-- blocking RLS access to purchase_orders, purchase_order_line_items, and po_audit_log.
-- =====================================================

-- owner: full PO access (view + manage)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('owner', 'purchase_orders.view'),
  ('owner', 'purchase_orders.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- member: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('member', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_owner: full PO access (view + manage)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_owner', 'purchase_orders.view'),
  ('lsp_owner', 'purchase_orders.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_account_manager: full PO access (view + manage — acts as owner for LSP accounts)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_account_manager', 'purchase_orders.view'),
  ('lsp_account_manager', 'purchase_orders.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_operations_manager: full PO access (view + manage — handles day-to-day operations)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_operations_manager', 'purchase_orders.view'),
  ('lsp_operations_manager', 'purchase_orders.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_billing_specialist: view only (needs PO context for billing)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_billing_specialist', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- lsp_viewer: view only
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('lsp_viewer', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- invoice_admin: view only (cross-reference POs for invoice context)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('invoice_admin', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- vendor: view only (vendors may need to see POs related to their shipments)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('vendor', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;
