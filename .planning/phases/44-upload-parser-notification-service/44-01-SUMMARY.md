---
phase: 44-upload-parser-notification-service
plan: 01
subsystem: shipments-upload-parser
tags: [parser, po-optional, no-po, vitest]
requires:
  - Phase 42 batched purchase_orders lookup
  - Phase 43 shipments.po_number nullable schema
provides:
  - ParsedRow.status union with 'no_po' and 'unmatched'
  - ParsedRow.rawPoReference field
  - ParseResult.summary.noPoCount and summary.unmatchedCount
  - Vitest coverage for the no_po branch
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
tech-stack:
  added: []
  patterns: [batched-lookup, in-memory-mock-db, vitest]
key-files:
  created:
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
decisions:
  - Extended (did not rename) summary counters per D-04
  - Captured pre-trim raw cell value for round-tripping in 44-02
  - Independent in-memory db per test file (D-15)
metrics:
  duration: ~12 minutes
  completed: 2026-05-01
requirements: [POOPT-PARSE-01, POOPT-PARSE-02]
---

# Phase 44 Plan 01: Upload Parser Type Surface + no_po Branch Summary

Extended `ParsedRow`/`ParseResult.summary` for Phase 44 PO-optional uploads and replaced the legacy blank-PO `'error'` early-return with a `'no_po'` inline classification — no shipments lookup, no purchase_orders lookup for blank-PO rows. Adds the new union members and summary counters so 44-02 (unmatched), 44-03 (shipment_number dedup), and 44-05 (notifier wiring) can build on them in parallel.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Extend ParsedRow + ParseResult.summary types and add no_po inline branch | f8680c1d | apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts |
| 2 | Author Vitest coverage for the no_po branch | fe5dc875 | apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts |

## What Changed

### upload-actions.ts

- `ParsedRow.status` widened from `'update' \| 'create' \| 'skip' \| 'error'` to `'update' \| 'create' \| 'skip' \| 'error' \| 'no_po' \| 'unmatched'` (D-02).
- `ParsedRow.rawPoReference?: string \| null` added (D-03). `null` for `no_po`, populated with verbatim CSV cell text for `unmatched` (44-02).
- `ParseResult.summary` extended (NOT renamed, per D-04) with `unmatchedCount: number` (initialized to 0 here; populated in 44-02) and `noPoCount: number` (populated in this plan).
- Pre-trim `rawPoCell` capture so 44-02's unmatched branch can round-trip original casing/whitespace.
- Replaced the blank-PO `errorReason: 'PO Number is required'` early-return with the no_po inline branch:
  - `status: 'no_po'`, `poNumber: ''`, `rawPoReference: null`, `shipmentId: null`.
  - No `errorReason`, empty `changes` and `warnings`, `purchaseOrderId: null`.
  - `noPoCount++`, `continue` — does NOT enter the per-row shipments lookup or the post-loop purchase_orders lookup.

### upload-actions.po-optional.test.ts (new)

Three Vitest cases (≥2 minimum per D-15):
- **Test A:** blank PO field → `status='no_po'`, `rawPoReference=null`, `poNumber=''`, `summary.noPoCount=1`, `summary.errorCount=0`.
- **Test B:** whitespace-only PO field (`'   '`) → same outcome (trim path).
- **Test C:** mixed CSV with one real-PO row and one blank-PO row asserts the shipments-table SELECT count is exactly 1 (only the real-PO row triggered a lookup).

Mocks mirror `upload-actions.upsert.test.ts` (Phase 42) — same surface for `server-only`, `next/cache`, `next/navigation`, `@kit/next/actions`, `@kit/shared/logger`, `../shipment-mutations`, `../risk-engine`, `@kit/supabase/server-client` — but use an INDEPENDENT in-memory db per D-15.

## Verification

- `pnpm --filter web test upload-actions --run` → **117/117 passed**, including:
  - `upload-actions.upsert.test.ts` baseline 9/9 still green.
  - `upload-actions.po-optional.test.ts` new 3/3 green.
  - `po-upload-actions.*` suites unaffected.
- `grep -c "status: 'no_po'" upload-actions.ts` → **1** (≥1 expected).
- `grep -c "PO Number is required" upload-actions.ts` → **0** (legacy error string fully removed).
- `git diff` on `upload-actions.ts` is purely additive aside from the deletion of the obsolete blank-PO error branch.

### Typecheck note (out-of-scope)

`pnpm --filter web typecheck` reports pre-existing TypeScript errors stemming from Phase 43's `po_number` becoming nullable — they live in `container-queries.ts`, `hierarchy-queries.ts`, `hierarchy-search.ts`, `mbl-queries.ts`, `shipment-mutations.ts`, `shipment-queries.ts`, and an unrelated `rate-card-actions.ts`. None of them touch `upload-actions.ts`. Per scope boundary, these are not Plan 01's to fix; logged as deferred items for a Phase 43 follow-up plan or a dedicated nullable-fanout cleanup.

## Deviations from Plan

None — plan executed exactly as written. The plan's `<verify>` step calls `pnpm --filter web typecheck`; the failures observed there are unrelated pre-existing errors from Phase 43 schema changes and do not involve any file modified by this plan.

## Success Criteria

- [x] **POOPT-PARSE-01 satisfied:** blank-PO rows are classified as `'no_po'`, never `'error'`, never silently dropped.
- [x] **POOPT-PARSE-02 (noPoCount portion) satisfied:** `summary.noPoCount` populates correctly. (`unmatchedCount` is initialized in this plan; populated in 44-02 as scoped.)
- [x] ROADMAP success criteria #2 (blank PO → `status='no_po'`, `rawPoReference=null`) demonstrated by Tests A and B.
- [x] ROADMAP success criteria #4 (`noPoCount` portion) demonstrated by `summary.noPoCount=1` assertion in Tests A and B.
- [x] 9/9 Phase 42 baseline tests remain green.

## Self-Check: PASSED

- FOUND: apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts (created)
- FOUND: f8680c1d (Task 1 commit)
- FOUND: fe5dc875 (Task 2 commit)
