---
phase: 08-shipment-list-enhancements
plan: 03
subsystem: api
tags: [supabase, postgrest, rls, shipments, master-bills]

requires:
  - phase: 08-01
    provides: Shipment list page with MBL column via FK JOIN
provides:
  - Batch MBL lookup replacing FK JOIN to avoid RLS 400 error
  - fetchMblNumbers helper for decoupled MBL resolution
affects: [shipment-list, master-bills]

tech-stack:
  added: []
  patterns: [batch-lookup-instead-of-fk-join]

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts

key-decisions:
  - "Batch query to master_bills instead of FK JOIN to avoid PostgREST RLS evaluation error"

patterns-established:
  - "Batch lookup pattern: when FK JOIN triggers RLS issues, fetch related data separately and merge in JS"

requirements-completed: [LIST-01]

duration: 3min
completed: 2026-03-07
---

# Phase 08 Plan 03: Gap Closure - MBL FK JOIN 400 Fix Summary

**Replaced FK JOIN to master_bills with batch query to fix PostgREST 400 error caused by RLS evaluation on app_permissions enum**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-07T21:31:33Z
- **Completed:** 2026-03-07T21:35:00Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Eliminated 400 error on shipment list page when shipments have linked MBLs
- Added reusable fetchMblNumbers() helper for batch MBL number resolution
- Both fast path (DB pagination) and buffer filter path use consistent Map-based lookup

## Task Commits

Each task was committed atomically:

1. **Task 1: Replace FK JOIN with batch MBL lookup** - `a6df6cf3` (fix)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` - Removed FK JOIN, added fetchMblNumbers helper, updated both mapping paths

## Decisions Made
- Used separate `.from('master_bills').select('id, mbl_number').in('id', ...)` query instead of FK JOIN to avoid PostgREST evaluating master_bills RLS policies (which reference app_permissions enum) during the shipments query JOIN

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing typecheck errors in rate-validation.service.ts (unrelated package) -- out of scope, not addressed

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Shipment list page now loads correctly regardless of MBL linkage
- MBL column displays mbl_number for linked shipments via batch lookup
- Ready for UAT verification

---
*Phase: 08-shipment-list-enhancements*
*Completed: 2026-03-07*
