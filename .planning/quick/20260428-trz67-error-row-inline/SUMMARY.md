---
quick_id: 20260428
slug: trz67-error-row-inline
status: complete
description: |
  TRZ-67 polish: collapse the duplicate error sub-row in po-preview-table.tsx
  into a single inline row. Errored rows render with whatever partial data
  was successfully parsed (not all dashes) and show the error message as a
  red badge inline on the same row. No separate error sub-row underneath.
completed: 2026-04-28
branch: fix/trz67-partial-line-item-processing
---

# Summary: TRZ-67 inline error row

## What changed

Replaced the visual two-row pattern (errored row + separate red sub-row beneath
with the error message) with a single row per input line. Errored rows now
render with real partial data when available (raw cell values for failed
coercions, parsed values for fields that succeeded) and surface the error
message as a red badge inline on the same row. Same treatment for warnings
(amber badge inline). Auto-expand now also opens warning-only POs so amber
badges are visible without clicking each chevron.

## Files changed

| File | Change |
|---|---|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | Added `display: Partial<...>` to `ValidatedRow`, populated for every column (parsed value on success, raw cell value on failure). Added `errored_row_data: Array<{ rowNumber, display }>` to `ParsedPo`, populated by `groupByPoNumber` for parsed=null rows. |
| `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx` | `buildUnifiedRows` now reads from both `line_items` and `errored_row_data`, exposing a unified `display` map per row. Render block emits ONE tr per input row with inline error/warning badges (`data-test="preview-error-badge"` / `preview-warning-badge`). Removed the three separate sub-row blocks (errors, warnings, line-items) — collapsed into a single unified iteration. Auto-expand now also expands warning-only POs. |
| `apps/web/public/locales/en/purchase-orders.json` | Removed obsolete `previewTable.subRow` key. |
| `apps/web/app/home/[account]/purchase-orders/_components/__tests__/po-preview-table.test.tsx` | Rewrote UPLD-03, UPLD-08, and warning tests against the new badge selectors. Added new test for `errored_row_data` partial display rendering. Net +71 lines, 17 tests (was 14). |
| 3 other test files | Added `errored_row_data: []` and `display: {}` to ParsedPo / ValidatedRow fixtures. |

## Behaviour contract

- One row per input line — no more duplicate sub-rows beneath errored or warning rows.
- Errored row body uses real values from `errored_row_data.display` for fields the validator could capture; missing fields fall back to `—`.
- Error message renders as `<span data-test="preview-error-badge">` styled with `bg-destructive text-destructive-foreground rounded-sm`. Multiple errors on the same row are joined with ` · ` inside one badge.
- Warning message renders as `<span data-test="preview-warning-badge">` styled amber. Same row body stays default-color when only a warning is present (warnings are non-blocking).
- Header-conflict errors (errors on parsed rows) now surface as a badge on the parsed row itself rather than as a phantom errored row.
- Auto-expand opens any PO with errors OR warnings (was: errors only) so amber badges are visible by default.

## Verification

| Check | Result |
|---|---|
| `pnpm exec tsc --noEmit` on changed files | clean (only pre-existing errors in unrelated `charge-templates`/`rate-cards`/`approve` persist) |
| `vitest run po-preview-table` | 17/17 pass (was 13/14 — the previously-failing pre-existing warning-row test is now passing because we auto-expand warning POs) |
| `vitest run po-upload-actions` | 105/105 pass — parser additions are non-breaking |
| Cross-test (`po-upload-actions po-preview-table`) | 122/122 pass |

## Out of scope (still)

- Manual UX/Playwright e2e coverage of the upload flow
- Resolved-debug-session file move
- The `@kit/ui/stat-card` import error on `po-upload-page.tsx` — pre-existing, separate ticket

## Suggested commit

```
fix(purchase-orders): inline error/warning badges in PO upload preview (TRZ-67)
```
