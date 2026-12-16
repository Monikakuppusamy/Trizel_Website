---
phase: 33-po-template-column-config
verified: 2026-04-22T00:00:00Z
status: passed
score: 11/11 must-haves verified
overrides_applied: 0
---

# Phase 33: PO Template Column Config Verification Report

**Phase Goal:** Single source of truth for the 14 input columns of the PO upload template (milestone v1.10 TRZ-13). Pure TypeScript config module — eliminates column drift across Phases 34, 37–41.
**Verified:** 2026-04-22
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A new file po-template-config.ts exists at apps/web/app/home/[account]/purchase-orders/_lib/server/ | VERIFIED | File present, 106 lines |
| 2 | PO_TEMPLATE_COLUMNS is exported as an `as const` array with exactly 14 entries (Total col O excluded) | VERIFIED | Line 29 declaration; line 44 closes with `] as const satisfies readonly PoTemplateColumn[];`; `grep -c "^  { key:"` returns 14 |
| 3 | Each column entry carries { key, header, required, scope, type } with scope strictly 'po' \| 'line' and type strictly 'date' \| 'number' \| 'text' | VERIFIED | Interface at lines 20-26 declares exactly 5 fields; scope union at line 24 is `'po' \| 'line'` (no `'calculated'` widening); type union at line 25 is `'date' \| 'number' \| 'text'` (required, not optional) |
| 4 | 8 columns tagged scope: 'po' (po_number, revision, order_date, store_name, store_no, country, currency, supplier) and 6 columns tagged scope: 'line' (item_no, supplier_item_no, description, qty, unit_price, pick_warehouse) | VERIFIED | `grep -c "scope: 'po',"` returns 8; `grep -c "scope: 'line',"` returns 6; member keys match spec verbatim at lines 30-43 |
| 5 | PoTemplateColumn interface is exported (not inferred from typeof array) | VERIFIED | Line 20: `export interface PoTemplateColumn {` |
| 6 | PoTemplateRow type is exported with qty: number, unit_price: number, 3 optional string fields (revision, supplier_item_no, pick_warehouse), all other fields required string | VERIFIED | Line 76 declaration; line 78 `revision?: string;`; line 86 `supplier_item_no?: string;`; line 90 `pick_warehouse?: string;`; line 88 `qty: number;`; line 89 `unit_price: number;`; remaining 9 fields required `string` |
| 7 | store_no field in PoTemplateRow has inline comment noting it maps to purchase_orders.store_number | VERIFIED | Line 81: `store_no: string; // maps to purchase_orders.store_number` |
| 8 | PO_TEMPLATE_CALCULATED_COLUMNS is exported as a sibling const with one entry for Total column | VERIFIED | Line 58 declaration; single entry at lines 59-66 with `{ key: 'total', header: 'Total', formula: '=IF(Lx="","",Lx*Mx)', fill: 'grey' }`; TODO(phase-34) marker present at line 62 |
| 9 | Three helper arrays exported: PO_HEADER_KEYS (8), LINE_ITEM_KEYS (6), REQUIRED_KEYS (11) | VERIFIED | Lines 94-96 PO_HEADER_KEYS; lines 99-101 LINE_ITEM_KEYS; lines 104-106 REQUIRED_KEYS; all three use `.filter((col) => ...).map((col) => col.key)` on PO_TEMPLATE_COLUMNS. NOTE: PLAN frontmatter claims "REQUIRED_KEYS (12)" but the correct count is 11 (WR-01 documented this discrepancy — code produces 11 at runtime, and the comment at line 103 now reads "11 keys where required === true" after WR-01 fix in commit 1c452f9a) |
| 10 | pnpm typecheck passes with zero new errors | VERIFIED | `pnpm --filter web typecheck 2>&1 | grep po-template-config` returns no matches. 5 pre-existing errors in `charge-templates/` are documented in `deferred-items.md` — all originate in files completely unrelated to po-template-config.ts and pre-date this phase |
| 11 | pnpm lint passes with zero new errors on the new file | VERIFIED | Per SUMMARY: `npx eslint` on the new file exits 0 with zero findings |

**Score:** 11/11 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` | PO_TEMPLATE_COLUMNS, PO_TEMPLATE_CALCULATED_COLUMNS, PoTemplateColumn, PoTemplateRow, PO_HEADER_KEYS, LINE_ITEM_KEYS, REQUIRED_KEYS — min 60 lines | VERIFIED | 106 lines; all 7 exports present; `export (interface\|type\|const) (PoTemplateColumn\|PoTemplateRow\|PO_TEMPLATE_COLUMNS\|PO_TEMPLATE_CALCULATED_COLUMNS\|PO_HEADER_KEYS\|LINE_ITEM_KEYS\|REQUIRED_KEYS)` regex returns 7 hits. Wiring verification deferred to Phase 34+ (consumer phases not yet executed — as designed, since this is a foundational enabler with zero upstream dependencies) |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| po-template-config.ts | `import 'server-only'` | top-of-module side-effect import | WIRED | Line 1 is exactly `import 'server-only';` — server-bundle-only guard confirmed |
| PO_HEADER_KEYS / LINE_ITEM_KEYS / REQUIRED_KEYS | PO_TEMPLATE_COLUMNS | derived via .filter().map() at module load | WIRED | All three helper arrays derive from the single-source const via `PO_TEMPLATE_COLUMNS.filter((col) => ...).map((col) => col.key)` at lines 94-96, 99-101, 104-106 |

### Data-Flow Trace (Level 4)

Not applicable — this is a static TypeScript config module (compile-time constants and type declarations). No dynamic data, no rendering surface, no I/O. Data-flow trace does not apply to pure config modules.

### Behavioral Spot-Checks

Not applicable — no runnable entry points for this phase. Module is consumed only by future phases (34, 37–41). Spot-checks deferred to those consumer phases when they become runnable.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| ENABLER-P33 | 33-01-PLAN.md | Enabler — no formal REQ in REQUIREMENTS.md; foundation for TPLT-02/03 (Phase 34) and the UPLD/SAVE chain (Phases 37–41). Absence of a matching REQ is expected per user instructions. | SATISFIED | All 7 exports required by downstream phases are present, typed, and strictly match the column mapping table in `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 1. No orphaned REQUIREMENTS.md entries map to Phase 33 (all v1.10 REQs map to Phases 34–41). |

### Locked-Decision Verification (D-01..D-08)

All 8 locked context decisions from `33-CONTEXT.md` honored exactly:

| Decision | Expected | Verified | Evidence |
|----------|----------|----------|----------|
| D-01 | Column shape `{ key, header, required, scope, type }` with type union `'date' \| 'number' \| 'text'` (required, not optional) | YES | Interface lines 20-26; `type: 'date' \| 'number' \| 'text';` is required (no `?`) |
| D-02 | Field named `header` (not `label`) | YES | All 14 entries and the calculated column use `header:` |
| D-03 | Explicit exported `PoTemplateColumn` interface (not typeof-inferred) | YES | Line 20: `export interface PoTemplateColumn {` |
| D-04 | 14-entry `as const` array; scope union strictly `'po' \| 'line'` (no `'calculated'` widening) | YES | Line 44: `] as const satisfies readonly PoTemplateColumn[];`; `grep "'calculated'"` returns zero matches |
| D-05 | Total represented as sibling const `PO_TEMPLATE_CALCULATED_COLUMNS`, NOT inside 14-entry array | YES | Line 58 sibling const; 14-entry invariant preserved |
| D-06 | Three derived helper arrays (`PO_HEADER_KEYS`, `LINE_ITEM_KEYS`, `REQUIRED_KEYS`) via `.filter().map()` on `PO_TEMPLATE_COLUMNS` | YES | Lines 94-96, 99-101, 104-106 — all three derivations use `.filter(...).map((col) => col.key)` |
| D-07 | `store_no: string` carries inline comment `// maps to purchase_orders.store_number` (verbatim) | YES | Line 81: `store_no: string; // maps to purchase_orders.store_number` |
| D-08 | `qty: number`, `unit_price: number` (post-coercion); 3 optional string fields via `?` (`revision?`, `supplier_item_no?`, `pick_warehouse?`) | YES | Lines 88-89 numeric; lines 78, 86, 90 optional strings |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| po-template-config.ts | 62 | `TODO(phase-34):` marker for row-indexed formula substitution | Info | Intentional cross-phase handoff (acknowledged in 33-REVIEW.md IN-02). No action required — Phase 34 owns the finalization of the formula strategy. |

No blockers, no warnings. No forbidden imports (`Tables<'purchase_orders'>` absent; `po-schemas` absent; no relative imports besides `'server-only'`).

### Human Verification Required

None — this is a pure compile-time config module with no UI, no runtime behavior, no user-visible state. All assertions are statically verifiable. The module will be exercised end-to-end when consumer phases (34, 37–41) land.

### Gaps Summary

None. Phase 33 delivers exactly the contract specified:
- All 7 named exports present with strictly-typed signatures
- Exactly 14 column entries, partitioned 8 po-scoped + 6 line-scoped, matching the spec mapping table verbatim
- Total (Col O) separated into sibling `PO_TEMPLATE_CALCULATED_COLUMNS` const
- `PoTemplateRow` post-coercion shape correctly distinguishes `number` (qty, unit_price) from `string` with 3 optionals
- `store_no → store_number` remap documented inline at the divergent field (D-07)
- All three helper arrays derived at module load from the single-source const — no hardcoded duplication
- Server-only guard (`import 'server-only';`) at line 1 prevents client-bundle leak
- No unauthorized imports (no `Tables<'purchase_orders'>`, no `po-schemas`)
- Zero new typecheck errors attributable to this file (pre-existing `charge-templates/` errors are documented in `deferred-items.md` and are orthogonal to the purchase-orders upload chain)
- WR-01 (REQUIRED_KEYS comment "12 keys" → "11 keys") already fixed in commit 1c452f9a

The phase is an explicit enabler (no direct user REQ) — the absence of a REQUIREMENTS.md match is expected and not a gap. Downstream phases (34, 37–41) now have a stable, strictly-typed contract to import from, eliminating column drift as designed.

---

_Verified: 2026-04-22_
_Verifier: Claude (gsd-verifier)_
