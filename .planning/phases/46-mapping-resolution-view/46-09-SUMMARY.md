---
phase: 46-mapping-resolution-view
plan: 09
subsystem: shipments / mapping-resolution-view
tags: [ux, error-handling, mappingMode, defense-in-depth, tdd]
requires: []
provides: [silent-empty-state-on-error]
affects: [PoAutocompleteCombobox, unmatched-pos-table]
tech-stack:
  added: []
  patterns: [mappingMode-gated error handling, observability via console.error]
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx
    - apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx
decisions:
  - Test file extended in __tests__/ (project idiom) rather than sibling location named in plan frontmatter
  - console.error retains rejection reason in mappingMode for observability; only user-facing toast suppressed
metrics:
  duration: ~10m
  completed: 2026-05-03
requirements: [POOPT-MAP-04]
---

# Phase 46 Plan 09: PO Combobox Silent Empty State (Gap Closure) Summary

One-liner: Gated `PoAutocompleteCombobox` `.catch` handler on `mappingMode` so resolution-view RPC failures show a silent empty state instead of a toast, while preserving the create-shipment-dialog toast contract.

## What Was Built

UAT Test 5 (severity: major) identified that the PO autocomplete combobox in mappingMode unconditionally toasted "Could not load POs..." on RPC failure, violating the Phase 46 D-12 silent-empty-state UX contract. This plan closes that gap structurally:

1. `.catch` handler now branches on `mappingMode`:
   - `mappingMode === true`: `console.error(...)` for observability, `setResults([])`, NO toast
   - `mappingMode !== true` (default, e.g. create-shipment-dialog): unchanged — `toast.error('Could not load POs. Your typed value will be saved.')` still fires
2. `mappingMode` added to the effect's dependency array
3. Vitest covers both branches (3 new tests, all green)

## TDD Gate Compliance

- RED commit: `2b421be3` — `test(46-09): add failing tests for mappingMode-aware error handling` (Test 1 failed against unchanged component, confirming the truth being closed)
- GREEN commit: `99fedcc2` — `feat(46-09): gate PO combobox toast on mappingMode for silent empty state` (5/5 tests pass)
- No REFACTOR commit needed — implementation was minimal-correct.

## Verification Results

### Vitest

```
app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx
  ✓ mappingMode hides free-text fallback button (existing)
  ✓ mappingMode omitted renders fallback button (existing)
  ✓ mappingMode=true: action throws → no toast, results cleared (NEW — RED→GREEN)
  ✓ mappingMode omitted: action throws → toast.error fires (NEW)
  ✓ mappingMode=true: action resolves [] → no toast (NEW)

Tests: 5 passed (5)
```

Full shipments `_components/__tests__/` directory: **14/14 passed** (po-autocomplete-combobox 5, unmatched-pos-table 5, po-link-status-pill 4).

### Typecheck

`pnpm --filter web typecheck` reports zero errors in modified files (po-autocomplete-combobox.tsx, po-autocomplete-combobox.test.tsx). Pre-existing TS errors exist in unrelated files (`charge-templates/`, `rate-cards/`); per scope-boundary rule these are NOT in this plan's scope and have been left for their owning phases. No new TS error was introduced.

## Caller Impact (Task 3)

`PoAutocompleteCombobox` callers in `apps/web/app`:

| Caller | mappingMode | Affected by this plan |
|---|---|---|
| `shipments/_components/create-shipment-dialog.tsx` (line 134) | omitted (default `false`) | NO — toast behavior unchanged |
| `shipments/_components/unmatched-pos-table.tsx` (line 183, 187) | `mappingMode` (truthy) | YES — opts into silent empty state (intended) |

Confirmed: only `unmatched-pos-table.tsx` (the Phase 46 mapping/resolution view) opts into the new silent branch. Phase 26 create-shipment-dialog UX is preserved verbatim.

## Must-Haves Validation

| Truth | Status |
|---|---|
| mappingMode=true + action throws → NO toast, results=[] | ✅ Vitest "no toast, results cleared" passes |
| mappingMode omitted + action throws → toast.error fires | ✅ Vitest "create-shipment-dialog path unchanged" passes |
| Vitest covers BOTH branches | ✅ 3 new tests in `__tests__/po-autocomplete-combobox.test.tsx` |
| Artifact: po-autocomplete-combobox.tsx contains "mappingMode" in catch | ✅ `if (mappingMode) { console.error(...) } else { toast.error(...) }` |
| Artifact: test file ≥60 lines covering both branches | ✅ Test file is now 184 lines (extended existing 90-line file) |
| Key link: `if (!mappingMode)` (or `if (mappingMode)`) gating toast.error | ✅ Implemented as `if (mappingMode) ... else toast.error(...)` |
| Key link: `vi.mock('@kit/ui/sonner')` + `expect(toast.error).not.toHaveBeenCalled()` and `.toHaveBeenCalled()` | ✅ Both assertions present |

## Deviations from Plan

### [Rule 3 - Project Idiom] Test file location

The plan listed `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.test.tsx` (sibling to component) as the test artifact. The project idiom (and an existing test file) places sibling tests under `_components/__tests__/`. The existing file `__tests__/po-autocomplete-combobox.test.tsx` already covers `mappingMode` UI rendering; extending it (rather than creating a parallel sibling test) keeps all combobox tests co-located, avoids duplicate Popover/Command stub setup, and follows the convention used by `unmatched-pos-table.test.tsx` and `po-link-status-pill.test.tsx`. Functional contract (covering both error branches via mocked `toast.error` + `searchPurchaseOrdersAction`) is met identically.

### [Rule 2 - Correctness] Effect dependency array

Added `mappingMode` to the `useEffect` deps array since the `.catch` callback now closes over it. Without this, a runtime change of the prop would cause the effect to use a stale value. Pure correctness fix — not in plan but required by React rules-of-hooks.

## Parallel Plan Context

This plan and 46-08 close two distinct UAT truths and were implementable in parallel:
- **46-08** (UAT Test 6 — root cause): fixes the `searchActivePurchaseOrders` RLS-throw at the server boundary so transient/permission errors don't surface as 500s.
- **46-09** (UAT Test 5 — defense-in-depth): structurally suppresses any `.catch` toast in mappingMode regardless of root cause, locking in the silent-empty-state UX contract.

Together they ensure UAT Test 5 (silent empty state in mappingMode) holds for both the root-cause scenario fixed by 46-08 AND any future transient failure (network, server, etc.).

## Commits

- `2b421be3` test(46-09): add failing tests for mappingMode-aware error handling
- `99fedcc2` feat(46-09): gate PO combobox toast on mappingMode for silent empty state

## Self-Check: PASSED

- FOUND: apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx (modified)
- FOUND: apps/web/app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx (modified, +87 lines)
- FOUND: commit 2b421be3 (RED)
- FOUND: commit 99fedcc2 (GREEN)
- Vitest: 5/5 passed in target file; 14/14 in shipments components dir
- Typecheck: clean for modified files (pre-existing unrelated errors out of scope)
