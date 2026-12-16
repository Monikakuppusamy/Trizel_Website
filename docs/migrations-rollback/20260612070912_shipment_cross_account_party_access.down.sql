/*
 * -------------------------------------------------------
 * ROLLBACK for migration:
 *   20260612070912_shipment_cross_account_party_access.sql
 *
 * Drops ONLY what that migration added (new policies, helper, and the shipper
 * shipment-permission grants). Existing policies/behaviour are untouched.
 *
 * Run manually if needed:
 *   psql "$DATABASE_URL" -f docs/migrations-rollback/20260612070912_shipment_cross_account_party_access.down.sql
 * Then: pnpm supabase:web:typegen
 * -------------------------------------------------------
 */

-- 1. Additive policies (drop by name)
drop policy if exists "shipments_select_party" on public.shipments;
drop policy if exists "shipments_update_party" on public.shipments;
drop policy if exists "shipment_eta_history_select_party" on public.shipment_eta_history;
drop policy if exists "shipment_eta_history_insert_party" on public.shipment_eta_history;
drop policy if exists "shipment_audit_log_select_party" on public.shipment_audit_log;
drop policy if exists "shipment_audit_log_insert_party" on public.shipment_audit_log;

-- 2. Permission-alignment grants added for shipper roles
delete from public.role_permissions
where (role, permission::text) in (
  ('shipper_account_manager', 'shipments.view'),
  ('shipper_procurement_manager', 'shipments.view'),
  ('shipper_operations_coordinator', 'shipments.view'),
  ('shipper_finance_controller', 'shipments.view'),
  ('shipper_auditor', 'shipments.view'),
  ('shipper_account_manager', 'shipments.manage'),
  ('shipper_operations_coordinator', 'shipments.manage')
);

-- 3. Authorization helper (after the policies that use it are gone)
drop function if exists public.is_shipment_party (uuid, uuid, text);
