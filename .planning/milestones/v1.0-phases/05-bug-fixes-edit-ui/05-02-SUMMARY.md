---
phase: 05-bug-fixes-edit-ui
plan: "02"
subsystem: shipment-detail
tags: [edit-ui, server-action, dialog, shipment-management]
one_liner: "Edit shipment dialog with destination/notes/status fields, gated by canEdit prop computed server-side from membership role"

dependency_graph:
  requires:
    - "05-01: shipment detail page with header and tabs"
    - "shipment-mutations.ts: updateShipment function"
  provides:
    - "EditShipmentDialog component for shipment edit"
    - "editShipmentAction server action"
    - "CORE-05 requirement closed"
  affects:
    - "apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx"
    - "apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx"

tech_stack:
  added: []
  patterns:
    - "enhanceAction for server action with auth + schema validation"
    - "Dialog pattern for inline edit (no full-page route)"
    - "canEdit boolean prop computed server-side, passed down as prop"
    - "router.refresh() + revalidatePath for optimistic-free data refresh"

key_files:
  created:
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/_components/edit-shipment-dialog.tsx"
      exports: ["EditShipmentDialog"]
      purpose: "Client dialog with destination input, status select (7 options), notes textarea"
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-actions.ts"
      exports: ["editShipmentAction"]
      note: "appended to existing file"
  modified:
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx"
      change: "Add accountId + canEdit props; import and conditionally render EditShipmentDialog"
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx"
      change: "Pass accountId={account.id} and canEdit={canEditMilestones} to ShipmentDetailHeader"

decisions:
  - "Used existing canEditMilestones boolean from page.tsx as canEdit prop — same permission logic (owner/admin for shipper, owner/admin/member for LSP)"
  - "Import path for updateShipment: ../../../_lib/server/shipment-mutations (from [shipmentId]/_lib/server/)"
  - "status cast to ShipmentStatus type alias instead of `any` for type safety"
  - "Pre-existing lane_origin/lane_destination type errors in shipment-detail-header.tsx deferred (not caused by this plan)"

metrics:
  duration_minutes: 4
  completed_date: "2026-02-28"
  tasks_completed: 2
  tasks_total: 2
  files_created: 1
  files_modified: 3
---

# Phase 05 Plan 02: Edit Shipment Dialog Summary

Edit shipment dialog with destination/notes/status fields, gated by canEdit prop computed server-side from membership role.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | Create editShipmentAction server action | `4cdfa63c` | shipment-detail-actions.ts |
| 2 | Create EditShipmentDialog and wire into header | `52be331c` | edit-shipment-dialog.tsx, shipment-detail-header.tsx, page.tsx |

## What Was Built

### editShipmentAction (`shipment-detail-actions.ts`)

New server action appended to the existing file:
- Schema validates shipmentId (UUID), accountId (UUID), optional destinationLocation (max 255 chars), optional notes, optional status (enum of 7 values)
- Validates account access via Supabase client (RLS-enforced)
- Calls `updateShipment` from `shipment-mutations.ts` for persistence
- Revalidates both the detail page and list page caches via `revalidatePath`

### EditShipmentDialog (`edit-shipment-dialog.tsx`)

New 'use client' component with:
- Pencil icon trigger button with `data-test="edit-shipment-btn"`
- Dialog with three fields: Destination (text input), Status (Select with 7 options), Notes (Textarea)
- Form state reset on dialog open to always show current values
- `startTransition` wraps the server action call for concurrent mode safety
- `toast.success` / `toast.error` feedback
- `router.refresh()` after save to trigger RSC re-render

### shipment-detail-header.tsx

- Added `accountId: string` and `canEdit: boolean` props
- Imported `EditShipmentDialog`
- Row 1 now renders Edit button conditionally: `{canEdit && <EditShipmentDialog ... />}`

### page.tsx

- Passes `accountId={account.id}` and `canEdit={canEditMilestones}` to `ShipmentDetailHeader`
- Reuses existing `canEditMilestones` boolean (LSP: owner/admin/member; Shipper: owner/admin only)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Import Path Bug] Fixed wrong relative path for shipment-mutations import**
- **Found during:** Task 1 verification (typecheck)
- **Issue:** Plan specified `../../_lib/server/shipment-mutations` but the correct relative path from `[shipmentId]/_lib/server/` to `shipments/_lib/server/` is `../../../_lib/server/shipment-mutations`
- **Fix:** Updated import to `../../../_lib/server/shipment-mutations`
- **Files modified:** `shipment-detail-actions.ts`

**2. [Rule 1 - Type Safety] Replaced `any` cast with typed ShipmentStatus alias**
- **Found during:** Task 2 implementation
- **Issue:** Plan used `status as any` which is a code smell per CLAUDE.md
- **Fix:** Created `type ShipmentStatus = (typeof STATUS_OPTIONS)[number]['value']` and used that type
- **Files modified:** `edit-shipment-dialog.tsx`

### Deferred Items

**Pre-existing: `lane_origin`/`lane_destination` type errors in `shipment-detail-header.tsx`**
- Lines 96 and 104 reference `shipment.lane_origin` and `shipment.lane_destination` which are not in the `ShipmentDetail` TypeScript interface (though they exist in the DB)
- These errors existed before this plan and are not caused by current task changes
- Logged to deferred-items

## Self-Check

Files created/modified check:
- `edit-shipment-dialog.tsx` exists: YES (created)
- `editShipmentAction` in shipment-detail-actions.ts: YES
- `EditShipmentDialog` in shipment-detail-header.tsx: YES
- `canEdit` in page.tsx: YES

Commits check:
- `4cdfa63c`: feat(05-02): add editShipmentAction server action
- `52be331c`: feat(05-02): add EditShipmentDialog and wire into shipment detail header

## Self-Check: PASSED
