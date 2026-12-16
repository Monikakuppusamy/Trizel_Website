/**
 * Phase 46 Plan 04 D-24 — UnmatchedPosTable component tests.
 *
 * Mocks: PoAutocompleteCombobox (button that emits a real PO selection on
 * click), resolvePoMapping (vi.fn returning success), toast (silent).
 *
 * Cases:
 *   1. Renders one row per shipment supplied
 *   2. Confirm button disabled by default (no PO selected)
 *   3. Selecting a PO via the combobox enables Confirm
 *   4. Clicking Confirm calls resolvePoMapping with the right IDs
 *   (bonus) Empty state renders when zero rows
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';

// Override the global @kit/ui/table mock from test/setup.ts so that
// arbitrary props (most importantly `data-test`) flow through to the
// rendered DOM elements. The default mock in setup.ts strips them.
vi.mock('@kit/ui/table', () => ({
  Table: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('table', props, children),
  TableBody: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('tbody', props, children),
  TableCell: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('td', props, children),
  TableHead: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('th', props, children),
  TableHeader: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('thead', props, children),
  TableRow: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    React.createElement('tr', props, children),
}));

// Mock the combobox: a single button that, when clicked, emits a "real PO"
// selection (po_number + poId) via onValueChange. This drives the table's
// per-row selection state without exercising the real Popover/Command UI.
vi.mock('../po-autocomplete-combobox', () => ({
  PoAutocompleteCombobox: ({
    onValueChange,
  }: {
    accountId: string;
    value: string;
    selectedPoId: string | null;
    onValueChange: (poNumber: string, poId: string | null) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-test="mock-combobox-select"
      onClick={() => onValueChange('PO-001', 'po-1')}
    >
      pick PO-001
    </button>
  ),
}));

// Mock the server action so we can assert call arguments without hitting
// the network/Supabase layer.
const resolvePoMappingMock = vi.fn().mockResolvedValue({ success: true });
vi.mock('../../_lib/server/mapping-actions', () => ({
  resolvePoMapping: (...args: unknown[]) => resolvePoMappingMock(...args),
}));

// Silence toast side-effects.
vi.mock('@kit/ui/sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// Bypass Trans i18n loading — return the defaults string directly so
// queries by visible text still work.
vi.mock('@kit/ui/trans', () => ({
  Trans: ({ defaults, i18nKey }: { defaults?: string; i18nKey: string }) => (
    <>{defaults ?? i18nKey}</>
  ),
}));

import { UnmatchedPosTable } from '../unmatched-pos-table';

const ACCOUNT_ID = 'acc-1';

const baseRows = [
  {
    id: 'ship-1',
    shipment_number: 'SHP-001',
    po_link_status: 'unmatched' as const,
    raw_po_reference: 'LOV-999',
    eta: '2026-06-01',
    container_number: 'CNTR-1',
  },
  {
    id: 'ship-2',
    shipment_number: 'SHP-002',
    po_link_status: 'no_po' as const,
    raw_po_reference: null,
    eta: null,
    container_number: null,
  },
];

const $ = (sel: string) => document.querySelector(sel);
const $$ = (sel: string) => Array.from(document.querySelectorAll(sel));

describe('UnmatchedPosTable', () => {
  beforeEach(() => {
    resolvePoMappingMock.mockClear();
    cleanup();
  });

  it('renders one row per shipment passed in', () => {
    render(<UnmatchedPosTable accountId={ACCOUNT_ID} rows={baseRows} />);

    expect($('[data-test="unmatched-pos-row-ship-1"]')).not.toBeNull();
    expect($('[data-test="unmatched-pos-row-ship-2"]')).not.toBeNull();
    expect($$('[data-test^="unmatched-pos-row-"]').length).toBe(2);
  });

  it('disables the Confirm button by default (no PO selected)', () => {
    render(<UnmatchedPosTable accountId={ACCOUNT_ID} rows={baseRows} />);

    const confirmBtn = $(
      '[data-test="unmatched-pos-confirm-ship-1"]',
    ) as HTMLButtonElement;

    expect(confirmBtn).not.toBeNull();
    expect(confirmBtn.disabled).toBe(true);
  });

  it('enables Confirm once a PO is selected via the combobox', () => {
    render(<UnmatchedPosTable accountId={ACCOUNT_ID} rows={baseRows} />);

    const confirmBtn = $(
      '[data-test="unmatched-pos-confirm-ship-1"]',
    ) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Trigger row 1's mock combobox -> emits onValueChange('PO-001','po-1')
    const row1 = $('[data-test="unmatched-pos-row-ship-1"]')!;
    const comboBtn = row1.querySelector(
      '[data-test="mock-combobox-select"]',
    ) as HTMLButtonElement;
    fireEvent.click(comboBtn);

    expect(confirmBtn.disabled).toBe(false);
  });

  it('clicking Confirm calls resolvePoMapping with { accountId, shipmentId, purchaseOrderId }', async () => {
    render(<UnmatchedPosTable accountId={ACCOUNT_ID} rows={baseRows} />);

    // Select a PO for row 1
    const row1 = $('[data-test="unmatched-pos-row-ship-1"]')!;
    fireEvent.click(
      row1.querySelector(
        '[data-test="mock-combobox-select"]',
      ) as HTMLButtonElement,
    );

    // Click Confirm
    const confirmBtn = $(
      '[data-test="unmatched-pos-confirm-ship-1"]',
    ) as HTMLButtonElement;
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(resolvePoMappingMock).toHaveBeenCalledTimes(1);
    });

    expect(resolvePoMappingMock).toHaveBeenCalledWith({
      accountId: ACCOUNT_ID,
      shipmentId: 'ship-1',
      purchaseOrderId: 'po-1',
    });
  });

  it('renders the empty-state placeholder when rows is empty', () => {
    render(<UnmatchedPosTable accountId={ACCOUNT_ID} rows={[]} />);

    expect($('[data-test="unmatched-pos-empty-state"]')).not.toBeNull();
    // Default English string from Trans mock
    expect(document.body.textContent).toContain(
      'All shipments are mapped to a PO.',
    );
  });
});
