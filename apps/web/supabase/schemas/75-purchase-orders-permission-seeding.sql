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

-- vendor: NO blanket grant here, intentionally.
-- A blanket 'purchase_orders.view' grant would let a vendor-role member see
-- every PO on the shipper's account. Vendor PO visibility is instead scoped
-- per-PO via the additive "purchase_orders_select_vendor_role" /
-- "po_line_items_select_vendor_role" policies in 72-purchase-orders-rls.sql,
-- which only match POs assigned to them via po_lsp_assignments.
-- See migration 20260707130346_tighten_vendor_po_shipment_visibility.sql.

-- =====================================================
-- Phase 46 — gap closure (UAT Test 6):
-- Grant PO visibility to shipper_* and customer roles. Without these
-- grants, can_view_purchase_orders(account_id) returns false for every
-- non-primary-owner shipper/customer user, and the mapping/resolution
-- view typeahead returns zero rows.
-- =====================================================

-- shipper_account_manager: view only (oversight)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_account_manager', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_procurement_manager: view + manage (procurement creates POs)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_procurement_manager', 'purchase_orders.view'),
  ('shipper_procurement_manager', 'purchase_orders.manage')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_operations_coordinator: view only (day-to-day shipment ops)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_operations_coordinator', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_finance_controller: view only (cost reconciliation)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_finance_controller', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_auditor: view only (audit/read-only)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_auditor', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- customer: view only (customer of an LSP team needs PO visibility)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('customer', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;
