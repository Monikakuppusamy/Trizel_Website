---
phase: 27-po-list-status-management
plan: "03"
subsystem: purchase-orders
tags: [filtering, search, url-persistence, client-side]
dependency_graph:
  requires: ["27-01"]
  provides: ["po-filter-panel", "po-list-search"]
  affects: ["po-list-client"]
tech_stack:
  added: []
  patterns: ["URL query param state", "client-side filtering", "collapsible filter panel"]
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_components/po-filter-panel.tsx
  modified:
    - apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
decisions:
  - "Supplier search deferred — PurchaseOrderListItem does not include supplier field; search filters po_number only (case-insensitive substring match)"
  - "URL persistence uses router.replace with scroll:false so filter changes do not add to browser history stack"
  - "Zero-result state rendered inline (replaces table only) keeping PoEmptyState for truly empty list"
metrics:
  duration_minutes: 2
  completed_date: "2026-03-30"
  tasks_completed: 2
  tasks_total: 2
  files_created: 1
  files_modified: 1
requirements: [MGMT-02]
---

# Phase 27 Plan 03: PO Filter Panel & URL-Persisted Search Summary

Client-side filtering and search for the PO list with 6-field collapsible filter panel and URL-persisted state via useSearchParams + router.replace.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create PoFilterPanel component | 43b6cdec | po-filter-panel.tsx (created) |
| 2 | Add search bar, filter integration, URL persistence to PoListClient | 6d572454 | po-list-client.tsx (modified) |

## What Was Built

### PoFilterPanel (`po-filter-panel.tsx`)

New collapsible filter panel component following the `shipment-filter-panel.tsx` pattern exactly:

- **`PoFilterState` interface** — `status: string[]` (multi-select), `poType`, `store`, `country`, `dateFrom`, `dateTo`
- **`EMPTY_PO_FILTERS` constant** — all fields at default (empty) values
- Toggle button (`SlidersHorizontal` icon + "Filters" label) with absolute-positioned `bg-primary` indicator dot when any filter active
- "Clear all" ghost button appears inline when `hasActiveFilters`
- Panel body: `bg-muted/30 rounded-lg border p-4` grid — 1 col sm / 2 col md / 3 col lg
- 6 filter fields: Status (checkboxes), PO Type (Select), Store (Input), Country (Input), Upload Date From (date Input), Upload Date To (date Input)
- All `data-test` attributes per UI-SPEC

### Updated `po-list-client.tsx`

- Imports `useSearchParams`, `useRouter`, `usePathname` from `next/navigation`
- Reads filter state and search query from URL on every render (no local state for filters)
- `updateUrl()` function builds `URLSearchParams` and calls `router.replace` with `scroll: false`
- Client-side filtering applies status (multi), poType, store (substring), country (substring), date range, and search query against `purchaseOrders` array
- Toolbar layout: `[search input w-64] [PoFilterPanel] [flex-1 spacer] [Upload PO button]`
- Record count moved below toolbar and shows `filteredPOs.length`
- Zero-result inline state: "No purchase orders match your filters." + "Clear filters" ghost button — distinct from `PoEmptyState` (shown only when `purchaseOrders.length === 0`)
- Passes `filteredPOs` (not raw `purchaseOrders`) to `PoTable`

## Deviations from Plan

### Known Limitation (documented, not a deviation)

**Supplier search not implemented** — the plan spec says "Search by PO # or supplier" but `PurchaseOrderListItem` does not include a supplier field. Search filters `po_number` only (case-insensitive substring match). Adding supplier search would require either:
1. Adding a `supplier` column to the `purchase_orders` table (denormalized from line items), or
2. Joining line items in the list query (performance cost at scale)

This is documented as a known limitation; the plan itself acknowledges this and recommends deferral.

## Known Stubs

None — all filter fields are wired to real `PurchaseOrderListItem` data fields. The supplier search limitation is a scope boundary, not a UI stub.

## Self-Check: PASSED

- [x] `po-filter-panel.tsx` exists at expected path
- [x] `po-list-client.tsx` updated with URL persistence
- [x] Commits 43b6cdec and 6d572454 verified in git log
