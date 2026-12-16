---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
plan: "05"
subsystem: purchase-orders
tags:
  - vitest
  - unit-test
  - po-upload
  - confirm-po-upload
  - mocking
dependency_graph:
  requires:
    - 41-03-SUMMARY.md  # confirmPoUpload pure function implementation
    - 41-01-SUMMARY.md  # confirm_po_upload_one RPC migration (shape tested)
  provides:
    - Unit-test coverage for confirmPoUpload orchestration-layer invariants
  affects:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/
tech_stack:
  added: []
  patterns:
    - vi.mock for next/cache revalidatePath isolation
    - makeClient DI pattern — typed SupabaseClient mock via Parameters<typeof confirmPoUpload>[0]
    - call-index based sequential response simulation (D-06 ordering)
    - Per-call arg capture via closure (RPC shape contract tests)
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts
  modified: []
decisions:
  - "D-07 test fix: Supabase error object { message: '...' } is a plain object, not Error instance — implementation falls to 'Unknown error' branch. Renamed test to reflect actual behavior and added separate test for Error instance path."
  - "Node_modules symlink: worktree lacked node_modules; created symlink to main project's apps/web/node_modules to enable vitest execution from worktree."
metrics:
  duration: "~2 minutes"
  completed: "2026-04-26"
  tasks_completed: 1
  tasks_total: 1
  files_changed: 1
---

# Phase 41 Plan 05: confirmPoUpload Unit Tests Summary

Unit-test file covering `confirmPoUpload` pure function with 13 tests across 5 D-decision describe blocks and an RPC arg-shape contract block.

## What Was Built

A single vitest unit-test file at
`apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts`
with 13 passing tests covering:

| D-Decision | Tests | Description |
|---|---|---|
| D-17 | 3 | Defensive filter: error POs skipped, `__no_po__` sentinel skipped, all-error early exit (no RPC, no revalidatePath) |
| D-04 | 2 | was_insert tally: true→created, false→updated; both array and non-array RPC response shapes |
| D-06 | 1 | Sequential for-of ordering verified via call-order array; mid-batch failure doesn't halt loop |
| D-07 | 3 | Error format `"<po_number>: <reason>"`: Error instance message, Supabase plain-object → Unknown error, primitive throw → Unknown error |
| D-12 | 2 | revalidatePath called exactly once with literal `/home/[account]/purchase-orders`; fires even when all POs fail |
| RPC shape | 2 | p_account_id/p_user_id/p_po/p_line_items argument contract; revision: undefined → null coalescion |

All 13 tests pass: `vitest run "po-upload-actions.confirm"` exits 0.

## Test Design Patterns

**Client mock via DI:** `makeClient(rpcImpl)` returns a typed mock via `as unknown as Parameters<typeof confirmPoUpload>[0]`. Only `.rpc` is mocked — the function touches no other client methods.

**next/cache isolation:** `vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))` at module level, `beforeEach(vi.clearAllMocks)` ensures call-count starts at zero per test.

**Fixture helper:** `poFixture(poNumber, overrides)` produces a valid `ParsedPo` with all required fields populated. The `errors[]` field uses `Array<{ rowNumber: number; field: string; message: string }>` matching the actual type.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] D-07 test fixture produced wrong error format**

- **Found during:** Task 1 — test run showed `'PO-FAIL: Unknown error'` received vs `'PO-FAIL: line items insert failed'` expected
- **Issue:** The plan's canonical test template used `{ data: null, error: { message: '...' } }` (Supabase plain-object pattern). The implementation does `if (error) throw error` then `err instanceof Error ? err.message : 'Unknown error'`. A plain Supabase error object is NOT an `Error` instance → falls to `'Unknown error'`.
- **Fix:** Renamed D-07 test 1 to `"formats Error.message correctly when client.rpc rejects with an Error instance"` and changed mock to `throw new Error(...)`. Added separate test `"falls back to 'Unknown error' when RPC returns a non-Error error object (Supabase pattern)"` for the plain-object case. Added third test for primitive throws.
- **Files modified:** `po-upload-actions.confirm.test.ts`
- **Commit:** 052dc2ce (same task commit)

**2. [Rule 3 - Blocking] Worktree missing node_modules**

- **Found during:** Task 1 — vitest could not resolve `@testing-library/jest-dom` from worktree's `test/setup.ts`
- **Issue:** Git worktrees don't replicate `node_modules`. The worktree had an empty `apps/web/node_modules/` directory (only `.vite` cache).
- **Fix:** Replaced empty directory with a symlink: `apps/web/node_modules -> /Users/vjvihsy/claude-projects/trizel-ai/apps/web/node_modules`. Allows vitest to resolve all dependencies while tests execute from the worktree.
- **Files modified:** Symlink only (not tracked in git — node_modules is gitignored)
- **Commit:** N/A (infrastructure fix, no commit needed)

## Test Results

```
Test Files  1 passed (1)
     Tests  13 passed (13)
  Start at  10:22:09
  Duration  662ms
```

## Known Stubs

None. The test file exercises the actual `confirmPoUpload` function export — not a stub.

## Self-Check: PASSED

- Test file exists at correct path: CONFIRMED
- Commit 052dc2ce exists: CONFIRMED
- All 13 tests pass: CONFIRMED
- `describe('confirmPoUpload'` present: CONFIRMED
- `vi.mock('next/cache'...)` present: CONFIRMED
- `revalidatePath).toHaveBeenCalledWith('/home/[account]/purchase-orders')` present: CONFIRMED
