/**
 * Multi-Currency Line Items Component Tests (Phase 50-14)
 *
 * Tests the FX-aware render contract introduced in Plan 50-14 to close UAT
 * Gap C (40 EUR + 169.64 PLN displayed as €209.64 instead of ~€80):
 *   a. N/A (CODE) fallback when converted_amount is null and fxRates is empty
 *   b. Converted base-currency amount renders when fxRates contains the rate
 *   c. Grand total uses calculateGrandTotal(safeLines, baseCurrency, fxRates)
 *   d. Warning chip renders when at least one row is unconverted
 *   e. NO warning chip when all rows are convertible
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock react-i18next so useTranslation().t returns the key + JSON values.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}::${JSON.stringify(values)}` : key,
    i18n: { changeLanguage: vi.fn() },
  }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

// Stub the toast API to mirror sonner@2.0.7 — toast.promise returns
// something with .unwrap(). Avoids the inline-edit save chain crashing
// when (incidentally) exercised by the wrapper.
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: (promise: Promise<unknown>) => ({
      unwrap: () => promise,
    }),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

// Mock the server-action import — the component imports it eagerly, but
// these tests never trigger a save, so a noop suffices.
vi.mock('../../../_lib/server/invoice-edit-actions', () => ({
  updateInvoiceMultiCurrencyAction: vi.fn().mockResolvedValue(undefined),
}));

// Avoid loading the heavy Tooltip portal — the tests assert on direct DOM
// nodes, not on Radix's portalled tooltip contents.
vi.mock('@kit/ui/tooltip', () => ({
  TooltipProvider: ({ children }: any) =>
    React.createElement(React.Fragment, null, children),
  Tooltip: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipTrigger: ({ children }: any) =>
    React.createElement(React.Fragment, null, children),
  TooltipContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tooltip-content' }, children),
}));

import { MultiCurrencyLineItems } from '../multi-currency-line-items';
import type { CurrencyLineItem } from '../../../_lib/schemas/enhanced-extracted-data.schema';

describe('MultiCurrencyLineItems — FX-aware render (Phase 50-14)', () => {
  it('a. renders N/A (CODE) for a foreign-currency line when converted_amount is null and fxRates is empty', () => {
    const lineItems: CurrencyLineItem[] = [
      {
        description: 'PLN Charge',
        quantity: 1,
        rate: 169.64,
        amount: 169.64,
        currency_code: 'PLN',
        converted_amount: null,
      },
    ];

    render(
      <MultiCurrencyLineItems
        lineItems={lineItems}
        baseCurrency="EUR"
        fxRates={{}}
      />,
    );

    // N/A (PLN) appears via the dedicated test id
    const naCell = screen.getByTestId('converted-amount-na');
    expect(naCell.textContent).toContain('PLN');
    expect(naCell.textContent).toMatch(/N\/A/);
  });

  it('b. renders the converted EUR amount when fxRates contains the relevant rate', () => {
    const lineItems: CurrencyLineItem[] = [
      {
        description: 'PLN Charge',
        quantity: 1,
        rate: 169.64,
        amount: 169.64,
        currency_code: 'PLN',
        converted_amount: null,
      },
    ];

    render(
      <MultiCurrencyLineItems
        lineItems={lineItems}
        baseCurrency="EUR"
        fxRates={{ PLN: 4.25 }}
      />,
    );

    // The converted-amount cell should show ~€39.92 (169.64 / 4.25)
    // and the N/A test id should NOT be present.
    expect(screen.queryByTestId('converted-amount-na')).toBeNull();
    // Currency formatting yields "€39.92" via Intl.NumberFormat. The single
    // PLN line produces one converted-cell + one grand-total ⇒ two matches.
    const matches = screen.getAllByText(/39\.92/);
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('c. grand total uses FX-aware calculateGrandTotal (UAT regression — 40 EUR + 169.64 PLN ≈ €79.92, NOT €209.64)', () => {
    const lineItems: CurrencyLineItem[] = [
      {
        description: 'Customs Handling Fee Import',
        quantity: 1,
        rate: 40,
        amount: 40,
        currency_code: 'EUR',
      },
      {
        description: 'PLN Charge',
        quantity: 1,
        rate: 169.64,
        amount: 169.64,
        currency_code: 'PLN',
        converted_amount: null,
      },
    ];

    render(
      <MultiCurrencyLineItems
        lineItems={lineItems}
        baseCurrency="EUR"
        fxRates={{ PLN: 4.25 }}
      />,
    );

    // The grand total row text should contain ~€79.92 and explicitly NOT €209.64.
    // We scan the rendered document for the formatted figure.
    const containerText = document.body.textContent ?? '';
    expect(containerText).toMatch(/79\.92/);
    expect(containerText).not.toMatch(/209\.64/);
  });

  it('d. renders the missing-rates warning chip when at least one row is unconverted', () => {
    const lineItems: CurrencyLineItem[] = [
      {
        description: 'Unknown currency line',
        quantity: 1,
        rate: 100,
        amount: 100,
        currency_code: 'XYZ',
        converted_amount: null,
      },
    ];

    render(
      <MultiCurrencyLineItems
        lineItems={lineItems}
        baseCurrency="EUR"
        fxRates={{}}
      />,
    );

    const warning = screen.getByTestId('multi-currency-missing-rates-warning');
    expect(warning).toBeInTheDocument();
    // The serialized Trans values prop carries the missing code(s).
    expect(warning.textContent).toContain('XYZ');
  });

  it('e. does NOT render the warning chip when all rows are convertible', () => {
    const lineItems: CurrencyLineItem[] = [
      {
        description: 'EUR-only line',
        quantity: 1,
        rate: 40,
        amount: 40,
        currency_code: 'EUR',
      },
      {
        description: 'PLN line resolved',
        quantity: 1,
        rate: 169.64,
        amount: 169.64,
        currency_code: 'PLN',
        converted_amount: null,
      },
    ];

    render(
      <MultiCurrencyLineItems
        lineItems={lineItems}
        baseCurrency="EUR"
        fxRates={{ PLN: 4.25 }}
      />,
    );

    expect(
      screen.queryByTestId('multi-currency-missing-rates-warning'),
    ).toBeNull();
  });
});
