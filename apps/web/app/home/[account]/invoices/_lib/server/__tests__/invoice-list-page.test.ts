/**
 * TRZ-522 · the shipper "All Invoices" list reaches every invoice of the account, a page at a time, with a total that
 * matches the records.
 *
 * Before TRZ-522 the list was the dashboard's `.limit(10)` "recent invoices" preview: a shipper with more than ten
 * invoices never saw the rest, and the count said "of 10". These cases put more invoices than one PostgREST response
 * holds (1,000) behind capped-supabase.ts and walk the pages. Any fixed cut, at 10 or at 1,000, fails them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type CappedSupabase,
  cappedSupabase,
  ids,
} from '~/lib/server/__tests__/capped-supabase';

import {
  DEFAULT_INVOICE_LIST_PAGING,
  INVOICE_LIST_MAX_PAGE_SIZE,
  INVOICE_LIST_PAGE_SIZE,
  InvoiceListPagingSchema,
} from '../../invoice-list-paging';

vi.mock('server-only', () => ({}));

const state: { db: CappedSupabase } = { db: cappedSupabase({}) };

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => state.db.client,
}));
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => state.db.client,
}));

const { getInvoiceListPage } = await import('../invoice-queries');

const ACCOUNT = 'acct-shipper';
const OTHER_ACCOUNT = 'acct-other';
const INVOICE_COUNT = 1_234;

function invoiceRows(accountId: string, prefix: string, n: number) {
  return ids(prefix, n).map((id, i) => ({
    id,
    account_id: accountId,
    invoice_number: `INV-${i}`,
    status: 'received',
    // Pairs share a created_at, as invoices uploaded together do, so the id tiebreaker decides their order.
    created_at: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 2) * 60_000).toISOString(),
    carrier: null,
    organization: null,
    currency: null,
  }));
}

describe('TRZ-522 · shipper invoice list (getInvoiceListPage)', () => {
  beforeEach(() => {
    state.db = cappedSupabase({
      invoices: [
        ...invoiceRows(ACCOUNT, 'inv', INVOICE_COUNT),
        ...invoiceRows(OTHER_ACCOUNT, 'other', 40),
      ],
      invoice_validation_results: [],
    });
  });

  it('counts every invoice of the account in the database, not the rows on one page', async () => {
    const { invoices, paging } = await getInvoiceListPage(
      ACCOUNT,
      DEFAULT_INVOICE_LIST_PAGING,
    );

    expect(paging.totalCount).toBe(INVOICE_COUNT);
    expect(invoices).toHaveLength(INVOICE_LIST_PAGE_SIZE);
    // The old preview stopped at 10.
    expect(invoices.length).toBeGreaterThan(10);
  });

  it('reaches every invoice across the pages, each exactly once, newest first', async () => {
    const seen: string[] = [];
    let page = 1;

    for (;;) {
      const result = await getInvoiceListPage(ACCOUNT, {
        page,
        pageSize: INVOICE_LIST_MAX_PAGE_SIZE,
      });

      expect(result.paging.totalCount).toBe(INVOICE_COUNT);
      seen.push(...result.invoices.map((invoice) => invoice.id));

      if (page * result.paging.pageSize >= result.paging.totalCount) {
        break;
      }

      page += 1;
    }

    expect(seen).toHaveLength(INVOICE_COUNT);
    expect(new Set(seen).size).toBe(INVOICE_COUNT);
    expect(seen.every((id) => id.startsWith('inv-'))).toBe(true);
    expect(seen[0]).toBe('inv-001233');
    expect(seen.at(-1)).toBe('inv-000000');
  });

  it('shows the last page when the page asked for starts exactly at the end (PostgREST answers empty)', async () => {
    // 1,234 invoices at 2 a page is 617 pages; page 618 starts at offset 1,234, the total. PostgREST answers that
    // with an empty page and the count, not an error (checked against local PostgREST: 206, content-range */60).
    const { invoices, paging } = await getInvoiceListPage(ACCOUNT, {
      page: 618,
      pageSize: 2,
    });

    expect(paging.page).toBe(617);
    expect(paging.totalCount).toBe(INVOICE_COUNT);
    expect(invoices.map((invoice) => invoice.id)).toEqual([
      'inv-000001',
      'inv-000000',
    ]);
  });

  it('shows the last page when the page asked for starts past the end (PostgREST refuses with PGRST103)', async () => {
    refusePastTheEnd(state.db);

    // 1,234 invoices at 50 a page is 25 pages; page 30 starts at offset 1,450, past the total. PostgREST answers
    // 416 PGRST103 with no count (checked against local PostgREST), as invoices deleted since the page was shown
    // would cause.
    const { invoices, paging } = await getInvoiceListPage(ACCOUNT, {
      page: 30,
      pageSize: INVOICE_LIST_MAX_PAGE_SIZE,
    });

    expect(paging.page).toBe(25);
    expect(paging.totalCount).toBe(INVOICE_COUNT);
    expect(invoices).toHaveLength(INVOICE_COUNT - 24 * INVOICE_LIST_MAX_PAGE_SIZE);
    expect(invoices.at(-1)?.id).toBe('inv-000000');
  });
});

/**
 * Makes the fake answer as PostgREST does when `count: 'exact'` is asked and the range starts past the last row:
 * `416 PGRST103`, no data and no count. capped-supabase.ts returns an empty page there instead, which is what
 * PostgREST does only when the range starts exactly at the end.
 */
function refusePastTheEnd(db: CappedSupabase) {
  const realFrom = db.client.from;

  db.client.from = (table: string) => {
    // The fake's builder returns itself from every chained call, so wrapping two of its methods is enough.
    const builder = realFrom(table) as {
      range: (from: number, to: number) => unknown;
      then: (
        resolve: (value: { data: unknown; error: unknown; count: number | null }) => unknown,
        reject?: (e: unknown) => unknown,
      ) => unknown;
    };
    let offset = 0;

    const realRange = builder.range;
    builder.range = (from, to) => {
      offset = from;
      realRange(from, to);
      return builder;
    };

    const realThen = builder.then;
    builder.then = (resolve, reject) =>
      realThen(
        (result) =>
          resolve(
            result.count !== null && offset > result.count
              ? {
                  data: null,
                  error: { code: 'PGRST103', message: 'Requested range not satisfiable' },
                  count: null,
                }
              : result,
          ),
        reject,
      );

    return builder;
  };
}

describe('TRZ-522 · page requested by the browser (InvoiceListPagingSchema)', () => {
  it('falls back to the first page and the default page size', () => {
    expect(InvoiceListPagingSchema.parse({})).toEqual({
      page: 1,
      pageSize: INVOICE_LIST_PAGE_SIZE,
    });
    expect(
      InvoiceListPagingSchema.parse({ page: 0, pageSize: 10_000 }),
    ).toEqual(DEFAULT_INVOICE_LIST_PAGING);
  });

  it('keeps a valid page and page size', () => {
    expect(InvoiceListPagingSchema.parse({ page: '3', pageSize: 50 })).toEqual({
      page: 3,
      pageSize: 50,
    });
  });
});
