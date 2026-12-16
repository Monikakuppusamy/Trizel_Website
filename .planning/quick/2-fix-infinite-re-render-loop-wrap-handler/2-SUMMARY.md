---
phase: quick
plan: 2
subsystem: shipments
tags: [bug-fix, react, useCallback, performance]
dependency_graph:
  requires: []
  provides: [stable-handler-identities-shipment-dashboard]
  affects: [shipment-dashboard, shipment-search-bar]
tech_stack:
  added: []
  patterns: [useCallback for stable handler references]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
decisions:
  - handleRowClick not wrapped — uses router.push only, not passed to search bar, not part of the loop
metrics:
  duration: "29 seconds"
  completed_date: "2026-02-26"
  tasks_completed: 1
  files_modified: 1
---

# Quick Task 2: Fix Infinite Re-Render Loop — Wrap Handlers in useCallback

**One-liner:** Wrapped four plain arrow function handlers in `useCallback` to stabilize their references and break the render loop driven by `shipment-search-bar.tsx`'s debounce `useEffect`.

## Problem

Four handler functions in `shipment-dashboard.tsx` were plain arrow functions:
- `handleTabChange`
- `handleSearchChange`
- `handleFiltersChange`
- `handlePageChange`

Arrow functions defined inline get a new identity on every render. `ShipmentSearchBar` has a `useEffect` that lists `onSearchChange` as a dependency — each render produced a new `onSearchChange` reference, which re-fired the `useEffect`, which called `fetchData`, which called `setData`, which re-rendered the dashboard, which produced new handler references, creating an infinite loop.

## Fix Applied

Wrapped all four handlers in `useCallback` with correct dependency arrays:

```typescript
const handleTabChange = useCallback((tab: ShipmentPhaseTab) => {
  setActiveTab(tab);
  setPage(1);
  fetchData({ tab, search, page: 1, filterState: filters });
}, [search, filters, fetchData]);

const handleSearchChange = useCallback((value: string) => {
  setSearch(value);
  setPage(1);
  fetchData({ tab: activeTab, search: value, page: 1, filterState: filters });
}, [activeTab, filters, fetchData]);

const handleFiltersChange = useCallback((newFilters: FilterState) => {
  setFilters(newFilters);
  setPage(1);
  fetchData({ tab: activeTab, search, page: 1, filterState: newFilters });
}, [activeTab, search, fetchData]);

const handlePageChange = useCallback((newPage: number) => {
  setPage(newPage);
  fetchData({ tab: activeTab, search, page: newPage, filterState: filters });
}, [activeTab, search, filters, fetchData]);
```

`useCallback` was already imported (line 3) — no import changes needed. `handleRowClick` was intentionally left unwrapped as it only calls `router.push` and is not passed to `ShipmentSearchBar`.

## Tasks Completed

| Task | Description | Commit |
|------|-------------|--------|
| 1 | Wrap four handlers in useCallback | f8f5f93d |

## Verification

- TypeCheck: No new errors introduced (pre-existing errors in proxy.ts, vitest.config.ts, rate-validation.service.ts are unrelated)
- All four handlers wrapped with correct dependency arrays
- handleRowClick intentionally excluded per plan specification

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- File modified: `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` — FOUND
- Commit `f8f5f93d` — FOUND
- `useCallback` present for all four handlers — VERIFIED
