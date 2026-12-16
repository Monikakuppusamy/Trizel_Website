---
status: complete
phase: 46-mapping-resolution-view
source:
  - 46-01-SUMMARY.md
  - 46-02-SUMMARY.md
  - 46-03-SUMMARY.md
  - 46-04-SUMMARY.md
  - 46-05-SUMMARY.md
  - 46-06-SUMMARY.md
  - 46-07-SUMMARY.md
  - 46-08-SUMMARY.md
  - 46-09-SUMMARY.md
started: 2026-05-03T00:00:00Z
updated: 2026-05-03T00:00:00Z
mode: gap-reverification
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: Stop dev server, restart with `pnpm --filter web dev`, sign in, load any team-account page. Boots clean, no console errors, no 500s.
result: pass

### 2. Shipper Nav Entry Appears
expected: Sign in as a user whose active team account is a shipper. Left navigation shows a new "Unmatched POs" entry (Link2Off icon) directly under "Shipments".
result: pass

### 3. Non-Shipper 404 (Direct URL)
expected: While in a non-shipper team account (lsp / customer / vendor / partner), navigate directly to `/home/<account-slug>/shipments/unmatched-pos`. Page returns 404 (Next.js notFound).
result: skipped
reason: user skipped

### 4. Unmatched POs Page Renders Expected Rows
expected: Click "Unmatched POs". Table lists every shipment whose `po_link_status` is `unmatched` or `no_po`, with columns: Shipment #, Raw PO Reference, Status Pill, ETA, Container #, PO autocomplete, Confirm button. Resolved/matched shipments are NOT shown.
result: pass

### 5. PO Autocomplete — No Free-Text Fallback
expected: In a row, click the PO combobox and type something that matches no active PO (e.g. `ZZZZZZ`). Empty state shows only "No active POs found" — there is NO "Use 'ZZZZZZ' as free text" button, and no error toast. Confirm button stays disabled.
result: pass
notes: |
  Re-verified after two stacked fixes:
  1. 46-09 — combobox .catch made mappingMode-aware (no toast on transient errors)
  2. inline regression fix — extracted ResolvePoMappingSchema to _lib/schemas/mapping.schema.ts so mapping-actions.ts complies with Next.js 'use server' (only async function exports). 3/3 unit tests still pass.

### 6. Confirm Button Gated On Real PO Selection
expected: With no PO selected, Confirm is disabled. After selecting a real PO from the dropdown, Confirm becomes enabled.
result: pass
notes: "Re-verified after 46-08 permission seeding fix — typeahead returns active POs and Confirm enables on selection."

### 7. Resolve Mapping — Happy Path
expected: Pick a real active PO for an unmatched shipment, click Confirm. Toast shows success. Row disappears from the table. Reload — row stays gone. In DB (or another tab), the shipment now has `po_link_status='matched'`, `raw_po_reference=NULL`, and a `po_shipment_links` junction row exists.
result: pass
notes: "Re-verified — happy path resolves cleanly, persistence + junction row confirmed."

### 8. Empty State
expected: After resolving every unmatched/no_po shipment in the test account (or in an account that has none), the table is replaced with a centered empty-state message ("No unmatched POs" or similar).
result: pass
notes: "Re-verified — empty-state renders correctly when no unmatched/no_po shipments remain."

## Summary

total: 8
passed: 7
issues: 0
pending: 0
skipped: 1
blocked: 0
note: "Original 2 issues + 1 regression discovered during re-verification all resolved (46-08 permission seeding, 46-09 mappingMode-aware combobox, inline schema-export refactor). Final pass rate 7/7 actionable tests; test 3 (non-shipper 404) skipped by user."

## Gaps

- truth: "Typing a non-matching query in the PO combobox (mappingMode) shows only a silent 'No active POs found' empty state — no error toast."
  status: failed
  reason: "User reported: Could not load POs error toast appears when typing a non-matching PO in the combobox on the Unmatched POs page. mappingMode=true suppresses the free-text UI affordance but the error handler still fires and shows the toast. Expected: silent empty state with 'No active POs found' only. No toast."
  severity: major
  test: 5
  root_cause: "po-autocomplete-combobox.tsx:68-73 .catch handler is NOT mappingMode-aware — it always shows toast.error('Could not load POs'). The throw originates upstream (po-queries.ts:145 re-throws Supabase errors). Under mappingMode the silent-empty-state UX contract requires swallowing transient errors as []."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx:68-73"
      issue: "catch handler unconditionally toasts; ignores mappingMode"
    - path: "apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:145"
      issue: "underlying query re-throws (linked to blocker root cause below)"
  missing:
    - "Make combobox .catch mappingMode-aware: setResults([]) silently in mappingMode; toast only when !mappingMode"
    - "Optionally log via console.error for observability"
  debug_session: .planning/debug/po-combobox-error-toast.md
  linked_to_test: 6

- truth: "PO autocomplete returns matching active POs for the current shipper account when the user types a known PO reference (e.g. LOV-2026-0001) in the Unmatched POs combobox."
  status: failed
  reason: "User reported: searchPurchaseOrdersAction returns no results on the Unmatched POs page. Typing LOV-2026-0001 (a known active PO) shows 'No active POs found'. The combobox PO typeahead is not working — likely an account_id scoping or RLS issue in the server action."
  severity: blocker
  test: 6
  root_cause: "Shipper-role users have no purchase_orders.view grant in role_permissions, so the purchase_orders_select RLS policy (schemas/72-purchase-orders-rls.sql:24-27 → can_view_purchase_orders at schemas/71-purchase-orders-permissions.sql:15-25) returns zero rows for any non-primary-owner shipper user. 75-purchase-orders-permission-seeding.sql grants the permission to owner/member/lsp_*/invoice_admin/vendor — but NONE of the shipper_* roles. Primary owner masked the bug via is_account_owner fallback."
  artifacts:
    - path: "apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql"
      issue: "missing INSERTs granting purchase_orders.view to shipper_account_manager / _procurement_manager / _operations_coordinator / _finance_controller / _auditor (and likely customer_*)"
    - path: "apps/web/supabase/schemas/72-purchase-orders-rls.sql:24-27"
      issue: "SELECT policy has no team-membership fallback; any seeding gap is invisible"
    - path: "apps/web/supabase/schemas/71-purchase-orders-permissions.sql:15-25"
      issue: "can_view_purchase_orders is the single gate — only honors granted permission or is_account_owner"
  missing:
    - "New migration adding role_permissions rows: ('shipper_account_manager','purchase_orders.view'), ('shipper_procurement_manager','purchase_orders.view'), ('shipper_procurement_manager','purchase_orders.manage'), ('shipper_operations_coordinator','purchase_orders.view'), ('shipper_finance_controller','purchase_orders.view'), ('shipper_auditor','purchase_orders.view') — ON CONFLICT DO NOTHING"
    - "Mirror the same INSERTs in 75-purchase-orders-permission-seeding.sql (schema source-of-truth parity)"
    - "Decide on customer_* role grants (out of scope or include?) — confirm with user"
    - "PgTAP regression: non-owner shipper user can SELECT purchase_orders in own account"
  debug_session: .planning/debug/po-search-no-results.md

- truth: "mapping-actions.ts only exports async server-action functions (per Next.js 'use server' contract)."
  status: failed
  reason: "User reported: mapping-actions.ts exports ResolvePoMappingSchema (Zod object, not an async function) from a 'use server' file. Next.js requires 'use server' files to only export async functions. Causes a console error on the Unmatched POs page. Note: report cites line 64, but the offending export is line 24 (`export const ResolvePoMappingSchema = z.object(...)`); line 64 is the enhanceAction options arg, which is fine."
  severity: blocker
  test: 5
  root_cause: "apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts:24 — `export const ResolvePoMappingSchema` violates the 'use server' rule that all top-level exports must be async functions. The schema was exported solely so the unit test (mapping-actions.test.ts:61,123,134) could import it for shape validation."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts:24"
      issue: "non-function export from a 'use server' file"
    - path: "apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts:61"
      issue: "consumer of the schema export — must be repointed to new location"
  missing:
    - "Create apps/web/app/home/[account]/shipments/_lib/schemas/mapping-schemas.ts (no 'use server' directive) and move the Zod schema there"
    - "Re-import the schema in mapping-actions.ts (used as enhanceAction's schema option only — not re-exported)"
    - "Update test file import to the new schema module"
    - "Verify no other consumers (grep confirms only mapping-actions.ts and the test currently use it)"
  introduced_in_phase: "46-03 (mapping-actions wrapper)"
