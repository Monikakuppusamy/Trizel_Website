---
phase: 10-hbl-detail-enhancement
plan: 01
subsystem: shipment-detail
tags: [hbl, mbl-inheritance, breadcrumb, milestone-timeline]
dependency_graph:
  requires: [09-01]
  provides: [hbl-mbl-context, milestone-inheritance]
  affects: [shipment-detail-page]
tech_stack:
  added: []
  patterns: [milestone-inheritance, conditional-breadcrumb, purple-mbl-link]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/milestone-timeline.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-tabs.tsx
decisions:
  - In Transit milestones (ETA/ATA) always marked inherited when linked to MBL, even if MBL dates are NULL
metrics:
  duration: 28min
  completed: "2026-03-08"
---

# Phase 10 Plan 01: HBL Detail Enhancement Summary

Parent MBL context with vessel milestone inheritance on existing HBL detail page, including purple clickable MBL link, hierarchy breadcrumb, and inherited milestone annotations.

## What Was Done

### Task 1: Extend query with MBL vessel milestones and update all UI files
**Commit:** ad9707da

Extended `ShipmentDetail` type with `mbl_etd`, `mbl_atd`, `mbl_eta`, `mbl_ata` fields and added `inherited` boolean to `MilestoneItem`. Updated the MBL query to fetch vessel milestone dates. In Transit milestones (ETA/ATA) are overridden with MBL dates when linked and marked as inherited.

Added PARENT MBL field in header Row 2 showing purple monospace MBL number as clickable link (or "--" when unlinked). Replaced standard breadcrumb with custom hierarchy breadcrumb (Home > Org > Shipments > MBL# > HBL#) when shipment is linked to an MBL.

Added "Vessel milestones inherited from MBL: [MBL#]" note in the In Transit phase section. Inherited milestone dates render in purple italic with no pencil edit icon. Unlinked shipments render identically to before.

### Task 2: Visual verification (human-verify checkpoint)
**Status:** Approved

User verified linked HBL shows PARENT MBL field, hierarchy breadcrumb, and inherited milestone annotations. Unlinked HBL renders with no regression.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Inherited flag only set when MBL dates non-null**
- **Found during:** Task 2 (human verification)
- **Issue:** `inherited` was only `true` when `mblData.mbl_eta`/`mblData.mbl_ata` were non-null, so pencil icons still appeared on ETA/ATA milestones when the MBL had NULL dates
- **Fix:** Mark ETA/ATA as `inherited = true` whenever shipment is linked to MBL, regardless of MBL date values
- **Files modified:** shipment-detail-queries.ts
- **Commit:** 904d7162

## Decisions Made

1. **In Transit milestones always inherited when MBL linked** -- Even if the MBL's ETA/ATA are NULL, the milestones are owned by the MBL level and should not be editable at the HBL level.

## Self-Check: PASSED

All 5 modified files verified present. Both commits (ad9707da, 904d7162) verified in git history.
