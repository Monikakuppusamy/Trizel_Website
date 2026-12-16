# Phase 38: Parser — Row-Level Validation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-24
**Phase:** 38-parser-row-level-validation
**Areas discussed:** Date parser reuse strategy, Numeric coercion rules, Warning channel for currency, Error shape & message conventions

---

## Area Selection

| Option | Description | Selected |
|--------|-------------|----------|
| Date parser reuse strategy | Existing rate-card parser is private; Phase 38 needs two new format variants (DD-Mon-YYYY, DD-Mon) | ✓ |
| Numeric coercion rules (qty / unit_price) | Accept native number + string; reject formatted strings; rules for 0, decimals, negatives | ✓ |
| Warning channel for currency (ISO 4217) | Spec says warn-not-block but ValidatedRow only has errors[]; normalize casing? | ✓ |
| Error shape & message conventions | field key vs header label, message style, composition, parsed:null rule | ✓ |

**User's choice:** All four areas selected (multi-select).

---

## Date parser reuse strategy

### Q1: Where should the date parser for order_date live?

| Option | Description | Selected |
|--------|-------------|----------|
| Extract to shared util | Move to apps/web/lib/utils/date-parse.ts, export parseTemplateDate; rate-card + PO both import | ✓ |
| Private helper in po-upload-actions.ts | Copy formats into po-upload-actions.ts locally; no refactor to rate-cards | |
| New helper in purchase-orders/_lib/server/ | date-parse.ts scoped to purchase-orders module only | |

**User's choice:** Extract to shared util.
**Notes:** Recommended option. Matches the spec's "reuse TRZ-20 parser" intent literally and avoids two parsers drifting.

### Q2: Phase 38 needs DD-Mon-YYYY and DD-Mon formats the rate-card parser doesn't handle. How to cover them?

| Option | Description | Selected |
|--------|-------------|----------|
| Extend the shared parser | Add branches for DD-Mon-YYYY and DD-Mon directly in the shared util | ✓ |
| Handle new formats as a pre-pass | validateRow normalizes new formats before calling the base parser | |

**User's choice:** Extend the shared parser.
**Notes:** Recommended option. Keeps parsing logic in one place.

### Q3: RawRow cells can already be native JS Date objects (xlsx cellDates:true). How should validateRow handle date cells?

| Option | Description | Selected |
|--------|-------------|----------|
| Bypass string parser for Date | instanceof Date check; format directly to YYYY-MM-DD via local-tz extraction | ✓ |
| Always stringify and re-parse | Coerce Date → string and run through string parser | |

**User's choice:** Bypass string parser for Date.
**Notes:** Recommended option. Avoids timezone round-trip on cells xlsx already parsed correctly.

### Q4: DD-Mon has no year. What year should it default to when parsing?

| Option | Description | Selected |
|--------|-------------|----------|
| Current calendar year | new Date().getFullYear() | ✓ |
| Reject and error | Treat missing-year as error — contradicts spec listing DD-Mon as accepted | |
| Fiscal year / configurable | Account-specific fiscal year or derive from PO number | |

**User's choice:** Current calendar year.
**Notes:** Recommended option. User's answer later paired with the warning channel decision to surface the imputation via a warning (see Area C Q4).

---

## Numeric coercion rules

### Q1: For qty: what input shapes should be accepted, and what's the validity rule?

| Option | Description | Selected |
|--------|-------------|----------|
| Native number + integer string, strict positive | Accept number and /^\d+$/ strings; must be > 0, no decimals | ✓ |
| Permissive — round decimals to integer | Accept and round 1.5 → 2 | |
| Allow qty = 0 | Treat 0 as valid qty | |

**User's choice:** Native number + integer string, strict positive.

### Q2: For unit_price: what input shapes and validity?

| Option | Description | Selected |
|--------|-------------|----------|
| Native number + decimal string, non-negative | Accept number and /^\d+(\.\d+)?$/ strings; ≥ 0 allowed | ✓ |
| Same as qty but allow decimals | Reject 0 | |
| Strict positive (reject zero) | Clean semantics but contradicts spec's "non-negative" | |

**User's choice:** Native number + decimal string, non-negative.

### Q3: What about formatted numeric strings in the cell? (e.g. '1,000', '$100.50', '100 USD', '1.5e3')

| Option | Description | Selected |
|--------|-------------|----------|
| Reject all formatted strings | Whitelist only /^-?\d+(\.\d+)?$/ after trim; formatted → error | ✓ |
| Strip commas and currency symbols | More forgiving; risk of EU thousands-separator ambiguity | |

**User's choice:** Reject all formatted strings.

### Q4: How to detect 'missing' vs 'wrong type' for required numeric fields?

| Option | Description | Selected |
|--------|-------------|----------|
| undefined = missing; other junk = type error | Distinct messages: 'Missing Qty' vs 'Qty must be a positive integer' | ✓ |
| Any parse failure = missing | Conflate empty and type-invalid as 'Missing' | |

**User's choice:** undefined = missing; other junk = type error.

---

## Warning channel for currency

### Q1: How should non-blocking currency warnings flow through the pipeline?

| Option | Description | Selected |
|--------|-------------|----------|
| Add `warnings: RowError[]` field to ValidatedRow | Separate array, clean UI wiring | ✓ |
| Add severity discriminator on RowError | Single array, filter by severity | |
| Silent normalize + console.warn only | No user-facing surfacing | |

**User's choice:** Add warnings: RowError[] field to ValidatedRow.

### Q2: If currency cell is 'usd' or 'Usd' (valid code, wrong case), what should happen?

| Option | Description | Selected |
|--------|-------------|----------|
| Normalize to uppercase silently, no warning | toUpperCase() then check /^[A-Z]{3}$/ | ✓ |
| Normalize AND warn | Uppercase + emit 'should be uppercase' warning | |
| Reject lowercase as error | Strict ISO 4217 interpretation | |

**User's choice:** Normalize to uppercase silently, no warning.

### Q3: Does a warning-only row still produce a populated parsed?

| Option | Description | Selected |
|--------|-------------|----------|
| Warnings don't block parsed | Matches spec's "warn only, not block" | ✓ |
| Any warning forces parsed:null | Overly cautious, contradicts spec | |

**User's choice:** Warnings don't block parsed.

### Q4: Any other non-blocking signals worth routing through the warning channel now?

| Option | Description | Selected |
|--------|-------------|----------|
| Currency only for Phase 38 | Spec explicitly lists currency as sole warning case | |
| Also warn for DD-Mon imputed year | Extra helpful for year-end uploads | ✓ |

**User's choice:** Also warn for DD-Mon imputed year.
**Notes:** User chose to extend the warning channel beyond the spec. This pairs with Area A Q4 — when DD-Mon is parsed, the imputed year surfaces as a warning so users can sanity-check.

---

## Error shape & message conventions

### Q1: What goes in RowError.field — the internal key or the user-facing column header?

| Option | Description | Selected |
|--------|-------------|----------|
| Raw key, Phase 40 maps to header | field: 'order_date'; UI looks up header at render time | ✓ |
| Human header string directly | field: 'Order Date *'; couples validator to config labels | |
| Both — add a label alongside field | Most explicit; adds width to every error | |

**User's choice:** Raw key, Phase 40 maps to header.

### Q2: What tone/style for message strings?

| Option | Description | Selected |
|--------|-------------|----------|
| Problem-first, concise | 'Missing Order Date', 'Qty must be a positive integer' | ✓ |
| Full sentence, imperative | 'Please enter an Order Date' | |
| Include the bad value | 'Invalid qty: "abc" (must be a positive integer)' | |

**User's choice:** Problem-first, concise.

### Q3: When qty is both missing AND also flagged by a second check, what should errors contain?

| Option | Description | Selected |
|--------|-------------|----------|
| One error per field, stop at first failure | Cleanest UX, cheap implementation | ✓ |
| Collect all failures per field | More complete, may duplicate-look for same cell | |

**User's choice:** One error per field, stop at first failure.

### Q4: When should `parsed: null` be returned?

| Option | Description | Selected |
|--------|-------------|----------|
| Any required-field problem — missing OR type-invalid | Covers present-but-uncoercable required cells | ✓ |
| Strict spec: only missing required → null | Literal spec; would pass malformed rows to Phase 41 | |
| Any error at all → null | Strictest; blocks POs over optional-field type errors | |

**User's choice:** Any required-field problem — missing OR type-invalid.

---

## Claude's Discretion

No areas were explicitly delegated to Claude in this discussion — every question got a concrete user selection. The Claude's Discretion list in CONTEXT.md covers smaller implementation shapes (regex style, helper layout, test file granularity, import-swap commit ordering) that didn't surface as gray areas requiring user input.

## Deferred Ideas

Ideas that came up during discussion or were noted for future phases:
- Locale-aware date parsing (MM/DD/YYYY for US) — not needed until US customer onboards.
- Comma / currency-symbol tolerance for numeric inputs — revisit if UAT shows it's a recurring support ticket.
- Server-side validation telemetry — deferred to Phase 41 where the confirm action has richest context.
- Cross-field consistency checks (date in past, store_no matches store_name) — belong in Phase 39 or Phase 41, not row-local Phase 38.
- PO number prefix enforcement (LOV…) — revisit only if Lovisa operations requires it, probably Phase 39 or DB CHECK.
- i18n of error messages — deferred until Phase 40's UI drives the i18n story.
