/**
 * TRZ-523 · the LSP invoice list returns one page of every invoice the LSP may see, with the real total.
 *
 * Before: the invoices of the LSP's shippers were read `.limit(50)` newest first, and the merged list was cut to its
 * first 50 with no way to ask for another page, so an LSP saw at most 50 invoices. The fake client caps every response
 * at 1,000 rows as PostgREST does, so a read that does not page is cut here as it is in production.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type CappedSupabase,
  cappedSupabase,
  ids,
} from '~/lib/server/__tests__/capped-supabase';

import { INVOICE_LIST_PAGE_SIZE } from '../../invoice-list-paging';

vi.mock('server-only', () => ({}));

const state: { db: CappedSupabase } = { db: cappedSupabase({}) };

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => state.db.client,
}));

const { getLspInvoices } = await import('../lsp-invoices.loader');

const LSP = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-0000000000aa';
const SHIPPER = '00000000-0000-4000-8000-000000000002';

const shipperAccount = { id: SHIPPER, name: 'Shipper', slug: 'shipper' };

/** Invoices of a linked shipper with no task for this LSP, newest first by index (index 0 is the newest). */
function shipperInvoices(count: number, prefix = 'inv') {
  return ids(prefix, count).map((id, n) => ({
    id,
    account_id: SHIPPER,
    invoice_number: `INV-${n}`,
    status: 'received',
    created_at: new Date(Date.UTC(2026, 0, 1) + (count - n) * 60_000).toISOString(),
    account: shipperAccount,
    invoice_comments: [],
  }));
}

/** An invoice with an open task assigned to the LSP account. */
function invoiceWithOpenTask(id: string, createdAt: string) {
  return {
    id,
    account_id: SHIPPER,
    invoice_number: id.toUpperCase(),
    status: 'received',
    created_at: createdAt,
    account: shipperAccount,
    invoice_comments: [
      {
        id: `task-${id}`,
        is_action_item: true,
        task_status: 'open',
        assignee_user_id: null,
        assignee_account_id: LSP,
      },
    ],
  };
}

function seed(invoices: Array<Record<string, unknown>>) {
  state.db = cappedSupabase(
    {
      vendor_relationships: [
        { vendor_account_id: LSP, shipper_account_id: SHIPPER, vendor_status: 'active' },
      ],
      invoices,
    },
    USER,
  );
}

const load = (page?: number) =>
  getLspInvoices(LSP, {
    includeAllFromVendorRelationships: true,
    paging: page === undefined ? undefined : { page },
  });

describe('getLspInvoices · TRZ-523 paging', () => {
  beforeEach(() => seed([]));

  it('returns one page of 25 and the total of every invoice, not the first 50', async () => {
    seed(shipperInvoices(60));

    const first = await load(1);
    expect(first.invoices).toHaveLength(INVOICE_LIST_PAGE_SIZE);
    expect(first.paging).toEqual({ page: 1, pageSize: 25, totalCount: 60 });
    expect(first.summary.total_invoices).toBe(60);

    const last = await load(3);
    expect(last.invoices).toHaveLength(10);
    expect(last.paging.page).toBe(3);
  });

  it('counts every invoice of the linked shippers, past the old 50 and past the 1,000-row cap', async () => {
    seed(shipperInvoices(1300));

    const data = await load(1);

    expect(data.paging.totalCount).toBe(1300);
    expect(data.truncated).toBe(false);
    // Read in pages: one request alone would have stopped at 1,000.
    expect(state.db.requests.invoices).toBeGreaterThan(2);
  });

  it('puts invoices with open tasks first, then the newest, and shows each invoice on exactly one page', async () => {
    const sameMinute = '2025-06-01T00:00:00.000Z';
    seed([
      ...shipperInvoices(55),
      // Two invoices with open tasks, created at the same moment and older than every other invoice.
      invoiceWithOpenTask('task-a', sameMinute),
      invoiceWithOpenTask('task-b', sameMinute),
    ]);

    const pages = await Promise.all([1, 2, 3].map((p) => load(p)));
    const shown = pages.flatMap((p) => p.invoices.map((i) => i.id));

    // Open tasks first; the id breaks the tie between the two created together, so their order is stable.
    expect(shown.slice(0, 2)).toEqual(['task-b', 'task-a']);
    // Then newest first.
    expect(shown[2]).toBe('inv-000000');
    // Every invoice once, none twice, none missing.
    expect(shown).toHaveLength(57);
    expect(new Set(shown).size).toBe(57);
  });

  it('lists an invoice with a task for the LSP even when no shipper is linked (the tasks read works)', async () => {
    // Before TRZ-523 this read named `invoice_comments.` inside a top-level `or`, which PostgREST refuses: the read
    // failed and the page errored for every signed-in LSP user.
    state.db = cappedSupabase(
      {
        vendor_relationships: [],
        invoices: [
          {
            ...invoiceWithOpenTask('only-task', '2026-02-01T00:00:00.000Z'),
            // invoices has no currency_code or carrier_name column: both come through their own tables.
            currency: { currency_code: 'AUD' },
            carrier: { carrier_name: 'Maersk' },
          },
        ],
      },
      USER,
    );

    const data = await load(1);

    expect(data.invoices.map((i) => i.id)).toEqual(['only-task']);
    expect(data.summary.total_open_tasks).toBe(1);
    expect(data.invoices[0]).toMatchObject({ currency_code: 'AUD', carrier_name: 'Maersk' });
  });

  it('shows the last page for a page past the end', async () => {
    seed(shipperInvoices(30));

    const data = await load(9);

    expect(data.paging.page).toBe(2);
    expect(data.invoices).toHaveLength(5);
  });

  it('shows page 1 when no page is asked for, or the page does not parse', async () => {
    seed(shipperInvoices(30));

    expect((await load()).paging.page).toBe(1);
    expect((await load(Number.NaN)).paging.page).toBe(1);
    expect((await load(-2)).paging.page).toBe(1);
  });
});
