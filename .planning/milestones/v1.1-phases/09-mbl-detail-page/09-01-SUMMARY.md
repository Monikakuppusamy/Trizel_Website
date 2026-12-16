---
phase: 09-mbl-detail-page
plan: 01
subsystem: ui
tags: [nextjs, react, supabase, detail-page, shipping-hierarchy]

# Dependency graph
requires:
  - phase: 07-mbl-data-layer
    provides: getMasterBill query, MasterBillDetail type, mbl-queries.ts
  - phase: 08-shipment-list
    provides: shipment-utils.ts helpers, dark theme CSS, MBL links in shipment table
provides:
  - MBL detail page at /home/[account]/shipments/mbl/[mblId]
  - getMasterBillById query wrapper
  - MblDetail client component with header card, vessel stepper, HBLs table, containers table
affects: [10-hbl-detail-page, 11-container-detail-page, 12-lsp-view]

# Tech tracking
tech-stack:
  added: []
  patterns: [dark-card-header-pattern, vessel-milestone-stepper, hierarchy-drilldown-navigation]

key-files:
  created:
    - apps/web/app/home/[account]/shipments/mbl/[mblId]/page.tsx
    - apps/web/app/home/[account]/shipments/mbl/[mblId]/_components/mbl-detail.tsx
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/mbl-queries.ts

key-decisions:
  - "Used UUID [mblId] route param to match existing Phase 8 links (not mbl_number)"
  - "Combined Task 1 and Task 2 into single commit since component was needed for typecheck"

patterns-established:
  - "Dark header card pattern: bg-[#161616] border-[#2a2a2a] with white text for entity detail pages"
  - "Vessel milestone stepper: vertical 4-step ETD/ATD/ETA/ATA with green check/gray empty states"
  - "Entity count badges: blue for HBLs, orange for containers, green for POs"

requirements-completed: [NAV-01]

# Metrics
duration: 5min
completed: 2026-03-08
---

# Phase 9 Plan 01: MBL Detail Page Summary

**Read-only MBL detail page with dark header card, vessel milestone stepper, linked HBLs table with at-risk indicators, and containers table**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-08T15:38:31Z
- **Completed:** 2026-03-08T15:43:00Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- MBL detail page accessible from shipment list MBL links and global search results
- Dark header card displays MBL number, carrier, vessel/voyage, route, status pill, and HBL/container/PO counts
- Vertical vessel milestone stepper shows ETD/ATD/ETA/ATA with completed (green check) and pending states
- HBL rows are clickable with status pills, at-risk red tint, container counts, and PO references
- Containers table with number, type, HBL reference, gate-in, loading, and seal columns

## Task Commits

1. **Task 1 + Task 2: Server page, query wrapper, and MblDetail component** - `a7aafb21` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/mbl/[mblId]/page.tsx` - Server page with data fetching and layout
- `apps/web/app/home/[account]/shipments/mbl/[mblId]/_components/mbl-detail.tsx` - Client component with all 4 sections
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-queries.ts` - Added getMasterBillById wrapper

## Decisions Made
- Used UUID [mblId] route param instead of mbl_number to match existing Phase 8 links in shipment-table.tsx and global-search-bar.tsx
- Combined both tasks into a single commit since the MblDetail component was required for the page to compile

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing TypeScript errors in rate-validation.service.ts (unrelated to this plan) - verified no errors in MBL files specifically.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- MBL detail page is live, HBL rows link to /shipments/{hblId} (Phase 10)
- Container rows link to /shipments/container/{containerId} (Phase 11 - will 404 until built)
- Dark theme and stepper patterns established for reuse in HBL and Container detail pages

---
*Phase: 09-mbl-detail-page*
*Completed: 2026-03-08*
