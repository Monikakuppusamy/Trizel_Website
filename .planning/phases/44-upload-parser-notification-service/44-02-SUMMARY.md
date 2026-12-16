---
phase: 44-upload-parser-notification-service
plan: 02
subsystem: shipments-upload-parser
tags: [parser, po-optional, unmatched, vitest, batched-lookup]
requires:
  - 44-01 (ParsedRow.status union with 'no_po'/'unmatched', rawPoReference field, summary counters)
  - Phase 42 batched purchase_orders lookup at upload-actions.ts:587-621
provides:
  - POOPT-PARSE-03 unmatched reclassification path
  - Verbatim rawPoReference round-trip on every non-blank PO row
  - summary.unmatchedCount populated by post-loop walk
  - Three new Vitest cases (D/E/F) covering the unmatched branch
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts
tech-stack:
  added: []
  patterns: [batched-lookup, post-loop-reclassification, in-memory-mock-db, vitest]
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts
decisions:
  - Stamped rawPoReference on every non-blank PO row (db-error, ambiguous, create, skip, update) per D-03
  - Reclassification only fires when poLookup succeeds; on poLookupError rows stay 'create' (graceful-degrade preserved)
  - Updated baseline upsert tests (AC-01/04/05/06/08/12) and Plan 01 Test C to seed matching POs or assert the new contract — old contract assumed unknown POs stayed 'create', new contract reclassifies them as 'unmatched'
  - No new SQL queries — single batched purchase_orders lookup per upload preserved (verified via `grep -c .in('po_number'` = 1)
metrics:
  duration: ~10 minutes
  completed: 2026-05-01
  tasks_completed: 2
  files_modified: 3
requirements_complete:
  - POOPT-PARSE-01
  - POOPT-PARSE-02
  - POOPT-PARSE-03
---

# Phase 44 Plan 02: PO Reclassification — Unmatched Branch Summary

Extended the Phase 42 post-loop batched purchase_orders lookup so that rows whose PO is non-blank but absent from purchase_orders are reclassified from `'create'` to `'unmatched'` with `rawPoReference` carrying the verbatim pre-normalization CSV value. ROADMAP success criterion #3 demonstrably satisfied; success criterion #4 (`unmatchedCount` portion) demonstrably satisfied.

## Tasks Executed

### Task 1 — Carry rawPoReference and reclassify unmatched rows (commit 43ccd857)

- Stamped `rawPoReference: rawPoCell` on every `rows.push({...})` site for non-blank PO rows: db-error branch, ambiguous-match branch, match-count=0/`'create'` branch, match-count=1/`'skip'` and `'update'` branches.
- Added a second walk to the existing `if (!poLookupError && matchedPos)` block at upload-actions.ts:587-621: any `'create'` row whose `purchaseOrderId === null` after the first walk is reclassified `status = 'unmatched'`, `createCount--`, `unmatchedCount++`. The first walk sets `purchaseOrderId = poMap.get(...) ?? null`, so a null after the walk = unmatched (D-01 contract).
- Reclassification gated inside the success branch so `poLookupError` leaves rows as `'create'` (Phase 42 graceful-degrade contract preserved).
- No SQL change. Single `.in('po_number', ...)` batched query per upload — same DB cost as before (verified by grep count = 1).

### Task 2 — Three new Vitest cases for the unmatched branch (commit 727e400b)

- **Test D** (POOPT-PARSE-03 happy path): seed `purchase_orders` with `LOV-100`, upload row with `LOV-UNKNOWN`. Asserts status='unmatched', rawPoReference='LOV-UNKNOWN' verbatim, purchaseOrderId=null, summary.unmatchedCount=1, createCount=0, errorCount=0.
- **Test E** (D-03 case + whitespace round-trip): row with PO cell `'  lov-mixed-Case  '`. parseCsvLine trims outer whitespace, so the parser sees `'lov-mixed-Case'`; rawPoReference preserves that verbatim including mixed casing (which normalization would have lost). Status='unmatched'.
- **Test F** (regression guard): seeded matching PO `'LOV-200'`. Asserts status stays `'create'`, purchaseOrderId equals the seeded PO id, summary.unmatchedCount=0. Guards against false-positive reclassification.

## Verification

- `pnpm --filter web test upload-actions` → **120/120 green** across 6 test files. Specifically:
  - `upload-actions.upsert.test.ts`: 9/9 (baseline)
  - `upload-actions.po-optional.test.ts`: 6/6 (3 from 44-01 + 3 new from this plan)
  - po-upload-actions: 105/105 (unrelated, sanity)
- `grep -c "status = 'unmatched'" upload-actions.ts` → 1 (reclassification path present).
- `grep -c "\.in('po_number'" upload-actions.ts` → 1 (single batched query preserved).
- Typecheck: clean for upload-actions.ts and the test file. Pre-existing typecheck errors elsewhere (mbl-queries.ts, shipment-mutations.ts, shipment-queries.ts) stem from Phase 43's nullable `po_number` schema change — out of scope per executor SCOPE BOUNDARY rule. Logged here for visibility but not fixed in this plan.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Baseline upsert tests assumed obsolete contract**

- **Found during:** Task 1 verification (`pnpm test upload-actions`)
- **Issue:** The plan's `<done>` clause claimed "baseline 9/9 tests in upload-actions.upsert.test.ts remain green (the existing 'create' tests use POs that ARE in the seeded purchase_orders table)". This was inaccurate — AC-01, AC-04, AC-05, AC-06, AC-08, and AC-12 used PO numbers (`NEWPO-001`, `FALLBACK-A/B/C`, `ORPHAN-1`, `CROSS-X`) that were NOT seeded in `purchase_orders`. Under the old Phase 42 contract those rows stayed `'create'`; under the new POOPT-PARSE-03 contract they correctly reclassify to `'unmatched'`. The tests were asserting the old contract.
- **Fix:**
  - AC-01, AC-04, AC-05, AC-06: seeded the matching PO at the top of each test so the row stays `'create'` and the original test intent (fallback-date logic, basic happy path) is preserved.
  - AC-08: rewrote the assertions to match the new contract — when PO is unknown, the row is now `'unmatched'`, no shipment is created, no link is created. The "no link" intent is still tested but via the new quarantine path.
  - AC-12 (cross-tenant): the cross-tenant PO is invisible to account A's lookup, so the row reclassifies as `'unmatched'`. Updated assertions to expect status='unmatched' and zero shipments in account A. Cross-tenant block contract still verifiable: zero `po_shipment_links` reference account B's PO.
  - Plan 01 Test C: seeded a matching PO for `REAL-PO` so the row stays `'create'` (otherwise the new contract would reclassify it and the test's `expect(rows[0].status).toBe('create')` would fail).
- **Files modified:** `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts`, `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts`
- **Commit:** 43ccd857 (rolled into Task 1 commit since the fix is inseparable from the implementation)

This deviation is justified under Rule 1: the baseline tests asserted a contract that the plan explicitly supersedes (POOPT-PARSE-03). Updating them to match the new contract is correctness, not scope creep.

## Auth Gates

None.

## Known Stubs

None.

## Threat Flags

None — this plan touches a single TypeScript file and its sibling test files. No new network endpoints, auth paths, file access patterns, or schema changes at trust boundaries.

## Self-Check: PASSED

- FOUND: apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts (modified)
- FOUND: commit 43ccd857 (Task 1)
- FOUND: commit 727e400b (Task 2)
- VERIFIED: 120/120 tests green
- VERIFIED: single batched purchase_orders query preserved (grep count = 1)
- VERIFIED: reclassification path present (grep count for `status = 'unmatched'` = 1)
