/**
 * AT-CRIT-014.
 *
 * The defect: `getRecentInvoiceActivity` caught a Supabase error and returned
 * three hand-written activity rows, so a failing query rendered on the
 * operator's dashboard as ordinary invoice activity with nothing to
 * distinguish it from a successful read.
 *
 * These tests do not check that the code "handles errors". They check the one
 * property that matters: WHEN THE QUERY FAILS, NOTHING THAT LOOKS LIKE DATA
 * COMES BACK. The literal strings the old fallback used are asserted absent by
 * name, so restoring the fallback fails this file rather than passing it.
 *
 * Proved able to fail (23 Aug 2026): with the old mock-on-error fallback and
 * the invented "System User" actor restored verbatim, this file reported
 * 2 failed / 6 passed, naming exactly the right things:
 *   expected '{"ok":true,"data":[{"id":"1","invoice...' not to contain 'INV-2024-001'
 *   expected { email: 'user@example.com', ... } to be null
 * Recorded in apps/web/docs/at-crit-014-fabricated-data.md.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const fromMock = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ from: fromMock }),
}));

import { getRecentInvoiceActivity } from '../dashboard-queries';

type Response = { data: unknown; error: unknown };

/**
 * A Supabase query builder stub. Every chain method returns the builder; the
 * builder is thenable, so `await client.from(t).select().eq()` resolves with
 * the next queued response for table `t`.
 */
function stubClient(queues: Record<string, Response[]>) {
  fromMock.mockImplementation((table: string) => {
    const builder: Record<string, unknown> = {};

    for (const method of ['select', 'eq', 'in', 'order', 'limit', 'single']) {
      builder[method] = () => builder;
    }

    builder.then = (
      resolve: (value: Response) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => {
      const queue = queues[table];
      const response = queue?.shift() ?? { data: null, error: null };
      return Promise.resolve(response).then(resolve, reject);
    };

    return builder;
  });
}

/** Every value the deleted fallback used to invent. */
const FABRICATED_STRINGS = [
  'INV-2024-001',
  'INV-2024-002',
  'COSCO Shipping',
  'Maersk Line',
  'Invoice Received',
  'Validation Completed',
  'Discrepancy Found',
  'processor@trizel.ai',
  'Invoice Processor',
  'user@example.com',
  'System User',
];

function assertNothingFabricated(result: unknown) {
  const serialised = JSON.stringify(result);
  for (const needle of FABRICATED_STRINGS) {
    expect(serialised).not.toContain(needle);
  }
}

beforeEach(() => {
  fromMock.mockReset();
});

describe('getRecentInvoiceActivity · a failed query is not data', () => {
  it('returns a failure, not rows, when the invoice lookup errors', async () => {
    stubClient({
      invoices: [{ data: null, error: { message: 'permission denied' } }],
    });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result.ok).toBe(false);
    // The point of the discriminated union: there is no `data` to mistake for
    // rows, so no caller can render one.
    expect('data' in result).toBe(false);
    assertNothingFabricated(result);
  });

  it('returns a failure, not rows, when the audit-trail query errors', async () => {
    stubClient({
      invoices: [{ data: [{ id: 'inv-1' }], error: null }],
      invoice_audit_trail: [
        { data: null, error: { message: 'relation does not exist' } },
      ],
    });

    const result = await getRecentInvoiceActivity('account-1');

    // Order matters: the fabrication check runs first, so a restored fallback
    // is reported as "COSCO Shipping came back" rather than as a bare
    // true-is-not-false. See the red run recorded in the proof doc.
    assertNothingFabricated(result);
    expect(result.ok).toBe(false);
    expect('data' in result).toBe(false);
  });

  it('returns a failure, not rows, when the invoice-detail query errors', async () => {
    stubClient({
      invoices: [
        { data: [{ id: 'inv-1' }], error: null },
        { data: null, error: { message: 'timeout' } },
      ],
      invoice_audit_trail: [
        {
          data: [
            {
              id: 'a-1',
              invoice_id: 'inv-1',
              action: 'UPDATE',
              table_name: 'invoices',
              timestamp: '2026-08-23T00:00:00Z',
              user_id: null,
            },
          ],
          error: null,
        },
      ],
    });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result.ok).toBe(false);
    expect('data' in result).toBe(false);
    assertNothingFabricated(result);
  });

  it('carries an operator-readable reason and no database internals', async () => {
    stubClient({
      invoices: [
        {
          data: null,
          error: { message: 'permission denied for table invoices' },
        },
      ],
    });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.error).toMatch(/could not load/i);
    expect(result.error).not.toContain('permission denied for table');
  });
});

describe('getRecentInvoiceActivity · failure and emptiness are different', () => {
  it('an account with no invoices succeeds with an empty list', async () => {
    stubClient({ invoices: [{ data: [], error: null }] });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result).toEqual({ ok: true, data: [] });
  });

  it('an account with invoices but no audit rows succeeds with an empty list', async () => {
    stubClient({
      invoices: [{ data: [{ id: 'inv-1' }], error: null }],
      invoice_audit_trail: [{ data: [], error: null }],
    });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result).toEqual({ ok: true, data: [] });
  });

  it('the empty answer and the failed answer are not the same value', async () => {
    stubClient({ invoices: [{ data: [], error: null }] });
    const empty = await getRecentInvoiceActivity('account-1');

    stubClient({ invoices: [{ data: null, error: { message: 'boom' } }] });
    const failed = await getRecentInvoiceActivity('account-1');

    expect(empty.ok).not.toBe(failed.ok);
    expect(empty).not.toEqual(failed);
  });
});

describe('getRecentInvoiceActivity · a successful read returns what is there', () => {
  it('returns the real rows, joined to the real invoice, inventing no actor', async () => {
    stubClient({
      invoices: [
        { data: [{ id: 'inv-1' }], error: null },
        {
          data: [
            {
              id: 'inv-1',
              invoice_number: 'BRK-0001',
              carrier: { carrier_name: 'Broekman Logistics' },
            },
          ],
          error: null,
        },
      ],
      invoice_audit_trail: [
        {
          data: [
            {
              id: 'a-1',
              invoice_id: 'inv-1',
              action: 'UPDATE',
              table_name: 'invoices',
              timestamp: '2026-08-23T00:00:00Z',
              user_id: 'user-9',
            },
          ],
          error: null,
        },
      ],
    });

    const result = await getRecentInvoiceActivity('account-1');

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.invoice?.invoice_number).toBe('BRK-0001');
    expect(result.data[0]?.invoice?.carrier?.carrier_name).toBe(
      'Broekman Logistics',
    );
    // The audit row names a user id we cannot resolve here. The old code
    // answered "System User / user@example.com"; the honest answer is null,
    // and the screen says "Unknown user".
    expect(result.data[0]?.user).toBeNull();
    expect(result.data[0]?.user_id).toBe('user-9');
    assertNothingFabricated(result);
  });
});
