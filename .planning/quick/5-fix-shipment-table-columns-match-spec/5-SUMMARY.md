---
phase: quick
plan: 5
subsystem: shipments
tags: [table, ui, columns, spec-alignment]
dependency_graph:
  requires: []
  provides: [ShipmentListItem.status, ShipmentListItem.etd, shipment-table-spec-columns]
  affects: [shipment-table.tsx, shipment-queries.ts]
tech_stack:
  added: []
  patterns: [Badge variants per enum value, snake_case-to-Title-Case formatter]
key_files:
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
decisions:
  - STATUS_VARIANTS map keys cover all 9 shipment_status enum values from the DB schema
  - formatStatus uses regex replace to convert snake_case to Title Case without a dependency
  - At Risk renders inline span (not Badge) to use semantic red color for urgency
  - colSpan updated to 11 to match new column count
metrics:
  duration: 5 min
  completed: "2026-02-26"
  tasks_completed: 2
  files_modified: 2
---

# Quick Task 5: Fix Shipment Table Columns Match Spec

**One-liner:** Aligned shipment table to spec — added Status (Badge), ETD, and At Risk columns; removed Vessel column; updated ShipmentListItem type and both query mapping paths.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Add status and etd to ShipmentListItem type and query | da793be8 | shipment-queries.ts |
| 2 | Update shipment-table.tsx columns to match spec | 6d2102a3 | shipment-table.tsx |

## Changes Made

### Task 1 — shipment-queries.ts

- Added `status: ShipmentRow['status']` and `etd: string | null` to `ShipmentListItem` interface
- Added `etd` to the select string in `getShipmentListData`
- Added `status` and `etd` to both mapping paths (fast path and buffer filter path)

### Task 2 — shipment-table.tsx

- Removed Vessel `<TableHead>` and its `<TableCell>` placeholder
- Added `STATUS_VARIANTS` map: `created/booked → default`, `in_transit/arrived/customs/last_mile → secondary`, `delivered/completed → outline`, `cancelled → destructive`
- Added `formatStatus()` helper converting snake_case to Title Case
- New column order: PO #, Shipment #, Container, Status, Destination, Phase, ETD, ETA, At Risk, Target, Buffer
- Status cell renders `<Badge variant={...}>` using `STATUS_VARIANTS` map
- ETD cell renders `formatDate(shipment.etd)` before ETA
- At Risk cell renders `<span className="font-medium text-red-600">Yes</span>` or dash
- Empty-state `colSpan` updated from 9 to 11

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- [x] shipment-queries.ts modified with status and etd fields
- [x] shipment-table.tsx updated with all 11 columns in spec order
- [x] Commits da793be8 and 6d2102a3 exist
- [x] No shipment-related typecheck errors
