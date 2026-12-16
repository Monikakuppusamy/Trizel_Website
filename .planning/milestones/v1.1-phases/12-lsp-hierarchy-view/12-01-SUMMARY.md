---
phase: 12-lsp-hierarchy-view
plan: 01
subsystem: ui
tags: [next.js, supabase, react, hierarchy, milestone-progress]

# Dependency graph
requires:
  - phase: 06-mbl-schema
    provides: master_bills table and MBL data model
  - phase: 08-shipment-list
    provides: shipment dashboard, entity badges, status variants
provides:
  - LSP hierarchy view page at /home/[account]/shipments/hierarchy
  - MBL-grouped card layout with nested HBL rows and progress bars
  - Hierarchy toggle button on shipments dashboard (LSP only)
affects: [13-po-tracking]

# Tech tracking
tech-stack:
  added: []
  patterns: [7-dot milestone progress bar with date-based coloring]

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/hierarchy-queries.ts
    - apps/web/app/home/[account]/shipments/hierarchy/page.tsx
    - apps/web/app/home/[account]/shipments/hierarchy/_components/hierarchy-view.tsx
  modified:
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx

key-decisions:
  - "Parallel queries for MBLs, linked HBLs, unlinked HBLs, then dependent container count query"
  - "At-risk HBLs get red dots for ALL completed milestones, not just the current one"

patterns-established:
  - "MilestoneProgressBar: 7-dot horizontal bar with green/blue/gray/red states based on date values"
  - "LSP-only feature gating via accountType === 'lsp' conditional rendering"

requirements-completed: [LSP-01, LSP-02, LSP-03]

# Metrics
duration: 3min
completed: 2026-03-08
---

# Phase 12 Plan 01: LSP Hierarchy View Summary

**MBL-grouped hierarchy page with 7-dot milestone progress bars, at-risk highlighting, and LSP-only toggle button**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-08T19:15:42Z
- **Completed:** 2026-03-08T19:18:22Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- LSP users can navigate to hierarchy view showing shipments organized by MBL with nested HBL rows
- Each HBL row displays a 7-dot milestone progress bar with correct coloring (green=past, blue=future, gray=null, red=at-risk)
- At-risk HBLs highlighted with red background tint and red progress dots
- MBL/HBL numbers are clickable links navigating to their detail pages
- Non-LSP accounts redirected away and do not see the Hierarchy button

## Task Commits

Each task was committed atomically:

1. **Task 1: Server query and hierarchy page route** - `3dcb8e72` (feat)
2. **Task 2: Hierarchy view client component with MBL cards, progress bars, and toggle button** - `44e04af1` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/hierarchy-queries.ts` - Server query fetching MBLs with nested HBLs and container counts
- `apps/web/app/home/[account]/shipments/hierarchy/page.tsx` - Server page route with LSP-only access control
- `apps/web/app/home/[account]/shipments/hierarchy/_components/hierarchy-view.tsx` - Client component with MBL cards, HBL rows, progress bars, at-risk highlighting
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` - Added Hierarchy toggle button (LSP only)

## Decisions Made
- Used parallel queries (Promise.all) for MBLs, linked HBLs, and unlinked HBLs, then a dependent query for container counts
- At-risk dot coloring applies red to ALL completed milestone dots (not just current), matching the at-risk row pattern

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing typecheck errors in `rate-validation.service.ts` (unrelated to this plan) — ignored as out of scope

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Hierarchy view complete, ready for Phase 13 (PO tracking)
- All navigation links functional (MBL detail, HBL detail, back to list)

---
*Phase: 12-lsp-hierarchy-view*
*Completed: 2026-03-08*
