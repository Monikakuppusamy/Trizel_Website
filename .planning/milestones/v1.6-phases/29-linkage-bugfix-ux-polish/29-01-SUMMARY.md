---
phase: 29-linkage-bugfix-ux-polish
plan: "01"
subsystem: purchase-orders
tags: [bugfix, ux, permissions, po-linkage]
dependency_graph:
  requires: []
  provides: [correct-link-id-for-unlink, accurate-search-placeholder, permission-based-upload-check]
  affects: [po-list, po-detail, link-shipment-dialog]
tech_stack:
  added: []
  patterns: [has_permission-rpc, select-id-single-pattern]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_components/link-shipment-dialog.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
    - apps/web/app/home/[account]/purchase-orders/page.tsx
decisions:
  - "Return real DB id from linkShipmentToPo (.select('id').single()) so unlink flow works without page refresh"
  - "Use client.rpc('has_permission', 'purchase_orders.manage') instead of hardcoded role names — aligns with formal permission model"
metrics:
  duration: "~5 minutes"
  completed: "2026-03-30"
  tasks_completed: 2
  tasks_total: 2
  files_modified: 4
---

# Phase 29 Plan 01: Linkage Bugfix and UX Polish Summary

**One-liner:** Fixed fake link_id bug preventing unlink without refresh, corrected search placeholder to match actual capability, replaced hardcoded role check with `has_permission` RPC for upload authorization.

## What Was Built

Three targeted fixes resolving all gaps identified in the v1.6 milestone audit:

1. **Fake link_id bug (critical)** — `linkShipmentToPo` now returns the real database-generated UUID by chaining `.select('id').single()` on the insert. `LinkShipmentDialog` captures the result and uses `result.data.id` instead of `crypto.randomUUID()`. Unlinking a freshly-linked shipment now sends the correct id to `unlinkShipmentFromPo` without requiring a page refresh.

2. **Search placeholder UX** — `po-list-client.tsx` placeholder changed from `"Search by PO # or supplier"` to `"Search by PO #"`. The filter logic only searches `po_number` (supplier is not in `PurchaseOrderListItem`), so the old placeholder was misleading.

3. **Permission model alignment** — `page.tsx` replaced the `accounts_memberships` role-name query and `owner/admin` string comparison with `client.rpc('has_permission', { permission_name: 'purchase_orders.manage' })`. Follows the same pattern used in `rate-cards/page.tsx` and the formal permission model seeded in Phase 28.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Fix fake link_id bug and return real DB id | 858c2114 | po-actions.ts, link-shipment-dialog.tsx |
| 2 | Fix search placeholder and replace canUpload role check | 3f58d074 | po-list-client.tsx, page.tsx |

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None — all four gaps resolved, no placeholder data flows.

## Self-Check: PASSED

- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` — modified, `.select('id').single()` present at line 230
- [x] `apps/web/app/home/[account]/purchase-orders/_components/link-shipment-dialog.tsx` — modified, `result.data.id` at line 108, no `crypto.randomUUID()`
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` — modified, `placeholder="Search by PO #"` at line 101
- [x] `apps/web/app/home/[account]/purchase-orders/page.tsx` — modified, `has_permission` RPC at line 33
- [x] Commit 858c2114 exists
- [x] Commit 3f58d074 exists
