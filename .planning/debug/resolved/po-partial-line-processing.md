---
slug: po-partial-line-processing
status: superseded
superseded_by: po-line-items-dropped-in-preview
trigger: |
  When uploading a PO file with multiple line items, if one line item has a validation error
  (e.g. missing description), the entire PO is blocked and all remaining valid line items are
  not processed — valid lines should be processed independently of errored ones.
created: 2026-04-28
updated: 2026-04-28
goal: find_root_cause_only
branch: fix/trz67-partial-line-item-processing
note: |
  RCA was incorrect. The diagnosis identified a UI button gate (po-upload-page.tsx:251-252
  isBlocked = errored.length > 0) but the user reports the real symptom is different: within
  a single PO, when one line item fails validation, the VALID sibling line items are dropped
  from the preview entirely. The bug is in how line items are grouped/filtered during parsing,
  not in the confirm-button gate. See po-line-items-dropped-in-preview.md for the corrected
  investigation.
---

# Debug Session: po-partial-line-processing

## Symptoms

- **Expected behavior:** When a PO file with multiple line items is uploaded, line items with validation errors (e.g. missing description) should be flagged/skipped while valid line items continue to be processed and persisted.
- **Actual behavior:** When any single line item fails validation, the entire PO upload is blocked. No valid line items are processed. Validation rejects the file before any processing — all lines blocked at the validation step.
- **Error messages / surface:** Validation error returned upfront. The whole upload is rejected at the validation step before per-line processing can occur.
- **Timeline:** Has always behaved this way (issue exists since the multi-line PO upload feature shipped).
- **Reproduction:** Upload a PO file via the UI that contains at least one line item with a missing/invalid required field (e.g. missing description) alongside other valid line items.
- **Branch:** `fix/trz67-partial-line-item-processing` (Linear ticket TRZ-67)

## Current Focus

- **hypothesis:** Validation logic in the PO upload flow uses a fail-fast / all-or-nothing schema validation pattern (likely a single Zod parse over the whole array, or a single transaction wrapping every insert) that aborts the batch on the first invalid row instead of partitioning rows into valid/invalid sets and persisting valid rows independently.
- **test:** Locate the PO upload entry point (server action / route handler) and trace the validation + persistence flow end-to-end. Identify where the "first error aborts the whole batch" semantics are introduced.
- **expecting:** A specific call site where (a) the entire array is validated atomically (`z.array(LineItemSchema).parse(...)`), or (b) all line items are inserted in one transaction that rolls back on any error, or (c) the route handler returns 4xx on first validation failure without partitioning.
- **next_action:** Map the PO upload flow — find the route handler / server action, the validation schema, the persistence service, and the UI surface that consumes the response. Confirm the exact failure mode (validation-time rejection vs. transactional rollback).
- **reasoning_checkpoint:** Hypothesis was partially correct in spirit, wrong in mechanism. The server-side persistence layer is already partial-friendly (per-PO try/catch loop, post-filter). The "block everything" semantics are imposed by the **client UI gate**, not by the parser, schema, or persistence transaction. The schema is per-row (parser already partitions errored vs valid rows into ParsedPo.errors[] / ParsedPo.line_items[]). The persistence is per-PO with try/catch isolation. The bug is in the React component disabling the Confirm button.
- **tdd_checkpoint:**

## Evidence

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:245-415 (validateRow)
  finding: |
    Per-row validator. Already returns ValidatedRow with errors[] and parsed (null if any
    required field missing/invalid). Errors are accumulated, NOT thrown. Validation is NOT
    fail-fast — it iterates every column and collects every error. Single-row resolution.

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:513-619 (groupByPoNumber)
  finding: |
    Folds ValidatedRow[] into ParsedPo[] keyed by po_number. Errored rows (parsed === null)
    are excluded from line_items[] but their errors are aggregated onto the PO bucket's
    errors[]. So a PO with one bad line item has line_items.length = (valid lines only) and
    errors.length > 0. The grouper is also partial-friendly — does NOT discard the whole PO
    on any single bad row.

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:674-761 (confirmPoUpload)
  finding: |
    Pure persistence. Lines 681-684 already do server-side partial filtering:
        const errorFreePos = pos.filter(
          (p) => p.errors.length === 0 && p.po_number !== '__no_po__',
        );
    Then iterates surviving POs with per-PO try/catch (line 700-754). Comment at line 698
    explicitly states "sequential for-of (NOT Promise.all) — predictable error attribution".
    Server is fully capable of partial-batch persistence — error in one PO does NOT block
    others. The persistence layer is correct.

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:250-256, 350-356
  finding: |
    SMOKING GUN. Client-side gate that imposes all-or-nothing semantics:

        const errored = parsedPos.filter((p) => p.errors.length > 0);
        const isBlocked = errored.length > 0;
        ...
        <Button
          onClick={handleConfirm}
          disabled={
            isBlocked || isParsing || isConfirming || parsedPos.length === 0
          }
          ...
        >

    isBlocked is true if ANY PO in the batch has any error. When true, the Confirm Upload
    button is disabled — user cannot dispatch confirmPoUploadAction at all. Therefore:
      - 1 bad line item → that PO's errors[] populated (parser correctly partitions)
      - That 1 errored PO → errored.length > 0 → isBlocked = true
      - Confirm button disabled → ALL valid POs in the same upload also blocked
    The error is the gate predicate: it should be "block only if ZERO POs are confirmable"
    (every PO has at least one error), not "block if ANY PO has any error".

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:253-255, 372-374
  finding: |
    The component already computes the partial-batch counts the fix needs:
        const readyCount = parsedPos.filter(
          (p) => p.po_number !== '__no_po__' && p.errors.length === 0,
        ).length;
    And renders a "Confirm Upload (N)" label using readyCount. So the UI was wired with
    partial-batch awareness in mind — the bug is purely the gate predicate: isBlocked uses
    errored.length > 0 instead of readyCount === 0.

## Eliminated

- Schema-level fail-fast (z.array(LineItemSchema).parse): NOT the cause. validateRow is
  per-row, accumulates errors, never throws.
- Single transaction rollback: NOT the cause. confirmPoUpload uses per-PO RPC calls inside
  a sequential for-of with try/catch isolation — one PO's failure cannot rollback another.
- Server route handler 4xx-on-first-error: NOT the cause. Server actions return a
  discriminated-union ConfirmPoUploadResult that carries per-PO errors[] in the success
  branch.
- Defensive server-side filter: This is correctly implemented (po-upload-actions.ts:682-684)
  but is unreachable in production because the client never dispatches the action when
  isBlocked is true.

## Resolution

- **root_cause:**
  The Confirm Upload button in `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`
  uses an over-restrictive gate predicate. At lines 251-252:

      const errored = parsedPos.filter((p) => p.errors.length > 0);
      const isBlocked = errored.length > 0;

  combined with line 353-355:

      disabled={ isBlocked || isParsing || isConfirming || parsedPos.length === 0 }

  This disables the Confirm button if **any PO** in the batch has any error, blocking the
  user from confirming the upload — even though the server-side `confirmPoUpload` function
  (po-upload-actions.ts:681-684) already filters to error-free POs and processes them in a
  per-PO try/catch loop, so a partial-batch confirm is fully supported by the persistence
  layer. The parser and grouper (validateRow / groupByPoNumber) also already partition
  errored rows from valid rows at row-level resolution. The bug is **purely a UI gate
  mismatch**: the partial-batch capability exists end-to-end on the server, but the client
  refuses to dispatch the action when any PO has any error.

  Note that the same component already computes `readyCount` (line 253-256) using exactly
  the predicate the gate should use, and uses it in the button label "Confirm Upload (N)"
  (line 372-374). The fix shape is therefore extremely small and self-consistent.

- **fix:**
  NOT APPLIED. Goal of this session was `find_root_cause_only`. Suggested fix shape:

  1. Change `isBlocked` predicate from "any PO has errors" to "no PO is confirmable":
       - const isBlocked = errored.length > 0;
       + const isBlocked = readyCount === 0;
     (and move the `readyCount` declaration above `isBlocked` so it's in scope).

  2. Adjust the helper text below the button (po-upload-page.tsx:380-392) to reflect
     partial-batch semantics — instead of "Fix errors in {count} PO before confirming",
     surface a less restrictive message such as:
       "{erroredCount} PO will be skipped. {readyCount} PO will be uploaded."
     when erroredCount > 0 AND readyCount > 0. Keep the existing destructive copy when
     readyCount === 0.

  3. Consider adjusting the success toast (po-upload-page.tsx:232-244) so users know that
     N POs were skipped server-side — currently it only reports created/updated, not the
     skipped count. The server already returns `errors[]` for per-PO failures during
     persistence, but there is no return channel for "skipped due to validation errors".
     The client knows `errored.length` locally before dispatch, so this is a UI-only
     adjustment; no server-action contract change needed.

  4. Keep the server-side defensive filter (po-upload-actions.ts:682-684) — it's the right
     posture for direct API-call hardening, even though it's no longer the only safety net.

  None of (1), (2), (3) require schema, RPC, or migration changes. Total scope: 1 file,
  ~10-30 lines depending on how (2) and (3) are styled. No tests need to be deleted —
  existing tests for the parser, grouper, and persistence remain valid.

- **verification:**
  After fix, manual reproduction:
    - Upload a 3-PO file where PO #2 has one line item with a missing description.
    - Expected: Preview shows 3 POs, "Ready (2)" / "With Errors (1)" stat cards.
    - Confirm button shows "Confirm Upload (2)" and is enabled.
    - Click Confirm → toast reports "2 created" (or 2 updated) and helper text noting
      PO #2 was skipped.
    - PO list page shows the 2 valid POs persisted; PO #2 absent.
  Add a unit/component test asserting `disabled` is false when at least one PO has
  `errors.length === 0`.

- **files_changed:** (none — diagnosis only; goal was find_root_cause_only)
