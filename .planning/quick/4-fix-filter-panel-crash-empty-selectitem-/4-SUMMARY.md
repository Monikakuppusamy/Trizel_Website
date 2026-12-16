---
phase: quick-4
plan: 1
subsystem: shipment-filter-panel
tags: [bugfix, radix-ui, select, dropdown]
dependency_graph:
  requires: []
  provides: [working-buffer-status-dropdown]
  affects: [shipment-filter-panel]
tech_stack:
  added: []
  patterns: [radix-ui-sentinel-value-pattern]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
decisions:
  - "Use '__all__' sentinel value for Radix UI SelectItem instead of empty string; convert at boundary in onValueChange handler and value prop"
metrics:
  duration: 2 min
  completed: "2026-02-26"
---

# Quick Task 4: Fix Filter Panel Crash — Empty SelectItem Value Summary

**One-liner:** Fixed Radix UI Select crash by replacing empty string SelectItem value with `__all__` sentinel, converting at component boundary so FilterState continues using empty string for "any" semantics.

## Tasks Completed

| Task | Description | Commit | Files |
|------|-------------|--------|-------|
| 1 | Fix empty SelectItem value in Buffer Status dropdown | e733ce18 | shipment-filter-panel.tsx |

## What Was Done

Radix UI's `Select.Item` component requires a non-empty string value. The Buffer Status dropdown had `<SelectItem value="">Any</SelectItem>` which caused a runtime crash on mount.

Three targeted edits were applied to `shipment-filter-panel.tsx`:

1. **Select value prop** (line 100): `value={filters.bufferStatus || '__all__'}` — maps empty string to `__all__` for Radix UI compatibility
2. **onValueChange handler** (line 101): Converts `__all__` back to empty string when updating FilterState: `v === '__all__' ? '' : (v as FilterState['bufferStatus'])`
3. **SelectItem value** (line 107): Changed from `value=""` to `value="__all__"`

The external `FilterState` interface is unchanged — `bufferStatus` still uses `''` for "any/no filter". The `__all__` sentinel is internal to the component only.

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

- [x] File modified: `apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx`
- [x] Commit exists: `e733ce18`
- [x] All three edits applied correctly (verified by file read)
- [x] Web app TypeScript errors are all pre-existing in unrelated files (vendor-onboarding, pricing, admin)

## Self-Check: PASSED
