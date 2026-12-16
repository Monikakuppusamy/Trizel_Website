---
phase: 08-shipment-list-enhancements
plan: 01
subsystem: ui
tags: [shipment-table, mbl, dark-theme, css-variables, supabase-join]

# Dependency graph
requires:
  - phase: 06-mbl-schema
    provides: master_bills table with mbl_number, shipments.master_bill_id FK
  - phase: 07-server-queries
    provides: MBL detail page route for navigation target
provides:
  - MBL # column in shipment list table with clickable links to MBL detail
  - Reordered columns matching wireframe spec
  - Dark theme CSS variables matching wireframe spec
  - Dark as default theme mode
affects: [09-mbl-detail-page, shipment-list-ui]

# Tech tracking
tech-stack:
  added: []
  patterns: [supabase-foreign-key-join-in-select, css-variable-hex-colors]

key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
    - apps/web/styles/shadcn-ui.css
    - apps/web/.env.development
    - apps/web/.env.production

key-decisions:
  - "Used Supabase foreign key join syntax (master_bill:master_bills!master_bill_id) for LEFT JOIN instead of separate query"
  - "Cast master_bill relation to typed object for mbl_number extraction to avoid Supabase generic typing"

patterns-established:
  - "Foreign key join pattern: use Supabase !fk_name syntax for LEFT JOIN in .select()"
  - "MBL link pattern: purple-400 monospace text with stopPropagation to prevent row click"

requirements-completed: [LIST-01]

# Metrics
duration: 3min
completed: 2026-03-07
---

# Phase 08 Plan 01: Shipment List Enhancements Summary

**MBL # column with purple clickable links, wireframe column order, and dark theme (#0c0c0c) as default**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-07T19:59:39Z
- **Completed:** 2026-03-07T20:03:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Added MBL # column to shipment table with purple monospace links navigating to MBL detail pages
- Reordered columns to match wireframe: PO# | Shipment# (HBL) | MBL# | Container | Destination | Status | Phase | ETD | ETA | At Risk | Buffer
- Removed Target column, added uppercase header styling
- Applied dark theme CSS variables (#0c0c0c background, #161616 card/popover, #2a2a2a border)
- Set dark as default theme mode in development and production env files

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend shipment query with MBL data and update table component** - `e6e749d7` (feat)
2. **Task 2: Apply dark theme CSS variables and set dark as default** - `a88ed9e4` (feat)

## Files Created/Modified
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` - Added mbl_number/master_bill_id to ShipmentListItem, LEFT JOIN to master_bills in query
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` - Added MBL # column with purple links, reordered columns, removed Target, added header styling
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` - Pass accountSlug prop to ShipmentTable
- `apps/web/styles/shadcn-ui.css` - Updated .dark CSS vars to wireframe spec
- `apps/web/.env.development` - Set NEXT_PUBLIC_DEFAULT_THEME_MODE=dark
- `apps/web/.env.production` - Set NEXT_PUBLIC_DEFAULT_THEME_MODE=dark

## Decisions Made
- Used Supabase foreign key join syntax for LEFT JOIN to master_bills rather than a separate query, keeping it as a single DB round-trip
- Cast master_bill relation result to typed object to extract mbl_number safely with optional chaining

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Pre-existing typecheck errors in rate-validation.service.ts (unrelated to this plan) -- out of scope per deviation rules

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- MBL # column links navigate to `/home/{slug}/shipments/mbl/{id}` -- requires MBL detail page to exist
- Dark theme applied; theme toggle still functional for light mode preference

---
*Phase: 08-shipment-list-enhancements*
*Completed: 2026-03-07*
