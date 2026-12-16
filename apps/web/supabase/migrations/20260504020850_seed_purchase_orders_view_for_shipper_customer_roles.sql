-- =====================================================
-- SEED purchase_orders.view (and .manage for procurement) FOR
-- shipper_* and customer roles.
-- Closes Phase 46 UAT Test 6 blocker: non-owner shipper/customer users
-- could not SELECT purchase_orders because role_permissions had no rows
-- granting purchase_orders.view to any of the 5 shipper_* roles or to
-- customer. The RLS SELECT policy on public.purchase_orders gates entirely
-- on can_view_purchase_orders(account_id), which returns false without
-- a granted permission (unless caller is the account primary owner).
-- =====================================================

-- shipper_account_manager: view (oversight)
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

-- shipper_operations_coordinator: view (day-to-day shipment ops)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_operations_coordinator', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_finance_controller: view (cost reconciliation)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_finance_controller', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- shipper_auditor: view (audit/read-only)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('shipper_auditor', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;

-- customer: view (customer of an LSP team needs PO visibility)
INSERT INTO public.role_permissions (role, permission)
VALUES
  ('customer', 'purchase_orders.view')
ON CONFLICT (role, permission) DO NOTHING;
