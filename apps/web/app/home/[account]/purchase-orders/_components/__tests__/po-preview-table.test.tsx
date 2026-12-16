/**
 * Phase 40 Nyquist coverage — PoPreviewTable component rendering.
 *
 * Covers: UPLD-02 (4-column table, stat counts), UPLD-03 (per-row error sub-rows),
 * UPLD-08 (header-conflict errors render under offending PO).
 *
 * Trans is mocked to render defaults with {{key}} substitution.
 * Card is re-mocked to pass-through all props including data-test.
 * react-i18next is mocked for useTranslation.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';

// --- Trans: render defaults with {{key}} substitution ----------------------
vi.mock('@kit/ui/trans', () => ({
  Trans: ({ defaults, values, i18nKey }: any) => {
    let s = defaults ?? i18nKey ?? '';
    if (values) {
      for (const [k, v] of Object.entries(values as Record<string, unknown>)) {
        s = s.replaceAll(`{{${k}}}`, String(v));
      }
    }
    return s;
  },
}));

// --- Card: override setup.ts mock to pass through data-test ----------------
vi.mock('@kit/ui/card', () => ({
  Card: ({ children, className, 'data-test': dataTest, ...rest }: any) =>
    React.createElement('div', { className, 'data-test': dataTest, ...rest }, children),
  CardContent: ({ children, className }: any) =>
    React.createElement('div', { className }, children),
  CardDescription: ({ children }: any) => React.createElement('div', {}, children),
  CardHeader: ({ children }: any) => React.createElement('div', {}, children),
  CardTitle: ({ children }: any) => React.createElement('h3', {}, children),
}));

// --- cn: passthrough -------------------------------------------------------
vi.mock('@kit/ui/cn', () => ({
  cn: (...classes: any[]) => classes.filter(Boolean).join(' '),
}));

// --- lucide-react: render simple SVG placeholders -------------------------
vi.mock('lucide-react', () => ({
  AlertCircle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'alert-circle' }),
  AlertTriangle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'alert-triangle' }),
  CheckCircle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'check-circle' }),
  ChevronDown: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'chevron-down' }),
  ChevronRight: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'chevron-right' }),
  FileSpreadsheet: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'file-spreadsheet' }),
  Loader2: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'loader2' }),
}));

import { PoPreviewTable } from '../po-preview-table';
import type { ParsedPo } from '../../_lib/server/po-upload-actions';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeParsedPo(
  po_number: string,
  overrides: Partial<ParsedPo> = {},
): ParsedPo {
  const {
    line_items: lineItemsOverride,
    line_item_row_numbers: rowNumbersOverride,
    ...rest
  } = overrides;
  const lineItems = lineItemsOverride ?? [
    {
      po_number,
      item_no: 'ITEM-1',
      description: 'Widget',
      qty: 2,
      unit_price: 5,
    } as any,
  ];
  // Default row numbers start at 1 and run sequentially. Tests that need
  // specific rowNumbers can pass `line_item_row_numbers` explicitly.
  const rowNumbers =
    rowNumbersOverride ?? lineItems.map((_, i) => i + 1);
  return {
    po_number,
    header: { store_name: 'Test Store', order_date: '2026-01-01' },
    line_items: lineItems,
    line_item_row_numbers: rowNumbers,
    errored_row_data: [],
    errors: [],
    warnings: [],
    ...rest,
  };
}

// ---------------------------------------------------------------------------
// UPLD-02: 4-column table with PO Number, Store, Line Items, Status columns
// ---------------------------------------------------------------------------

describe('PoPreviewTable — UPLD-02: table structure and stat counts', () => {
  it('renders a table with 4 header columns: PO Number, Store, Line Items, Status', () => {
    render(<PoPreviewTable pos={[makeParsedPo('PO-001')]} />);

    // Assert headers via column names rendered by Trans defaults
    expect(document.querySelector('[data-test="preview-table"]')).toBeInTheDocument();
    expect(screen.getByText('PO Number')).toBeInTheDocument();
    expect(screen.getByText('Store')).toBeInTheDocument();
    expect(screen.getByText('Line Items')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
  });

  it('renders one main row per ParsedPo with correct PO number, store, line item count', () => {
    const pos = [
      makeParsedPo('PO-001', {
        header: { store_name: 'Store Alpha' },
        line_items: Array(3).fill({} as any),
      }),
      makeParsedPo('PO-002', {
        header: { store_name: 'Store Beta' },
        line_items: Array(5).fill({} as any),
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const rows = document.querySelectorAll('[data-test="preview-po-row"]');
    expect(rows).toHaveLength(2);

    // First row shows PO-001, Store Alpha, 3 line items
    expect(rows[0]).toHaveAttribute('data-po-number', 'PO-001');
    expect(rows[0]!.textContent).toContain('PO-001');
    expect(rows[0]!.textContent).toContain('Store Alpha');
    expect(rows[0]!.textContent).toContain('3');

    // Second row shows PO-002, Store Beta, 5 line items
    expect(rows[1]).toHaveAttribute('data-po-number', 'PO-002');
    expect(rows[1]!.textContent).toContain('Store Beta');
    expect(rows[1]!.textContent).toContain('5');
  });

  it('renders Ready status for a PO with no errors and no warnings', () => {
    render(<PoPreviewTable pos={[makeParsedPo('PO-001')]} />);

    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('renders Store cell as "—" when header.store_name is absent (orphan bucket)', () => {
    const orphan: ParsedPo = {
      po_number: '__no_po__',
      header: {},
      line_items: [],
      line_item_row_numbers: [],
      errored_row_data: [],
      errors: [],
      warnings: [],
    };

    render(<PoPreviewTable pos={[orphan]} />);

    const rows = document.querySelectorAll('[data-test="preview-po-row"]');
    expect(rows).toHaveLength(1);
    // Store cell should show —
    expect(rows[0]!.textContent).toContain('—');
  });

  it('renders "Unassigned rows" label for the __no_po__ orphan bucket', () => {
    const orphan: ParsedPo = {
      po_number: '__no_po__',
      header: { store_name: 'Some Store' },
      line_items: [],
      line_item_row_numbers: [],
      errored_row_data: [],
      errors: [],
      warnings: [],
    };

    render(<PoPreviewTable pos={[orphan]} />);

    expect(screen.getByText('Unassigned rows')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// UPLD-03: per-row error sub-rows auto-expanded under errored PO
// ---------------------------------------------------------------------------

describe('PoPreviewTable — UPLD-03: per-row error badges (TRZ-67 inline)', () => {
  it('renders an inline error badge for a row with one error', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          { rowNumber: 5, field: 'description', message: 'Missing Description' },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0]!.textContent).toContain('Missing Description');
    expect(badges[0]).toHaveAttribute('data-row-number', '5');
  });

  it('renders one error badge per errored input row', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          { rowNumber: 5, field: 'description', message: 'Missing Description' },
          { rowNumber: 7, field: 'qty', message: 'Invalid quantity' },
          { rowNumber: 9, field: 'unit_price', message: 'Negative price not allowed' },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(3);
    expect(badges[0]!.textContent).toContain('Missing Description');
    expect(badges[1]!.textContent).toContain('Invalid quantity');
    expect(badges[2]!.textContent).toContain('Negative price not allowed');
  });

  it('joins multiple errors on the same row with a separator inside one badge', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          { rowNumber: 5, field: 'description', message: 'Missing Description' },
          { rowNumber: 5, field: 'qty', message: 'Missing Qty' },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    // ONE row, ONE badge containing both messages
    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0]!.textContent).toContain('Missing Description');
    expect(badges[0]!.textContent).toContain('Missing Qty');
  });

  it('renders no error badges for a PO with no errors', () => {
    render(<PoPreviewTable pos={[makeParsedPo('PO-001')]} />);

    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(0);
  });

  it('renders errored PO main row with aria-expanded="true"', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [{ rowNumber: 5, field: 'description', message: 'Missing Description' }],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const mainRow = document.querySelector('[data-test="preview-po-row"]');
    expect(mainRow).toHaveAttribute('aria-expanded', 'true');
  });

  it('error badges appear under their PO and not under a sibling PO', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [{ rowNumber: 5, field: 'description', message: 'Error for PO-001' }],
      }),
      makeParsedPo('PO-002'),
    ];

    render(<PoPreviewTable pos={pos} />);

    const allBadges = document.querySelectorAll('[data-test="preview-error-badge"]');
    // Only 1 badge total — PO-002 has none
    expect(allBadges).toHaveLength(1);
    expect(allBadges[0]!.textContent).toContain('Error for PO-001');
  });

  it('renders the errored row using errored_row_data partial display values, not dashes', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          { rowNumber: 5, field: 'description', message: 'Missing Description' },
        ],
        errored_row_data: [
          {
            rowNumber: 5,
            display: { item_no: 'ITEM-005', qty: 10, unit_price: 12.5 },
          },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const erroredRow = document.querySelector('[data-test="preview-errored-row"]');
    expect(erroredRow).not.toBeNull();
    // Partial data rendered: item_no, qty, unit_price all show real values
    expect(erroredRow!.textContent).toContain('ITEM-005');
    expect(erroredRow!.textContent).toContain('10');
    expect(erroredRow!.textContent).toContain('12.5');
    // Description is missing → renders as '—'
    expect(erroredRow!.textContent).toContain('—');
    // Error message badge is on this same row
    const badge = erroredRow!.querySelector('[data-test="preview-error-badge"]');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain('Missing Description');
  });
});

// ---------------------------------------------------------------------------
// UPLD-08: header-conflict errors render as error sub-rows
// ---------------------------------------------------------------------------

describe('PoPreviewTable — UPLD-08: header-conflict error badges', () => {
  it('renders "Conflicting header value on row N: <field>" inline as a badge', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          {
            rowNumber: 8,
            field: 'store_name',
            message: 'Conflicting header value on row 8: store_name',
          },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0]!.textContent).toContain(
      'Conflicting header value on row 8: store_name',
    );
  });

  it('renders multiple header-conflict errors as separate row badges', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [
          {
            rowNumber: 6,
            field: 'store_name',
            message: 'Conflicting header value on row 6: store_name',
          },
          {
            rowNumber: 7,
            field: 'currency',
            message: 'Conflicting header value on row 7: currency',
          },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const badges = document.querySelectorAll('[data-test="preview-error-badge"]');
    expect(badges).toHaveLength(2);
    expect(badges[0]!.textContent).toContain('Conflicting header value on row 6: store_name');
    expect(badges[1]!.textContent).toContain('Conflicting header value on row 7: currency');
  });
});

// ---------------------------------------------------------------------------
// Warning sub-rows (D-02: warnings after errors, amber channel)
// ---------------------------------------------------------------------------

describe('PoPreviewTable — warning badges (TRZ-67 inline)', () => {
  it('renders an inline warning badge on the affected row', () => {
    const pos = [
      makeParsedPo('PO-001', {
        warnings: [
          { rowNumber: 6, field: 'order_date', message: 'Date format non-standard' },
        ],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const badges = document.querySelectorAll('[data-test="preview-warning-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0]!.textContent).toContain('Date format non-standard');
    expect(badges[0]).toHaveAttribute('data-row-number', '6');
  });

  it('renders error and warning badges in row-number order when both are present', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [{ rowNumber: 5, field: 'description', message: 'Missing Description' }],
        warnings: [{ rowNumber: 6, field: 'order_date', message: 'Date non-standard' }],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const allBadges = document.querySelectorAll(
      '[data-test="preview-error-badge"], [data-test="preview-warning-badge"]',
    );
    // Error badge (row 5) comes before warning badge (row 6) by input order
    expect(allBadges).toHaveLength(2);
    expect(allBadges[0]).toHaveAttribute('data-test', 'preview-error-badge');
    expect(allBadges[1]).toHaveAttribute('data-test', 'preview-warning-badge');
  });

  it('renders both badges on the same row when one input row has both an error and a warning', () => {
    const pos = [
      makeParsedPo('PO-001', {
        errors: [{ rowNumber: 5, field: 'description', message: 'Missing Description' }],
        warnings: [{ rowNumber: 5, field: 'order_date', message: 'Date non-standard' }],
      }),
    ];

    render(<PoPreviewTable pos={pos} />);

    const errorBadges = document.querySelectorAll('[data-test="preview-error-badge"]');
    const warningBadges = document.querySelectorAll('[data-test="preview-warning-badge"]');
    expect(errorBadges).toHaveLength(1);
    expect(warningBadges).toHaveLength(1);
    expect(errorBadges[0]).toHaveAttribute('data-row-number', '5');
    expect(warningBadges[0]).toHaveAttribute('data-row-number', '5');
  });
});
