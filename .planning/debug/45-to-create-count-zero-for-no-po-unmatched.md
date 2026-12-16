---
status: diagnosed
trigger: "no_po and unmatched rows are parsed (2 rows, 0 errors) but 'To Create' shows 0 and Confirm Import button is disabled. Root cause likely in how the new no_po/unmatched branch interacts with the row count for confirmTemplateImport."
created: 2026-05-02
updated: 2026-05-02
---

## Current Focus

hypothesis: Upload preview UI (`upload-template-page.tsx`) is a Phase 42 artifact never updated for Phase 44/45. Its local `ParsedRow.status` union, `summary` shape, importable-row filter, and confirm-payload filter all hard-code only `'update' | 'create'` and ignore `'no_po' | 'unmatched'`. The server-side schema and persistence branch are correct, but the client never feeds those rows into the confirm payload, and the count gating the button is always 0 for pure no_po/unmatched batches.
test: Read the client component, the server action's wire shape, and confirm the filter expressions exclude the new statuses.
expecting: Filter on lines 238-240 + 459-461 should exclude `no_po`/`unmatched`. Confirmed.
next_action: Return ROOT CAUSE FOUND.

reasoning_checkpoint:
  hypothesis: "Client `upload-template-page.tsx` was not updated in Phase 44/45 to recognise the parser's new `no_po` / `unmatched` status values. The button-enable gate `importableCount` and the confirm payload row filter both whitelist only `'update' | 'create'`, so a CSV containing only no_po/unmatched rows produces importableCount=0 → button disabled, and even if invoked, the filter would strip those rows before they reach `confirmTemplateImport`."
  confirming_evidence:
    - "upload-template-page.tsx line 50 — ParsedRow.status union is `'update' | 'create' | 'skip' | 'error'` (no no_po/unmatched)."
    - "upload-template-page.tsx lines 65-70 — local ParseResult.summary lacks noPoCount/unmatchedCount fields (server returns them per upload-actions.ts lines 120-127)."
    - "upload-template-page.tsx lines 459-461 — `importableCount = rows.filter(r => r.status === 'update' || r.status === 'create').length`."
    - "upload-template-page.tsx lines 236-240 — handleConfirmImport's rowsToImport filter applies the same whitelist."
    - "upload-template-page.tsx line 697 — `disabled={importableCount === 0 || isConfirming}`."
    - "upload-template-page.tsx line 184 stale comment: \"confirm imports all rows where status is 'update' or 'create'\" — Phase 42 contract, not updated for Phase 44/45."
    - "Server side already correct: upload-actions.ts line 58 — `confirmTemplateImport` schema accepts `z.enum(['update', 'create', 'no_po', 'unmatched'])`. Phase 45-02 SUMMARY confirms persistence works (18/18 vitest pass)."
    - "Client casts response with `result as unknown as ParseResult` (line 182), masking the type drift."
  falsification_test: "If you upload a CSV with one matched-PO 'create' row and one 'no_po' row, the StatCard 'To Create' should show 1 (only the create row counts), the button should be enabled, but only 1 row reaches the action. If instead the no_po row counted, 'To Create' would show 2."
  fix_rationale: "Three coordinated client-side updates are needed: (1) widen ParsedRow.status union to include 'no_po' | 'unmatched'; (2) extend ParseResult.summary with noPoCount/unmatchedCount; (3) update both filters (lines 238-240 and 459-461) to include no_po/unmatched, and update handleConfirmImport's payload mapping to emit those statuses through ConfirmImportSchema (which already accepts them). Optionally add StatCards for the new counts and a row-table rendering branch. This addresses the count root cause directly — the persistence layer is already correct."
  blind_spots: "Have not run the UI in a browser; reasoning is from code only. Have not verified the StatCard rendering for no_po/unmatched rows in the per-row table (the switch on row.status at lines 531-583 likely also lacks branches for the new statuses, but that is cosmetic, not the count-zero bug)."

## Symptoms

expected: "Uploading CSV with no_po and unmatched rows produces non-zero count and enabled Confirm Import button so confirmTemplateImport's no_po/unmatched persistence branch (Phase 45-02) can fire."
actual: "Parser shows 2 rows / 0 errors, but 'To Create' = 0 and Confirm Import button is disabled. Rows are not counted in the create/summary bucket, action cannot fire."
errors: "None — parser reports 0 errors; UI just shows zero counts."
reproduction: "Phase 45 UAT Test 1 — upload CSV with at least one no-PO row and one PO-reference-that-doesn't-match-any-existing-PO row. Observe 'To Create' = 0 and disabled button."
started: "Phase 45-03 ship (2026-05-02). Visible because Phase 44-03 added no_po/unmatched parser statuses and Phase 45-02 added server persistence — but the client preview surface was never updated."

## Eliminated

(none — first hypothesis confirmed by direct code reading.)

## Evidence

- timestamp: 2026-05-02
  checked: "apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx — local type definitions and filter expressions"
  found: "ParsedRow.status (line 50) excludes no_po/unmatched. ParseResult.summary (lines 65-70) lacks noPoCount/unmatchedCount. Two whitelist filters at lines 238-240 (handleConfirmImport rowsToImport) and 459-461 (importableCount) only count update/create. Button disabled gate at line 697 uses importableCount."
  implication: "no_po/unmatched rows are silently dropped from both the count and the payload. The button's disabled state evaluates true whenever the batch contains only no_po/unmatched rows."

- timestamp: 2026-05-02
  checked: "apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts — schema and persistence branch"
  found: "ConfirmImportSchema row.status enum (line 58) accepts ['update','create','no_po','unmatched']. Phase 45-02 placed a no_po/unmatched persistence branch BEFORE the create/update branches. Parser stamps rows with status: 'no_po' (line 412) and status: 'unmatched' (line 680), and emits noPoCount/unmatchedCount in summary (lines 125-126)."
  implication: "Server-side end-to-end is correct. The bug is purely client-side: the UI never forwards no_po/unmatched rows to the action."

- timestamp: 2026-05-02
  checked: ".planning/phases/45-confirm-loop-ui-pills/45-02-SUMMARY.md and 45-03-SUMMARY.md"
  found: "45-02 covered server persistence (18/18 tests pass). 45-03 covered list/detail render surfaces (PoLinkStatusPill on shipment-table.tsx, [shipmentId]/page.tsx, shipment-detail-header.tsx). NEITHER plan touched apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx."
  implication: "The upload preview UI is an unaddressed gap between Phase 44 (parser) and Phase 45 (server persistence + post-import render). The 'confirm-loop UI' phase title implies it would be covered, but the affected: lists in the SUMMARYs explicitly exclude the upload preview component."

- timestamp: 2026-05-02
  checked: "upload-template-page.tsx line 182"
  found: "`setParseResult(result as unknown as ParseResult)` — double-cast through unknown."
  implication: "TypeScript would have caught the missing noPoCount/unmatchedCount and the narrower status union, but the unknown-cast suppresses that compile-time signal. This is why the drift survived merge."

## Resolution

root_cause: "Phase 45's client-side upload preview component (`apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx`) was not updated to recognise the new `'no_po'` and `'unmatched'` row statuses introduced by Phase 44-03 (parser) and persisted by Phase 45-02 (`confirmTemplateImport`). The component's local `ParsedRow.status` union, `ParseResult.summary` shape, importable-row filter (line 459-461), and confirm-payload row filter (line 238-240) all whitelist only `'update'` and `'create'`. As a result: (a) no_po/unmatched rows are excluded from `importableCount`, so for a pure no_po/unmatched batch `importableCount === 0` and the Confirm Import button's `disabled` prop (line 697) evaluates true; (b) the 'To Create' StatCard binds to `parseResult.summary.createCount` which the parser correctly leaves at 0 for those rows (they have their own counters `noPoCount` / `unmatchedCount` that the UI ignores). The server-side persistence branch (Phase 45-02) is correct and well-tested but is unreachable from this UI."

fix:
  - "Widen client `ParsedRow.status` union (upload-template-page.tsx line 50) to include `'no_po' | 'unmatched'`."
  - "Extend client `ParseResult.summary` (lines 65-70) with `noPoCount: number` and `unmatchedCount: number` to mirror the server shape."
  - "Update `importableCount` (lines 459-461) to include `r.status === 'no_po' || r.status === 'unmatched'` so the Confirm Import button enables for pure no_po/unmatched batches."
  - "Update `handleConfirmImport` rowsToImport filter (lines 236-240) to forward no_po/unmatched rows to `confirmTemplateImport`, mapping each to `{ status: 'no_po' | 'unmatched', shipmentId: r.shipmentId ?? null, poNumber: r.poNumber, purchaseOrderId: null, orderPlacementDate: r.orderPlacementDate ?? null, changes: [], createFields: r.createFields ?? {}, rawPoReference: r.rawPoReference ?? null }` — confirming alignment with `ConfirmImportSchema` (upload-actions.ts line 58 onwards)."
  - "Optional UX: add 'No PO' / 'Unmatched' StatCards (binding `parseResult.summary.noPoCount` / `unmatchedCount`) and add visual branches in the per-row preview table (lines 531-583) so users see what's about to be imported. Cosmetic; not required to unblock the UAT failure."
  - "Replace the `result as unknown as ParseResult` cast (line 182) with a proper type to prevent a recurrence of this drift."

verification: "(empty — diagnose-only mode)"
files_changed: []
