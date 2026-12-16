import { describe, it, expect } from 'vitest';

import { PO_TEMPLATE_COLUMNS } from '../po-template-config';
import { validateRow, type RawRow, type RowError, type ValidatedRow } from '../po-upload-actions';

/**
 * Build a RawRow with all 14 keys defined (matching Phase 37's contract:
 * every key present; undefined = missing sentinel).
 *
 * Defaults produce a fully-valid row that parses cleanly. Per-test overrides
 * exercise individual fields.
 */
function buildRawRow(overrides: Partial<Record<string, unknown>> = {}, rowNumber = 5): RawRow {
  const cells: Record<string, unknown> = {
    po_number: 'LOV-2026-0001',
    revision: undefined,
    order_date: '2026-03-15',
    store_name: 'Bondi Junction',
    store_no: 'S001',
    country: 'AU',
    currency: 'USD',
    supplier: 'Supplier Co',
    item_no: 'ITEM-001',
    supplier_item_no: undefined,
    description: 'Test Item',
    qty: 10,
    unit_price: 9.99,
    pick_warehouse: undefined,
  };
  for (const [key, value] of Object.entries(overrides)) {
    cells[key] = value;
  }
  // Ensure every key from PO_TEMPLATE_COLUMNS is present (Phase 37 contract).
  for (const column of PO_TEMPLATE_COLUMNS) {
    if (!(column.key in cells)) cells[column.key] = undefined;
  }
  return { rowNumber, cells };
}

// ─── SC #1: validateRow exports + return shape ───────────────────────────────

describe('SC #1: validateRow exports + return shape', () => {
  it('returns ValidatedRow with rowNumber, parsed, errors, warnings fields', () => {
    const result = validateRow(buildRawRow());
    expect(result).toHaveProperty('rowNumber');
    expect(result).toHaveProperty('parsed');
    expect(result).toHaveProperty('errors');
    expect(result).toHaveProperty('warnings');
  });

  it('preserves rowNumber from input', () => {
    const result = validateRow(buildRawRow({}, 42));
    expect(result.rowNumber).toBe(42);
  });
});

// ─── SC #2: missing required fields → parsed null + one error per missing field ─

describe('SC #2: missing required fields → parsed null + one error per missing field', () => {
  it('emits Missing <Header> for a single missing required field', () => {
    const result = validateRow(buildRawRow({ order_date: undefined }));
    expect(result.errors.some(
      (e: RowError) => e.field === 'order_date' && e.message === 'Missing Order Date'
    )).toBe(true);
    expect(result.parsed).toBeNull();
  });

  it('emits one error per missing required field (no short-circuit)', () => {
    const allRequiredUndefined: Record<string, unknown> = {
      po_number: undefined,
      order_date: undefined,
      store_name: undefined,
      store_no: undefined,
      country: undefined,
      currency: undefined,
      supplier: undefined,
      item_no: undefined,
      description: undefined,
      qty: undefined,
      unit_price: undefined,
    };
    const result = validateRow(buildRawRow(allRequiredUndefined));
    expect(result.errors.length).toBe(11);
    expect(result.parsed).toBeNull();
    // Each error's field must be a required key
    const requiredKeys = PO_TEMPLATE_COLUMNS
      .filter((col) => col.required)
      .map((col) => col.key);
    for (const err of result.errors) {
      expect(requiredKeys).toContain(err.field);
    }
  });

  it('uses the raw key (not header) as RowError.field', () => {
    const result = validateRow(buildRawRow({ po_number: undefined }));
    expect(result.errors[0]?.field).toBe('po_number');
    // Must NOT be the header string
    expect(result.errors[0]?.field).not.toBe('PO Number *');
    expect(result.errors[0]?.field).not.toBe('PO Number');
  });

  it('never silently drops a row with missing required fields', () => {
    const result = validateRow(buildRawRow({ po_number: undefined }));
    // validateRow always returns an object — never undefined/null at top level
    expect(result).toBeDefined();
    expect(result).not.toBeNull();
    // The ValidatedRow itself is defined; only parsed is null
    expect(result.parsed).toBeNull();
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('does NOT emit an error for a missing OPTIONAL field', () => {
    // revision is optional — default fixture has it undefined
    const result = validateRow(buildRawRow());
    const revisionErrors = result.errors.filter((e: RowError) => e.field === 'revision');
    expect(revisionErrors).toHaveLength(0);
  });
});

// ─── SC #3: date parser — all format variants + 32/13/2026 structured error ──

describe('SC #3: date parser — all format variants + 32/13/2026 structured error', () => {
  const validDateInputs: Array<[string, unknown]> = [
    ['YYYY-MM-DD', '2026-03-15'],
    ['DD/MM/YYYY', '15/03/2026'],
    ['D/M/YYYY',   '15/3/2026'],
    ['D/M/YY',     '15/3/26'],
    ['DD.MM.YYYY', '15.03.2026'],
    ['DD.MM.YY',   '15.03.26'],
    ['DD-Mon-YYYY', '15-Mar-2026'],
    ['DD-Mon-YY',   '15-Mar-26'],
    ['DD-MON-YYYY (case-insensitive)', '15-MAR-2026'],
    ['native Date', new Date(2026, 2, 15)],
  ];

  for (const [label, input] of validDateInputs) {
    it(`accepts ${label} → 2026-03-15`, () => {
      const result = validateRow(buildRawRow({ order_date: input }));
      expect(result.errors).toEqual([]);
      expect(result.parsed?.order_date).toBe('2026-03-15');
    });
  }

  it('32/13/2026 → structured error, never throws', () => {
    let result: ValidatedRow;
    expect(() => {
      result = validateRow(buildRawRow({ order_date: '32/13/2026' }));
    }).not.toThrow();
    result = validateRow(buildRawRow({ order_date: '32/13/2026' }));
    expect(result.errors.some(
      (e: RowError) => e.field === 'order_date' && e.message === 'Invalid date format'
    )).toBe(true);
    expect(result.parsed).toBeNull();
  });

  it('abc → structured error', () => {
    const result = validateRow(buildRawRow({ order_date: 'abc' }));
    expect(result.errors.some(
      (e: RowError) => e.field === 'order_date' && e.message === 'Invalid date format'
    )).toBe(true);
    expect(result.parsed).toBeNull();
  });
});

// ─── SC #4: numeric coercion — qty positive (≤2dp), unit_price non-negative ──

describe('SC #4: numeric coercion — qty positive number (≤2dp), unit_price non-negative', () => {
  const qtyCases: Array<[string, unknown, boolean]> = [
    ['native int 5', 5, true],
    ['string "5"', '5', true],
    ['native zero', 0, false],
    ['string "0"', '0', false],
    ['negative native', -1, false],
    ['negative string', '-1', false],
    // Decimals are now allowed (numeric(16,2)) — client requirement (0.34, 0.08).
    ['decimal native', 1.5, true],
    ['decimal string', '1.5', true],
    ['two-decimal string "0.34"', '0.34', true],
    ['cents string "0.08"', '0.08', true],
    ['three-decimal string "1.234"', '1.234', false], // > 2dp rejected
    ['non-numeric string', 'abc', false],
    ['thousands-separated string', '1,000', false],
  ];

  for (const [label, input, shouldPass] of qtyCases) {
    it(`qty ${label} → ${shouldPass ? 'passes' : 'fails with "Qty must be a positive number (up to 2 decimals)"'}`, () => {
      const result = validateRow(buildRawRow({ qty: input }));
      if (shouldPass) {
        expect(result.errors).toEqual([]);
        expect(typeof result.parsed?.qty).toBe('number');
      } else {
        expect(result.errors.some(
          (e: RowError) => e.field === 'qty' && e.message === 'Qty must be a positive number (up to 2 decimals)'
        )).toBe(true);
        expect(result.parsed).toBeNull();
      }
    });
  }

  const unitPriceCases: Array<[string, unknown, boolean]> = [
    ['native zero', 0, true],
    ['string "0"', '0', true],
    ['positive decimal native', 5.5, true],
    ['positive decimal string', '5.5', true],
    ['negative decimal native', -0.01, false],
    ['negative decimal string', '-0.01', false],
    ['non-numeric string', 'abc', false],
    ['currency-prefixed string', '$100.50', false],
    ['thousands-separated string', '1,000.00', false],
  ];

  for (const [label, input, shouldPass] of unitPriceCases) {
    it(`unit_price ${label} → ${shouldPass ? 'passes' : 'fails with "Unit price must be 0 or greater"'}`, () => {
      const result = validateRow(buildRawRow({ unit_price: input }));
      if (shouldPass) {
        expect(result.errors).toEqual([]);
        expect(typeof result.parsed?.unit_price).toBe('number');
      } else {
        expect(result.errors.some(
          (e: RowError) => e.field === 'unit_price' && e.message === 'Unit price must be 0 or greater'
        )).toBe(true);
        expect(result.parsed).toBeNull();
      }
    });
  }
});

// ─── SC #5: currency ISO 4217 — warning, not blocking ────────────────────────

describe('SC #5: currency ISO 4217 — warning, not blocking', () => {
  it('lowercase usd normalizes silently to USD with no warning', () => {
    const result = validateRow(buildRawRow({ currency: 'usd' }));
    expect(result.warnings).toHaveLength(0);
    expect(result.parsed?.currency).toBe('USD');
    expect(result.errors).toEqual([]);
  });

  it('mixed-case Usd normalizes silently to USD', () => {
    const result = validateRow(buildRawRow({ currency: 'Usd' }));
    expect(result.warnings).toHaveLength(0);
    expect(result.parsed?.currency).toBe('USD');
    expect(result.errors).toEqual([]);
  });

  it('US Dollar emits currency warning but not error', () => {
    const result = validateRow(buildRawRow({ currency: 'US Dollar' }));
    expect(result.warnings.some(
      (w: RowError) =>
        w.field === 'currency' &&
        w.message === 'Currency should be a 3-letter ISO 4217 code (e.g. USD, EUR)'
    )).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.parsed).not.toBeNull();
  });

  it('missing currency emits Missing Currency error (required field)', () => {
    const result = validateRow(buildRawRow({ currency: undefined }));
    expect(result.errors.some(
      (e: RowError) => e.field === 'currency' && e.message === 'Missing Currency'
    )).toBe(true);
    expect(result.parsed).toBeNull();
  });
});

// ─── SC #6: fully valid row ───────────────────────────────────────────────────

describe('SC #6: fully valid row', () => {
  it('returns parsed with typed PoTemplateRow, errors [], warnings []', () => {
    const result = validateRow(buildRawRow());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.parsed).not.toBeNull();
    expect(typeof result.parsed?.qty).toBe('number');
    expect(typeof result.parsed?.unit_price).toBe('number');
    expect(result.parsed?.order_date).toBe('2026-03-15');
    expect(result.parsed?.currency).toBe('USD');
  });
});

// ─── D-04: DD-Mon year imputation warning ────────────────────────────────────

describe('D-04: DD-Mon year imputation warning', () => {
  it('DD-Mon on order_date imputes current year + emits non-blocking warning', () => {
    const result = validateRow(buildRawRow({ order_date: '15-Mar' }));
    const currentYear = new Date().getFullYear();
    expect(result.parsed?.order_date).toBe(`${currentYear}-03-15`);
    expect(result.warnings.some(
      (w: RowError) =>
        w.field === 'order_date' &&
        w.message === `Order date year defaulted to ${currentYear}`
    )).toBe(true);
    expect(result.errors).toEqual([]);
  });
});

// ─── D-10: optional-field type error does NOT force parsed null ───────────────

describe('D-10: optional-field type error does NOT force parsed null', () => {
  it('optional field with boolean value emits error but parsed stays populated', () => {
    const result = validateRow(buildRawRow({ revision: true }));
    expect(result.errors.some((e: RowError) => e.field === 'revision')).toBe(true);
    expect(result.parsed).not.toBeNull(); // optional failure does NOT force null
  });
});

// ─── No silent failures — 32/13/2026 specifically (UPLD-03 spec example) ─────

describe('no silent failures — 32/13/2026 specifically (UPLD-03 spec example)', () => {
  it('returns structured error for 32/13/2026 (spec example from ROADMAP)', () => {
    const result = validateRow(buildRawRow({ order_date: '32/13/2026' }));
    expect(result.errors.some(
      (e: RowError) => e.field === 'order_date' && e.message === 'Invalid date format'
    )).toBe(true);
    expect(result.parsed).toBeNull();
  });
});
