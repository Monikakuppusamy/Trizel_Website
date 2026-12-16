# Phase 33: PO Template Column Config - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-22
**Phase:** 33-po-template-column-config
**Areas discussed:** Column type hints, Total column representation, Field naming, Helper exports

---

## Gray area selection

| Option | Description | Selected |
|--------|-------------|----------|
| Column type hints (date/number/text) | Whether to add `type: 'date' \| 'number' \| 'text'` alongside scope so Phase 34 (XLSX gen) and Phase 38 (validator) don't re-derive per-key rules. Mirror shipments pattern. | ✓ |
| Total column (col O) representation | Whether Total lives fully out of `PO_TEMPLATE_COLUMNS` (14 entries per spec), in a sibling const, or as a 15th entry with `scope: 'calculated'`. | ✓ |
| Field naming — `header` vs `label` | Whether user-facing column title field is `header` (spec verbatim) or `label` (shipments template-config alignment). | ✓ |
| Helper exports (required/po/line arrays) | Whether Phase 33 ships pre-derived const arrays, helper functions, or nothing — leaving consumers to filter inline. | ✓ |

**User's choice:** All four areas selected for discussion.

---

## Column type hints (date/number/text)

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, narrow union | `type: 'date' \| 'number' \| 'text'`. order_date → date; qty + unit_price → number; rest → text. Matches shipments pattern. Phase 34 and Phase 38 dispatch off it. | ✓ |
| No — keep spec shape exact | Stay with `{key, header, required, scope}`. Phase 34 and Phase 38 each maintain per-key switches. | |
| Yes, but store format hints instead | Richer: `'date' \| 'integer' \| 'decimal' \| 'text' \| 'currency_code'`. Larger surface area; shorter validator. | |

**User's choice:** Yes, narrow union
**Notes:** Locked — `type: 'date' | 'number' | 'text'` on every entry in `PO_TEMPLATE_COLUMNS`. Rationale: single source of truth for "what kind of value is this" — both the XLSX cell formatter (Phase 34) and the validator coercion (Phase 38) dispatch off this field instead of maintaining parallel per-key rules.

---

## Total column (col O) representation

| Option | Description | Selected |
|--------|-------------|----------|
| Keep Total fully out (spec default) | 14 entries exactly. Phase 34 hardcodes Total header/fill/formula. Matches spec SC verbatim. | |
| Sibling const: PO_TEMPLATE_CALCULATED_COLUMNS | Export second tiny const `{key, header, formula, fill}`. Phase 34 reads both; parsers 37–39 only read the first. Spec's "exactly 14 entries" preserved. | ✓ |
| Single array with scope: 'calculated' | Widen scope to `'po' \| 'line' \| 'calculated'`, Total becomes 15th entry. Breaks spec SC; forces filter on every parser pass. | |

**User's choice:** Sibling const: PO_TEMPLATE_CALCULATED_COLUMNS
**Notes:** Locked — Total's styling + formula metadata lives in config (no magic in Phase 34's XLSX generator) but stays outside the 14-entry input array. `PO_TEMPLATE_COLUMNS.length === 14` remains structurally true per spec success criterion D-01.

---

## Field naming — `header` vs `label`

| Option | Description | Selected |
|--------|-------------|----------|
| `header` (spec verbatim) | Matches spec SC D-02 exactly. Reads more accurately for XLSX context — the value is the literal Excel header cell text including ` *` marker. | |
| `label` (shipments alignment) | Rename to match shipments. Codebase consistency; contradicts spec as written. | |
| `header` + shared PoTemplateColumn interface | Use `header` per spec AND export explicit `PoTemplateColumn` TS interface. Gives future consumers a typed symbol to import. | ✓ |

**User's choice:** `header` + shared PoTemplateColumn interface
**Notes:** Locked — field named `header`, AND export `PoTemplateColumn` interface alongside `PO_TEMPLATE_COLUMNS`. Phase 34 and downstream phases import the interface by name rather than deriving `typeof PO_TEMPLATE_COLUMNS[number]`. Mirrors shipments' `TemplateColumn` export convention.

---

## Helper exports (required/po/line arrays)

| Option | Description | Selected |
|--------|-------------|----------|
| Pre-derived const arrays | Export `PO_HEADER_KEYS`, `LINE_ITEM_KEYS`, `REQUIRED_KEYS` as readonly const arrays built from `PO_TEMPLATE_COLUMNS`. Zero-cost, typed. | ✓ |
| Helper functions | `getKeysByScope(scope)`, `getRequiredKeys()`. More flexible but function-call noise and each consumer must remember helpers exist. | |
| No helpers — each consumer filters | Keep config minimal. Same filter repeated across 3–4 downstream files. | |

**User's choice:** Pre-derived const arrays
**Notes:** Locked — ship `PO_HEADER_KEYS` (8 entries), `LINE_ITEM_KEYS` (6 entries), and `REQUIRED_KEYS` (12 entries) alongside `PO_TEMPLATE_COLUMNS`. Each downstream phase imports the exact slice it needs; no duplicated `.filter().map()` logic across Phases 37–40.

---

## Claude's Discretion

- Exact column letter substitution strategy for the Total formula across 20 pre-filled rows — Phase 34 decides at plan time (template literal vs row-index substitution per row).
- Whether to include JSDoc `@see` links back to the GSD spec Phase 1 — stylistic.
- `as const` vs satisfies-pattern on helper arrays — Claude picks `as const` to preserve literal-type inference for downstream consumers.

## Deferred Ideas

- `columnLetter` field on each entry (e.g. `'A'`, `'B'`) — can be derived from array index; revisit if Phase 34 Total-formula wiring gets messy.
- Format-rich type hints (`'integer' | 'decimal' | 'currency_code' | 'iso_4217'`) — Phase 38 can solve these with regex; no config-level metadata needed yet.
- i18n keys on headers — no current Trizel i18n strategy for template files (shipments template is also English-only).
- Zod schema for `PoTemplateRow` — co-located runtime validation; lives with Phase 38 validator, not in Phase 33 config.
