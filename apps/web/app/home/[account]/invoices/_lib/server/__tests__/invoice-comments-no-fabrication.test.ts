/**
 * AT-CRIT-014, second instance.
 *
 * `getInvoiceComments` used to catch the query error and return two invented
 * comments. One of them read:
 *
 *   "Rate discrepancy found on Ocean Freight charge. Expected $2,450.00 but
 *    invoiced $2,650.00."
 *
 * printed under the real invoice's number, attributed to a real-looking
 * processor@trizel.ai. That is a fabricated finding about a real invoice,
 * arrived at by a query that failed.
 *
 * Proved able to fail (23 Aug 2026): with the old fallback restored, this file
 * reported 2 failed / 2 passed, naming the invented discrepancy string.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const fromMock = vi.fn();

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ from: fromMock }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({ from: fromMock }),
}));

import { getInvoiceComments } from '../invoice-actions';

function respondWith(response: { data: unknown; error: unknown }) {
  fromMock.mockImplementation(() => {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'order', 'in', 'limit']) {
      builder[method] = () => builder;
    }
    builder.then = (
      resolve: (value: typeof response) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(response).then(resolve, reject);
    return builder;
  });
}

const FABRICATED = [
  'Rate discrepancy found on Ocean Freight charge',
  '$2,450.00',
  '$2,650.00',
  'Invoice received and initial validation completed.',
  'processor@trizel.ai',
  'system@trizel.ai',
  'Invoice Processor',
];

beforeEach(() => fromMock.mockReset());

describe('getInvoiceComments · a failed read is not a comment thread', () => {
  it('returns a failure and invents no comments when the query errors', async () => {
    respondWith({
      data: null,
      error: { message: 'relation "invoice_comments" does not exist' },
    });

    const result = await getInvoiceComments('invoice-1', 'account-1');

    const serialised = JSON.stringify(result);
    for (const needle of FABRICATED) {
      expect(serialised).not.toContain(needle);
    }

    expect(result.ok).toBe(false);
    expect('data' in result).toBe(false);
  });

  it('does not leak the driver message to the operator', async () => {
    respondWith({
      data: null,
      error: { message: 'relation "invoice_comments" does not exist' },
    });

    const result = await getInvoiceComments('invoice-1', 'account-1');

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');
    expect(result.error).toMatch(/could not load/i);
    expect(result.error).not.toContain('does not exist');
  });
});

describe('getInvoiceComments · empty is not failed', () => {
  it('an invoice with no comments succeeds with an empty list', async () => {
    respondWith({ data: [], error: null });

    const result = await getInvoiceComments('invoice-1', 'account-1');

    expect(result).toEqual({ ok: true, data: [] });
  });

  it('returns the real comments untouched', async () => {
    respondWith({
      data: [{ id: 'c-1', invoice_id: 'invoice-1', content: 'Checked.' }],
      error: null,
    });

    const result = await getInvoiceComments('invoice-1', 'account-1');

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('unreachable');
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.content).toBe('Checked.');
  });
});
