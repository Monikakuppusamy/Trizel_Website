---
phase: 07-server-side-queries-actions
plan: 01
subsystem: api
tags: [supabase, queries, master-bill, container, hierarchy, typescript]

# Dependency graph
requires:
  - phase: 06-database-schema-extension
    provides: master_bills table, shipments.master_bill_id FK, container physical milestones, ETA/audit XOR constraints
provides:
  - getMasterBill() deep detail query with linked HBLs, containers, ETA history, audit log
  - getMasterBills() list query with nested HBL summaries
  - getContainerDetail() with full hierarchy traversal (container -> shipment -> MBL)
  - Extended ShipmentDetail with MBL fields (mbl_number, mbl_carrier, mbl_vessel, mbl_voyage)
  - HIERARCHY_BADGE_COLORS, getMblStatusDisplay(), formatVesselMilestone() utilities
affects: [08-mbl-mutations, 09-mbl-detail-page, 10-shipment-mbl-context, 11-container-detail, 12-lsp-mbl-list]

# Tech tracking
tech-stack:
  added: []
  patterns: [parallel-supabase-queries, hierarchy-traversal, name-resolution-batching]

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/mbl-queries.ts
    - apps/web/app/home/[account]/shipments/_lib/server/container-queries.ts
  modified:
    - apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts
    - apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts

key-decisions:
  - "Two-phase fetch for getMasterBill: parallel MBL+HBLs+ETA+audit first, then containers using HBL IDs"
  - "Batch user name resolution across ETA history and audit log for efficiency"
  - "Intl.DateTimeFormat instance cached at module level for formatVesselMilestone performance"

patterns-established:
  - "Hierarchy traversal: fetch entity, then parent, then grandparent conditionally"
  - "MBL badge/status constants shared between server and client via pure utils file"

requirements-completed: [NAV-01, NAV-02, NAV-03, LIST-01]

# Metrics
duration: 8min
completed: 2026-03-07
---

# Phase 07 Plan 01: MBL Queries Summary

**MBL detail/list queries, container hierarchy query, and shipment-utils with badge colors and status display helpers**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-07T00:26:01Z
- **Completed:** 2026-03-07T00:34:00Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- Created MBL query layer with getMasterBill (deep detail) and getMasterBills (list with nested HBLs)
- Created container detail query with full hierarchy traversal up through shipment to MBL
- Extended ShipmentDetail type with MBL fields for shipment-MBL context display
- Added hierarchy badge color constants and MBL status display helpers for UI phases

## Task Commits

Each task was committed atomically:

1. **Task 1: Add hierarchy utility functions and badge color constants** - `2c69a65d` (feat)
2. **Task 2: Create MBL queries (getMasterBill, getMasterBills)** - `38a9155c` (feat)
3. **Task 3: Create container detail query and update getShipmentDetail** - `9c48bc46` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-queries.ts` - MBL detail and list queries with nested HBL/container/ETA/audit data
- `apps/web/app/home/[account]/shipments/_lib/server/container-queries.ts` - Container detail query with parent shipment and MBL hierarchy
- `apps/web/app/home/[account]/shipments/_lib/shipment-utils.ts` - HIERARCHY_BADGE_COLORS, getMblStatusDisplay, formatVesselMilestone utilities
- `apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts` - Extended ShipmentDetail with mbl_number, mbl_carrier, mbl_vessel, mbl_voyage

## Decisions Made
- Two-phase fetch in getMasterBill: first parallel batch (MBL row + HBLs + ETA + audit), then containers using HBL IDs from first batch
- Batch name resolution: collect all user IDs from both ETA history and audit log, single accounts query
- Module-level Intl.DateTimeFormat instance for formatVesselMilestone to avoid repeated instantiation

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All read-only query functions ready for consumption by UI phases (8-12)
- Plan 07-02 (MBL mutations, server actions, hierarchy search) can proceed
- Types exported and importable by downstream components

---
*Phase: 07-server-side-queries-actions*
*Completed: 2026-03-07*
