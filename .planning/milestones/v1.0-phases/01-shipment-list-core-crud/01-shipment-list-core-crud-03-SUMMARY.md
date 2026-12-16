---
phase: 01-shipment-list-core-crud
plan: 03
subsystem: ui
tags: [react, typescript, tailwind, shadcn, shipments, client-components, state-management]

# Dependency graph
requires:
  - phase: 01-shipment-list-core-crud/01
    provides: ShipmentListData, ShipmentPhaseTab, ShipmentListFilters, fetchShipmentsAction
  - phase: 01-shipment-list-core-crud/02
    provides: ShipmentKpiCards, ShipmentPhaseTabs, ShipmentTable, ShipmentTableSkeleton
provides:
  - ShipmentSearchBar component — debounced 300ms input with clear button
  - ShipmentFilterPanel component — collapsible inline filter panel with 4 fields
  - ShipmentEmptyState component — contextual empty states for search and tab
  - ShipmentDashboard component — top-level client orchestrator wiring all list state and sub-components
affects:
  - 01-shipment-list-core-crud/04-PLAN.md

# Tech tracking
tech-stack:
  added: []
  patterns:
    - ShipmentDashboard owns all list state (activeTab, search, page, filters) — single source of truth for client
    - fetchShipmentsAction called via startTransition for non-blocking UI updates with isPending skeleton
    - FilterState interface exported from shipment-filter-panel.tsx for consumption by ShipmentDashboard
    - 300ms debounce implemented internally in ShipmentSearchBar via useEffect + clearTimeout

key-files:
  created:
    - apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
  modified: []

key-decisions:
  - "ShipmentDashboard is the only client component that calls fetchShipmentsAction — Plan 04 page passes initialData as props"
  - "FilterState.bufferStatus is typed as 'red' | 'amber' | 'green' | '' (empty string for 'any') — cast to null when calling the action"
  - "LSP upload/email cards are always rendered (accountType === 'lsp') but disabled with opacity-60 and 'Coming soon' badges"
  - "Export button is always rendered but disabled — visible placeholder per product decision"

patterns-established:
  - "ShipmentDashboard: receives initialData from server page; fetches updates client-side via useTransition"
  - "State transitions: tab/search/filter change -> setPage(1) -> fetchData() with all current state"
  - "isPending from useTransition controls skeleton vs content vs empty-state rendering"

requirements-completed:
  - CORE-03

# Metrics
duration: 5min
completed: 2026-02-25
---

# Phase 1 Plan 03: Shipment List Core CRUD — Interactive Components and Dashboard Summary

**ShipmentDashboard client orchestrator wiring search (300ms debounce), collapsible filter panel, and contextual empty states with startTransition-based server action refresh**

## Performance

- **Duration:** 5 min
- **Started:** 2026-02-25T22:55:06Z
- **Completed:** 2026-02-25T23:00:00Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- ShipmentSearchBar implements 300ms debounce via useEffect cleanup pattern, parent-sync via separate useEffect, clear button with X icon
- ShipmentFilterPanel renders as collapsible inline section (not modal/drawer) with active filter indicator badge, clear-all button, and 4 filter fields: ETA from/to date inputs, destination text, buffer status select
- ShipmentEmptyState provides contextual messages — search misses show the search term, tab-empty shows tab-specific message
- ShipmentDashboard owns all state (activeTab, search, page, filters), calls fetchShipmentsAction via useTransition, renders LSP-only placeholder cards, disabled Export button, and delegates rendering to Plan 02 components

## Task Commits

1. **Task 1: Search bar, filter panel, and empty state components** - `10e7c465` (feat)
2. **Task 2: ShipmentDashboard orchestrating client component** - `7a511305` (feat)

## Files Created/Modified

- `apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx` - 300ms debounce, clear button, syncs with parent on external reset
- `apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx` - Collapsible inline panel, exports FilterState interface, active filter badge indicator
- `apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx` - Two variants: search (shows term) and tab (contextual per-tab message)
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` - Top-level orchestrator, all list state, startTransition fetching, LSP and export placeholders

## Decisions Made

- FilterState.bufferStatus typed as `'red' | 'amber' | 'green' | ''` rather than nullable — empty string means "any" in the UI. It's cast to `null` before passing to `fetchShipmentsAction`, which accepts `null | 'red' | 'amber' | 'green'`.
- LSP placeholder cards are conditionally rendered only when `accountType === 'lsp'`. The `If` component from `@kit/ui/if` handles the conditional rendering cleanly.
- ShipmentDashboard uses `useCallback` for `fetchData` to prevent re-creation on every render (stable reference for the tab/search/filter handlers).
- Clarified in code comments: `fetchShipmentsAction` via `enhanceAction` returns `ShipmentListData` directly — no `{ success, data, error }` wrapper.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None. Pre-existing TypeScript errors in unrelated files (vendor-onboarding, pricing components) are out of scope and were not touched.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Plan 04 (server page) can import ShipmentDashboard and pass `initialData` from `getShipmentListData`
- ShipmentDashboard prop interface: `{ accountId, accountSlug, accountType: 'lsp' | 'shipper', initialData: ShipmentListData }`
- All 7 component files in `_components/` are complete and TypeScript-clean

## Self-Check: PASSED

All 4 files verified:
- FOUND: apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
- FOUND: apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
- FOUND: apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx
- FOUND: apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx

Commits verified:
- FOUND: 10e7c465 (Task 1 - search bar, filter panel, empty state)
- FOUND: 7a511305 (Task 2 - ShipmentDashboard)

TypeScript: Zero errors in shipments/_components directory.

---
*Phase: 01-shipment-list-core-crud*
*Completed: 2026-02-25*
