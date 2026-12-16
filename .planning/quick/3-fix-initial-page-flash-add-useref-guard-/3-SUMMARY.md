---
phase: quick-3
plan: 1
subsystem: shipments/search
tags: [bug-fix, react, useRef, debounce, performance]
dependency_graph:
  requires: []
  provides: [flash-free shipment search bar]
  affects: [apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx]
tech_stack:
  added: []
  patterns: [useRef first-render guard, debounce skip on mount]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
decisions:
  - useRef initialized to true and flipped to false inside the effect (not in a separate effect) to keep the guard colocated with the debounce logic
metrics:
  duration: 2 min
  completed_date: "2026-02-26T15:25:58Z"
---

# Quick Task 3: Fix Initial Page Flash — Add useRef Guard Summary

**One-liner:** Added useRef first-render guard to debounce useEffect, preventing onSearchChange from firing on mount and eliminating the initial page flash.

## What Was Done

The debounce useEffect in `ShipmentSearchBar` was firing immediately on mount because `inputValue` is initialized from the `value` prop. This triggered `onSearchChange` with the current search value, which caused a state update in the parent `ShipmentDashboard` — resulting in a visible flash/re-render on page load.

## Changes Made

### `apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx`

1. Added `useRef` to the React import on line 3
2. Added `const isFirstRender = useRef(true)` after the `inputValue` state
3. Modified the debounce `useEffect` to check `isFirstRender.current` and skip (setting it to false) on the first render

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Fix initial page flash by adding useRef guard to debounce useEffect | 0d453536 | shipment-search-bar.tsx |

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- File modified: apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx — FOUND
- Commit 0d453536 — FOUND
- `useRef` in import — FOUND (line 3)
- `isFirstRender = useRef(true)` — FOUND (line 20)
- `if (isFirstRender.current)` guard — FOUND (line 29)
