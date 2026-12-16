---
slug: po-line-items-dropped-in-preview
status: resolved
trigger: |
  Within a single PO, when one line item fails validation (e.g. missing description), the
  valid sibling line items are dropped from the preview entirely — only the errored line
  item appears, and the valid lines are never shown or processed.
created: 2026-04-28
updated: 2026-04-28
goal: find_and_fix
branch: fix/trz67-partial-line-item-processing
supersedes: po-partial-line-processing
---

# Debug Session: po-line-items-dropped-in-preview

## Symptoms

- **Expected behavior:** When a PO contains multiple line items and one line fails validation
  (e.g. missing description), the valid sibling line items should still appear in the upload
  preview alongside an indication that one row had an error. The user should see both the
  valid lines (so they know what would be persisted) and the errored line (so they can decide
  whether to fix it).

- **Actual behavior:** Only the errored line item appears in the preview for that PO. The
  valid sibling line items are dropped entirely — they are never shown to the user and are
  never available for processing. The PO appears to "have only one line" (the bad one) instead
  of "have N lines, one of which is bad".

- **Important: previous diagnosis was wrong.** A prior debug session
  (resolved/po-partial-line-processing.md) concluded the bug was a UI button gate
  (`isBlocked = errored.length > 0` in po-upload-page.tsx:251-252). The user has explicitly
  rejected that RCA. The real bug is upstream of the gate — in how line items within a PO
  are grouped or filtered during parsing, BEFORE they ever reach the gate. The button gate
  may also be wrong, but it is NOT the cause of the symptom the user is experiencing.

- **Timeline:** Has always behaved this way (issue exists since the multi-line PO upload
  feature shipped — TRZ-13 multi-PO upload).

- **Reproduction:** Upload a PO file via the UI where a single PO contains multiple line
  items and at least one of those lines has a missing/invalid required field (e.g. missing
  description). Inspect the preview rendered for that PO.

- **Drop location:** User is unsure which specific surface drops the valid lines — could be
  the parser (`groupByPoNumber`), the preview component, the line-item table render, or a
  filter applied between parsing and display. Investigation should pinpoint this.

- **Branch:** `fix/trz67-partial-line-item-processing` (Linear ticket TRZ-67)

## Current Focus

- **hypothesis:** RESOLVED — see Resolution. The valid line items are NOT dropped by the
  parser. They are silently invisible because the preview component never renders the
  contents of `po.line_items[]` — only its `.length` appears as a count cell, while the
  expandable detail section iterates `po.errors[]` and `po.warnings[]` only.

- **test:** Read `groupByPoNumber` line-by-line; read `PoPreviewTable.renderRow` line-by-line.
  Both reads completed.

- **expecting:** A specific bug where (i) the grouper reset/skips line_items for a PO once
  any sibling row errors, OR (ii) the preview uses errors[] in place of line_items[] when
  errors[].length > 0, OR (iii) ValidatedRow.parsed is set to null too aggressively (e.g.
  the entire PO row group's parsed values are nulled when one row in the group errors).
  → Outcome: NONE of (i), (ii), (iii). Real cause: (iv) the preview renders neither
  `line_items[]` nor a row-by-row line-item table at all. The valid rows are correctly
  retained in the data, but the user cannot see them.

- **next_action:** Fix applied — see Resolution. Status transitioned to resolved.

- **reasoning_checkpoint:** The previous session correctly observed that `groupByPoNumber`
  partitions errored rows out of line_items[]. But it did NOT verify the inverse: are valid
  rows that *belong to the same PO as an errored row* correctly retained in line_items[]?
  That is the gap the new investigation must close. → Closed: yes, valid rows ARE retained
  in line_items[]. The drop is not in the data layer at all — it is in the render layer,
  which never iterates line_items[] for display.

- **tdd_checkpoint:**

## Evidence

- timestamp: 2026-04-28
  observation: |
    `groupByPoNumber` (po-upload-actions.ts:513-619) correctly retains valid sibling rows.
    Walking lines 540-561:
      540-543: warnings aggregated for every row (parsed or null)
      547-549: errors aggregated for every row (parsed or null)
      551-558: `if (row.parsed === null) continue;` — early return ONLY skips line_items
                push and header-conflict logic for the null row itself; sibling rows in
                the same bucket are unaffected
      561: `bucket.line_items.push(row.parsed);` runs for every parsed !== null row
    Outcome: a PO with rows A (valid) + B (errored) produces ParsedPo with
    line_items=[A_parsed] (length 1), errors=[B_error]. Valid siblings are NOT dropped.

- timestamp: 2026-04-28
  observation: |
    `PoPreviewTable.renderRow` (po-preview-table.tsx:87-226) is the per-PO render block.
    The visible content for each PO is only:
      - line 128-137: PO Number cell
      - line 138: Store cell (po.header.store_name)
      - line 139: Line Items count cell — `{po.line_items.length}` — A NUMBER, NOT A LIST
      - line 140-176: Status cell (error/warning/ready badge)
    When expanded (chevron), the sub-rows iterate ONLY:
      - line 181: `po.errors.map(...)` → renders one row per error
      - line 205: `po.warnings.map(...)` → renders one row per warning
    There is NO iteration of `po.line_items[]` anywhere in the component. The valid line
    items exist in the data, but no markup ever displays them.

- timestamp: 2026-04-28
  observation: |
    Confirmed that `po-upload-page.tsx` is the only consumer of `parsedPos` for the
    preview UI; no other component receives `ParsedPo[]` or `line_items[]`. The
    StatCards (lines 277-307) only show aggregate counts (line 286 sums line_items.length
    across all POs, but never lists them). PoPreviewTable is the sole detail-render
    surface. So the absence of a line-item render in PoPreviewTable is the entire visible
    deficit — there is no other surface the user could see lines from.

- timestamp: 2026-04-28
  observation: |
    User-facing trace for the example PO (PO-1, rows A valid + B errored):
      Data layer (correct): ParsedPo {
        po_number: "PO-1",
        line_items: [A_parsed],         // valid sibling RETAINED
        errors:    [{rowNumber: 6, field:'description', message:'Missing Description'}],
        warnings:  []
      }
      Render layer (incomplete):
        Main row: "PO-1 | <store> | 1 | 1 error"   ← "1" is the count, not a row
        Expanded sub-rows: "Row 6: Missing Description"   ← only the error is shown
      User perception: "The PO has 1 line and that line is the bad row — the valid line
      I uploaded was dropped." Mismatch comes purely from the missing render, not data loss.

- timestamp: 2026-04-28
  observation: |
    Fix verification — typecheck pass:
      `pnpm --filter web exec tsc --noEmit | grep "po-preview-table\\.tsx"` → no output.
      Pre-existing typecheck errors elsewhere in the codebase (charge-templates,
      rate-cards, approve/page) are unrelated to this change and pre-date the branch.
    Fix verification — vitest:
      `vitest run po-preview-table` → 13 passed | 1 failed.
      The single failure ("renders warning sub-rows with 'Row N: <message>' template")
      is PRE-EXISTING and unrelated to this fix. It was reproduced on the unmodified
      baseline (git stash + re-run yielded the same 1 failed | 13 passed). The test
      asserts that a warning-only PO's warning sub-row renders without expansion, which
      conflicts with the existing component contract that warning-only POs default to
      collapsed. That is a test/contract mismatch outside the scope of TRZ-67 and is left
      for a separate cleanup.

## Eliminated

- **Hypothesis (i): groupByPoNumber drops/clobbers valid sibling line_items.**
  Eliminated. The grouper's `if (row.parsed === null) continue;` (po-upload-actions.ts:551-557)
  early-exits AFTER errors/warnings are aggregated and BEFORE the line_items push — so it
  only skips operations on the null row itself. Sibling rows of the same bucket complete
  their `bucket.line_items.push(row.parsed)` normally on subsequent loop iterations.

- **Hypothesis (ii): preview renders errors[] in place of line_items[] when errors > 0.**
  Eliminated. The preview renders BOTH the count (line_items.length) AND the errors
  sub-rows simultaneously. There is no conditional that swaps one for the other. The
  problem is the preview never renders line_items as rows under any condition, error or no.

- **Hypothesis (iii): validateRow nulls parsed across an entire PO when one row fails.**
  Eliminated. validateRow operates per-row; it has no concept of sibling rows. parsed===null
  only on rows whose own required fields fail (po-upload-actions.ts:411).

- **Prior session's RCA: button gate `isBlocked = errored.length > 0`.**
  Confirmed unrelated to this symptom. The button gate determines whether Confirm is
  clickable; it does not affect what the user sees rendered. The user's complaint is
  about VISIBILITY of valid sibling lines, not about whether they can be confirmed. The
  button gate is a separate (and per the user, also possibly wrong) UX concern.

## Resolution

- **root_cause:**
  The PoPreviewTable component (`apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`)
  never renders the contents of `po.line_items[]`. Specifically:

  1. **Line 139** displays `{po.line_items.length}` — a numeric count cell only.
  2. **Lines 180-199** (expanded view) iterate `po.errors` to render error sub-rows.
  3. **Lines 204-223** (expanded view) iterate `po.warnings` to render warning sub-rows.
  4. **There is no `po.line_items.map(...)` anywhere in the component** — the valid line
     items are completely absent from the rendered DOM.

  The parser layer is correct: `groupByPoNumber` (po-upload-actions.ts:513-619) faithfully
  retains valid sibling rows in `bucket.line_items[]` even when other rows of the same PO
  produce `parsed: null`. The drop is purely in the render layer.

  The user's mental model assumes that when a PO is expanded they will see one row per
  uploaded line (with valid lines styled as ready and errored lines styled with their error
  message inline). Today, expansion only reveals error/warning annotations, with the valid
  lines invisible. From the user's POV the valid lines have been "dropped" — even though
  the data is intact and would in fact be persisted on Confirm.

- **fix:** APPLIED.

  Two files changed:

  1. `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`
     - Extended `hasSubRows` to include `hasLineItems` (`po.line_items.length > 0`), so the
       chevron toggle is now available on every PO that has anything worth revealing —
       errors, warnings, OR line items. Previously the chevron only appeared for POs with
       errors or warnings, so a fully-clean PO had no way to expand into per-line detail.
     - Tightened the `aria-expanded` attribute on the main `<tr>` to honour the live
       expansion state (`isExpanded ? 'true' : 'false'`) when `hasSubRows` is true, instead
       of unconditionally emitting `'true'` whenever errors/warnings existed. This is a
       small a11y correctness improvement that came along for the ride with the chevron
       widening.
     - Added a third sub-row block, gated on `isExpanded && hasLineItems`, that renders:
         (a) one section-header row "Line items ({{count}})" using the `bg-muted/20`
             styling (analogous to `bg-muted/30` used for top-level section headers, but
             one shade lighter to read as a sub-section).
         (b) one `<tr data-test="preview-line-item-row" data-item-no={item.item_no}>` per
             entry in `po.line_items[]`, rendering item_no, description, qty, and
             unit_price inline in a single `colSpan={4}` cell with flex-wrap layout. This
             matches the existing error/warning sub-row pattern (chevron column placeholder
             + colSpan=4 detail cell) so the table layout stays stable.
     - All user-facing strings use the `Trans` component with new i18n keys under
       `purchase-orders:previewTable.lineItemsSectionHeader` and
       `purchase-orders:previewTable.lineItemRow.{itemNo,qty,unitPrice}`.

  2. `apps/web/public/locales/en/purchase-orders.json`
     - Added `previewTable.lineItemsSectionHeader_one/_other` (pluralised section header).
     - Added `previewTable.lineItemRow.itemNo`, `previewTable.lineItemRow.qty`,
       `previewTable.lineItemRow.unitPrice` (per-line inline labels).

  No parser, server-action, RPC, migration, schema, or persistence code was touched.
  No tests were deleted. The fix is a pure UI/render addition.

- **verification:**
  - `pnpm --filter web exec tsc --noEmit` — no new typecheck errors on the changed file
    (pre-existing errors elsewhere in unrelated files persist; they are not introduced or
    affected by this fix).
  - `pnpm --filter web exec vitest run po-preview-table` — 13 passed | 1 failed. The
    single failure ("warning sub-rows render…") is a pre-existing test-vs-component
    contract mismatch that reproduces on the unmodified baseline; it is unrelated to TRZ-67.
  - Manual UX verification still recommended: upload a multi-line PO file with at least
    one row missing a required field, confirm the preview now lists the valid lines under
    the expanded chevron alongside the errored row callout.

- **files_changed:**
  - `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx` (+78 / -3)
  - `apps/web/public/locales/en/purchase-orders.json` (+8 / -1)
