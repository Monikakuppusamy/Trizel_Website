---
status: diagnosed
trigger: "searchPurchaseOrdersAction returns no results on the Unmatched POs page"
created: 2026-05-03
updated: 2026-05-03
---

## Current Focus

hypothesis: Shipper-role users lack `purchase_orders.view` permission, so RLS on `purchase_orders` filters out all rows for the searchActivePurchaseOrders query.
test: Trace RLS policy + role_permissions seeding for shipper roles.
expecting: shipper_* roles have no row in role_permissions for `purchase_orders.view`.
next_action: Diagnosis complete — return ROOT CAUSE FOUND.

## Symptoms

expected: Typing `LOV-2026-0001` returns the matching active PO in the combobox.
actual: Combobox shows "No active POs found".
errors: none surfaced — empty result set returned.
reproduction: Sign in as shipper user (non-primary-owner) → /home/<account>/shipments/unmatched-pos → click PO combobox → type LOV-2026-0001.
started: Phase 46-04 (the page first exposes this combobox to shipper users).

## Eliminated

- hypothesis: Unmatched-pos table doesn't pass accountId to combobox.
  evidence: `unmatched-pos-table.tsx:184` passes `accountId={accountId}` (the resolved shipper account.id from the page).
  timestamp: 2026-05-03

- hypothesis: Status filter wrong (po_status mismatch).
  evidence: `po_status` enum is `('draft','active','shipped','closed')` — `searchActivePurchaseOrders` uses `.eq('status','active')` which matches the enum. Per user, LOV-2026-0001 is "a known active PO".
  timestamp: 2026-05-03

- hypothesis: account_id scoping mismatch between page loader and search action.
  evidence: Both use `getSupabaseServerClient()` with the same auth context; page filters `shipments.account_id = workspace.account.id`; the same `workspace.account.id` is passed to combobox → action filters `purchase_orders.account_id = <same id>`. Consistent.
  timestamp: 2026-05-03

## Evidence

- timestamp: 2026-05-03
  checked: `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:130-143`
  found: `searchActivePurchaseOrders` filters `.eq('account_id', accountId).eq('status','active').ilike('po_number','%query%')` — query itself is correct.
  implication: If accountId + status + ilike are all valid, an empty result must come from RLS.

- timestamp: 2026-05-03
  checked: `apps/web/supabase/schemas/72-purchase-orders-rls.sql:24-27`
  found: SELECT policy for `purchase_orders` is `using (public.can_view_purchase_orders(account_id))` only — no `has_role_on_account` fallback.
  implication: Visibility depends entirely on `can_view_purchase_orders`.

- timestamp: 2026-05-03
  checked: `apps/web/supabase/schemas/71-purchase-orders-permissions.sql:15-25`
  found: `can_view_purchase_orders` returns true only if user has `purchase_orders.view` OR `purchase_orders.manage` permission, OR is the account primary owner.
  implication: A non-owner with no PO permission sees zero rows.

- timestamp: 2026-05-03
  checked: `apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql` (entire file)
  found: role_permissions seed grants `purchase_orders.view` to: owner, member, lsp_owner, lsp_account_manager, lsp_operations_manager, lsp_billing_specialist, lsp_viewer, invoice_admin, vendor. NO grants for any `shipper_*` role.
  implication: Shipper-role members (shipper_account_manager, shipper_procurement_manager, shipper_operations_coordinator, shipper_finance_controller, shipper_auditor) cannot read `purchase_orders` even within their own account.

- timestamp: 2026-05-03
  checked: `apps/web/supabase/migrations/20250708230000_implement_planned_roles_system.sql:48-68` and `20250109000002_add_customer_role.sql:55`
  found: shipper_* roles are real and recognized (is_shipper_role list); only legacy `owner`/`member` roles can read POs by virtue of being in 75-…-seeding.sql.
  implication: Any shipper user assigned a shipper_* role (the production default for procurement/operations users) is silently blocked by RLS.

## Resolution

root_cause: RLS on `public.purchase_orders` requires `can_view_purchase_orders(account_id)`, which checks for `purchase_orders.view` / `.manage` permission or primary-owner. The role_permissions seeding in `apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql` never grants `purchase_orders.view` to any of the shipper_* roles defined in `migrations/20250708230000_implement_planned_roles_system.sql`. As a result, when a non-owner shipper user calls `searchPurchaseOrdersAction`, the RLS SELECT policy returns zero rows regardless of `account_id` / `status` / `ilike` filters.
fix: Add `purchase_orders.view` (and likely `purchase_orders.manage` for procurement/account_manager roles) into `75-purchase-orders-permission-seeding.sql` for shipper_account_manager, shipper_procurement_manager, shipper_operations_coordinator, shipper_finance_controller, shipper_auditor (and `customer` if applicable). Then create a migration that re-seeds.
verification: (deferred — diagnose-only)
files_changed: []
