---
phase: 45-confirm-loop-ui-pills
plan: 02
subsystem: shipments-upload
tags: [confirm-loop, persistence, po-optional, no-po, unmatched, vitest]
requires:
  - phase: 43
    plan: 02
    artifact: shipments.po_link_status enum + nullable po_number
  - phase: 44
    plan: 03
    artifact: parser status union extension (no_po | unmatched)
  - phase: 44
    plan: 05
    artifact: confirmTemplateImport notifier wire-up
provides:
  - upload-actions.confirmTemplateImport.no_po_unmatched_branch
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
tech-stack-added: []
patterns:
  - direct-supabase-insert-update-with-eq-account-scope (D-06 RLS defense)
  - test-mock-harness-payload-capture (insert/update tracking)
key-files-created: []
key-files-modified:
  - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
  - apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts
decisions:
  - D-04 honored — new branch placed BEFORE 'create'/'update' branches
  - D-05 honored — direct insert (not createShipment helper); no risk recalc
  - D-06 honored — update path scoped by .eq('id', shipmentId).eq('account_id', accountId)
  - D-07 honored — matched/create/update branches unchanged; rely on enum DEFAULT 'matched'
  - D-18 honored — 5 Vitest cases (N–R) added with payload assertions
metrics:
  duration: ~25 min
  completed: 2026-05-02
---

# Phase 45 Plan 02: Confirm-Loop Persistence Summary

`confirmTemplateImport` now persists `no_po` and `unmatched` rows to `public.shipments` via direct insert (when `row.shipmentId` is unset) or update (when Phase 44 dedup populated it), with `po_number=null`, `po_link_status=row.status`, and `raw_po_reference` threaded verbatim from the CSV.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Implement no_po/unmatched persistence branch in confirmTemplateImport | `1282d490` | `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` |
| 2 | Extend test mock harness and add 5 Vitest cases (N–R) | `9ed14ee4` | `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` |

## What Changed

### `upload-actions.ts` (Task 1)
Replaced the Phase 44 placeholder `continue` block (lines ~826–836) with a full persistence branch placed BEFORE the existing `'create'` and `'update'` branches (D-04). The branch:

- **INSERT path (D-05)** — when `row.shipmentId` is unset: pins `account_id`, sets `po_number=null`, `po_link_status=row.status`, `raw_po_reference=row.rawPoReference ?? null`, `order_placement_date=row.orderPlacementDate ?? todayIso`, plus required defaults (`status='created'`, `phase='origin'`, `is_at_risk=false`, `created_by`, `updated_by`) and any milestone fields from `row.createFields` (excluding `po_number`). Uses `.select('id').single()` and pushes the new id into `updatedShipmentIds`. Does NOT call `createShipment` (per D-05 — duplicate-PO check + non-null poNumber requirement makes it unsuitable). Does NOT call `recalculateShipmentRisk` (per D-05 — milestone gaps would produce noise).
- **UPDATE path (D-06)** — when `row.shipmentId` is set (Phase 44 dedup hit): scopes by `.eq('id', row.shipmentId).eq('account_id', accountId)` for RLS defense in depth, sets the same po_number/po_link_status/raw_po_reference fields plus milestone fields, increments `totalUpdatedCount`.
- **Error handling** — follows the file convention: `{ data, error }` destructure, `logger.error` with status/error context, `continue` to next row. No `try`/`catch`.

The `'matched'`/`'create'`/`'update'` branches were not touched (D-07) — they continue to rely on the Phase 43 enum DEFAULT `'matched'`.

### `upload-actions.po-optional.test.ts` (Task 2)

- **Mock harness extension:**
  - `shipmentsMutations` widened from `Array<{ op }>` to `Array<{ op, payload }>` so insert/update payloads can be asserted.
  - `update(payload)` and `insert(payload)` builders now capture the payload.
  - `insert` builder now supports the `.select('id').single()` chain that the Phase 45 INSERT path uses, resolving `{ data: { id: 'new-shipment-id' }, error: null }`.
- **5 new tests (N–R, D-18):**
  - **N** — insert no_po asserts `{ account_id, po_number: null, po_link_status: 'no_po', raw_po_reference: null }` + `createdCount === 1`.
  - **O** — insert unmatched asserts `raw_po_reference: 'LOV-999'`.
  - **P** — update no_po (shipmentId set) asserts update payload + `updatedCount === 1`.
  - **Q** — update unmatched (shipmentId set) asserts `raw_po_reference: 'LOV-999'`.
  - **R** — D-07 regression: spies on the mocked `createShipment` and asserts `firstCallArg` does NOT contain `po_link_status`.
- **Test K updated (Rule 1):** the notifier's `summary.createCount` expectation moved from `0` to `3` to reflect Phase 45's new persistence behaviour. Comment added explaining that `noPoCount`/`unmatchedCount` remain parser-side classification counts.
- **Test M rewritten (Rule 1):** the Phase 44 baseline asserted zero shipments mutations for no_po/unmatched batches. Phase 45 inverts that contract — the test now asserts 3 inserts (one per row), all with `op === 'insert'`.

## Verification

- `pnpm --filter web vitest run upload-actions.po-optional` → **18/18 pass** (13 baseline A–M with K/M updated + 5 new N–R).
- `pnpm --filter web vitest run upload-actions.upsert` → **9/9 pass** (Phase 44 regression baseline green).

## Acceptance-Criteria Grep Results

| Check | Expected | Actual |
|-------|----------|--------|
| `row.status === 'no_po' \|\| row.status === 'unmatched'` in upload-actions.ts | 1 | 1 ✓ |
| `po_link_status: row.status` | 2 | 2 ✓ |
| `raw_po_reference: row.rawPoReference` | 2 | 2 ✓ |
| `po_number: null` | ≥2 | 2 ✓ |
| `Phase 45 will implement` (placeholder) | 0 | 0 ✓ |
| `po_link_status: 'no_po'` in test file | ≥2 | 2 ✓ |
| `po_link_status: 'unmatched'` in test file | ≥2 | 2 ✓ |
| `raw_po_reference: 'LOV-999'` in test file | ≥2 | 2 ✓ |
| `not.toHaveProperty('po_link_status')` | 1 | 1 ✓ |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 — Test reflecting old behaviour] Test K notifier `createCount` expectation**
- **Found during:** Task 2 verification (vitest run after adding Tests N–R)
- **Issue:** Phase 44 Test K asserted `summary.createCount === 0` because Phase 44 did not persist no_po/unmatched rows. Phase 45 now does persist them, so `totalCreatedCount` (which feeds the notifier's `summary.createCount`) increments by 3 for the 3-row test payload.
- **Fix:** Updated the expectation to `createCount: 3` and added a comment explaining the semantic shift. `noPoCount`/`unmatchedCount` remain parser-side counts (1/2).
- **Files modified:** `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts`
- **Commit:** `9ed14ee4`

**2. [Rule 1 — Test reflecting old behaviour] Test M assertion inverted**
- **Found during:** Task 2 verification
- **Issue:** Phase 44 Test M asserted `shipmentsMutations).toHaveLength(0)` for a no_po/unmatched batch — explicitly the "Phase 45 owns persistence" contract. Phase 45 now inserts those rows, making the assertion obsolete.
- **Fix:** Renamed the test ("writes a shipments insert per no_po/unmatched row …"), inverted the assertion to expect `toHaveLength(3)` with all `op === 'insert'`, and updated the leading comment to flag the Phase 45 inversion.
- **Files modified:** same as above
- **Commit:** `9ed14ee4`

Both deviations are direct consequences of the plan's persistence-enabling work; the plan's stated regression contract was Phase 44 baseline tests `upload-actions.upsert.test.ts` 9/9 (still green) plus the file's existing K/L/M assertions. K and M were stale once Phase 45 shipped persistence — updating them was required to demonstrate that Phase 45 actually flipped the behaviour the plan promised.

## Authentication Gates

None — task was fully autonomous.

## Threat-Surface Scan

No new trust boundaries introduced. The threat register entries (T-45-03 through T-45-06) are mitigated/accepted as planned:
- **T-45-03 (E):** Insert pins `account_id: accountId`; update WHERE includes `.eq('account_id', accountId)`. Verified by grep checks above.
- **T-45-06 (D):** Each branch uses `continue` on error, mirroring `'create'`/`'update'`. Single bad row does not abort the batch.

## Self-Check: PASSED

- File `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`: FOUND (modified)
- File `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts`: FOUND (modified)
- Commit `1282d490`: FOUND in git log
- Commit `9ed14ee4`: FOUND in git log
- Vitest po-optional run: 18/18 pass
- Vitest upsert run: 9/9 pass

## Success Criteria

- [x] `confirmTemplateImport` persists `'no_po'` and `'unmatched'` rows via direct insert/update on `shipments`.
- [x] Insert path sets `account_id`, `po_number=null`, `po_link_status=row.status`, `raw_po_reference=row.rawPoReference ?? null`, plus required defaults.
- [x] Update path scopes by `.eq('id', row.shipmentId).eq('account_id', accountId)`.
- [x] Matched/create/update branches remain byte-identical (no explicit `po_link_status` in their payloads — D-07).
- [x] 5 new Vitest cases (N–R) pass.
- [x] Phase 44 baseline tests remain green (`upload-actions.upsert.test.ts` 9/9; `upload-actions.po-optional.test.ts` Tests A–L plus the updated K/M).

## Follow-ups

- Plan 45-03 will consume the persisted rows (po_link_status / raw_po_reference) to render the grey "No PO" and amber "Unmatched" pills on Shipment List + Detail.
- Phase 46 (Unmatched POs route) will provide the manual-mapping UX for these rows.
- Phase 47 (Path A auto-link) will retroactively flip qualifying unmatched shipments to `matched` when a PO with the same number is later created.
