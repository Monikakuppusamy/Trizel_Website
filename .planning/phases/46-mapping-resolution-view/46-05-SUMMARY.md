---
phase: 46-mapping-resolution-view
plan: 05
subsystem: shipments/po-autocomplete
tags: [ui, prop-extension, tdd]
requires: [46-02]
provides:
  - "PoAutocompleteCombobox.mappingMode (opt-in flag suppressing free-text fallback)"
affects:
  - apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx
tech-stack:
  added: []
  patterns:
    - "Test resolution stub shim (button.tsx pattern) for @kit/ui/{command,popover}"
key-files:
  created:
    - apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx
    - packages/ui/src/command.tsx
    - packages/ui/src/popover.tsx
  modified:
    - apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx
decisions:
  - "Add mappingMode prop with default false to keep existing create-shipment-dialog caller byte-identical"
  - "Mock @kit/ui/command, @kit/ui/popover, @kit/ui/use-debounce in test to avoid Radix portal + cmdk filtering complexity in jsdom"
metrics:
  duration_minutes: ~10
  completed: 2026-05-03
---

# Phase 46 Plan 05: PoAutocompleteCombobox mappingMode Summary

Added an optional `mappingMode?: boolean` prop to `PoAutocompleteCombobox` that hides the "Use 'X' as free text" fallback in the empty state, enabling the mapping/resolution view (plan 46-04) to enforce real PO selection without forking the component.

## Tasks

| Task | Status | Commit |
|------|--------|--------|
| 1: Add mappingMode prop (TDD GREEN) | done | 488ff7ff |
| 2: Vitest covering both branches (TDD RED) | done | 7a3f7dd1 |

TDD cycle: test commit (`7a3f7dd1`) → feat commit (`488ff7ff`).

## Behavior

- `mappingMode={true}` + zero results → only "No active POs found" line renders.
- `mappingMode` omitted/false + zero results → existing free-text button renders (byte-identical default behavior).
- All other behavior (debounce, search wiring, onSelect contract) unchanged.

## Verification

- `pnpm exec vitest run po-autocomplete-combobox` → 2 passed, 0 failed.
- Scope-narrow typecheck: no errors in `po-autocomplete-combobox.tsx` or `create-shipment-dialog.tsx`.
- Existing caller (`create-shipment-dialog.tsx`) compiles unchanged (does not pass `mappingMode`, defaults to `false`).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] Missing `@kit/ui/command` and `@kit/ui/popover` test resolution stubs**
- **Found during:** Task 2 (RED) — `vitest run` failed import-analysis with `Failed to resolve import "@kit/ui/command"` even before vi.mock could intercept.
- **Cause:** `apps/web/vitest.config.ts` aliases `@kit/ui` → `packages/ui/src` (catch-all). Components living at `packages/ui/src/shadcn/*.tsx` need a top-level shim that re-exports them — the existing pattern is `packages/ui/src/button.tsx` (4-line re-export, comment block explaining the test-resolution role).
- **Fix:** Added `packages/ui/src/command.tsx` and `packages/ui/src/popover.tsx` mirroring the existing `button.tsx` stub pattern.
- **Files modified:** `packages/ui/src/command.tsx` (new), `packages/ui/src/popover.tsx` (new).
- **Commit:** `7a3f7dd1` (bundled with RED test commit).

## Threat Flags

None. Stayed within the threat register; T-46-12 mitigation implemented (free-text affordance gated by `!mappingMode`).

## Self-Check: PASSED

Files verified to exist:
- FOUND: apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx (modified, contains `mappingMode`)
- FOUND: apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx (new, 90 lines, 2 cases)
- FOUND: packages/ui/src/command.tsx (new)
- FOUND: packages/ui/src/popover.tsx (new)

Commits verified in `git log`:
- FOUND: 7a3f7dd1 (test RED)
- FOUND: 488ff7ff (feat GREEN)
