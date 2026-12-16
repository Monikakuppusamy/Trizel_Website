/**
 * Phase 40 Nyquist coverage — PoUploadPage preview-branch state.
 *
 * Covers:
 *   UPLD-04: Confirm Upload disabled when any PO has errors; helper text rendered
 *   UPLD-05: Cancel from preview resets to empty state (no router.push)
 *   UPLD-07: Zero data rows → "No POs found" card shown; Confirm Upload NOT rendered
 *
 * Strategy: mock parsePoUploadAction to return canned discriminated-union results,
 * then trigger the file-input change event to drive the preview transition.
 * useTransition is synchronous in the jsdom test environment.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

// --- react-i18next: return key as translation ----------------------------
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

// --- Card: override to pass data-test through ----------------------------
vi.mock('@kit/ui/card', () => ({
  Card: ({ children, className, 'data-test': dataTest, ...rest }: any) =>
    React.createElement('div', { className, 'data-test': dataTest, ...rest }, children),
  CardContent: ({ children, className }: any) =>
    React.createElement('div', { className }, children),
  CardDescription: ({ children }: any) => React.createElement('div', {}, children),
  CardHeader: ({ children }: any) => React.createElement('div', {}, children),
  CardTitle: ({ children }: any) => React.createElement('h3', {}, children),
}));

// --- cn: passthrough -----------------------------------------------------
vi.mock('@kit/ui/cn', () => ({
  cn: (...classes: any[]) => classes.filter(Boolean).join(' '),
}));

// --- Button: render as a plain button element ----------------------------
vi.mock('@kit/ui/button', () => ({
  Button: ({ children, onClick, disabled, 'data-test': dataTest, variant, size, type, ...rest }: any) =>
    React.createElement(
      'button',
      { onClick, disabled, 'data-test': dataTest, type: type ?? 'button', ...rest },
      children,
    ),
  buttonVariants: () => '',
}));

// --- lucide-react: render lightweight SVG stubs --------------------------
vi.mock('lucide-react', () => ({
  AlertCircle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'alert-circle' }),
  AlertTriangle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'alert-triangle' }),
  CheckCircle: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'check-circle' }),
  FileSpreadsheet: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'file-spreadsheet' }),
  Loader2: ({ className }: any) => React.createElement('svg', { className, 'data-icon': 'loader2' }),
}));

// --- parsePoUploadAction: mocked to return canned results ----------------
vi.mock('../../_lib/server/po-upload-page-actions', () => ({
  parsePoUploadAction: vi.fn(),
}));

// --- PoPreviewTable: lightweight stub so we don't double-render the table -
vi.mock('./po-preview-table', () => ({
  PoPreviewTable: ({ pos }: any) =>
    React.createElement(
      'div',
      { 'data-test': 'po-preview-table-stub', 'data-po-count': pos.length },
      `PoPreviewTable(${pos.length} POs)`,
    ),
}));

import { PoUploadPage } from '../po-upload-page';
import { parsePoUploadAction } from '../../_lib/server/po-upload-page-actions';
import type { ParsedPo } from '../../_lib/server/po-upload-actions';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeParsedPo(po_number: string, errorCount = 0): ParsedPo {
  return {
    po_number,
    header: { store_name: 'Test Store', order_date: '2026-01-01' },
    line_items: [
      {
        po_number,
        item_no: 'ITEM-1',
        description: 'Widget',
        qty: 1,
        unit_price: 10,
      } as any,
    ],
    line_item_row_numbers: [1],
    errored_row_data: [],
    errors: Array.from({ length: errorCount }, (_, i) => ({
      rowNumber: i + 5,
      field: 'description',
      message: 'Missing Description',
    })),
    warnings: [],
  };
}

// Helper to drive the file upload through the hidden input
async function uploadFile(file: File) {
  const input = document.querySelector<HTMLInputElement>(
    '[data-test="po-upload-file-input"]',
  );
  if (!input) throw new Error('File input not found in DOM');

  await act(async () => {
    const event = new Event('change', { bubbles: true });
    Object.defineProperty(event, 'target', {
      value: { files: [file] },
      writable: false,
    });

    // Use userEvent.upload for realistic file input simulation
    await userEvent.upload(input, file);
  });
}

// Build a File object with arrayBuffer polyfill for jsdom
function makeXlsxFile(name = 'upload.xlsx'): File {
  const buf = Buffer.from('fake xlsx');
  const file = new File([buf], name, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    });
  }
  return file;
}

const DEFAULT_PROPS = {
  accountSlug: 'test-account',
  accountId: '11111111-1111-1111-1111-111111111111',
};

// ---------------------------------------------------------------------------
// UPLD-04: Confirm Upload disabled when any PO has errors
// ---------------------------------------------------------------------------

describe('PoUploadPage — UPLD-04: Confirm Upload disabled gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Confirm Upload is enabled when all POs have zero errors', async () => {
    const pos = [makeParsedPo('PO-001'), makeParsedPo('PO-002')];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const confirmBtn = document.querySelector<HTMLButtonElement>(
        '[data-test="po-confirm-upload-btn"]',
      );
      expect(confirmBtn).toBeInTheDocument();
      expect(confirmBtn).not.toBeDisabled();
    });
  });

  it('Confirm Upload is disabled when at least one PO has errors', async () => {
    const pos = [
      makeParsedPo('PO-001', 0), // ready
      makeParsedPo('PO-002', 1), // 1 error
    ];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const confirmBtn = document.querySelector<HTMLButtonElement>(
        '[data-test="po-confirm-upload-btn"]',
      );
      expect(confirmBtn).toBeInTheDocument();
      expect(confirmBtn).toBeDisabled();
    });
  });

  it('shows helper text "Fix errors in N PO(s) before confirming." when blocked by errors', async () => {
    const pos = [makeParsedPo('PO-001', 2), makeParsedPo('PO-002', 1)];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      // Trans defaults: "Fix errors in {{count}} PO before confirming."
      // errored.length = 2, so text should contain "Fix errors in 2 PO"
      expect(screen.getByText(/Fix errors in 2 PO/i)).toBeInTheDocument();
      expect(screen.getByText(/before confirming/i)).toBeInTheDocument();
    });
  });

  it('does NOT show helper text when no PO has errors', async () => {
    const pos = [makeParsedPo('PO-001')];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      expect(document.querySelector('[data-test="po-confirm-upload-btn"]')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Fix errors/i)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// UPLD-05: Cancel from preview returns to empty state without router.push
// ---------------------------------------------------------------------------

describe('PoUploadPage — UPLD-05: Cancel resets to empty state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clicking Cancel shows dropzone and hides preview page', async () => {
    const pos = [makeParsedPo('PO-001')];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    // Wait for preview to appear
    await waitFor(() => {
      expect(document.querySelector('[data-test="po-preview-page"]')).toBeInTheDocument();
    });

    // Click the (single) Cancel button in the action bar
    const cancelBtn = document.querySelectorAll('[data-test="po-cancel-btn"]')[0]!;
    await act(async () => {
      await userEvent.click(cancelBtn);
    });

    // Preview page should be gone
    expect(document.querySelector('[data-test="po-preview-page"]')).not.toBeInTheDocument();

    // Dropzone should be back
    expect(document.querySelector('[data-test="po-upload-dropzone"]')).toBeInTheDocument();
  });

  it('exactly one Cancel button is shown in preview state (Bug 2: duplicate removed)', async () => {
    const pos = [makeParsedPo('PO-001')];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      expect(document.querySelector('[data-test="po-preview-page"]')).toBeInTheDocument();
    });

    // After Bug 2 fix: only the bottom action-bar Cancel remains
    const cancelBtns = document.querySelectorAll('[data-test="po-cancel-btn"]');
    expect(cancelBtns.length).toBe(1);

    await act(async () => {
      await userEvent.click(cancelBtns[0]!);
    });

    expect(document.querySelector('[data-test="po-preview-page"]')).not.toBeInTheDocument();
    expect(document.querySelector('[data-test="po-upload-dropzone"]')).toBeInTheDocument();
  });

  it('no router.push is called when Cancel is clicked', async () => {
    const pos = [makeParsedPo('PO-001')];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    // The next/navigation mock in setup.ts already has push as vi.fn()
    const { useRouter } = await import('next/navigation');
    const mockRouter = useRouter();

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      expect(document.querySelector('[data-test="po-preview-page"]')).toBeInTheDocument();
    });

    const cancelBtn = document.querySelectorAll('[data-test="po-cancel-btn"]')[0]!;
    await act(async () => {
      await userEvent.click(cancelBtn);
    });

    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// UPLD-07: Zero data rows → No POs found card; Confirm Upload NOT rendered
// ---------------------------------------------------------------------------

describe('PoUploadPage — UPLD-07: zero data rows renders No POs found', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders po-no-pos-found card when parser returns empty pos array', async () => {
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos: [] });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      expect(document.querySelector('[data-test="po-no-pos-found"]')).toBeInTheDocument();
    });
  });

  it('Confirm Upload button is NOT rendered (hidden) when pos is empty', async () => {
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos: [] });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      // Preview page should be shown
      expect(document.querySelector('[data-test="po-preview-page"]')).toBeInTheDocument();
    });

    // Confirm Upload button should be completely absent (not just disabled)
    expect(document.querySelector('[data-test="po-confirm-upload-btn"]')).not.toBeInTheDocument();
  });

  it('Cancel button is still present in the no-pos-found state', async () => {
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos: [] });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      expect(document.querySelector('[data-test="po-no-pos-found"]')).toBeInTheDocument();
    });

    const cancelBtns = document.querySelectorAll('[data-test="po-cancel-btn"]');
    expect(cancelBtns.length).toBeGreaterThanOrEqual(1);
  });

  it('transitions to preview state even when pos is empty (D-11)', async () => {
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos: [] });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    // Initially in empty state
    expect(document.querySelector('[data-test="po-upload-dropzone"]')).toBeInTheDocument();

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      // Must transition to preview, not stay in empty
      expect(document.querySelector('[data-test="po-preview-page"]')).toBeInTheDocument();
      expect(document.querySelector('[data-test="po-upload-dropzone"]')).not.toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// UPLD-02: Summary stat cards render with accurate counts
// ---------------------------------------------------------------------------

describe('PoUploadPage — UPLD-02: summary stat cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stat card shows correct POs found count (excluding __no_po__)', async () => {
    const pos = [
      makeParsedPo('PO-001'),
      makeParsedPo('PO-002'),
      { ...makeParsedPo('__no_po__'), po_number: '__no_po__' },
    ];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const statCard = document.querySelector('[data-test="preview-stat-pos-found"]');
      expect(statCard).toBeInTheDocument();
      // 2 real POs (not __no_po__)
      expect(statCard!.textContent).toContain('2');
    });
  });

  it('stat card shows correct line items total across all POs', async () => {
    const pos = [
      { ...makeParsedPo('PO-001'), line_items: Array(3).fill({} as any) },
      { ...makeParsedPo('PO-002'), line_items: Array(4).fill({} as any) },
    ];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const statCard = document.querySelector('[data-test="preview-stat-line-items"]');
      expect(statCard).toBeInTheDocument();
      // 3 + 4 = 7
      expect(statCard!.textContent).toContain('7');
    });
  });

  it('stat card shows correct ready count (POs with zero errors)', async () => {
    const pos = [
      makeParsedPo('PO-001', 0), // ready
      makeParsedPo('PO-002', 1), // errored
      makeParsedPo('PO-003', 0), // ready
    ];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const statCard = document.querySelector('[data-test="preview-stat-ready"]');
      expect(statCard).toBeInTheDocument();
      // 2 ready
      expect(statCard!.textContent).toContain('2');
    });
  });

  it('stat card shows correct errored count', async () => {
    const pos = [
      makeParsedPo('PO-001', 0),
      makeParsedPo('PO-002', 1),
      makeParsedPo('PO-003', 2),
    ];
    (parsePoUploadAction as any).mockResolvedValue({ success: true, pos });

    render(<PoUploadPage {...DEFAULT_PROPS} />);

    await uploadFile(makeXlsxFile());

    await waitFor(() => {
      const statCard = document.querySelector('[data-test="preview-stat-errored"]');
      expect(statCard).toBeInTheDocument();
      // 2 errored
      expect(statCard!.textContent).toContain('2');
    });
  });
});
