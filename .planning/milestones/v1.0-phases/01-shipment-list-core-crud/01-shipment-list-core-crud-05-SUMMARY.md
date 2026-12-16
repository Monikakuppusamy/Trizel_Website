---
phase: 01-shipment-list-core-crud
plan: "05"
subsystem: shipment-mutations
tags:
  - server-actions
  - business-rules
  - crud
  - validation
dependency_graph:
  requires:
    - 01-shipment-list-core-crud-01 (DB schema: shipments table, UNIQUE(account_id, po_number))
  provides:
    - createShipmentAction (consumed by Plan 06: create shipment form)
    - updateShipmentAction (consumed by Plan 06: edit shipment form)
  affects:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
tech_stack:
  added: []
  patterns:
    - enhanceAction with auth + Zod schema (existing pattern)
    - Pure mutation layer separated from server action wrapper (testability)
    - Application-level duplicate check + DB constraint fallback (defence in depth)
key_files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
decisions:
  - dateStr + 'T00:00:00' avoids UTC timezone-shifted date parsing for BR-01
  - maybeSingle() for duplicate PO check — clean null/data without error on zero rows
  - Application-level duplicate check provides friendly error; DB UNIQUE constraint is safety net
  - updateShipment only sets fields that are explicitly provided (undefined = no-op)
metrics:
  duration_seconds: 76
  completed_date: "2026-02-26"
  tasks_completed: 2
  files_created: 1
  files_modified: 1
requirements_satisfied:
  - CORE-04
  - CORE-05
  - CORE-06
  - CORE-07
---

# Phase 1 Plan 5: Shipment Create/Update Server Mutations Summary

**One-liner:** Server-side createShipment and updateShipment with BR-01 future-date and BR-11 duplicate-PO validation via separated mutation + action layers.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create shipment-mutations.ts with create and update logic | c38a7e00 | apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts |
| 2 | Add createShipmentAction and updateShipmentAction to shipment-actions.ts | 23ff026e | apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts |

## Business Rules Implemented

- **BR-01 (CORE-07):** `validateOrderPlacementDate` — order_placement_date must not be in the future; uses `dateStr + 'T00:00:00'` to avoid UTC drift
- **BR-11 (CORE-06):** `checkDuplicatePo` — pre-insert check returns friendly error; DB `UNIQUE(account_id, po_number)` handles race-condition edge case (error code `23505`)

## Server Actions Exported

From `shipment-actions.ts`:
- `fetchShipmentsAction` — unchanged
- `createShipmentAction` — auth: true, CreateShipmentSchema, delegates to `createShipment`
- `updateShipmentAction` — auth: true, UpdateShipmentSchema, delegates to `updateShipment`

## Key Architecture Notes

**Separation of concerns:** `shipment-mutations.ts` holds pure DB logic (testable without HTTP context); `shipment-actions.ts` wraps with enhanceAction auth/validation and account access guard.

**Account access guard pattern:** Both new actions replicate the `fetchShipmentsAction` pattern — fail-fast account lookup before the mutation, RLS as final enforcement layer.

**Partial update pattern:** `updateShipment` only includes fields in the UPDATE payload when they are not `undefined`, so callers can safely omit fields they don't intend to change.

## Deviations from Plan

None — plan executed exactly as written.

## TypeScript Verification

`pnpm --filter web typecheck` — zero errors in shipment-mutations.ts or shipment-actions.ts. Pre-existing errors in vendor-onboarding and pricing components are out of scope.

## Self-Check: PASSED

Files exist:
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts

Commits exist:
- FOUND: c38a7e00 (feat(01-05): add shipment-mutations.ts)
- FOUND: 23ff026e (feat(01-05): add createShipmentAction and updateShipmentAction)
