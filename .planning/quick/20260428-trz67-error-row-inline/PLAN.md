---
quick_id: 20260428
slug: trz67-error-row-inline
status: in-progress
description: |
  TRZ-67 polish: collapse the duplicate error sub-row in po-preview-table.tsx
  into a single inline row. Errored rows render with whatever partial data
  was successfully parsed (not all dashes) and show the error message as a
  red badge/suffix on the same row. No separate error sub-row underneath.
  Same treatment for warnings (amber badge inline). One row per line item.
created: 2026-04-28
branch: fix/trz67-partial-line-item-processing
---

# Quick Task: TRZ-67 inline error row

## Goal

Eliminate the visual "two-row" pattern (errored row + separate red sub-row beneath
with the error message) and replace it with a single row per input line that:
- Renders whatever partial data was successfully parsed for the row
- Shows missing/invalid fields as `—` placeholders only when no data exists
- Shows the error message inline on the same row as a red badge or suffix
- Highlights the entire row red

Same pattern for warnings (amber badge inline).

## Key constraints

- Error messages currently come from `po.errors[]` (rowNumber/field/message). The
  parser discards partial parsed data when `parsed === null`. Need to surface
  partial data so errored rows can show real values for fields that succeeded.
- Today's `validateRow` builds a local `parsed: Partial<PoTemplateRow>` accumulator
  but discards it when any required field is missing/invalid. Just need to expose
  it.
- `confirmPoUpload` (po-upload-actions.ts:719) iterates `po.line_items[]` and
  spreads each entry into the RPC payload. Cannot bloat that shape with extra
  display-only fields. Add a parallel `errored_row_data` field instead.
- Existing tests assert on `[data-test="preview-error-row"]` and
  `[data-test="preview-warning-row"]` for the inline sub-rows. These selectors
  go away. Tests must be rewritten to assert on the new badge.

## Tasks

### 1. Parser: surface partial data for errored rows

`apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`

- Add `display: Partial<Record<keyof PoTemplateRow, unknown>>` to `ValidatedRow`.
  Populated by `validateRow` for every column:
    - field parsed successfully → `display[key] = parsed value` (typed)
    - raw cell present but parsing failed → `display[key] = raw cell value`
    - cell missing → key absent from display
- Add `errored_row_data: Array<{ rowNumber: number; display: Record<string, unknown> }>`
  to `ParsedPo`. Pure addition, parallel to existing `line_items` /
  `line_item_row_numbers`.
- `groupByPoNumber` pushes a `errored_row_data` entry for each `parsed === null` row.

**verify:** `pnpm exec tsc --noEmit` passes; `vitest run po-upload-actions` passes
(105 tests should still pass — adding optional fields is non-breaking for the
RPC consumer at line 719).

### 2. Component: inline badge + use partial display data

`apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`

- Update `buildUnifiedRows` to construct lineItem-or-errored entries from BOTH
  `line_items` (valid) and the new `errored_row_data` (errored). Each unified
  row has a `display: Partial<...>` field (from line_items if valid, from
  errored_row_data if errored).
- In `renderRow`'s expanded section: render ONE row per unified entry. No
  inline error sub-row, no inline warning sub-row.
- Errored row: red bg (`bg-destructive/5`), red text, fields rendered from
  `display.*` with `—` fallback when key absent.
- Append the error message(s) for that row as a red badge inline at the end
  of the row. Multiple errors → comma-joined or stacked badges.
- Append warning message(s) as an amber badge inline at the end of the same
  row when applicable.
- Add `data-test="preview-error-badge"` / `data-test="preview-warning-badge"`
  to the inline badges so tests can find them.

**verify:** `vitest run po-preview-table` — adapt tests, expect 14/14 passing.

### 3. Locale + tests

`apps/web/public/locales/en/purchase-orders.json`

- Drop `previewTable.subRow` (no longer used)
- Add `previewTable.errorBadge` / `previewTable.warningBadge` formats

`apps/web/app/home/[account]/purchase-orders/_components/__tests__/po-preview-table.test.tsx`

- Update `makeParsedPo` to seed `errored_row_data: []` by default
- Rewrite UPLD-03 tests to assert `[data-test="preview-error-badge"]` count
  and text (no longer `[data-test="preview-error-row"]`)
- Rewrite UPLD-08 tests likewise
- Rewrite warning tests to assert `[data-test="preview-warning-badge"]`

`apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts`

- Add `errored_row_data: []` to the poFixture default

`apps/web/app/home/[account]/purchase-orders/_components/__tests__/po-upload-page.test.tsx`

- Add `errored_row_data: []` to the makeParsedPo default

**verify:** `vitest run po-upload-actions po-preview-table` — full PO suite green
modulo the pre-existing baseline failure (warning-only PO collapse) which
remains out of scope.

## Out of scope

- The pre-existing test failure (`renders warning sub-rows...` baseline collapse)
  — separate ticket recommended.
- Auto-expand for warning-only POs.
- Playwright e2e coverage.
- Persisted line-item rendering on PO detail pages (different component).

## must_haves

- truths:
  - "errored rows render with partial parsed data, not just dashes"
  - "no separate error sub-row beneath errored rows"
  - "error message renders as inline badge on the errored row itself"
  - "warning message renders as inline badge on its row"
- artifacts:
  - apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
- key_links:
  - "po-preview-table.tsx renderRow / buildUnifiedRows"
  - "po-upload-actions.ts validateRow / groupByPoNumber / ValidatedRow / ParsedPo"
