/**
 * TRZ-525: bulk approve is removed.
 *
 * The shipper dashboard had a "Bulk Approve (N)" button over tick boxes on the recent invoices. It showed
 * "N invoices approved successfully" and approved nothing (the handler was a TODO). The invoice list's filter bar had a
 * "Select all" tick box that showed "Bulk Approve" and "Bulk Export" buttons with no handler at all. Both are gone, with
 * the tick boxes that only existed to feed them. If bulk approval is wanted again it comes back as its own task, through
 * the same checks as a single approval.
 *
 * These tests fail if either control, or its tick boxes, returns.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import React from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

// The view switcher and widget grid are not under test and pull in data hooks of their own.
vi.mock('../dashboard-view-switcher', () => ({
  DashboardViewSwitcher: () => null,
}));
vi.mock('../dashboard-widget-grid', () => ({
  DashboardWidgetGrid: () => null,
}));
vi.mock('@kit/ui/scroll-area', () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => React.createElement('div', null, children),
}));

import { InvoiceFilterSection } from '../../invoices/_components/invoice-filter-section';
import { FreightDashboardClient } from '../freight-dashboard-client';

function recentInvoice(n: number, status: string) {
  return {
    id: `00000000-0000-0000-0000-00000000000${n}`,
    invoice_number: `INV-${n}`,
    status,
    total_amount: 100 * n,
    due_date: '2026-12-01',
    discrepancy_count: 0,
    carrier: { carrier_name: 'Test Carrier' },
  };
}

const DASHBOARD_DATA = {
  summary: {
    total_invoices: 3,
    pending_invoices: 2,
    processed_invoices: 1,
    disputed_invoices: 0,
    approved_invoices: 1,
    total_amount: 600,
    discrepancy_count: 0,
    discrepancy_amount: 0,
  },
  recentActivity: { ok: true as const, data: [] },
  urgentInvoices: [],
  // Every status that used to be tickable, and one that was not.
  recentInvoices: [recentInvoice(1, 'received'), recentInvoice(2, 'validated'), recentInvoice(3, 'approved')],
  accountId: '11111111-1111-1111-1111-111111111111',
};

describe('TRZ-525 · shipper dashboard has no bulk approve', () => {
  it('shows no Bulk Approve button', () => {
    render(<FreightDashboardClient data={DASHBOARD_DATA} accountSlug="global-trade-co" />);

    expect(screen.getByText('Quick Actions')).toBeTruthy();
    expect(screen.queryByText(/bulk approve/i)).toBeNull();
    expect(screen.queryByText(/selected$/i)).toBeNull();
  });

  it('shows the recent invoices with no tick boxes', () => {
    render(<FreightDashboardClient data={DASHBOARD_DATA} accountSlug="global-trade-co" />);

    expect(screen.getByText('INV-1')).toBeTruthy();
    expect(screen.getByText('INV-2')).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText(/bulk actions/i)).toBeNull();
  });
});

describe('TRZ-525 · invoice list filter bar has no bulk approve', () => {
  it('shows no Select all tick box and no bulk buttons', () => {
    render(<InvoiceFilterSection onFiltersChange={vi.fn()} totalInvoices={3} filteredCount={3} />);

    expect(screen.getByText('Export All')).toBeTruthy();
    expect(screen.queryByText(/select all/i)).toBeNull();
    expect(screen.queryByText(/bulk approve/i)).toBeNull();
    expect(screen.queryByText(/bulk export/i)).toBeNull();
    // The only tick boxes left are the status and carrier filters inside the advanced panel, which starts closed.
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('keeps the advanced filter tick boxes, which are filters and not a selection', () => {
    render(<InvoiceFilterSection onFiltersChange={vi.fn()} totalInvoices={3} filteredCount={3} />);

    fireEvent.click(screen.getByRole('button', { name: /^filters/i }));

    expect(screen.queryAllByRole('checkbox').length).toBeGreaterThan(0);
    expect(screen.queryByText(/bulk approve/i)).toBeNull();
  });
});

describe('TRZ-525 · no bulk approve control anywhere in the web app', () => {
  // apps/web: the routes in app/ and the shared components/ and lib/ they render.
  const WEB_ROOT = resolve(__dirname, '../../../../..');
  const SKIPPED_DIRS = new Set(['__tests__', 'node_modules', '.next', 'coverage', 'public', 'supabase', 'test']);

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);

      if (statSync(path).isDirectory()) {
        return SKIPPED_DIRS.has(name) ? [] : sourceFiles(path);
      }

      return /\.(tsx|ts)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) ? [path] : [];
    });
  }

  it('finds no Bulk Approve or Bulk Export label, bulk approve handler or bulk approve TODO, in any case', () => {
    const offenders = sourceFiles(WEB_ROOT)
      .filter((file) =>
        /bulk (approve|export)|handleBulkApprove|TODO: Implement bulk approve/i.test(readFileSync(file, 'utf8')),
      )
      .map((file) => relative(WEB_ROOT, file).split(sep).join('/'));

    expect(offenders).toEqual([]);
  });
});
