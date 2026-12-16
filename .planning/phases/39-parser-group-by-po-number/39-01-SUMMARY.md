---
phase: 39-parser-group-by-po-number
plan: 01
subsystem: parser
tags:
  - parser
  - grouping
  - server-only
  - trz13
dependency-graph:
  requires:
    - 37-parser-extract-raw-rows/01 (extractPoRows)
    - 38-parser-row-level-validation/01 (validateRow, ValidatedRow, poKey via D-19)
    - 33-po-template-column-config/01 (PO_HEADER_KEYS, PoTemplateRow)
  provides:
    - parsePoUpload entry point for Phase 40's 'use server' wrapper
    - ParsedPo[] shape consumed by Phase 40 review grid and Phase 41 UPSERT
  affects:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
tech-stack:
  added: []
  patterns:
    - "Map<string, ParsedPo> for insertion-ordered grouping (ES spec)"
    - "Sentinel string literal ('__no_po__') over branded union type"
    - "Widen-on-aggregation ({ rowNumber, ...err }) for error attribution"
    - "Named filter (PO_HEADER_KEYS.filter((k) => k !== 'po_number')) over .slice(1)"
key-files:
  created:
    - .planning/phases/39-parser-group-by-po-number/deferred-items.md
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
decisions:
  - "D-13 rewrite: bucket routing uses row.poKey (Phase 38 D-19), not parsed po_number"
  - "Orphan rows (poKey===undefined) sort last under __no_po__ sentinel; omitted when empty"
  - "parsePoUpload is plain async; no try/catch, no 'use server' (Phase 40 owns boundaries)"
metrics:
  duration: "4m 22s"
  completed: "2026-04-25"
  tasks: 1
  files: 2
  commits: 1
requirements: [UPLD-08]
---

# Phase 39 Plan 01: Parser — Group by PO Number Summary

One-liner: PO-grouped fold with poKey-routed buckets, header-conflict detection on 7 fields, and composed parsePoUpload entry point for the multi-PO upload pipeline.

## What Was Built

Appended three new exports to `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`:

1. **`ParsedPo` type** — PO-grouped output shape with `po_number: string`, `header: Partial<Pick<PoTemplateRow, ...7 fields>>`, `line_items: PoTemplateRow[]`, `errors/warnings: Array<{ rowNumber, field, message }>`. Aligns with Phase 40's consumption contract and Phase 41's UPSERT expectations.

2. **`groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]`** — pure fold that:
   - Routes via `row.poKey ?? NO_PO_SENTINEL` (D-13 rewrite per Phase 38 D-19).
   - Aggregates errors/warnings for every row (including `parsed === null` rows) with `{ rowNumber, ...err }` widening.
   - Adds valid rows (`parsed !== null`) to `line_items[]` preserving input rowNumber order (D-08).
   - Sources canonical `header` from the first `parsed !== null` row per bucket (D-05) — the 7 po-scoped fields only (excludes `po_number`).
   - Detects header conflicts via strict `===` on post-Phase-38 normalized values (D-01), emitting one error per conflicting row with verbatim message ``Conflicting header value on row ${row.rowNumber}: ${k}`` (D-03).
   - Treats optional absence (`incoming === undefined`) as non-conflicting (D-04).
   - Sorts real POs in first-encountered order; `__no_po__` last if present; omitted when no orphans (D-15/D-16).

3. **`parsePoUpload(buffer: Buffer): Promise<ParsedPo[]>`** — plain async composition of `extractPoRows → validateRow → groupByPoNumber`. No `try/catch` (D-17 — Phase 37 throws propagate verbatim). No `'use server'` directive (D-18 — Phase 40 owns the server-action wrapper).

Supporting module additions:
- `NO_PO_SENTINEL = '__no_po__'` constant (D-14 single source).
- `HEADER_CONFLICT_KEYS = PO_HEADER_KEYS.filter((k) => k !== 'po_number')` module-level derivation (D-02 explicit named filter).
- Import extended to include `PO_HEADER_KEYS`; `REQUIRED_KEYS` retained per plan instructions.

## Decisions Implemented

D-01..D-19 all honored as written in `.planning/phases/39-parser-group-by-po-number/39-CONTEXT.md`:

- **D-01** strict `===` on parsed values — implemented in the conflict loop.
- **D-02** named filter (not `.slice(1)`) — `PO_HEADER_KEYS.filter((k) => k !== 'po_number')`.
- **D-03** single error on row N, verbatim wording — template-literal message matches the acceptance regex.
- **D-04** optional absence NOT a conflict — `if (incoming === undefined) continue;`.
- **D-05** canonical header from first `parsed !== null` row — detected via `Object.keys(bucket.header).length === 0`.
- **D-06** all-errored PO: `header = {}`, `line_items = []`, aggregated errors/warnings — natural outcome of the loop.
- **D-07** parsed=null never in `line_items[]`, only `errors[]`/`warnings[]` — `continue` before `line_items.push`.
- **D-08** `line_items[]` preserves input rowNumber order — iteration order preserved.
- **D-09/D-11** warnings widened with rowNumber, aggregated for every row regardless of parsed status.
- **D-10** warnings never block Confirm Upload — they're a separate array.
- **D-12** header conflicts are errors, not warnings.
- **D-13 (rewritten)** `row.poKey` routing — `parsed=null` rows with defined poKey group under poKey, not `__no_po__`. This is the single most important decision in the phase.
- **D-14** `po_number = '__no_po__'` literal for the orphan bucket.
- **D-15** sentinel entry omitted when no orphans.
- **D-16** sentinel sorts last; real POs in insertion/first-encountered order.
- **D-17/D-18/D-19** `parsePoUpload` propagates Phase 37 throws (`Invalid XLSX file`, `Workbook has no sheets`) verbatim with no try/catch; no `'use server'` directive.

No deviations from the plan.

## Verification Artifacts

### Grep acceptance criteria (all PASS)

```
PASS: ParsedPo
PASS: groupByPoNumber
PASS: parsePoUpload
PASS: conflict msg (Conflicting header value on row)
PASS: __no_po__
PASS: row.poKey
PASS: no 'use server'
PASS: line_items typed (line_items: PoTemplateRow[])
PASS: warnings widened (warnings: Array<{ rowNumber: number ...)
PASS: verbatim template literal (Conflicting header value on row ${row.rowNumber}: ${k})
PASS: named filter (PO_HEADER_KEYS.filter((k) => k !== 'po_number'))
PASS: sentinel const (NO_PO_SENTINEL = '__no_po__')
PASS: Map (new Map<string, ParsedPo>)
PASS: poKey routing (row.poKey ?? NO_PO_SENTINEL)
PASS: no row.parsed?.po_number anywhere in the file (D-13 rewrite — comment rewritten to avoid grep match)
PASS: server-only import preserved
PASS: PO_HEADER_KEYS imported
PASS: composition in parsePoUpload (groupByPoNumber(validatedRows))
```

`grep -c "try {" ...po-upload-actions.ts` → `1` (the single try inside Phase 37's `extractPoRows` wrapping `XLSX.read`). `parsePoUpload` contains zero try blocks per D-17.

### Typecheck

```
$ pnpm --filter web typecheck 2>&1 | grep -E "po-upload-actions|po-template-config|purchase-orders"
<zero matches>
```

No errors in any Phase 33–39 file. The workspace typecheck reports 5 pre-existing errors in `apps/web/app/home/[account]/charge-templates/` (unrelated to this phase; logged to `deferred-items.md`).

### Lint

```
$ cd apps/web && pnpm exec eslint 'app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts'
  6:47  warning  'REQUIRED_KEYS' is defined but never used.
✖ 1 problem (0 errors, 1 warning)
```

Pre-existing warning on `REQUIRED_KEYS` unused import (confirmed via `git stash` before/after comparison — same warning, only the column number shifts because of the added `PO_HEADER_KEYS`). Plan explicitly requires `REQUIRED_KEYS` to remain imported; Phase 38 code references it. 0 errors.

### Regression tests (Phase 37 + Phase 38)

```
$ pnpm exec vitest run po-upload-actions.extract po-upload-actions.validate --reporter=dot
 ✓ ...po-upload-actions.validate.test.ts (46 tests) 6ms
 ✓ ...po-upload-actions.extract.test.ts (8 tests) 23ms
 Test Files  2 passed (2)
      Tests  54 passed (54)
```

All 54 pre-existing tests continue to pass.

### Git diff

```
 .../_lib/server/po-upload-actions.ts  | 223 ++++++++++++++++++++-
 1 file changed, 222 insertions(+), 1 deletion(-)
```

The single deletion is the import-line replacement that adds `PO_HEADER_KEYS`. All Phase 37/38 exports (`RawRow`, `extractPoRows`, `RowError`, `ValidatedRow`, `validateRow`, `extractPoKey`) remain byte-identical.

## Deviations from Plan

None — plan executed exactly as written.

One implementation refinement: the D-13 explanatory comment inside `groupByPoNumber` was phrased to avoid the literal string `row.parsed?.po_number` so the negative acceptance grep (`! grep -q "row.parsed?.po_number"`) is strictly satisfied. The meaning is unchanged (comment now reads "bucket key is row.poKey, NOT the parsed po_number field").

## Authentication Gates

None — pure function fold over typed data, no I/O, no auth boundary.

## Deferred / Out-of-Scope

Pre-existing typecheck errors in `apps/web/app/home/[account]/charge-templates/` (5 errors in `charge-template-form-dialog.tsx`, `create-charge-template-dialog.tsx`, `publish-template-dialog.tsx`, `new/page.tsx`). Not introduced by this phase; logged to `.planning/phases/39-parser-group-by-po-number/deferred-items.md`. Separate subsystem ownership.

## Commits

- `091e632d` — `feat(39-01): append ParsedPo type, groupByPoNumber, parsePoUpload`

## Handoff

- **Plan 02 (colocated tests)** will exercise the 6 success criteria plus the D-13 mixed-bucket cases (parsed=null with defined poKey groups under poKey; orphan rows sort last; header conflicts produce verbatim row-scoped errors). Fixtures should use plain `ValidatedRow` literals (not full XLSX buffers) per Claude's Discretion in 39-CONTEXT.md.
- **Phase 40** — `parsePoUpload(buffer)` is the single entry point. Wrap with a `'use server'` action (e.g. `parsePoUploadAction(formData: FormData)`) that converts `File → Buffer`, catches `Invalid XLSX file` / `Workbook has no sheets` and maps to toast copy.
- **Phase 41** — `confirmPoUpload(pos: ParsedPo[])` iterates the output, filters to `errors.length === 0`, UPSERTs `header` fields (remapping `store_no → store_number` at DB boundary per Phase 33 D-09), and full-replaces `line_items[]`. Warnings are ignored at persist time per D-10.

## Self-Check: PASSED

- File `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` exists (modified).
- File `.planning/phases/39-parser-group-by-po-number/deferred-items.md` exists (created).
- Commit `091e632d` exists in `git log --oneline --all` with the expected message.
- All 18 grep acceptance criteria pass.
- Typecheck clean on phase-39 files; lint produces 0 errors.
- All 54 Phase 37/38 regression tests pass.
