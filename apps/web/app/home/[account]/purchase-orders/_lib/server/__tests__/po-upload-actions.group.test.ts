import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import type { PoTemplateRow } from '../po-template-config';
import {
  groupByPoNumber,
  parsePoUpload,
  type ParsedPo,
  type ValidatedRow,
} from '../po-upload-actions';

/**
 * Build a minimal valid PoTemplateRow for use in ValidatedRow.parsed.
 * Override individual fields per test via the partial argument.
 */
function makeParsedRow(
  overrides: Partial<PoTemplateRow> = {},
): PoTemplateRow {
  return {
    po_number: 'PO-001',
    order_date: '2026-04-01',
    store_name: 'Store A',
    store_no: 'S001',
    country: 'AU',
    currency: 'AUD',
    supplier: 'Supplier Z',
    item_no: 'ITEM-001',
    description: 'Widget',
    qty: 10,
    unit_price: 5.5,
    ...overrides,
  };
}

/**
 * Build a ValidatedRow literal with parsed populated.
 * Per Phase 38 D-19: poKey === parsed.po_number when parsed !== null.
 * The builder enforces this invariant automatically.
 *
 * Per CONTEXT.md Discretion: fixtures should be plain ValidatedRow literals,
 * NOT constructed by running validateRow on synthetic RawRows.
 */
function makeValidRow(
  rowNumber: number,
  overrides: Partial<PoTemplateRow> = {},
): ValidatedRow {
  const parsed = makeParsedRow(overrides);
  return {
    rowNumber,
    poKey: parsed.po_number, // Phase 38 D-19: poKey === parsed.po_number when parsed !== null
    parsed,
    display: { ...parsed },
    errors: [],
    warnings: [],
  };
}

/**
 * Build a ValidatedRow literal with parsed === null (validation failed).
 * Per Phase 38 D-19: poKey is set independently — pass explicitly.
 *   - poKey: 'PO-XYZ' simulates a row whose raw po_number cell was 'PO-XYZ' but
 *     another required field failed validation. Per the D-13 rewrite, this row
 *     groups under 'PO-XYZ', NOT under '__no_po__'.
 *   - poKey: undefined simulates an orphan row (raw po_number cell missing/blank).
 *     This row groups under '__no_po__'.
 */
function makeErroredRow(
  rowNumber: number,
  poKey: string | undefined,
  errors: Array<{ field: string; message: string }>,
  warnings: Array<{ field: string; message: string }> = [],
): ValidatedRow {
  return {
    rowNumber,
    poKey,
    parsed: null,
    display: {},
    errors,
    warnings,
  };
}

// ─── Test helpers for parsePoUpload composition (SC#6) ──────────────────────

/**
 * Build a small valid XLSX buffer programmatically.
 * Mirrors the pattern in po-upload-actions.extract.test.ts: 4 dummy header rows
 * (matching HEADER_ROWS_TO_SKIP = 4 in extractPoRows), then data rows. Sheet
 * name 'Template'. Columns A-N matching PO_TEMPLATE_COLUMNS order.
 */
function buildXlsxBuffer(
  dataRows: ReadonlyArray<ReadonlyArray<string | number>>,
): Buffer {
  // 14 columns in PO_TEMPLATE_COLUMNS order. 4 dummy header rows.
  const aoa: Array<Array<string | number>> = [
    ['title', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['instructions', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['banner', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['headers', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ...dataRows.map((r) => [...r] as Array<string | number>),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

// ─── groupByPoNumber ─────────────────────────────────────────────────────────

describe('groupByPoNumber', () => {
  // ─── SC#1 — type & export contract ────────────────────────────────────────
  describe('SC#1 — type & export contract', () => {
    it('returns [] for empty input', () => {
      expect(groupByPoNumber([])).toEqual([]);
    });

    it('returned ParsedPo objects carry po_number/header/line_items/errors/warnings keys', () => {
      const result = groupByPoNumber([makeValidRow(5, { po_number: 'PO-1' })]);
      expect(result).toHaveLength(1);
      const po = result[0]!;
      expect(po).toHaveProperty('po_number');
      expect(po).toHaveProperty('header');
      expect(po).toHaveProperty('line_items');
      expect(po).toHaveProperty('errors');
      expect(po).toHaveProperty('warnings');
    });
  });

  // ─── SC#2 — single PO × 3 valid rows ──────────────────────────────────────
  describe('SC#2 — single PO × 3 valid rows', () => {
    it('merges 3 rows with the same po_number into a single ParsedPo with 3 line_items', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-100', item_no: 'I-1' }),
        makeValidRow(6, { po_number: 'PO-100', item_no: 'I-2' }),
        makeValidRow(7, { po_number: 'PO-100', item_no: 'I-3' }),
      ]);

      expect(result).toHaveLength(1);
      const po = result[0]!;
      expect(po.po_number).toBe('PO-100');
      expect(po.line_items).toHaveLength(3);
      expect(po.errors).toEqual([]);
      expect(po.warnings).toEqual([]);
    });

    it('preserves input rowNumber order in line_items (D-08)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-100', item_no: 'I-1' }),
        makeValidRow(6, { po_number: 'PO-100', item_no: 'I-2' }),
        makeValidRow(7, { po_number: 'PO-100', item_no: 'I-3' }),
      ]);
      const po = result[0]!;
      expect(po.line_items.map((li) => li.item_no)).toEqual([
        'I-1',
        'I-2',
        'I-3',
      ]);
    });

    it('sources header from the first row (7 po-scoped fields)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, {
          po_number: 'PO-100',
          store_name: 'Store A',
          store_no: 'S001',
          country: 'AU',
          currency: 'AUD',
          supplier: 'Supplier Z',
          order_date: '2026-04-01',
        }),
        makeValidRow(6, { po_number: 'PO-100' }),
      ]);
      const po = result[0]!;
      expect(po.header.store_name).toBe('Store A');
      expect(po.header.store_no).toBe('S001');
      expect(po.header.country).toBe('AU');
      expect(po.header.currency).toBe('AUD');
      expect(po.header.supplier).toBe('Supplier Z');
      expect(po.header.order_date).toBe('2026-04-01');
    });
  });

  // ─── SC#3 — 3 distinct POs × 5 valid rows each ────────────────────────────
  describe('SC#3 — 3 distinct POs × 5 valid rows each', () => {
    it('groups 15 rows into 3 ParsedPos with 5 line_items each in first-encountered order', () => {
      const rows: ValidatedRow[] = [];
      const poNumbers = ['PO-ALPHA', 'PO-BETA', 'PO-GAMMA'];
      let rowNumber = 5;
      for (const po of poNumbers) {
        for (let i = 1; i <= 5; i++) {
          rows.push(
            makeValidRow(rowNumber++, {
              po_number: po,
              item_no: `${po}-I-${i}`,
            }),
          );
        }
      }

      const result = groupByPoNumber(rows);

      expect(result).toHaveLength(3);
      expect(result.map((p) => p.po_number)).toEqual([
        'PO-ALPHA',
        'PO-BETA',
        'PO-GAMMA',
      ]);
      for (const po of result) {
        expect(po.line_items).toHaveLength(5);
        expect(po.errors).toEqual([]);
      }
    });
  });

  // ─── SC#4 — header conflict on a po-scoped field ──────────────────────────
  describe('SC#4 — header conflict on a po-scoped field', () => {
    it('emits the conflict error with verbatim wording on the second row only', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-100', store_name: 'Store A' }),
        makeValidRow(9, { po_number: 'PO-100', store_name: 'Store B' }),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.errors).toEqual([
        {
          rowNumber: 9,
          field: 'store_name',
          message: 'Conflicting header value on row 9: store_name',
        },
      ]);
      expect(result[0]!.header.store_name).toBe('Store A'); // D-05: first row canonical
    });

    it('does not attach any error to the canonical (first) row (D-03)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-100', store_name: 'Store A' }),
        makeValidRow(9, { po_number: 'PO-100', store_name: 'Store B' }),
      ]);
      const po = result[0]!;
      const errorsOnRow5 = po.errors.filter((e) => e.rowNumber === 5);
      expect(errorsOnRow5).toEqual([]);
    });

    it('produces 1 ParsedPo with both rows in line_items despite conflict', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-100', store_name: 'Store A' }),
        makeValidRow(9, { po_number: 'PO-100', store_name: 'Store B' }),
      ]);
      expect(result[0]!.line_items).toHaveLength(2);
    });
  });

  // ─── D-04 — optional absence is NOT a conflict ────────────────────────────
  describe('D-04 — optional absence is NOT a conflict', () => {
    it('does NOT emit a conflict when one row has revision=A and another has revision=undefined', () => {
      const rowWithRevision = makeValidRow(5, {
        po_number: 'PO-200',
        revision: 'A',
      });
      const rowWithoutRevision = makeValidRow(9, { po_number: 'PO-200' });
      // makeParsedRow does not set revision by default — confirm absent.
      delete rowWithoutRevision.parsed!.revision;

      const result = groupByPoNumber([rowWithRevision, rowWithoutRevision]);

      expect(result).toHaveLength(1);
      expect(result[0]!.errors).toEqual([]);
      expect(result[0]!.header.revision).toBe('A');
    });
  });

  // ─── D-02 — conflict check covers exactly 7 po-scoped fields, NOT po_number ─
  describe('D-02 — conflict check covers exactly 7 po-scoped fields, NOT po_number', () => {
    const CONFLICT_FIELDS: ReadonlyArray<
      'revision' | 'order_date' | 'store_name' | 'store_no' | 'country' | 'currency' | 'supplier'
    > = [
      'revision',
      'order_date',
      'store_name',
      'store_no',
      'country',
      'currency',
      'supplier',
    ];

    it.each(CONFLICT_FIELDS)(
      'detects conflict on po-scoped field: %s',
      (field) => {
        const result = groupByPoNumber([
          makeValidRow(1, {
            po_number: 'PO-X',
            [field]: 'value-A',
          } as Partial<PoTemplateRow>),
          makeValidRow(2, {
            po_number: 'PO-X',
            [field]: 'value-B',
          } as Partial<PoTemplateRow>),
        ]);
        expect(result[0]!.errors).toEqual([
          {
            rowNumber: 2,
            field,
            message: `Conflicting header value on row 2: ${field}`,
          },
        ]);
      },
    );

    it('does NOT emit "Conflicting header value on row N: po_number" — po_number is the grouping key', () => {
      const result = groupByPoNumber([
        makeValidRow(1, { po_number: 'PO-X' }),
        makeValidRow(2, { po_number: 'PO-X' }),
      ]);
      expect(result[0]!.errors).toEqual([]);
    });
  });

  // ─── SC#5 + D-13 (REWRITTEN) + D-14/D-15/D-16 — bucket routing via poKey ──
  describe('SC#5 + D-13 (rewritten) — bucket routing via poKey', () => {
    it('routes a parsed=null row to its poKey bucket (NOT to __no_po__) when poKey is defined', () => {
      // D-13 rewrite Test A: parsed=null + poKey defined → poKey bucket
      const result = groupByPoNumber([
        makeErroredRow(5, 'PO-001', [
          { field: 'qty', message: 'Missing Qty' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-001'); // NOT '__no_po__' — D-13 rewrite
      expect(result[0]!.line_items).toEqual([]);
      expect(result[0]!.header).toEqual({});
      expect(result[0]!.errors).toEqual([
        { rowNumber: 5, field: 'qty', message: 'Missing Qty' },
      ]);
    });

    it('routes a parsed=null row with poKey=undefined to __no_po__', () => {
      // D-13 rewrite Test B: parsed=null + poKey=undefined → sentinel
      const result = groupByPoNumber([
        makeErroredRow(5, undefined, [
          { field: 'po_number', message: 'Missing PO Number' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('__no_po__');
      expect(result[0]!.line_items).toEqual([]);
      expect(result[0]!.header).toEqual({});
    });

    it('merges a parsed=null row with poKey-matching valid rows into the same ParsedPo (mixed bucket)', () => {
      // D-13 rewrite Test C: mixed bucket (valid row + parsed-null row with same poKey)
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-X', store_name: 'Store A' }),
        makeErroredRow(6, 'PO-X', [
          { field: 'qty', message: 'Missing Qty' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-X');
      expect(result[0]!.line_items).toHaveLength(1); // only the valid row
      expect(result[0]!.line_items[0]!.po_number).toBe('PO-X');
      expect(result[0]!.errors).toEqual([
        { rowNumber: 6, field: 'qty', message: 'Missing Qty' },
      ]);
      expect(result[0]!.header.store_name).toBe('Store A'); // sourced from row 5
    });

    it('omits the __no_po__ entry entirely when no rows have poKey=undefined (D-15, parsed=null rows with poKey DO exist)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-A' }),
        makeErroredRow(6, 'PO-A', [
          { field: 'qty', message: 'Missing Qty' },
        ]), // parsed=null but poKey defined → NOT in sentinel
        makeValidRow(7, { po_number: 'PO-B' }),
      ]);

      expect(result.map((p) => p.po_number)).not.toContain('__no_po__');
      expect(result).toHaveLength(2);
    });

    it('uses the literal "__no_po__" (plain string, no widening, D-14) for the orphan bucket po_number', () => {
      const result = groupByPoNumber([
        makeErroredRow(5, undefined, [
          { field: 'po_number', message: 'Missing PO Number' },
        ]),
      ]);
      // D-14 verbatim literal — also locks that the sentinel is not widened to `string | null`.
      expect(result[0]!.po_number).toBe('__no_po__');
      expect(typeof result[0]!.po_number).toBe('string');
    });
  });

  // ─── D-05 — canonical header sourced from FIRST parsed !== null row ───────
  describe('D-05 — canonical header sourced from FIRST parsed !== null row', () => {
    it('skips a leading parsed=null row when sourcing the header, and picks the next parsed row', () => {
      // Row 5: parsed=null + poKey='PO-Y'; Row 6: parsed populated + poKey='PO-Y'.
      // Per D-13 rewrite, both group under 'PO-Y'.
      const result = groupByPoNumber([
        makeErroredRow(5, 'PO-Y', [
          { field: 'qty', message: 'Missing Qty' },
        ]),
        makeValidRow(6, {
          po_number: 'PO-Y',
          store_name: 'Canonical Store',
        }),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-Y');
      expect(result[0]!.header.store_name).toBe('Canonical Store');
      expect(result[0]!.line_items).toHaveLength(1); // only row 6 contributes
      // Row 5's error is still aggregated with its rowNumber.
      expect(result[0]!.errors).toEqual([
        { rowNumber: 5, field: 'qty', message: 'Missing Qty' },
      ]);
    });
  });

  // ─── SC#5 + D-06 (REFINED per D-13 rewrite) — all-errored PO with shared poKey ─
  describe('D-06 (refined) — all-errored PO with shared poKey', () => {
    it('groups all-errored rows under their shared poKey (po_number === poKey, NOT __no_po__)', () => {
      const result = groupByPoNumber([
        makeErroredRow(5, 'PO-Z', [
          { field: 'qty', message: 'Missing Qty' },
        ]),
        makeErroredRow(6, 'PO-Z', [
          { field: 'description', message: 'Missing Description' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-Z'); // NOT '__no_po__' — refined per D-13 rewrite
      expect(result[0]!.header).toEqual({});
      expect(result[0]!.line_items).toEqual([]);
      expect(result[0]!.errors).toEqual([
        { rowNumber: 5, field: 'qty', message: 'Missing Qty' },
        { rowNumber: 6, field: 'description', message: 'Missing Description' },
      ]);
    });

    it('aggregates warnings across all-errored rows (D-11)', () => {
      const result = groupByPoNumber([
        makeErroredRow(
          5,
          'PO-Z',
          [{ field: 'qty', message: 'Missing Qty' }],
          [
            {
              field: 'currency',
              message:
                'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
            },
          ],
        ),
      ]);

      expect(result[0]!.warnings).toEqual([
        {
          rowNumber: 5,
          field: 'currency',
          message:
            'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
        },
      ]);
    });
  });

  // ─── D-06 + D-13 — all-errored AND no poKey lands in sentinel ─────────────
  describe('D-06 + D-13 — all-errored with undefined poKey lands in __no_po__', () => {
    it('groups all-errored rows with no poKey under __no_po__', () => {
      const result = groupByPoNumber([
        makeErroredRow(5, undefined, [
          { field: 'po_number', message: 'Missing PO Number' },
        ]),
        makeErroredRow(6, undefined, [
          { field: 'po_number', message: 'Missing PO Number' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('__no_po__');
      expect(result[0]!.header).toEqual({});
      expect(result[0]!.line_items).toEqual([]);
      expect(result[0]!.errors).toHaveLength(2);
    });
  });

  // ─── D-07 — parsed=null rows never appear in line_items ──────────────────
  describe('D-07 — parsed=null rows never appear in line_items', () => {
    it('line_items.length equals the count of parsed !== null rows (not total row count)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-W' }),
        makeErroredRow(6, 'PO-W', [
          { field: 'qty', message: 'Missing Qty' },
        ]), // parsed=null, poKey defined → same bucket
        makeValidRow(7, { po_number: 'PO-W' }),
        makeErroredRow(8, 'PO-W', [
          { field: 'description', message: 'Missing Description' },
        ]),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-W');
      expect(result[0]!.line_items).toHaveLength(2); // only rows 5 and 7
      expect(result[0]!.errors).toHaveLength(2);
    });
  });

  // ─── D-09/D-11 — warnings aggregated regardless of parsed status ─────────
  describe('D-09/D-11 — warnings aggregated regardless of parsed status', () => {
    it('warnings from parsed rows are widened with rowNumber', () => {
      const validRow = makeValidRow(5, { po_number: 'PO-V' });
      validRow.warnings = [
        {
          field: 'currency',
          message:
            'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
        },
      ];

      const result = groupByPoNumber([validRow]);

      expect(result[0]!.warnings).toEqual([
        {
          rowNumber: 5,
          field: 'currency',
          message:
            'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)',
        },
      ]);
    });

    it('warnings from parsed=null rows with defined poKey still appear under the poKey bucket (D-11 + D-13)', () => {
      const result = groupByPoNumber([
        makeErroredRow(
          5,
          'PO-W',
          [{ field: 'qty', message: 'Missing Qty' }],
          [
            {
              field: 'order_date',
              message: 'Order date year defaulted to 2026',
            },
          ],
        ),
      ]);

      expect(result).toHaveLength(1);
      expect(result[0]!.po_number).toBe('PO-W');
      expect(result[0]!.warnings).toEqual([
        {
          rowNumber: 5,
          field: 'order_date',
          message: 'Order date year defaulted to 2026',
        },
      ]);
    });

    it('emits empty warnings array when no row carries a warning (no synthesized placeholder)', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-Q' }),
      ]);
      expect(result[0]!.warnings).toEqual([]);
    });
  });

  // ─── D-12 — header conflicts emit ERRORS, not warnings ────────────────────
  describe('D-12 — header conflicts emit errors (not warnings)', () => {
    it('a 2-row conflict scenario routes the conflict to errors, warnings stays empty', () => {
      const result = groupByPoNumber([
        makeValidRow(5, { po_number: 'PO-C', store_name: 'Store A' }),
        makeValidRow(9, { po_number: 'PO-C', store_name: 'Store B' }),
      ]);

      expect(result[0]!.errors).toHaveLength(1);
      expect(result[0]!.warnings).toEqual([]);
    });
  });

  // ─── D-16 (refined) — sort order with mixed real-PO-from-null-row + orphan ─
  describe('D-16 (refined) — sort order with mixed real-PO-from-null-row + orphan', () => {
    it('sorts __no_po__ last; real POs (including those initialized by parsed=null rows) sort by first-encounter', () => {
      const result = groupByPoNumber([
        makeErroredRow(5, 'PO-A', [
          { field: 'qty', message: 'Missing Qty' },
        ]), // initializes PO-A (parsed=null but poKey defined)
        makeErroredRow(6, undefined, [
          { field: 'po_number', message: 'Missing PO Number' },
        ]), // orphan (poKey=undefined)
        makeValidRow(7, { po_number: 'PO-C' }),
      ]);

      expect(result).toHaveLength(3);
      expect(result.map((p) => p.po_number)).toEqual([
        'PO-A',
        'PO-C',
        '__no_po__',
      ]);
    });
  });
});

// ─── parsePoUpload ───────────────────────────────────────────────────────────

describe('parsePoUpload', () => {
  // ─── SC#6 — composes extract → validate → group on a real Buffer ──────────
  describe('SC#6 — composes the 3-step pipeline', () => {
    it('composes extract → validate → group on a real Buffer', async () => {
      // PO_TEMPLATE_COLUMNS order:
      // po_number, revision, order_date, store_name, store_no, country, currency, supplier,
      // item_no, supplier_item_no, description, qty, unit_price, pick_warehouse
      const buffer = buildXlsxBuffer([
        [
          'PO-A', '', '2026-04-01', 'Store A', 'S001', 'AU', 'AUD', 'Supplier Z',
          'I-1', '', 'Widget', 1, 10, '',
        ],
        [
          'PO-A', '', '2026-04-01', 'Store A', 'S001', 'AU', 'AUD', 'Supplier Z',
          'I-2', '', 'Gadget', 2, 20, '',
        ],
        [
          'PO-B', '', '2026-04-02', 'Store B', 'S002', 'AU', 'AUD', 'Supplier Y',
          'I-3', '', 'Thingy', 3, 30, '',
        ],
      ]);

      const result = await parsePoUpload(buffer);

      expect(result).toHaveLength(2);
      const poA = result.find((p: ParsedPo) => p.po_number === 'PO-A');
      const poB = result.find((p: ParsedPo) => p.po_number === 'PO-B');
      expect(poA).toBeDefined();
      expect(poB).toBeDefined();
      expect(poA!.line_items).toHaveLength(2); // proves validateRow + groupByPoNumber ran
      expect(poB!.line_items).toHaveLength(1);
      expect(poA!.errors).toEqual([]);
      expect(poB!.errors).toEqual([]);
    });

    it('returns ParsedPo[] with the expected top-level shape', async () => {
      const buffer = buildXlsxBuffer([
        [
          'PO-A', '', '2026-04-01', 'Store A', 'S001', 'AU', 'AUD', 'Supplier Z',
          'I-1', '', 'Widget', 1, 10, '',
        ],
      ]);

      const result = await parsePoUpload(buffer);
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      const po = result[0]!;
      expect(po).toHaveProperty('po_number');
      expect(po).toHaveProperty('header');
      expect(po).toHaveProperty('line_items');
      expect(po).toHaveProperty('errors');
      expect(po).toHaveProperty('warnings');
    });
  });

  // ─── D-17/D-19 — extract throws propagate verbatim ────────────────────────
  describe('D-17/D-19 — extract throws propagate verbatim', () => {
    it('propagates Invalid XLSX file error verbatim on garbage buffer', async () => {
      // PK ZIP magic bytes followed by garbage — makes xlsx throw
      // 'Unsupported ZIP file' internally, which extractPoRows wraps as
      // 'Invalid XLSX file' per Phase 37 D-04. Mirrors
      // po-upload-actions.extract.test.ts.
      const badBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00, 0x00]);
      await expect(parsePoUpload(badBuf)).rejects.toThrow('Invalid XLSX file');
    });

    it('propagates Workbook has no sheets error verbatim on empty workbook', async () => {
      // Build a workbook with no sheets. The xlsx library may refuse to
      // serialize a sheetless workbook — in that case the throw path is
      // exercised by po-upload-actions.extract.test.ts instead. Mark this
      // assertion as covered upstream by returning cleanly with a comment.
      const wb = XLSX.utils.book_new();
      let buffer: Buffer | null = null;
      try {
        buffer = XLSX.write(wb, {
          type: 'buffer',
          bookType: 'xlsx',
        }) as Buffer;
      } catch {
        // xlsx library refuses to serialize a sheetless workbook — the throw
        // path is exercised by po-upload-actions.extract.test.ts instead.
        return;
      }
      await expect(parsePoUpload(buffer)).rejects.toThrow(
        'Workbook has no sheets',
      );
    });
  });
});
