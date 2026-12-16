---
phase: 12-lsp-hierarchy-view
plan: 02
subsystem: api
tags: [supabase, error-handling, hierarchy-view, shipments]

# Dependency graph
requires:
  - phase: 12-lsp-hierarchy-view-01
    provides: "Hierarchy queries with parallel MBL/HBL fetching"
provides:
  - "Error-checked hierarchy data fetching for all three parallel queries"
affects: [hierarchy-view, shipment-detail]

# Tech tracking
tech-stack:
  added: []
  patterns: [explicit-error-throw-on-supabase-query-failure]

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/hierarchy-queries.ts

key-decisions:
  - "Match existing mblResult.error pattern for linkedResult and unlinkedResult checks"

patterns-established:
  - "All Supabase parallel query results must have explicit error checks before data access"

requirements-completed: [LSP-01, LSP-02, LSP-03]

# Metrics
duration: 2min
completed: 2026-03-08
---

# Phase 12 Plan 02: Gap Closure - Error Handling for Unlinked HBLs Summary

**Fixed silent error swallowing in hierarchy queries that prevented unlinked HBLs from rendering**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-08T19:51:26Z
- **Completed:** 2026-03-08T19:53:30Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments
- Added explicit error checks for linkedResult and unlinkedResult in getHierarchyViewData()
- All three parallel Supabase queries now throw descriptive errors instead of silently returning empty arrays
- Unlinked HBLs section will now properly surface query failures for debugging

## Task Commits

Each task was committed atomically:

1. **Task 1: Add error checks for linked and unlinked shipment queries** - `618c11c6` (fix)

**Plan metadata:** [pending] (docs: complete plan)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/hierarchy-queries.ts` - Added error checks for linkedResult.error and unlinkedResult.error after Promise.all

## Decisions Made
- Matched existing mblResult.error pattern for consistency across all three parallel query results

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing typecheck errors in rate-validation.service.ts (unrelated to this change, out of scope)

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Hierarchy view error handling complete
- Ready for Phase 13 - PO Tracking

---
*Phase: 12-lsp-hierarchy-view*
*Completed: 2026-03-08*
