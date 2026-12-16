---
phase: 33-po-template-column-config
plan: 01
subsystem: api
tags: [typescript, config, purchase-orders, trz13, multi-po-upload, server-only]

# Dependency graph
requires:
  - phase: 32-milestone-v1.10-roadmap
    provides: locked milestone scope + phase numbering (33 = spec Phase 1)
provides:
  - PoTemplateColumn interface (5-field shape with scope + type unions)
  - PoTemplateRow type (14-field post-coercion template row shape)
  - PO_TEMPLATE_COLUMNS 14-entry as-const array (8 po-scoped + 6 line-scoped)
  - PO_TEMPLATE_CALCULATED_COLUMNS single-entry sibling const for Col O Total
  - PO_HEADER_KEYS (8 keys, scope === 'po')
  - LINE_ITEM_KEYS (6 keys, scope === 'line')
  - REQUIRED_KEYS (11 keys, required === true)
affects:
  - 34-po-template-generator (reads PO_TEMPLATE_COLUMNS + PO_TEMPLATE_CALCULATED_COLUMNS)
  - 37-po-parser-extract (reads PO_TEMPLATE_COLUMNS for col-index → key mapping)
  - 38-po-parser-validate (reads PO_TEMPLATE_COLUMNS + REQUIRED_KEYS)
  - 39-po-parser-group (reads PO_HEADER_KEYS + LINE_ITEM_KEYS)
  - 40-po-review-grid (reads PO_TEMPLATE_COLUMNS[].header)
  - 41-po-save-action (reads PoTemplateRow; remaps store_no → store_number at UPSERT)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "server-only config module (`import 'server-only'` guard at module head — mirrors shipments/_lib/server/template-config.ts)"
    - "`as const satisfies readonly T[]` pattern on 14-column array to preserve literal key types while type-checking against the interface"
    - "Pre-derived helper arrays (PO_HEADER_KEYS / LINE_ITEM_KEYS / REQUIRED_KEYS) built at module load via .filter().map() on the single source const"
    - "Template-shape type (PoTemplateRow) distinct from DB-shape type — remap happens at UPSERT boundary, documented via inline `// maps to ...` comment on the diverging field"

key-files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts
  modified: []

key-decisions:
  - "D-01: column shape is { key, header, required, scope, type }; type union is strict 3-value 'date' | 'number' | 'text'"
  - "D-02: user-facing Excel header cell text field is named `header` (NOT `label` as shipments sibling uses)"
  - "D-03: explicit exported PoTemplateColumn interface (not typeof-inferred) for stable downstream imports"
  - "D-04: PO_TEMPLATE_COLUMNS is 14-entry `as const` array; scope union is strictly 'po' | 'line' (no 'calculated' widening)"
  - "D-05: Total (Col O) represented as sibling const PO_TEMPLATE_CALCULATED_COLUMNS, NOT inside the 14-entry array"
  - "D-06: three pre-derived helper arrays exported (PO_HEADER_KEYS, LINE_ITEM_KEYS, REQUIRED_KEYS) to eliminate duplicated .filter().map() across Phases 37–40"
  - "D-07: PoTemplateRow.store_no carries inline comment `// maps to purchase_orders.store_number` — remap happens at Phase 41 UPSERT boundary"
  - "D-08: qty and unit_price typed as `number` (post-coercion shape — Phase 38 does the string → number conversion); 3 optional fields use `string | undefined` via `?`"

patterns-established:
  - "server-only typed config module: mirror shipments template-config.ts structure (import 'server-only' → exported interface → exported const array → JSDoc on exclusions)"
  - "as-const + satisfies readonly T[]: combines literal-type preservation with interface conformance checking on single-source const arrays"
  - "Template-shape vs DB-shape separation: file-level JSDoc on PoTemplateRow explicitly calls out that remap to DB columns happens at UPSERT boundary, with inline comments flagging divergent field names"

requirements-completed:
  - ENABLER-P33

# Metrics
duration: ~3 min
completed: 2026-04-22
---

# Phase 33 Plan 01: PO Template Column Config Summary

**Single source of truth for the 14-column Multi-PO upload template — typed config module exporting 7 named bindings consumed by milestone v1.10 Phases 34, 37, 38, 39, 40, 41 to eliminate column drift.**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-04-22T21:27:35Z
- **Completed:** 2026-04-22T21:30:16Z
- **Tasks:** 1
- **Files modified:** 1 (new)

## Accomplishments

- Created `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` (~106 lines)
- All 7 named exports present and correctly shaped per D-01..D-08
- Zero new TypeScript errors introduced (verified via `pnpm --filter web typecheck | grep po-template-config`)
- Zero lint errors/warnings on the new file (verified via direct `npx eslint` invocation)
- File guarded with `import 'server-only'` as first line — no client-bundle leak possible
- All downstream phases (34, 37, 38, 39, 40, 41) now have a stable, typed contract to import from

## The 7 Named Exports

1. **`PoTemplateColumn`** — interface `{ key: string; header: string; required: boolean; scope: 'po' | 'line'; type: 'date' | 'number' | 'text' }`
2. **`PO_TEMPLATE_COLUMNS`** — 14-entry `as const satisfies readonly PoTemplateColumn[]` array (8 po-scoped + 6 line-scoped)
3. **`PO_TEMPLATE_CALCULATED_COLUMNS`** — 1-entry sibling const for Col O Total `{ key, header, formula, fill }`
4. **`PoTemplateRow`** — post-coercion template row shape (14 fields: 11 required string, 2 required number, 3 optional string)
5. **`PO_HEADER_KEYS`** — 8 keys where `scope === 'po'` (derived)
6. **`LINE_ITEM_KEYS`** — 6 keys where `scope === 'line'` (derived)
7. **`REQUIRED_KEYS`** — 11 keys where `required === true` (derived)

## Verbatim 14-Column List (PO_TEMPLATE_COLUMNS)

**po-scoped (8 entries):**

| # | key | header | required | scope | type |
|---|-----|--------|----------|-------|------|
| 1 | `po_number` | `'PO Number *'` | true | po | text |
| 2 | `revision` | `'Revision'` | false | po | text |
| 3 | `order_date` | `'Order Date *'` | true | po | date |
| 4 | `store_name` | `'Store Name *'` | true | po | text |
| 5 | `store_no` | `'Store No *'` | true | po | text |
| 6 | `country` | `'Country *'` | true | po | text |
| 7 | `currency` | `'Currency *'` | true | po | text |
| 8 | `supplier` | `'Supplier *'` | true | po | text |

**line-scoped (6 entries):**

| # | key | header | required | scope | type |
|---|-----|--------|----------|-------|------|
| 9 | `item_no` | `'Item No *'` | true | line | text |
| 10 | `supplier_item_no` | `'Supplier Item No'` | false | line | text |
| 11 | `description` | `'Description *'` | true | line | text |
| 12 | `qty` | `'Qty *'` | true | line | number |
| 13 | `unit_price` | `'Unit Price *'` | true | line | number |
| 14 | `pick_warehouse` | `'Pick Warehouse'` | false | line | text |

**Col O (Total) — sibling const, not in the array:** `{ key: 'total', header: 'Total', formula: '=IF(Lx="","",Lx*Mx)', fill: 'grey' }` with `TODO(phase-34)` comment flagging row-indexed substitution strategy.

## How Each Locked Decision Was Honored

| Decision | Honored Via | Verified By |
|----------|-------------|-------------|
| **D-01** `{key, header, required, scope, type}` with `type: 'date' \| 'number' \| 'text'` | `PoTemplateColumn` interface at lines 18–24; `type` field is required (not optional) | `grep -q "'date' \| 'number' \| 'text'"` exits 0 |
| **D-02** Field named `header` (not `label`) | All 14 entries use `header:` | Visual inspection of PO_TEMPLATE_COLUMNS |
| **D-03** Explicit exported interface (not typeof-inferred) | `export interface PoTemplateColumn` | `grep -q "export interface PoTemplateColumn"` exits 0 |
| **D-04** 14-entry `as const`; scope union `'po' \| 'line'` strict | `] as const satisfies readonly PoTemplateColumn[];` and interface declares `scope: 'po' \| 'line'` | `grep -c "^  { key:"` returns 14; `grep -q "'calculated'"` returns non-zero (no match) |
| **D-05** Total as sibling const, not in the 14-entry array | `PO_TEMPLATE_CALCULATED_COLUMNS` separate const with single entry | `grep -q "export const PO_TEMPLATE_CALCULATED_COLUMNS"` exits 0; count remains 14 |
| **D-06** Three pre-derived helper arrays via `.filter().map()` on `PO_TEMPLATE_COLUMNS` | `PO_HEADER_KEYS`, `LINE_ITEM_KEYS`, `REQUIRED_KEYS` all derived at module load | Multiline grep of `PO_TEMPLATE_COLUMNS[\s\S]*?.filter` returns 3 matches |
| **D-07** `store_no` carries inline mapping comment | Line: `store_no: string; // maps to purchase_orders.store_number` | `grep -q "maps to purchase_orders.store_number"` exits 0 |
| **D-08** `qty: number`, `unit_price: number`, 3 optional string fields via `?` | Matches spec exactly | `grep -E "qty: number"`, `grep -E "unit_price: number"`, `grep -E "revision\?: string"`, `grep -E "supplier_item_no\?: string"`, `grep -E "pick_warehouse\?: string"` all exit 0 |

## Task Commits

1. **Task 1: Create po-template-config.ts with 7 exports** — `3099b03a` (feat)

**Plan metadata commit:** (to be appended after this SUMMARY lands on disk)

## Files Created/Modified

- **`apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts`** (NEW, 106 lines) — single source of truth for the Multi-PO upload template columns. 7 named exports, `import 'server-only'` guarded, zero external dependencies beyond the server-only side-effect import.

## Decisions Made

All 8 decisions were locked at context-gathering time (see `33-CONTEXT.md`) and were honored exactly. No runtime decisions were required during execution — the `<action>` block in the PLAN supplied verbatim column definitions that were copied without re-derivation.

## Deviations from Plan

None — plan executed exactly as written. All 8 locked decisions (D-01..D-08) implemented verbatim; all acceptance-criteria greps pass; commit message follows `feat(33-01):` convention; landed on `feat/trz13-multi-po-upload` as required.

## Issues Encountered

### Out-of-scope pre-existing typecheck errors (logged, not fixed)

`pnpm --filter web typecheck` surfaces 5 pre-existing errors in 4 files under `app/home/[account]/charge-templates/`. These errors exist on `feat/trz13-multi-po-upload` at commit `4778baf3` (before any Phase 33 work) and are entirely unrelated to `po-template-config.ts`. Per the SCOPE BOUNDARY rule, they are NOT auto-fixed in this plan — logged instead to `.planning/phases/33-po-template-column-config/deferred-items.md` with remediation recommendation.

**Confirmation the new file is clean:** `pnpm --filter web typecheck 2>&1 | grep po-template-config` returns no matches. Direct `npx eslint` on the new file exits 0 with zero findings.

## User Setup Required

None — no external service configuration required. Pure TypeScript config module; ships no runtime behavior until Phase 34 consumes it.

## Next Phase Readiness

- **Phase 34 (`po-template-generator`) is unblocked** — can now import `PO_TEMPLATE_COLUMNS`, `PO_TEMPLATE_CALCULATED_COLUMNS` to build the XLSX template.
- **Phases 37/38/39** can import `PO_TEMPLATE_COLUMNS`, `PO_HEADER_KEYS`, `LINE_ITEM_KEYS`, `REQUIRED_KEYS`, `PoTemplateRow` to wire the parser extract → validate → group pipeline.
- **Phase 41** can import `PoTemplateRow` and enforce the `store_no → store_number` remap at the UPSERT boundary (inline comment documents the mapping).
- **No blockers** for any downstream phase; the 7-export contract is stable and strictly typed.

## Self-Check: PASSED

**Files verified:**
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — FOUND (106 lines)
- [x] `.planning/phases/33-po-template-column-config/deferred-items.md` — FOUND

**Commits verified:**
- [x] `3099b03a` — FOUND on `feat/trz13-multi-po-upload`

**Acceptance-criteria greps:** all 20+ greps exit 0 (see commit 3099b03a verification log above).

**Build health:** `pnpm --filter web typecheck` produces zero new errors attributable to this file; `npx eslint` on the new file exits 0.

---
*Phase: 33-po-template-column-config*
*Completed: 2026-04-22*
