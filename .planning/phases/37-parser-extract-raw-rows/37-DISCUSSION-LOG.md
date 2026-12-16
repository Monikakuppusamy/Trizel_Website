# Phase 37: Parser — Extract Raw Rows - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-24
**Phase:** 37-parser-extract-raw-rows
**Areas discussed:** XLSX library choice, Blank row definition, Sheet selection strategy, Malformed-file error surface

---

## Area Selection

| Option | Description | Selected |
|--------|-------------|----------|
| XLSX library choice | `xlsx` (in use by po-parser.ts) vs `exceljs` (in use by po-template-generator.ts). Both in package.json. | ✓ |
| Blank row definition | Strict (null/undefined only) vs lenient (whitespace-only counts as empty). | ✓ |
| Sheet selection strategy | Index-0 only vs by-name with fallback vs strict by-name. | ✓ |
| Malformed-file error surface | Throw on structural failures, silent [], or structured result. | ✓ |

**User's choice:** All four areas selected. Upfront note: "Use XLSX as the library."

**Notes:** User pre-decided the library question in their selection response, collapsing the first question to a no-alternative lock. The remaining three were asked in a batched AskUserQuestion.

---

## XLSX Library Choice

| Option | Description | Selected |
|--------|-------------|----------|
| `xlsx` (0.18.5) | Already used by po-parser.ts for the single-PO flow. Smaller, faster read path. Read-side consistency within the PO module. | ✓ |
| `exceljs` (4.4.0) | Already used by po-template-generator.ts (Phase 34's writer). Actively maintained. Native JS Date returns. | |

**User's choice:** `xlsx`.

**Notes:** User locked this in the area-selection response before the second AskUserQuestion fired. Rationale captured in D-01: read-path consistency with the existing single-PO `po-parser.ts`, smaller footprint, team familiarity. `exceljs` remains the writer library (Phase 34) — asymmetric read/write libraries are an acceptable tradeoff given they operate on different phases of the pipeline.

---

## Blank Row Definition

| Option | Description | Selected |
|--------|-------------|----------|
| Lenient — treat whitespace-only as empty (Recommended) | Null, undefined, or trimmed-empty string counts as empty. A stray space doesn't resurrect the row as a data row. | ✓ |
| Strict — only null/undefined cells count as empty | Matches spec wording literally. `' '` is a populated cell → downstream errors for accidental whitespace. | |
| xlsx-library native | Defer to `sheet_to_json({defval:''})` semantics with a post-strip. | |

**User's choice:** Lenient — treat whitespace-only as empty.

**Notes:** Captured as D-03 in CONTEXT.md. The check runs over the 14 `PO_TEMPLATE_COLUMNS` keys; Col O "Total" is NOT part of the emptiness check (a row where only the calculated Total has a value is still a blank row).

---

## Sheet Selection Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| By name 'Template' with index-0 fallback (Recommended) | Hardens against users who drag Instructions or Legend to the front of their copy. ~5 lines defensive code. | ✓ |
| Index 0 only (spec verbatim) | Simplest. Fails silently if user reorders sheets. | |
| By name 'Template' only, throw if missing | Strictest. Punishes users who rename their local copy. | |

**User's choice:** By name 'Template' with index-0 fallback.

**Notes:** Captured as D-02 in CONTEXT.md. The literal sheet name `'Template'` comes from `po-template-generator.ts:41` (`MAIN_SHEET_NAME = 'Template'`). If both the named lookup AND index 0 miss (empty workbook), that's a structural failure per D-04.

---

## Malformed-File Error Surface

| Option | Description | Selected |
|--------|-------------|----------|
| Throw on structural failures, return [] on zero data rows (Recommended) | Invalid xlsx / missing sheet → throw. Valid xlsx with no data rows → []. Two distinguishable UX states for Phase 40. | ✓ |
| Throw on everything abnormal | Simpler return type but conflates "can't parse" and "file is empty". | |
| Return [] silently for everything | Simplest signature, but Phase 40 UI can't differentiate corrupted file from empty template. | |

**User's choice:** Throw on structural failures, return [] on zero data rows.

**Notes:** Captured as D-04 in CONTEXT.md. Phase 39's `parsePoUpload()` wraps this in a try/catch for UI consumption. Specific cases:
- `XLSX.read` throws → rethrow (or wrap with `{ cause }`).
- No `Template` sheet AND no index-0 sheet → `throw new Error('Workbook has no sheets')`.
- Valid xlsx with zero rows past row 4 → return `[]`.
- Sheet with only blank intermediate rows (all D-03-filtered) → return `[]`.

---

## Claude's Discretion

- Exact `XLSX.read()` options (recommended: `{ type: 'buffer', cellDates: true, cellNF: false, cellFormula: false }`).
- Error wrapping style (rethrow, `{ cause }`, or named `PoParseError` class — any is fine).
- Cell-reading helper shape (private `getRawCell(ws, row, col): unknown` vs inline `ws[encode_cell({r,c})]?.v`).
- Where `RawRow` type is declared (recommend `po-upload-actions.ts` alongside `extractPoRows`).
- Whether to ship a unit test in Phase 37 (strongly recommended, built via `generatePoTemplate` in-memory fixture).

## Deferred Ideas

- Header row validation (check row 4 cell text matches `PO_TEMPLATE_COLUMNS[i].header`).
- Multi-sheet workbook warning (user added extra sheets).
- Row-level telemetry (log file_bytes, data_rows, blank_rows_skipped).
- Column-letter field on `PO_TEMPLATE_COLUMNS` entries.
- Streaming extraction for large files (>10k rows).
- `.xls` legacy support.
