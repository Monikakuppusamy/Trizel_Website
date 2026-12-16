import 'server-only';

import * as XLSX from 'xlsx';

import type { SupabaseClient } from '@supabase/supabase-js';

import { revalidatePath } from 'next/cache';

import type { Database } from '~/lib/database.types';

import { formatDateLocal, parseTemplateDate } from '~/lib/utils/date-parse';
import { PO_HEADER_KEYS, PO_TEMPLATE_COLUMNS, REQUIRED_KEYS, type PoTemplateRow } from './po-template-config';

const TEMPLATE_SHEET_NAME = 'Template';
const HEADER_ROWS_TO_SKIP = 4; // XLSX rows 1-4 are title/instructions/banner/headers.

const ISO_4217_REGEX = /^[A-Z]{3}$/;
// Qty accepts decimals up to 2 places (DB column numeric(16,2)); must be > 0.
const POSITIVE_DECIMAL_2DP_REGEX = /^\d+(\.\d{1,2})?$/;
const NON_NEGATIVE_NUMBER_REGEX = /^\d+(\.\d+)?$/;

/**
 * Raw row emitted by extractPoRows. Downstream phases (38 validate, 39 group)
 * consume this shape. See Phase 37 D-05/D-06 for the contract:
 *   - rowNumber: 1-indexed native XLSX row number (matches Excel's row header).
 *   - cells: always contains all 14 keys from PO_TEMPLATE_COLUMNS.
 *     undefined = missing / blank / whitespace-only.
 *     Non-empty cells pass through raw: string | number | Date | boolean.
 */
export type RawRow = {
  rowNumber: number;
  cells: Record<string, unknown>;
};

/**
 * Read a single cell value as raw `unknown`. Returns `undefined` for:
 *   - missing cell entries (ws[addr] not present)
 *   - cells with v === null or v === undefined
 *   - cells with whitespace-only string values (per D-03 lenient blank definition)
 *
 * Non-empty values pass through as-is with their xlsx-native type
 * (string | number | Date | boolean — no coercion, no trimming on non-empty strings).
 */
function getRawCell(
  ws: XLSX.WorkSheet,
  row: number,
  col: number,
): unknown {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  const cell = ws[addr] as { v?: unknown } | undefined;
  if (!cell || cell.v === null || cell.v === undefined) return undefined;
  if (typeof cell.v === 'string' && cell.v.trim() === '') return undefined;
  return cell.v;
}

/**
 * Pure extraction: XLSX buffer -> RawRow[] (one per non-blank data row).
 *
 * Phase boundary: no validation, no type coercion, no grouping.
 * Phase 38 (validateRow) handles required-field checks + type coercion.
 * Phase 39 (groupByPoNumber) folds rows into PO-grouped output.
 *
 * Contract (see Phase 37 CONTEXT.md decisions):
 *   - Reads the sheet named 'Template'; falls back to SheetNames[0] if missing (D-02).
 *   - Skips XLSX rows 1-4 (title, instructions, banner, column headers).
 *   - Iterates cells A-N (14 columns) per PO_TEMPLATE_COLUMNS; column O 'Total' is ignored (D-08).
 *   - Silently filters rows where every templated cell is undefined per getRawCell (D-03).
 *   - Emits all 14 keys on every returned row; undefined = missing sentinel (D-05).
 *   - rowNumber is the native 1-indexed XLSX row number (D-06).
 *
 * Errors (D-04):
 *   - Throws Error('Invalid XLSX file', { cause }) if XLSX.read throws.
 *   - Throws Error('Workbook has no sheets') if SheetNames is empty or lookup-selected sheet is missing.
 *   - Returns [] if the sheet exists but has zero data rows after the header skip
 *     (including the case where all data rows are blank per D-03).
 */
export function extractPoRows(buffer: Buffer): RawRow[] {
  // Step 1: parse the buffer. Wrap library errors with { cause } per D-04.
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, {
      type: 'buffer',
      cellDates: true,
      cellNF: false,
      cellFormula: false,
    });
  } catch (err) {
    throw new Error('Invalid XLSX file', { cause: err });
  }

  // Step 2: resolve sheet (D-02: name-first, fallback to SheetNames[0], throw if both missing).
  const sheetName = workbook.SheetNames.includes(TEMPLATE_SHEET_NAME)
    ? TEMPLATE_SHEET_NAME
    : workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error('Workbook has no sheets');
  }

  const ws = workbook.Sheets[sheetName];
  if (!ws) {
    throw new Error('Workbook has no sheets');
  }

  // Step 3: decode range. An empty sheet has no '!ref'; treat as zero-data-rows (return []).
  const rangeRef = ws['!ref'];
  if (!rangeRef) {
    return [];
  }

  const range = XLSX.utils.decode_range(rangeRef);

  // Step 4: iterate data rows. Start at r = HEADER_ROWS_TO_SKIP (0-indexed 4 = XLSX row 5).
  const rows: RawRow[] = [];

  for (let r = HEADER_ROWS_TO_SKIP; r <= range.e.r; r++) {
    const cells: Record<string, unknown> = {};

    PO_TEMPLATE_COLUMNS.forEach((column, c) => {
      cells[column.key] = getRawCell(ws, r, c);
    });

    // D-03 lenient blank: all 14 values undefined -> skip.
    // (getRawCell already collapsed whitespace-only strings to undefined, so
    //  a single === undefined check is the full blank definition.)
    const isBlank = Object.values(cells).every((v) => v === undefined);
    if (isBlank) continue;

    rows.push({
      rowNumber: r + 1, // D-06: 1-indexed XLSX row number.
      cells,
    });
  }

  return rows;
}

/**
 * Structured validation error/warning emitted by validateRow.
 *
 * `field` is the raw key from `PO_TEMPLATE_COLUMNS[i].key` (e.g. 'order_date', 'qty',
 * 'po_number') — NOT the human-facing header string. Phase 40's review grid looks
 * up the display header via PO_TEMPLATE_COLUMNS.find(c => c.key === field)?.header
 * at render time. Single source of truth for column labels stays in the config.
 *
 * See Phase 38 D-15, D-16 for message conventions.
 */
export type RowError = {
  field: string;
  message: string;
};

/**
 * Output of validateRow: per-row validation verdict.
 *
 * - `parsed: null` iff ANY required field is missing (D-08) OR type-invalid (D-09).
 *   Optional-field type errors DO populate `errors[]` but do NOT force null (D-10).
 * - `errors[]` carries blocking problems (Phase 40 renders in destructive color,
 *   Phase 41's UPSERT skips any PO with errored rows).
 * - `warnings[]` carries informational signals (Phase 40 renders in amber;
 *   Confirm Upload stays enabled). Current sources: non-ISO-4217 currency shape
 *   (D-12), DD-Mon year imputation (D-04).
 * - `poKey` (Phase 38 D-19, added retroactively for Phase 39 grouping):
 *   the trimmed string form of `raw.cells.po_number` if the cell was present,
 *   else `undefined`. Computed BEFORE validation so it survives `parsed === null`
 *   outcomes. Phase 39's grouper uses this to route orphan rows (poKey === undefined)
 *   to the `__no_po__` sentinel while still grouping `parsed === null` rows that
 *   had a po_number under their original key. Equals `parsed.po_number` when
 *   `parsed !== null`.
 *
 * See Phase 38 D-11, D-13, D-14 for the warning channel contract.
 * See Phase 38 D-19 for the poKey contract.
 */
export type ValidatedRow = {
  rowNumber: number;
  poKey?: string;
  parsed: PoTemplateRow | null;
  // TRZ-67: per-column display values for the review grid. Always populated
  // when the input cell carried any data — successful parses store the typed
  // value, failed coercions store the raw cell value as a fallback so errored
  // rows can render real content (e.g. "abc" for a non-numeric qty) instead
  // of dashes. Missing cells (cell undefined / empty after trim) leave the
  // key absent so the renderer falls back to '—' for those positions only.
  // Distinct from `parsed` because `parsed` MUST stay strictly typed for
  // persistence — `display` is best-effort showable content.
  display: Partial<Record<keyof PoTemplateRow, unknown>>;
  errors: RowError[];
  warnings: RowError[];
};

/**
 * Extract the grouping key for a raw row (Phase 38 D-19).
 *
 * Returns the trimmed string form of `raw.cells.po_number` if defined, else
 * `undefined`. Mirrors the text-coercion logic of `validateRow`'s text branch
 * (trim for strings, formatDateLocal for Date, String() for numbers) so the
 * key value is consistent with what `parsed.po_number` would carry on a
 * successfully-validated row.
 *
 * Per Phase 37 D-03/D-05, `raw.cells.po_number === undefined` iff the cell
 * was missing, null, or whitespace-only. Otherwise the value is one of
 * `string | number | Date | boolean`. Boolean values yield `'true'` / `'false'`
 * via `String()` — those rows will fail validation downstream (the text branch
 * in validateRow rejects booleans), but they still get a poKey so they group
 * under their (admittedly weird) key rather than `__no_po__`. This is fine:
 * Phase 41 won't UPSERT them anyway since the PO will have errors.
 */
function extractPoKey(raw: RawRow): string | undefined {
  const value = raw.cells.po_number;
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value.trim();
  if (value instanceof Date) return formatDateLocal(value);
  return String(value);
}

/**
 * Strip the trailing ' *' required-marker from a header string.
 * E.g. 'PO Number *' → 'PO Number', 'Revision' → 'Revision' (no-op).
 */
function stripRequiredMarker(header: string): string {
  return header.replace(/\s*\*\s*$/, '');
}

/**
 * Per-row validator for multi-PO upload.
 *
 * Consumes a RawRow from `extractPoRows` and returns a ValidatedRow containing:
 *   - parsed: fully-typed PoTemplateRow (or null if any required field missing/invalid)
 *   - errors: blocking problems
 *   - warnings: informational signals (currency shape, DD-Mon year imputation)
 *
 * Behavior contract (see Phase 38 CONTEXT.md for the full decision list):
 *   - D-08: presence check per required key; missing → 'Missing <Header>'
 *   - D-09: type coercion; one error per field, stop at first failure
 *   - D-10: parsed = null iff any required field missing OR type-invalid
 *   - D-02/D-03: date parsing via parseTemplateDate (shared util); native Date bypass
 *   - D-04: DD-Mon inputs impute current calendar year + emit warning
 *   - D-05: qty must match /^\d+(\.\d{1,2})?$/ after trim OR be a native number; positive (>0), up to 2 decimals
 *   - D-06: unit_price must match /^\d+(\.\d+)?$/ after trim OR be a native number; non-negative
 *   - D-07: no stripping of currency symbols / thousands separators / scientific notation
 *   - D-12: currency uppercased silently; non-ISO-4217 shape → warning, not error
 *   - D-15: RowError.field is the raw column key, not the header
 *   - D-16: exact error strings literal-matched (see message constants below)
 *   - D-19 (retroactive for Phase 39): poKey extracted from raw cells before
 *     validation; survives parsed === null so Phase 39 can group orphan rows
 *     (poKey === undefined → __no_po__) separately from parsed-null rows that
 *     had a po_number (group under poKey)
 *
 * Downstream consumers:
 *   - Phase 39: groupByPoNumber iterates ValidatedRow[] and relies on the parsed=null
 *     invariant (any non-null parsed is a fully-typed PoTemplateRow).
 *   - Phase 40: review grid renders errors[] and warnings[] separately.
 *   - Phase 41: confirmPoUpload UPSERTs parsed rows where owning ParsedPo.errors is empty.
 */
export function validateRow(raw: RawRow): ValidatedRow {
  const errors: RowError[] = [];
  const warnings: RowError[] = [];
  const parsed: Partial<PoTemplateRow> = {};
  // TRZ-67: parallel display accumulator. Tracks every cell that had ANY
  // content — successful parses store the typed value, failed coercions
  // store the raw cell value as a fallback so errored rows can render real
  // content. Missing cells leave the key absent.
  const display: Partial<Record<keyof PoTemplateRow, unknown>> = {};
  const setDisplay = (key: keyof PoTemplateRow, v: unknown) => {
    (display as Record<string, unknown>)[key] = v;
  };
  let hasRequiredFailure = false;

  for (const column of PO_TEMPLATE_COLUMNS) {
    const value = raw.cells[column.key];
    const isMissing = value === undefined;

    // D-08: presence check runs first for every field.
    if (isMissing) {
      if (column.required) {
        errors.push({
          field: column.key,
          message: `Missing ${stripRequiredMarker(column.header)}`,
        });
        hasRequiredFailure = true;
      }
      // Optional + missing: no error, parsed[key] stays undefined. Proceed to next column.
      continue;
    }

    // D-09: type coercion. Branch by column.type. Single error per failing field.
    if (column.type === 'date') {
      // D-02/D-03: shared parser handles Date bypass + all 10 string format variants.
      const result = parseTemplateDate(value);
      if (result.value === null) {
        errors.push({
          field: column.key,
          message: 'Invalid date format',
        });
        if (column.required) hasRequiredFailure = true;
        // TRZ-67: display the raw value so the reviewer sees what was provided.
        setDisplay(column.key, value);
        continue;
      }
      // D-04: DD-Mon year imputation warning (non-blocking).
      if (result.imputedYear === true) {
        const imputedYear = result.value.slice(0, 4); // 'YYYY-MM-DD' -> 'YYYY'
        warnings.push({
          field: column.key,
          message: `Order date year defaulted to ${imputedYear}`,
        });
      }
      (parsed as Record<string, unknown>)[column.key] = result.value;
      setDisplay(column.key, result.value);
      continue;
    }

    if (column.type === 'number') {
      // D-05 (qty) / D-06 (unit_price): native number passes through; string must
      // match the strict whitelist regex after trim. No currency-symbol stripping (D-07).
      //
      // WR-02: explicit exhaustive dispatch per numeric key. If a new numeric column
      // is added to PO_TEMPLATE_COLUMNS, the `never`-guarded default forces the PR
      // author to extend this block (rather than silently inheriting unit_price
      // semantics + 'Unit price must be 0 or greater' message).
      let regex: RegExp;
      let validityRule: (n: number) => boolean;
      let errorMessage: string;

      if (column.key === 'qty') {
        regex = POSITIVE_DECIMAL_2DP_REGEX;
        validityRule = (n) => n > 0; // D-05: positive (decimals allowed, up to 2dp)
        errorMessage = 'Qty must be a positive number (up to 2 decimals)';
      } else if (column.key === 'unit_price') {
        regex = NON_NEGATIVE_NUMBER_REGEX;
        validityRule = (n) => n >= 0; // D-06: non-negative (0 OK, decimals OK)
        errorMessage = 'Unit price must be 0 or greater';
      } else {
        // Compile-time guard: if a new numeric column is added to
        // PO_TEMPLATE_COLUMNS, `column` will no longer narrow to `never` here
        // and this assignment will fail typecheck, forcing the author to
        // extend this dispatch. The runtime throw is a defence-in-depth
        // backstop for cases where the compile-time guard is bypassed (e.g.
        // widened column typing in future refactors).
        const unhandledKey = (column as unknown as { key: string }).key;
        const _exhaustive: never = column;
        void _exhaustive;
        throw new Error(
          `Unhandled numeric column in validateRow: ${unhandledKey}`,
        );
      }

      let coerced: number | null = null;

      if (typeof value === 'number' && Number.isFinite(value)) {
        coerced = value;
      } else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (regex.test(trimmed)) {
          coerced = Number(trimmed);
        }
      }

      const isValid = coerced !== null && validityRule(coerced);

      if (!isValid) {
        errors.push({
          field: column.key,
          message: errorMessage,
        });
        if (column.required) hasRequiredFailure = true;
        // TRZ-67: display the raw value (e.g. "abc") so the reviewer can see
        // why coercion failed.
        setDisplay(column.key, value);
        continue;
      }

      (parsed as Record<string, unknown>)[column.key] = coerced;
      setDisplay(column.key, coerced);
      continue;
    }

    // column.type === 'text'
    // All 14 columns are typed 'text' except order_date (date) and qty/unit_price (number).
    // Text columns accept any xlsx-native value that is NOT boolean (boolean columns
    // don't exist in the template). Non-boolean values are stringified.
    if (typeof value === 'boolean') {
      errors.push({
        field: column.key,
        message: column.required
          ? `Invalid ${stripRequiredMarker(column.header)}`
          : `Invalid ${column.header}`,
      });
      if (column.required) hasRequiredFailure = true;
      // TRZ-67: surface the raw boolean as 'true'/'false' string for display.
      setDisplay(column.key, String(value));
      continue;
    }

    // Coerce string | number | Date -> string.
    // Date branch uses formatDateLocal (same helper the date-column branch uses) so
    // xlsx-native Date values in text-typed columns serialize to the user-visible
    // YYYY-MM-DD rather than a UTC-midnight ISO string that can off-by-one (WR-01).
    const text =
      typeof value === 'string'
        ? value.trim()
        : value instanceof Date
          ? formatDateLocal(value)
          : String(value);

    // Empty-after-trim strings would have been filtered to undefined by extractPoRows
    // (Phase 37 D-03), but guard defensively.
    if (text === '') {
      if (column.required) {
        errors.push({
          field: column.key,
          message: `Missing ${stripRequiredMarker(column.header)}`,
        });
        hasRequiredFailure = true;
      }
      continue;
    }

    // D-12: currency normalization + ISO-4217 warning.
    if (column.key === 'currency') {
      const upper = text.toUpperCase();
      if (!ISO_4217_REGEX.test(upper)) {
        warnings.push({
          field: 'currency',
          message: 'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
        });
      }
      (parsed as Record<string, unknown>)[column.key] = upper;
      setDisplay(column.key, upper);
      continue;
    }

    (parsed as Record<string, unknown>)[column.key] = text;
    setDisplay(column.key, text);
  }

  return {
    rowNumber: raw.rowNumber,
    poKey: extractPoKey(raw),
    parsed: hasRequiredFailure ? null : (parsed as PoTemplateRow),
    display,
    errors,
    warnings,
  };
}

/** Sentinel po_number for rows whose poKey was undefined (D-13/D-14). */
const NO_PO_SENTINEL = '__no_po__';

/**
 * The 7 po-scoped fields checked for conflicts across rows within the same PO
 * bucket. Derived from `PO_HEADER_KEYS` (8 keys) with `po_number` removed —
 * `po_number` is the grouping key itself and cannot conflict with itself by
 * construction (Phase 39 D-02).
 *
 * Named filter (NOT `PO_HEADER_KEYS.slice(1)`) so the intent is readable and
 * resilient to reordering inside `po-template-config.ts`.
 */
const HEADER_CONFLICT_KEYS = PO_HEADER_KEYS.filter((k) => k !== 'po_number');

/**
 * PO-grouped output of the parser pipeline (extract → validate → group).
 *
 * Shape contract (locked in Phase 39 D-01..D-16, refined by D-13 rewrite per Phase 38 D-19):
 *   - po_number: real PO number from row.poKey (Phase 38 D-19), or '__no_po__' sentinel
 *     (D-14) when the originating rows had poKey === undefined (raw po_number cell was
 *     missing/blank). Always plain `string` — never widened.
 *   - header: subset of PoTemplateRow's po-scoped fields (excludes po_number which lives
 *     on the outer object). Partial because the all-errored case (D-06) returns {}.
 *     Sourced from the first parsed !== null row per PO (D-05).
 *   - line_items: only rows with parsed !== null contribute (D-07). Preserves input
 *     rowNumber order (D-08). Phase 41's UPSERT trusts every entry is fully typed.
 *   - errors: aggregated across every row in the PO group, widened with rowNumber.
 *     Header conflicts on the 7 po-scoped fields (excluding po_number, D-02) emit
 *     errors here with verbatim message 'Conflicting header value on row N: <field>'.
 *   - warnings: aggregated across every row in the PO group (including parsed=null rows
 *     per D-11), widened with rowNumber. Phase 41 ignores warnings at persist time.
 *
 * Note on D-13 (rewritten): a parsed=null row WITH poKey defined groups under poKey,
 * NOT under '__no_po__'. The sentinel bucket is exclusively for rows whose raw
 * po_number cell was missing/blank (poKey === undefined).
 *
 * Phase 40 consumes this array for review-grid rendering. Phase 41 consumes for UPSERT
 * (filters to errors.length === 0 first).
 */
export type ParsedPo = {
  po_number: string;
  header: Partial<
    Pick<
      PoTemplateRow,
      | 'revision'
      | 'order_date'
      | 'store_name'
      | 'store_no'
      | 'country'
      | 'currency'
      | 'supplier'
    >
  >;
  line_items: PoTemplateRow[];
  // TRZ-67: parallel to line_items, same length and order. Carries the input rowNumber
  // for each parsed line so the review grid can interleave valid line_items with errored
  // rows in true input order. Pure addition — line_items shape itself is unchanged so
  // existing RPC/persistence consumers (which spread line_items entries) are unaffected.
  line_item_row_numbers: number[];
  // TRZ-67: per-row partial display data for rows that failed validation
  // (parsed === null). Carries whatever fields the validator could surface —
  // successful coercions store the typed value, failed coercions store the
  // raw cell value as a fallback so the review grid can render real content
  // for errored rows. Display-only; never used by persistence.
  errored_row_data: Array<{
    rowNumber: number;
    display: Partial<Record<keyof PoTemplateRow, unknown>>;
  }>;
  errors: Array<{ rowNumber: number; field: string; message: string }>;
  warnings: Array<{ rowNumber: number; field: string; message: string }>;
};

/**
 * Fold validated rows into PO-grouped output.
 *
 * Bucket routing (D-13 rewrite per Phase 38 D-19): the key is `row.poKey`
 * (trimmed raw po_number cell, populated BEFORE validation runs). A row with
 * `parsed === null` but a defined `poKey` groups under `poKey` — NOT under
 * the sentinel. Only rows where `poKey === undefined` (raw cell missing/blank/
 * whitespace-only per Phase 37 D-03) land in the `__no_po__` bucket. When
 * `parsed !== null`, `poKey === parsed.po_number` by Phase 38 D-19
 * construction, so this is a strict generalization of the old logic.
 *
 * Header resolution (D-05): canonical header is sourced from the FIRST
 * `parsed !== null` row in the bucket (ordered by the row's natural
 * rowNumber, which Phase 37 already emits sequentially). Errored rows
 * never contribute to the header — that keeps `header` fully-typed.
 *
 * Header-conflict detection (D-01..D-04):
 *   - Iterates the 7 `HEADER_CONFLICT_KEYS` (`PO_HEADER_KEYS` minus `po_number`).
 *   - Strict === comparison on post-Phase-38 normalized parsed values.
 *   - `undefined` on the incoming row is NOT a conflict (optional absence is
 *     allowed to coexist with a defined canonical value — D-04).
 *   - When both values are defined and differ, emit one error on the incoming
 *     row (never on the canonical row — D-03) with verbatim message
 *     'Conflicting header value on row N: <field>'.
 *
 * Line-item + warning aggregation:
 *   - D-07: parsed=null rows NEVER appear in `line_items[]`. Their
 *     `errors` + `warnings` are still aggregated (D-11).
 *   - D-08: `line_items[]` preserves the input rowNumber order — achieved
 *     naturally by iterating the input once.
 *   - D-09/D-11: warnings are widened with rowNumber on every row regardless
 *     of parsed status.
 *
 * Output ordering (D-15/D-16): real POs appear in first-encountered order
 * (Map preserves insertion order per ES spec); the `__no_po__` bucket — if
 * any orphan rows exist — sorts LAST. When no orphans exist, the sentinel
 * entry is omitted entirely.
 */
export function groupByPoNumber(rows: ValidatedRow[]): ParsedPo[] {
  const buckets = new Map<string, ParsedPo>();

  for (const row of rows) {
    // D-13 (rewritten per Phase 38 D-19): bucket key is row.poKey, NOT the
    // parsed po_number field. poKey is populated BEFORE validation runs in
    // validateRow (via extractPoKey), so it survives parsed === null. This
    // means a row with parsed === null but a defined poKey groups under
    // poKey — NOT under the sentinel. Only rows with poKey === undefined
    // (raw cells.po_number missing/blank/whitespace-only) land in __no_po__.
    //
    // When parsed !== null, poKey === parsed.po_number by Phase 38 D-19
    // construction, so this is a strict generalization of the old logic.
    const bucketKey = row.poKey ?? NO_PO_SENTINEL;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        po_number: bucketKey,
        header: {},
        line_items: [],
        line_item_row_numbers: [],
        errored_row_data: [],
        errors: [],
        warnings: [],
      };
      buckets.set(bucketKey, bucket);
    }

    // Aggregate warnings (D-09, D-11): always include, regardless of parsed status.
    for (const w of row.warnings) {
      bucket.warnings.push({ rowNumber: row.rowNumber, ...w });
    }

    // Aggregate errors (always widen). For parsed=null rows this is the only
    // contribution path (D-07: parsed=null rows never appear in line_items).
    for (const e of row.errors) {
      bucket.errors.push({ rowNumber: row.rowNumber, ...e });
    }

    if (row.parsed === null) {
      // D-07: errored rows do NOT enter line_items and do NOT participate in
      // header-conflict detection (their parsed values are unavailable).
      // The errors/warnings have already been aggregated above. The poKey
      // routing has already placed this row in the correct bucket (which may
      // be a real-PO bucket if poKey was defined, OR __no_po__ if not).
      // TRZ-67: surface partial display data so the review grid can render
      // real values for the fields that did succeed.
      bucket.errored_row_data.push({
        rowNumber: row.rowNumber,
        display: row.display,
      });
      continue;
    }

    // From here, row.parsed is fully-typed PoTemplateRow.
    bucket.line_items.push(row.parsed);
    // TRZ-67: parallel rowNumber tracking so the review grid can render
    // line_items interleaved with errored rows in true input order.
    bucket.line_item_row_numbers.push(row.rowNumber);

    // D-05: canonical header is sourced from the FIRST parsed !== null row.
    // Detected by emptiness of bucket.header — the first time we land here for
    // this bucket, header is still {}. Note: bucket may already contain
    // aggregated errors from prior parsed=null rows (D-13 rewrite), but
    // bucket.header tracks first-valid-row regardless.
    const isFirstValidRow = Object.keys(bucket.header).length === 0;
    if (isFirstValidRow) {
      for (const k of HEADER_CONFLICT_KEYS) {
        const v = (row.parsed as Record<string, unknown>)[k];
        if (v !== undefined) {
          (bucket.header as Record<string, unknown>)[k] = v;
        }
      }
      continue;
    }

    // D-01/D-03/D-04: subsequent valid rows are conflict-checked against the
    // canonical header. Strict === on parsed values. Optional absence
    // (v === undefined) is NOT a conflict.
    for (const k of HEADER_CONFLICT_KEYS) {
      const incoming = (row.parsed as Record<string, unknown>)[k];
      if (incoming === undefined) continue; // D-04: absence is not a conflict.
      const canonical = (bucket.header as Record<string, unknown>)[k];
      if (canonical === undefined) {
        // First valid row didn't set this optional field; row N supplies it.
        // Per D-05 "first valid row's header wins" — we MUST NOT backfill
        // from row N: that would contradict "first row kept as canonical".
        // Skip silently.
        continue;
      }
      if (canonical !== incoming) {
        // D-03: emit one error on row N with verbatim wording.
        bucket.errors.push({
          rowNumber: row.rowNumber,
          field: k,
          message: `Conflicting header value on row ${row.rowNumber}: ${k}`,
        });
      }
    }
  }

  // D-15/D-16: convert Map to array, sort '__no_po__' last, real POs in
  // insertion order (which equals first-encountered order — Map preserves
  // insertion order per ES spec). Note: with the D-13 rewrite, a real-PO
  // bucket may be initialized by a parsed=null row (poKey defined) — that
  // bucket still sorts in insertion order, NOT at the bottom.
  const real: ParsedPo[] = [];
  let orphan: ParsedPo | undefined;
  for (const [key, value] of buckets) {
    if (key === NO_PO_SENTINEL) {
      orphan = value;
    } else {
      real.push(value);
    }
  }
  return orphan ? [...real, orphan] : real;
}

/**
 * Combined parser entry point — composes extractPoRows → validateRow → groupByPoNumber.
 *
 * Phase boundary (D-17/D-18/D-19):
 *   - NO try/catch: extract-step errors ('Invalid XLSX file' / 'Workbook has no sheets')
 *     propagate verbatim. Phase 40's 'use server' wrapper catches and maps to toast copy.
 *   - NO 'use server' directive: this function accepts a Buffer which cannot cross
 *     the Next.js server-action RPC boundary. Phase 40 wraps with a FormData-accepting
 *     server action (parsePoUploadAction) that calls this function server-internally.
 *   - Plain async signature so callers can compose / test without RPC mocking.
 */
export async function parsePoUpload(buffer: Buffer): Promise<ParsedPo[]> {
  const rawRows = extractPoRows(buffer);
  const validatedRows = rawRows.map(validateRow);
  return groupByPoNumber(validatedRows);
}

/**
 * Phase 41 (D-15): Pure persist function that upserts each error-free PO and
 * full-replaces its line items.
 *
 * Contract:
 *   - Input `pos` is the Phase-39 `ParsedPo[]` (already grouped by po_number; orphan
 *     rows live in the `__no_po__` bucket and always carry errors per Phase 39 D-14).
 *   - The function defensively re-filters to error-free POs (D-17) — Phase 40 D-06
 *     gates the client-side Confirm button when ANY PO has errors, but server actions
 *     are independently callable, so this filter enforces the SAVE-01 contract
 *     regardless of client behavior.
 *   - Each surviving PO is persisted via a single RPC call to `confirm_po_upload_one`
 *     (Plan 01 migration). The RPC handles both the header upsert (Path C: SELECT-then-
 *     INSERT/UPDATE with NULL-revision normalization) AND the line-items full-replace
 *     atomically inside one PL/pgSQL function body.
 *   - Per-PO failures are caught and pushed into `errors[]` as `"<po_number>: <reason>"`
 *     (D-07). The loop continues — one bad PO does not halt the batch.
 *   - `created` / `updated` tally is driven by the RPC's `was_insert` flag (D-04: no
 *     extra round-trip needed).
 *   - On loop completion, `revalidatePath('/home/[account]/purchase-orders')` purges the
 *     PO list page cache so the user lands on fresh data when clicking "View Purchase
 *     Orders" (D-12; literal `[account]` is Next.js App Router canonical form — do NOT
 *     substitute the slug).
 *   - SECURITY POSTURE: this is a pure function with no auth checks. The wrapper in
 *     `po-upload-page-actions.ts` (Plan 03 Task 2) enforces `has_permission` BEFORE
 *     calling this function. Every RPC call inside the loop runs under SECURITY INVOKER,
 *     so RLS independently rejects cross-tenant writes — defense in depth.
 *
 * @param client    typed Supabase client (server-side; usually from getSupabaseServerClient())
 * @param pos       parsed ParsedPo[] from Phase 39 grouper
 * @param accountId target team-account UUID
 * @param userId    invoking user UUID (passed to RPC for code-readability — auth still
 *                  enforced via auth.uid() in RLS policies)
 *
 * @returns { created, updated, errors } — see SAVE-03
 */
export async function confirmPoUpload(
  client: SupabaseClient<Database>,
  pos: ParsedPo[],
  accountId: string,
  userId: string,
  rawFileName: string | null,
): Promise<{ created: number; updated: number; errors: string[] }> {
  // D-17: defensive server-side filter — error-free POs only, exclude `__no_po__` orphan.
  const errorFreePos = pos.filter(
    (p) => p.errors.length === 0 && p.po_number !== '__no_po__',
  );

  // Early exit: no work to do, no revalidate needed.
  if (errorFreePos.length === 0) {
    return { created: 0, updated: 0, errors: [] };
  }

  // D-discretion: simple triplet accumulator — no Result<T> newtype.
  let created = 0;
  let updated = 0;
  const errors: string[] = [];

  // D-06: sequential for-of (NOT Promise.all) — predictable error attribution,
  // simpler logging, easier debugging. Lovisa's typical 3-PO upload completes in
  // well under 1 second total even sequentially.
  for (const po of errorFreePos) {
    try {
      const { data, error } = await client.rpc('confirm_po_upload_one', {
        p_account_id: accountId,
        p_user_id: userId,
        p_po: {
          po_number: po.po_number,
          revision: po.header.revision ?? null,
          store_name: po.header.store_name ?? null,
          store_no: po.header.store_no ?? null,
          country: po.header.country ?? null,
          currency: po.header.currency ?? null,
          supplier: po.header.supplier ?? null,
          order_date: po.header.order_date ?? null,
          // TRZ-57: persist source filename via RPC (Option B — latest upload wins).
          raw_file_name: rawFileName,
        },
        // Pass line items array verbatim — RPC casts qty/unit_price inside the
        // jsonb_array_elements loop. Field names here MUST match the RPC's
        // `elem->>'item_no'` / `elem->>'qty'` / etc. extraction keys (Plan 01).
        p_line_items: po.line_items.map((item) => ({
          item_no: item.item_no,
          supplier_item_no: item.supplier_item_no ?? null,
          description: item.description,
          qty: item.qty,
          unit_price: item.unit_price,
          pick_warehouse: item.pick_warehouse ?? null,
        })),
      });

      if (error) throw error;

      // D-04: RPC returns table(po_id, was_insert). Supabase JS surfaces TABLE-typed
      // returns as an array; we expect exactly one row.
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.was_insert) {
        created++;
      } else {
        updated++;
      }
    } catch (err) {
      // D-07: errors[] format is `"<po_number>: <reason>"`.
      // Supabase JS surfaces RPC errors as plain {message, code, details, hint}
      // objects (NOT Error instances) — extract `.message` from those too so real
      // Postgres failures don't all collapse to "Unknown error" (CR-01).
      const reason =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
            ? (err as { message: string }).message
            : typeof err === 'string'
              ? err
              : 'Unknown error';
      errors.push(`${po.po_number}: ${reason}`);
    }
  }

  // D-12 / D-discretion: literal `[account]` — Next.js App Router canonical form for
  // revalidating the dynamic segment. Mirrors savePurchaseOrder at po-actions.ts:187.
  revalidatePath('/home/[account]/purchase-orders');

  return { created, updated, errors };
}
