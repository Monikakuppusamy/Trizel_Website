import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';

import { PO_TEMPLATE_COLUMNS } from '../po-template-config';
import { extractPoRows, type RawRow } from '../po-upload-actions';

/**
 * Build a Buffer containing a workbook with the given sheets.
 *
 * Each sheet gets 4 placeholder header rows (rows 1-4) matching the real
 * template structure that extractPoRows skips, followed by the provided
 * dataRows starting at XLSX row 5.
 *
 * `dataRows` is an array of cell arrays where each inner array has up to 14
 * values (one per PO_TEMPLATE_COLUMNS entry, in order). A cell value of
 * undefined is written as an empty cell. Pass an all-undefined row to simulate
 * a blank intermediate row.
 */
function buildFixtureBuffer(options: {
  sheets: Array<{ name: string; dataRows: ReadonlyArray<ReadonlyArray<unknown>> }>;
}): Buffer {
  const workbook = XLSX.utils.book_new();

  for (const { name, dataRows } of options.sheets) {
    // Rows 1-4: placeholder header content — extractPoRows skips these regardless of values.
    const headerRows: Array<Array<string | null>> = [
      ['Multi-PO Upload Template', null, null, null, null, null, null, null, null, null, null, null, null, null],
      ['Fill data starting at row 5. Do not edit this sheet name.', null, null, null, null, null, null, null, null, null, null, null, null, null],
      ['Purchase Order Headers', null, null, null, null, null, null, null, 'Line Items', null, null, null, null, null],
      PO_TEMPLATE_COLUMNS.map((col) => col.header),
    ];

    // Build combined rows array: header + data
    const allRows: ReadonlyArray<ReadonlyArray<unknown>> = [
      ...headerRows,
      ...dataRows,
    ];

    // Map undefined to null for aoa_to_sheet (undefined cells would be omitted;
    // null produces an empty cell entry that XLSX.read can recognize).
    const sheetData = allRows.map((row) =>
      (row as unknown[]).map((v) => (v === undefined ? null : v)),
    );

    const ws = XLSX.utils.aoa_to_sheet(sheetData, { cellDates: true });

    // Post-process: re-tag Date objects so cellDates: true on read round-trips correctly.
    // aoa_to_sheet may serialize Date as a number serial; we need the 'd' type tag.
    for (let r = 0; r < allRows.length; r++) {
      const row = allRows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const v = row[c];
        if (v instanceof Date) {
          const addr = XLSX.utils.encode_cell({ r, c });
          ws[addr] = { t: 'd', v };
        }
      }
    }

    XLSX.utils.book_append_sheet(workbook, ws, name);
  }

  const writeOpts = { type: 'buffer' as const, bookType: 'xlsx' as const, cellDates: true };
  return XLSX.write(workbook, writeOpts) as Buffer;
}

describe('extractPoRows', () => {
  // Test 1: SC #6 canonical fixture — 3 POs x 5 line items + 2 blank intermediate rows = 15 RawRow.
  it('returns exactly 15 RawRow on 3 POs x 5 line items with 2 blank intermediate rows', () => {
    // PO_TEMPLATE_COLUMNS order: po_number, revision, order_date, store_name, store_no,
    //                            country, currency, supplier, item_no, supplier_item_no,
    //                            description, qty, unit_price, pick_warehouse
    const makeRow = (poNum: string, itemSuffix: number): ReadonlyArray<unknown> => [
      poNum, undefined, new Date('2026-04-01'), 'Store A', 'ST001',
      'SG', 'USD', 'Acme',
      `ITEM-${poNum}-${itemSuffix}`, undefined, `Description ${itemSuffix}`, 10, 5.50, undefined,
    ];
    const blankRow: ReadonlyArray<unknown> = Array(14).fill(undefined);

    // PO-001: rows 5-9 (5 items), PO-002: rows 10-14 (5 items), blank at row 15,
    // PO-003: rows 16-20 (5 items), blank at row 21
    const dataRows: ReadonlyArray<ReadonlyArray<unknown>> = [
      makeRow('PO-001', 1), makeRow('PO-001', 2), makeRow('PO-001', 3), makeRow('PO-001', 4), makeRow('PO-001', 5),
      makeRow('PO-002', 1), makeRow('PO-002', 2), makeRow('PO-002', 3), makeRow('PO-002', 4), makeRow('PO-002', 5),
      blankRow,
      makeRow('PO-003', 1), makeRow('PO-003', 2), makeRow('PO-003', 3), makeRow('PO-003', 4), makeRow('PO-003', 5),
      blankRow,
    ];

    const buf = buildFixtureBuffer({ sheets: [{ name: 'Template', dataRows }] });
    const result = extractPoRows(buf);

    expect(result).toHaveLength(15);

    // rowNumber authenticity: blank at data-index 10 is XLSX row 15 (4 headers + 10 + 1).
    // blank at data-index 16 is XLSX row 21. Those row numbers must be absent.
    const rowNumbers = result.map((r: RawRow) => r.rowNumber);
    expect(rowNumbers).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20]);

    // All-keys-present contract: every RawRow.cells has 14 keys.
    for (const row of result) {
      expect(Object.keys(row.cells)).toHaveLength(14);
      expect(row.cells).toHaveProperty('po_number');
      expect(row.cells).toHaveProperty('pick_warehouse');
    }
  });

  // Test 2: D-02 sheet lookup — Template sheet is NOT first.
  it('reads the Template sheet by name even when it is not the first sheet', () => {
    const buf = buildFixtureBuffer({
      sheets: [
        {
          name: 'Instructions',
          dataRows: [['WRONG', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]],
        },
        {
          name: 'Template',
          dataRows: [['PO-001', undefined, new Date('2026-04-01'), 'Store', 'S1', 'SG', 'USD', 'Acme', 'I1', undefined, 'D', 1, 1.0, undefined]],
        },
        {
          name: 'Legend',
          dataRows: [],
        },
      ],
    });
    const result = extractPoRows(buf);
    expect(result).toHaveLength(1);
    expect(result[0]?.cells.po_number).toBe('PO-001');
  });

  // Test 3: D-02 fallback — no 'Template' sheet, fall back to SheetNames[0].
  it('falls back to the first sheet when no sheet is named Template', () => {
    const buf = buildFixtureBuffer({
      sheets: [
        {
          name: 'Sheet1',
          dataRows: [
            ['PO-001', undefined, new Date('2026-04-01'), 'S', 'S1', 'SG', 'USD', 'A', 'I1', undefined, 'D', 1, 1.0, undefined],
            ['PO-002', undefined, new Date('2026-04-02'), 'S', 'S2', 'SG', 'USD', 'A', 'I2', undefined, 'D', 2, 2.0, undefined],
          ],
        },
      ],
    });
    const result = extractPoRows(buf);
    expect(result).toHaveLength(2);
  });

  // Test 4: D-04 valid-but-empty -> [].
  it('returns [] when the sheet has zero data rows after the header skip', () => {
    const buf = buildFixtureBuffer({ sheets: [{ name: 'Template', dataRows: [] }] });
    expect(extractPoRows(buf)).toEqual([]);
  });

  // Test 5: D-04 malformed XLSX -> throw Invalid XLSX file with { cause }.
  // Uses a buffer with PK magic bytes (ZIP signature) followed by garbage — this makes
  // xlsx throw "Unsupported ZIP file" internally, which extractPoRows wraps per D-04.
  it('throws Error("Invalid XLSX file") with cause on malformed buffer', () => {
    const badBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00, 0x00]);
    expect(() => extractPoRows(badBuf)).toThrow('Invalid XLSX file');
    try {
      extractPoRows(badBuf);
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).cause).toBeDefined();
    }
  });

  // Test 6: D-03 lenient blank — whitespace-only cell treated as blank row.
  it('silently filters rows where only whitespace exists in any cell', () => {
    const buf = buildFixtureBuffer({
      sheets: [{
        name: 'Template',
        dataRows: [
          // Only revision (col index 1) has whitespace; all other 13 cells empty.
          [undefined, '   ', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined],
        ],
      }],
    });
    expect(extractPoRows(buf)).toEqual([]);
  });

  // Test 7: D-05 all-keys-present contract.
  it('returns all 14 keys in cells with undefined for empties, even when only one cell has a value', () => {
    const buf = buildFixtureBuffer({
      sheets: [{
        name: 'Template',
        dataRows: [
          ['PO-001', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined],
        ],
      }],
    });
    const result = extractPoRows(buf);
    expect(result).toHaveLength(1);
    const row = result[0]!;
    expect(row.cells.po_number).toBe('PO-001');
    // All other 13 keys present and undefined.
    const otherKeys = PO_TEMPLATE_COLUMNS.filter((c) => c.key !== 'po_number').map((c) => c.key);
    for (const key of otherKeys) {
      expect(row.cells).toHaveProperty(key);
      expect(row.cells[key]).toBeUndefined();
    }
  });

  // Test 8: D-05 native Date passthrough (verifies cellDates: true).
  it('returns native JS Date objects for date-typed cells (cellDates: true)', () => {
    const orderDate = new Date('2026-04-24T00:00:00.000Z');
    const buf = buildFixtureBuffer({
      sheets: [{
        name: 'Template',
        dataRows: [
          ['PO-001', undefined, orderDate, 'S', 'S1', 'SG', 'USD', 'A', 'I1', undefined, 'D', 1, 1.0, undefined],
        ],
      }],
    });
    const result = extractPoRows(buf);
    expect(result).toHaveLength(1);
    expect(result[0]!.cells.order_date).toBeInstanceOf(Date);
  });
});
