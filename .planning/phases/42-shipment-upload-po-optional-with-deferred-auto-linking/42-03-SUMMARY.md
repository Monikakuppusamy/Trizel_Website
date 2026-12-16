---
phase: 42-shipment-upload-po-optional-with-deferred-auto-linking
plan: 03
subsystem: shipments-upload-ui
tags: [ui, gap-closure, visual-polish, po-upload-precedent, no-server-change]
gap_closure: true
requirements: [SHIP-01, SHIP-03, SHIP-04]
dependency-graph:
  requires:
    - 42-01-SUMMARY.md (server-side parse + confirm pipeline + createFields contract)
    - 42-02-SUMMARY.md (UAT-discovered visual gaps documented in 42-VERIFICATION.md gaps 5a–5d)
  provides:
    - Visual parity between shipment milestone upload preview and the PO upload precedent
    - StatCard 4-up grid, single Badge per status, dedicated PO Link column, label-mapped Changes column, sticky action bar
  affects:
    - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx (sole file modified)
tech-stack:
  added: []
  patterns:
    - StatCard from @kit/ui/stat-card (mirrors po-upload-page.tsx:275-307)
    - Sticky action bar pattern (mirrors po-upload-page.tsx:336-378)
    - TEMPLATE_COLUMNS-driven label rendering for create-row Changes pills
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
decisions:
  - D-08 (preview card chrome): Adopt PO upload's 4-up StatCard grid and sticky bottom action bar verbatim
  - D-10 (row status presentation): Single Badge variant per status; PO link sub-info promoted to its own column
  - D-11 (create-row preview content): Render TEMPLATE_COLUMNS.label not snake_case key; createFields server contract unchanged (fallback-derived order_placement_date already lives on a sibling field, not in createFields)
metrics:
  duration: ~25 min
  tasks: 4
  commits: 4 task commits + 1 SUMMARY commit
  files-modified: 1
  completed: 2026-04-29
---

# Phase 42 Plan 03: Shipment Upload Visual Gap Closure Summary

UI-only polish closing the four visual gaps (5a–5b–5c–5d) surfaced during Phase 42 UAT test #5: replaces the legacy inline summary divs with a 4-up StatCard grid, collapses ad-hoc icon+text status cells into single Badge variants with a new dedicated PO Link column, swaps snake_case field keys for human-readable TEMPLATE_COLUMNS labels in the create-row Changes pills, and pins the action bar sticky to the viewport bottom — bringing the shipment milestone upload preview into visual parity with the established PO upload precedent at `purchase-orders/_components/po-upload-page.tsx`.

## What Shipped

### Gap 5a — 4-up StatCard summary grid

- Added imports: `AlertCircle`, `FileSpreadsheet` from `lucide-react`; `StatCard` from `@kit/ui/stat-card`.
- Replaced the legacy `<Card><CardContent className="flex gap-6 py-3">` block (5 inline `text-2xl font-bold` divs) with a `grid gap-4 md:grid-cols-2 lg:grid-cols-4` of 4 StatCards: Total Rows / To Update / To Create / Errors.
- Dropped the redundant Skipped card — per-row "No changes" badge already conveys skip state and the PO upload precedent has 4 cards.
- 8 new i18n keys under `teams:shipments.upload.preview.stats.*` will render their key strings literally until JSON locale entries are added; this is acceptable (matches PO upload precedent fallback behavior) and explicitly out-of-scope per the plan.
- Commit: `4b564924`.

### Gap 5b — Single Badge per status; new PO Link column

- Added a 4th `<th>` to the preview thead between PO Number and Status: `PO Link` (table is now 7 columns).
- New `<td>` per row renders `Will link to PO {poNumber}` (outline) or `No matching PO yet` (outline + opacity-60) for create rows; em-dash for non-create.
- Status `<td>` now renders exactly one `<Badge variant>` per status: `default` (Update), `secondary` (Create), `destructive` (Error), `outline opacity-70` (No changes). All four use a 3×3 lucide icon + label.
- Error reason moved to `title=` tooltip on the destructive Badge so the cell stays compact.
- No `colSpan` references existed; nothing to bump.
- Commit: `b7b29c56`.

### Gap 5c — Human-readable labels in create-row Changes column

- Added import: `TEMPLATE_COLUMNS` from `../_lib/server/template-config`.
- Replaced `Object.entries(row.createFields).filter(...).map(...)` with a `TEMPLATE_COLUMNS.filter((c) => c.key !== 'po_number').map(...)` walk, rendering `col.label` (e.g. `Booking Date`) instead of the snake_case key.
- Walk order now follows the canonical CSV column order, not object-key insertion order.
- Added dark-mode polish: `dark:bg-blue-950 dark:text-blue-300` on addition pills.
- Update-row diff branch (`row.changes.length > 0`) was deliberately left untouched.
- **Server-side investigation:** the `userProvided` marker hypothesized in 42-VERIFICATION.md gap 5c notes was investigated and proven unnecessary. Tracing `upload-actions.ts:419-433` confirms `createFields` is built directly from CSV cells (`fields[colIndex[col.key] ?? -1]?.trim() ?? ''`); only non-empty values land non-null. The fallback-derived `order_placement_date` lives on `row.orderPlacementDate` (a sibling field), not in `createFields`. The legacy `v !== null && v !== ''` filter already excluded it; no server-action change required. NO modification to `upload-actions.ts`, NO new vitest, NO ParsedRow interface change.
- Commit: `73f87599`.

### Gap 5d — Sticky bottom action bar

- Replaced the flat `<div className="flex justify-end gap-3">` action bar wrapper with the exact sticky pattern from `po-upload-page.tsx:336-338`:
  `sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4`
- Added `data-test="shipment-upload-action-bar-sticky"` for UAT verification.
- Inner Cancel + Confirm Button content (Loader2 spinner state, count interpolation) preserved verbatim.
- Commit: `09ebc330`.

## Files Modified

| Path                                                                                  | Change                                                                                                |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx`          | +101 lines / −77 lines net across 4 commits — imports, summary grid, table header, status td, PO Link td, Changes td, sticky action bar |

No other file modified — scope guard upheld.

## Verification

### Grep gates (all passing)

```bash
F='apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx'
grep -c StatCard $F                                  # 6 (1 import + ~5 references = 4 instantiations + extras)
grep -c '<Badge variant=' $F                         # 7 (4 status + 2 PO Link + 1 'Required' badge in empty-state column reference table)
! grep -q 'text-2xl font-bold' $F                    # legacy stat divs gone — verified
! grep -q 'flex items-center gap-1 text-green-600' $F  # legacy ad-hoc status gone — verified
grep -q 'sticky bottom-0 z-10 -mx-4' $F              # sticky bar present — verified
grep -q "TEMPLATE_COLUMNS } from '../_lib/server/template-config'" $F  # import present — verified
grep -q '>PO Link<' $F                               # new column header present — verified
! grep -q 'Object\.entries(row\.createFields)' $F    # legacy raw-key iteration gone — verified
```

### Server-action regression guard

```
pnpm exec vitest run app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts
✓ 9 tests passed (9/9) in 5ms
```

Confirms Task 3's UI-only relabeling did not perturb the server-action contract.

### Typecheck

`pnpm --filter web typecheck` produces only **pre-existing** errors in `charge-templates`, `rate-cards`, `approve/page.tsx` — all unrelated to shipments upload. `grep -i shipments` against the typecheck output returns zero hits, confirming no new errors introduced by this plan.

### Visual UAT

Intentionally NOT covered by automated tests (per user instruction; brittleness > value for visual rendering). Reference for human re-test: `42-HUMAN-UAT.md` test #5. User verifies in Dev (`fdzlhlgcytfcmgyelgme`) by uploading a shipment milestone CSV and observing 4 StatCards, single Badge per status, separate PO Link column, label-readable Changes pills, and sticky bottom bar.

## Deviations from Plan

None — plan executed exactly as written. All 4 tasks landed atomically with the verbatim class strings, decisions, and scope guards specified in 42-03-PLAN.md.

## Threat Flags

None — UI-only changes to an existing authenticated route with no new network endpoints, schema changes, or trust-boundary surface.

## Known Stubs

None — all StatCards, Badges, and pills are wired to live `parseResult` data. The 8 unfilled `teams:shipments.upload.preview.stats.*` i18n keys render their key strings literally until JSON entries are added; this is documented behavior matching the PO upload precedent and is not a functional stub.

## Self-Check: PASSED

- File `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` exists ✓
- Commit `4b564924` (Gap 5a) found in git log ✓
- Commit `b7b29c56` (Gap 5b) found in git log ✓
- Commit `73f87599` (Gap 5c) found in git log ✓
- Commit `09ebc330` (Gap 5d) found in git log ✓
- 9/9 vitest upload-actions tests passing ✓
- No file modified outside the single target ✓
