/**
 * TRZ-523 · the LSP invoice dashboard's refresh control reloads the list, and the pager moves between pages.
 *
 * Before: the refresh button only logged "Refreshing LSP invoice data..." and reloaded nothing, and the list had no
 * pager. The page is rendered on the server from `?page=`, so refresh asks the router to render again and the pager
 * changes the URL.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '@testing-library/jest-dom/vitest';

import type { LspInvoiceListData } from '../../_lib/server/lsp-invoices.loader';
import { LspInvoiceDashboard } from '../lsp-invoice-dashboard';

const refresh = vi.fn();
const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push }),
  usePathname: () => '/home/dsv/invoices',
}));

function listData(page: number, totalCount: number): LspInvoiceListData {
  return {
    invoices: [
      {
        id: 'inv-1',
        invoice_number: 'INV-1',
        status: 'received',
        total_amount: 100,
        currency_code: 'USD',
        invoice_date: null,
        due_date: null,
        shipper: { id: 's', name: 'Shipper', slug: 'shipper' },
        carrier_name: null,
        open_task_count: 0,
        in_progress_task_count: 0,
        resolved_task_count: 0,
        total_task_count: 0,
        my_assigned_tasks: 0,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    summary: {
      total_invoices: totalCount,
      invoices_with_open_tasks: 0,
      total_open_tasks: 0,
      total_assigned_tasks: 0,
    },
    truncated: false,
    paging: { page, pageSize: 25, totalCount },
  };
}

const renderDashboard = (data: LspInvoiceListData) =>
  render(
    <LspInvoiceDashboard
      accountId="lsp-account"
      accountSlug="dsv"
      accountName="DSV"
      initialData={data}
    />,
  );

describe('LspInvoiceDashboard · TRZ-523', () => {
  beforeEach(() => {
    refresh.mockClear();
    push.mockClear();
  });

  it('reloads the list from the server when Refresh is clicked', () => {
    renderDashboard(listData(1, 60));

    fireEvent.click(screen.getByRole('button', { name: 'Refresh invoices' }));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('pages through the list by changing ?page= in the URL', () => {
    renderDashboard(listData(2, 60));

    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(push).toHaveBeenLastCalledWith('/home/dsv/invoices?page=3', { scroll: false });

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(push).toHaveBeenLastCalledWith('/home/dsv/invoices?page=1', { scroll: false });
  });

  it('shows the list as the server sent it after a refresh or a page change', () => {
    const { rerender } = renderDashboard(listData(1, 60));
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();

    // The server renders again and hands the dashboard new data: the screen follows it rather than a stale copy.
    rerender(
      <LspInvoiceDashboard
        accountId="lsp-account"
        accountSlug="dsv"
        accountName="DSV"
        initialData={listData(2, 70)}
      />,
    );
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('70')).toBeInTheDocument();
  });

  it('shows no pager when every invoice fits on one page', () => {
    renderDashboard(listData(1, 20));

    expect(screen.queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
  });
});
