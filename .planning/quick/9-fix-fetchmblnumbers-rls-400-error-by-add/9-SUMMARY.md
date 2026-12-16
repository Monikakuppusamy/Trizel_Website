---
phase: quick
plan: 9
subsystem: api
tags: [supabase, rls, postgrest, shipments, master-bills]

requires:
  - phase: 08-shipment-list-enhancements
    provides: fetchMblNumbers batch query pattern
provides:
  - account_id-scoped fetchMblNumbers eliminating RLS 400 error
affects: [shipment-list, master-bills]

tech-stack:
  added: []
  patterns: [account_id scoping for RLS-friendly PostgREST queries]

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts

key-decisions:
  - "Add .eq('account_id', accountId) to master_bills query so PostgREST uses the simpler RLS path"

patterns-established:
  - "Always scope batch queries with account_id to avoid PostgREST RLS evaluation errors on tables with app_permissions-based policies"

requirements-completed: []

duration: 2min
completed: 2026-03-08
---

# Quick Task 9: Fix fetchMblNumbers RLS 400 Error Summary

**Added account_id scoping to master_bills batch query to bypass PostgREST RLS evaluation error on app_permissions**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-08T00:42:03Z
- **Completed:** 2026-03-08T00:44:00Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Added accountId parameter to fetchMblNumbers function signature
- Added .eq('account_id', accountId) to master_bills query chain
- Updated both call sites (fast path and buffer filter path) to pass accountId

## Task Commits

Each task was committed atomically:

1. **Task 1: Add accountId parameter to fetchMblNumbers and update call sites** - `c5842259` (fix)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` - Added account_id scoping to fetchMblNumbers and updated call sites

## Decisions Made
- Added .eq('account_id', accountId) before .in('id', mblIds) so PostgREST can satisfy RLS via the simpler account_id-based policy path instead of the app_permissions path which causes 400 errors

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing type errors in rate-validation.service.ts (vendor_tolerance_overrides) confirmed unrelated to this change

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- MBL number resolution in shipment list now works without RLS 400 errors
- No blockers

---
*Quick Task: 9*
*Completed: 2026-03-08*
