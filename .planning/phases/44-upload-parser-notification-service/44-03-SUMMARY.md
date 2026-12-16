---
phase: 44-upload-parser-notification-service
plan: 03
subsystem: shipments-upload-parser
tags: [parser, po-optional, shipment-number, dedup, batched-lookup, vitest]
requires:
  - 44-01 (ParsedRow.status union with 'no_po', summary counters)
  - 44-02 (post-loop unmatched reclassification + rawPoReference round-trip)
  - Phase 42 batched purchase_orders lookup precedent
provides:
  - POOPT-PARSE-04 shipment_number dedup for no_po + unmatched rows
  - Post-loop batched (account_id, shipment_number) lookup that stamps shipmentId
  - Update-vs-create signal for Phase 45 confirm step on no_po/unmatched rows
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
tech-stack:
  added: []
  patterns: [batched-lookup, post-loop-stamp, in-memory-mock-db, vitest, graceful-degrade]
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
decisions:
  - Carried per-row trimmed shipment_number on an out-of-band Map<rowNumber,string> rather than as a transient ParsedRow field, so the confirm-action Zod schema and Phase 45 UI are not polluted with parse-only state
  - Top-level status preserved (D-08) — only shipmentId changes; LSP user with known shipment_number but blank PO still shows up in the no_po bucket, which preserves the user's mental model from 44-01
  - Graceful degrade on lookup error — log warn, leave shipmentId null, treat downstream as create. Mirrors Phase 42 poLookupError posture
  - One additional .in() query per upload, only when no_po/unmatched rows with non-blank shipment_number exist (matches Phase 42's batched-lookup discipline)
metrics:
  duration: ~8 minutes
  completed: 2026-05-01
  tasks_completed: 2
  files_modified: 2
requirements_complete:
  - POOPT-PARSE-04
---

# Phase 44 Plan 03: Shipment Number Dedup for no_po + unmatched Rows Summary

Added the second post-loop batched lookup (D-06, D-07) that resolves `(account_id, shipment_number)` for `'no_po'` and `'unmatched'` rows so the Phase 45 confirm step can branch insert-vs-update on `shipmentId`. Per D-08, top-level `status` stays `'no_po'` / `'unmatched'`; only `shipmentId` is stamped. Honors Phase 42's batched-lookup discipline — exactly one additional `.in('shipment_number', ...)` query per upload, gated on candidates existing.

## Tasks Executed

### Task 1 — Carry shipment_number cell + add post-loop batched lookup (commit 35acbaf8)

- Captured the per-row trimmed shipment_number CSV cell into a local `Map<number, string>` keyed by `rowNumber` (out-of-band; not on `ParsedRow`).
- After the existing Phase 42 / 44-02 post-loop block, filtered rows to `'no_po' | 'unmatched'` candidates with a non-blank shipment_number, deduped, and ran ONE batched query: `.from('shipments').select('id, account_id, shipment_number').eq('account_id', accountId).in('shipment_number', numbers)`.
- Built `Map<shipment_number, id>` from the result and stamped `row.shipmentId` on candidates whose number matched. Status is preserved (D-08).
- Graceful degrade: on `shipDedupError`, logged a warn-level entry via `getLogger()` (`shipments.upload.parse.dedup`), left every candidate's `shipmentId` null. Mirrors Phase 42 `poLookupError` posture.
- No SQL change. `grep -c "\.in('shipment_number'"` = 1; `grep -c "\.in('po_number'"` = 1 — both batched queries preserved.

### Task 2 — Vitest coverage (Tests G–J) (commit 12370df5)

Extended the in-memory mock's `shipments` row type with `shipment_number?: string | null` and added a `shipmentNumberInCalls` tracker on the chain's `.in()` builder so tests can assert lookup invocation behavior precisely:

- **Test G** (blank PO + matching shipment_number): seeded `SHP-001`, uploaded a row with blank PO and shipment_number `SHP-001`. Asserts `status='no_po'` (D-08 preserved), `shipmentId=<seed id>`, `rawPoReference=null`, dedup `.in()` called exactly once with `['SHP-001']`.
- **Test H** (unmatched PO + matching shipment_number): seeded `SHP-002` and an unrelated PO `KNOWN-PO`. Uploaded a row with unmatched PO `LOV-MISSING` and shipment_number `SHP-002`. Asserts `status='unmatched'`, `shipmentId=<seed id>`, `rawPoReference='LOV-MISSING'`, `purchaseOrderId=null`, dedup `.in()` called exactly once with `['SHP-002']`.
- **Test I** (no_po + blank shipment_number → no dedup query): uploaded a row with both PO and shipment_number blank. Asserts `shipmentId=null` and `shipmentNumberInCalls.length === 0` — the dedup branch is gated behind candidate-existence (D-07's "only when no_po/unmatched rows exist with non-blank shipment_number").
- **Test J** (no_po + non-matching shipment_number): seeded `SHP-003`, uploaded shipment_number `SHP-999`. Asserts `shipmentId=null`, dedup `.in()` fired once with `['SHP-999']`.

## Verification

- `pnpm --filter web test upload-actions --run` → **124/124 passed** across 6 test files:
  - `upload-actions.upsert.test.ts`: 9/9 baseline preserved
  - `upload-actions.po-optional.test.ts`: 10/10 (3 from 44-01 + 3 from 44-02 + 4 new from 44-03)
  - po-upload-actions suites: 105/105 unaffected
- `grep -c "\.in('shipment_number'" upload-actions.ts` → **1** (single batched dedup query).
- `grep -c "\.in('po_number'" upload-actions.ts` → **1** (Phase 42 batched PO lookup preserved).
- D-08 honored: every test that exercises a stamped shipmentId asserts top-level status remains `'no_po'` or `'unmatched'`.

### Typecheck note (out-of-scope)

Per the SCOPE BOUNDARY rule, the pre-existing typecheck errors flagged in 44-01/44-02 SUMMARY (in `mbl-queries.ts`, `shipment-mutations.ts`, `shipment-queries.ts`, etc.) stem from Phase 43's nullable `po_number` schema change and are not Plan 03's to fix. None of them touch `upload-actions.ts` or the test file modified here. The two files this plan modifies typecheck cleanly.

## Deviations from Plan

None — plan executed exactly as written. Implementation choice between the two options in `<action>` step 1 ("transient field on row" vs. "parallel Map") landed on the parallel `Map<rowNumber, string>` per the plan's recommended path (avoids polluting `ParsedRow` and the confirm Zod schema).

## Auth Gates

None.

## Known Stubs

None.

## Threat Flags

None — this plan adds one read-only batched SELECT scoped by `account_id`, sourced from authenticated user input that already passes through Zod validation upstream. No new endpoints, no schema changes, no auth-path changes. The new query reuses the existing RLS-protected supabase server client.

## Success Criteria

- [x] **POOPT-PARSE-04 satisfied:** no_po + unmatched rows correctly carry `shipmentId` for the update path when shipment_number matches; otherwise null.
- [x] **D-08 honored:** top-level `status` remains `'no_po'` / `'unmatched'` even when `shipmentId` is populated (Tests G + H assert this directly).
- [x] **Single batched lookup discipline:** exactly one additional `.in('shipment_number', ...)` query per upload, only when candidates exist (Test I asserts the gate).

## Self-Check: PASSED

- FOUND: apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts (modified)
- FOUND: commit 35acbaf8 (Task 1)
- FOUND: commit 12370df5 (Task 2)
- VERIFIED: 124/124 tests green
- VERIFIED: single batched shipment_number dedup query (grep count = 1)
- VERIFIED: single batched purchase_orders query preserved (grep count = 1)
