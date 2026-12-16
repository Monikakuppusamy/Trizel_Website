# Phase 39: Parser — Group by PO Number - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-24
**Phase:** 39-parser-group-by-po-number
**Areas discussed:** Header conflict semantics, Header source row, Warnings propagation to PO level, __no_po__ sentinel shape & rendering, parsePoUpload error surface

---

## Header conflict semantics

### Q1 — Equality check for header conflict detection

| Option | Description | Selected |
|--------|-------------|----------|
| Strict === on parsed values | Phase 38 already normalized; strict equality on parsed values is sufficient | ✓ |
| Case-insensitive + trim on text fields | Lowercase+trim text, strict for date/number; forgives casing drift | |
| Original raw cells, ignore parsed | Compare raw.cells directly; would misfire on date format variations | |

**User's choice:** Strict === on parsed values
**Notes:** Phase 38 D-12's normalization (uppercase currency, YYYY-MM-DD dates, trimmed text) makes strict equality the correct semantic check.

### Q2 — Which fields are checked for header conflict?

| Option | Description | Selected |
|--------|-------------|----------|
| 7 fields: all po-scoped except po_number | revision, order_date, store_name, store_no, country, currency, supplier | ✓ |
| 6 required fields only (skip optional revision) | Excludes revision; treats absence as not-conflict | |
| All 8 po-scoped fields incl. po_number | Pedantic invariant check | |

**User's choice:** 7 fields: all po-scoped except po_number
**Notes:** po_number is the grouping key; can't conflict with itself by construction.

### Q3 — Who does the conflict error attach to?

| Option | Description | Selected |
|--------|-------------|----------|
| Conflicting row N only, first row silent | Spec wording 'on row N'; minimum UI noise | ✓ |
| Both rows get an error | Both sides flagged; doubles error count | |
| PO-level error without row attribution | Cleanest for multi-row but loses 'where to look' | |

**User's choice:** Conflicting row N only, first row silent
**Notes:** Matches ROADMAP SC #4 wording verbatim.

### Q4 — Optional field absence: row 1 has revision='A', row 2 omits it — is that a conflict?

| Option | Description | Selected |
|--------|-------------|----------|
| Not a conflict — undefined treated as unspecified, first row wins | Common-case forgiving | ✓ |
| Is a conflict — all header values must be present consistently | Strict invariant | |
| Three-state: all absent fine, all same fine, mixed = conflict | Most permissive of all-absent + all-present | |

**User's choice:** Not a conflict
**Notes:** Users naturally fill optional fields on row 1 only; treating absence as conflict would spam errors.

---

## Header source row

### Q1 — Which row provides the canonical PO header?

| Option | Description | Selected |
|--------|-------------|----------|
| First row with parsed !== null wins | Header guaranteed fully-typed (PoTemplateRow); skips errored rows | ✓ |
| First row by rowNumber regardless of parsed | Even errored row 5 contributes raw cells | |
| First valid if any, else first row | Fallback chain | |

**User's choice:** First row with parsed !== null wins
**Notes:** Phase 38 D-10 invariant: parsed !== null guarantees fully-typed PoTemplateRow.

### Q2 — A PO group where ALL rows have parsed === null — what does the emitted ParsedPo look like?

| Option | Description | Selected |
|--------|-------------|----------|
| Empty header, no line_items, errors[] aggregated | Most consistent shape | ✓ |
| Synthesized partial header from first raw row | Best-effort header for display | |
| Don't emit a ParsedPo — flatten under __no_po__ | Loses PO grouping signal | |

**User's choice:** Empty header, no line_items, errors[] carries every row's RowErrors

### Q3 — Rows with parsed === null — do they contribute to line_items[]?

| Option | Description | Selected |
|--------|-------------|----------|
| No — errored rows go ONLY to errors[], never line_items[] | Spec SC #5; line_items stays fully-typed | ✓ |
| Add a separate 'erroredRows' array on ParsedPo | Richer UI display, extra field | |
| Include in line_items with looser type | Weakens Phase 41 invariant | |

**User's choice:** No — errored rows contribute ONLY to errors[]

### Q4 — Ordering of line_items[] in the emitted ParsedPo

| Option | Description | Selected |
|--------|-------------|----------|
| Preserve input rowNumber order | Matches user's spreadsheet | ✓ |
| Sort by item_no ascending | Logical but diverges from file order | |
| You decide | Discretion | |

**User's choice:** Preserve input rowNumber order

---

## Warnings propagation to PO level

### Q1 — How should ParsedPo carry warnings?

| Option | Description | Selected |
|--------|-------------|----------|
| ParsedPo has warnings[] alongside errors[] | Per-PO warnings: Array<{rowNumber, field, message}> | ✓ |
| Warnings stay at row level, not aggregated | UI must drill back into ValidatedRow | |
| Merge warnings into errors with severity flag | Single array; Phase 40 still has to branch | |

**User's choice:** ParsedPo has warnings[] alongside errors[]

### Q2 — Do PO-level warnings block the Confirm Upload button?

| Option | Description | Selected |
|--------|-------------|----------|
| No — warnings never block Confirm | Inherits Phase 38 D-13 | ✓ |
| Yes — warnings block too | Hard stop, contradicts Phase 38 D-13 | |

**User's choice:** No — warnings never block Confirm

### Q3 — Warnings from errored rows (parsed === null but flagged a warning) — include them?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, include all warnings regardless of parsed status | Carries independent signal | ✓ |
| No, drop warnings from rows where parsed === null | Hides info from user | |

**User's choice:** Yes, include all warnings regardless of parsed status

### Q4 — Should header conflict detection emit warnings or errors?

| Option | Description | Selected |
|--------|-------------|----------|
| Errors — conflicts block Confirm for that PO | ROADMAP SC #4 'row-scoped errors' | ✓ |
| Warnings — non-blocking, first row wins silently | Softer but risks losing user intent | |

**User's choice:** Errors — conflicts block Confirm for that PO

---

## __no_po__ sentinel shape & rendering

### Q1 — What triggers __no_po__ bucket membership?

| Option | Description | Selected |
|--------|-------------|----------|
| raw.cells.po_number === undefined — literal absence | SC #5 wording 'if present, else sentinel' | ✓ |
| Any parsed=null row where po_number couldn't be used | Broader, blurs invariant | |
| Only rows where po_number itself was the failing field | Narrowest | |

**User's choice:** raw.cells.po_number === undefined — literal absence

### Q2 — ParsedPo.po_number value when the entry is the __no_po__ bucket

| Option | Description | Selected |
|--------|-------------|----------|
| Literal string '__no_po__' | Sentinel key; po_number stays plain string | ✓ |
| Empty string '' | Ambiguous with PO literally named empty | |
| null, widening po_number to string | null | Type widens; breaks downstream | |

**User's choice:** Literal string '__no_po__'

### Q3 — Zero rows fall under __no_po__ — does the output array still include one?

| Option | Description | Selected |
|--------|-------------|----------|
| No, omit __no_po__ entry when it has no rows | Canonical, non-redundant | ✓ |
| Always emit __no_po__ as last entry, possibly empty | Predictable slot, adds noise | |

**User's choice:** No, omit __no_po__ entry when it has no rows

### Q4 — Where does __no_po__ sort in the output ParsedPo[]?

| Option | Description | Selected |
|--------|-------------|----------|
| Last — after all real POs | Real POs first; orphans at bottom | ✓ |
| In natural encounter order (by first row's rowNumber) | First if first row had no po_number | |
| First — surface errors prominently | Forces problems to top | |

**User's choice:** Last — after all real POs

---

## parsePoUpload error surface

### Q1 — How does parsePoUpload surface extract-step errors?

| Option | Description | Selected |
|--------|-------------|----------|
| Propagate throw unchanged — Phase 40 wraps in try/catch | Cleanest types | ✓ |
| Widen signature to Promise<{pos: ParsedPo[]; fileError?: string}> | Deviates from spec | |
| Convert throw to a synthetic __file_error__ ParsedPo | Adds second sentinel value | |

**User's choice:** Propagate throw unchanged — Phase 40 wraps in try/catch

### Q2 — parsePoUpload export posture — how does the UI reach it?

| Option | Description | Selected |
|--------|-------------|----------|
| Plain async function (no 'use server'); Phase 40 wraps it | Buffer can't cross RPC; per Phase 37 D-07 convention | ✓ |
| Add 'use server' to parsePoUpload itself, accept File | Changes signature | |
| Don't export at all; inline composition in Phase 40 | Breaks SC #6 'single entry point' | |

**User's choice:** Plain async function (no 'use server'); Phase 40 wraps it in a FormData-accepting action

### Q3 — Error message style for caught-then-rethrown file errors

| Option | Description | Selected |
|--------|-------------|----------|
| Preserve Phase 37 error distinctions; Phase 40 maps to UI messages | Parser owns failure mode; UI owns wording | ✓ |
| Collapse to single generic 'Unable to read file' | Simpler UI, loses distinction | |
| Convert to user-friendly strings inside parsePoUpload | Couples parser to UX wording | |

**User's choice:** Preserve Phase 37 error distinctions; Phase 40 maps to UI

---

## Claude's Discretion

The following implementation details were intentionally left to Claude at plan-phase / execute-phase:

- Internal grouping data structure: Map vs Record (recommended Map for insertion-order)
- Real-PO ordering: first-encountered (achieved via Map insertion order on first push)
- Helper decomposition inside `groupByPoNumber` (recommended single function <60 LOC, split if >80)
- Error widening ergonomics: spread pattern `{rowNumber, ...err}` vs helper function
- Unit test fixture strategy: ValidatedRow literals vs running validateRow on synthetic RawRows (recommended literals)
- Whether to add an integration test for `parsePoUpload` end-to-end (recommended yes if time permits)

## Deferred Ideas

The following came up during analysis but were ruled out of Phase 39 scope:

- Enriched header resolution (most-frequent value across rows) — spec says first row wins
- PO-level severity aggregation field on ParsedPo — Phase 40 computes trivially
- PO number format validation (Lovisa `LOV*` prefix) — belongs in Phase 41 DB CHECK
- Streaming grouping for very large files — file size cap at 10 MiB
- Auto-fix conflict resolution (whitespace-only diffs) — Phase 38 trim already handles
- Multiple __no_po__ sub-buckets by error type — single aggregate is enough
- Warnings-only confirmation modal — contradicts Phase 38 D-13
- Locale-aware sentinel label — i18n is deferred app-wide
