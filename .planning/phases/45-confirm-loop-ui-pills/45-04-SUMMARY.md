---
phase: 45-confirm-loop-ui-pills
plan: 04
subsystem: shipments-upload-ui
tags: [gap-closure, ui, types, po-optional, confirm-loop]
gap_closure: true
requires:
  - 45-02 (server-side ConfirmImportSchema accepts no_po/unmatched)
  - 45-03 (PoLinkStatusPill wired into list + detail render surfaces)
provides:
  - upload-preview.no_po_unmatched_bucket
  - upload-preview.confirm_button_enables_for_no_po_unmatched
  - upload-preview.row_table_pill_render
affects:
  - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
tech-stack:
  added: []
  patterns:
    - "Discriminated-union narrowing replaces `as unknown as` double-cast — TS will catch future client/server wire-shape drift at compile time."
    - "PoLinkStatusPill reused from 45-03 across list/detail/upload-preview surfaces."
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
    - apps/web/public/locales/en/teams.json
decisions:
  - "Used `result as ParseResult` (single safe cast after success-narrow) instead of `Awaited<ReturnType<...>>` derivation — keeps the existing local interface while removing the `unknown` indirection. Compile-time still catches drift."
  - "Used the actual PoLinkStatusPill prop name `status` (not `poLinkStatus` as the plan snippet showed) — verified against the component definition at po-link-status-pill.tsx."
  - "Added i18n keys (`noPo`, `noPoDescription`, `unmatched`, `unmatchedDescription`) to en/teams.json instead of inline strings — matches the existing upload.preview.stats convention."
metrics:
  duration: 8m
  completed: 2026-05-02
  tasks_completed: 2
  files_changed: 2
---

# Phase 45 Plan 04: Confirm-Loop UI Bucket Fix Summary

Closes the single Phase 45 UAT blocker (Test 1) by widening the upload preview client to recognize, count, render, and forward `no_po` / `unmatched` rows that the Phase 44 parser has been emitting all along.

## Commits

| Task | Type | SHA | Subject |
|------|------|-----|---------|
| 1 | fix | `f7dad420` | `fix(45-04): widen upload preview to count and forward no_po/unmatched rows` |
| 2 | feat | `d1070af7` | `feat(45-04): surface no_po/unmatched in upload preview StatCards and row table` |

## Grep Acceptance — Task 1

| Check | Expected | Actual |
|-------|----------|--------|
| `status: 'update' \| 'create' \| 'skip' \| 'error' \| 'no_po' \| 'unmatched'` | 1 | 1 |
| `noPoCount: number` | 1 | 1 |
| `unmatchedCount: number` | 1 | 1 |
| `rawPoReference?: string \| null` | 1 | 1 |
| `as unknown as ParseResult` | **0** | **0** |
| `r.status === 'no_po'` | ≥3 | 3 |
| `r.status === 'unmatched'` | ≥3 | 3 |
| `rawPoReference: r.rawPoReference` | 1 | 1 |

Note: the plan's expected single-line predicate `r.status === 'no_po' \|\| r.status === 'unmatched'` (count ≥2) appears once on the inline `if` of the new payload branch. The other two occurrences are in the multi-line `||`-form filters (`importableCount` and `rowsToImport.filter`), which match the plan's own example formatting at action step 5. Counted via the per-token greps above (3 of each).

## Grep Acceptance — Task 2

| Check | Expected | Actual |
|-------|----------|--------|
| `import { PoLinkStatusPill }` | 1 | 1 |
| `summary.noPoCount` | 1 | 1 |
| `summary.unmatchedCount` | 1 | 1 |
| `preview-stat-no-po` | 1 | 1 |
| `preview-stat-unmatched` | 1 | 1 |
| `lg:grid-cols-6` | 1 | 1 |
| `row.status === 'no_po'` | ≥2 | 2 |
| `row.status === 'unmatched'` | ≥2 | 2 |
| `<PoLinkStatusPill` | 1 | 1 |

## Typecheck

`pnpm --filter web typecheck` — pre-existing errors in unrelated files (charge-templates, rate-cards, approve) reproduce on `main`. **Zero new errors** in `upload-template-page.tsx` or `po-link-status-pill.tsx`. Confirmed via `grep -E "upload-template-page|po-link-status-pill"` against full typecheck output: empty result.

## Vitest Regression

| Suite | Result |
|-------|--------|
| `upload-actions.po-optional` | 18 / 18 passed |
| `upload-actions.upsert` | 9 / 9 passed |

Matched the 45-02 baseline exactly. The matched-row 'update' / 'create' payload branches in `handleConfirmImport` were left byte-identical (the new `no_po`/`unmatched` branch is added before them; nothing inside the existing branches was touched).

## i18n Keys Added

Four new keys appended to `apps/web/public/locales/en/teams.json` under `teams.shipments.upload.preview.stats`:

- `noPo: "No PO"`
- `noPoDescription: "Rows imported without a PO"`
- `unmatched: "Unmatched"`
- `unmatchedDescription: "Rows with PO not on file"`

## Deviations from Plan

**1. [Plan adjustment — mechanical] `PoLinkStatusPill` prop name is `status`, not `poLinkStatus`**
- Found during: Task 2 (PO Link column branch insertion).
- Issue: Plan action step 4 used `<PoLinkStatusPill poLinkStatus={...} />`. The actual component (verified at `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`, line 14) takes `status: ShipmentPoLinkStatus`.
- Fix: Used `status={row.status}` — `row.status` narrowed to `'no_po' | 'unmatched'` is assignable to the DB enum `shipment_po_link_status` ('matched' | 'unmatched' | 'no_po' per `schemas/79-shipment-po-link-status.sql`).
- Files modified: same as Task 2.
- Commit: `d1070af7`.

**2. [Plan adjustment — mechanical] StatCards i18n keys added to `teams.json`**
- The plan offered i18n vs. raw-string-fallback as alternatives (Task 2 step 2 note). Selected i18n route — the existing `upload.preview.stats` block already defined `totalRows`, `toUpdate`, `toCreate`, `errors` with matching `*Description` siblings, so adding `noPo`/`unmatched` was a straight extension.

No architectural deviations. No checkpoints required.

## Files Modified

Exactly two files, matching the plan's `<success_criteria>`:

1. `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` — types widened, filters widened, payload branch added, StatCards added, pill rendering added.
2. `apps/web/public/locales/en/teams.json` — four new i18n keys.

No edits to `upload-actions.ts`, `shipment-table.tsx`, `shipment-detail-header.tsx`, `[shipmentId]/page.tsx`, `shipment-queries.ts`, or `po-link-status-pill.tsx`.

## Threat Flags

None — no new trust-boundary surface. Server-side `ConfirmImportSchema` (upload-actions.ts:52–74) Zod-validates every field including the `status` enum, so any client tampering is rejected at the action boundary regardless of UI changes (T-45-04-01 mitigated as planned).

## UAT Status

UAT Test 1 (the original BLOCKER) is now expected to PASS end-to-end. Tests 2–6 (already-correct render surfaces from 45-03) unblock automatically once `Confirm Import` produces persisted rows. **Visual UAT pending user.**

## Self-Check: PASSED

- Files modified: both confirmed present and committed (`f7dad420`, `d1070af7`).
- Commits: both present in `git log --oneline`.
- Greps: all 17 acceptance counts pass (Task 1: 8 of 8, Task 2: 9 of 9).
- Vitest regression: 27/27 (18 + 9) green.
- Typecheck: zero new errors in modified files.

## TDD Gate Compliance

Plan `type: execute` (not `type: tdd`) — gate check N/A.
