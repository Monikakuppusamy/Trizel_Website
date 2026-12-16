// @vitest-environment node
/**
 * Wiring tests for process-pending-invoices: they call the real request handler with
 * fake dependencies, so removing or weakening the caller check fails here. The pure
 * helpers it uses are covered separately in _shared/__tests__/invoice-ownership.test.ts.
 *
 * The attack: the function is deployed with --no-verify-jwt and runs on the service role,
 * so an anonymous POST (or any user) used to be able to make it download, extract and
 * report on another account's invoices.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { handleProcessPendingInvoices } from '../handler';
import type { PendingInvoicesClient, PendingInvoicesDeps } from '../handler';

const SERVICE_KEY = 'service-role-key-value';
const ALT_SERVICE_KEY = 'next-service-role-key-value';
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const ACCOUNT_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

function invoiceRow(accountId: string, n: number) {
  return {
    id: `0000000${n}-0000-4000-8000-000000000000`,
    account_id: accountId,
    file_path: `${accountId}/file-${n}.pdf`,
    file_name: `file-${n}.pdf`,
  };
}

interface Harness {
  deps: PendingInvoicesDeps;
  createClient: ReturnType<typeof vi.fn>;
  getUser: ReturnType<typeof vi.fn>;
  hasProcessPermission: ReturnType<typeof vi.fn>;
  invoke: ReturnType<typeof vi.fn>;
  eqCalls: Array<[string, unknown]>;
  limitCalls: number[];
  fromCalls: string[];
}

/**
 * `rows` is what the (fake) database returns for the pending query, whatever the filters:
 * that lets a test prove the handler does not trust the query to have scoped the rows.
 */
function harness(options: {
  rows?: Array<ReturnType<typeof invoiceRow>>;
  userId?: string | null;
  permittedAccounts?: string[];
}): Harness {
  const eqCalls: Array<[string, unknown]> = [];
  const limitCalls: number[] = [];
  const fromCalls: string[] = [];
  const invoke = vi.fn(async () => ({ data: { ok: true }, error: null }));

  const builder = (rows: unknown[]) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'not', 'or', 'order', 'update']) b[m] = () => b;
    b.eq = (column: string, value: unknown) => {
      eqCalls.push([column, value]);
      return b;
    };
    b.limit = (n: number) => {
      limitCalls.push(n);
      return b;
    };
    b.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null });
    return b;
  };

  const client: PendingInvoicesClient = {
    from: (table: string) => {
      fromCalls.push(table);
      return builder(options.rows ?? []);
    },
    functions: { invoke },
  };

  const createClient = vi.fn(() => client);
  const getUser = vi.fn(async () => options.userId ?? null);
  const hasProcessPermission = vi.fn(
    async (_c: PendingInvoicesClient, _user: string, account: string) =>
      (options.permittedAccounts ?? []).includes(account),
  );

  return {
    deps: {
      serviceRoleKeys: [SERVICE_KEY, ALT_SERVICE_KEY, undefined],
      createClient,
      getUser,
      hasProcessPermission,
      sleep: async () => {},
    },
    createClient,
    getUser,
    hasProcessPermission,
    invoke,
    eqCalls,
    limitCalls,
    fromCalls,
  };
}

function post(body: unknown, token?: string): Request {
  return new Request('https://functions.test/process-pending-invoices', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('process-pending-invoices: who may call', () => {
  it('answers 401 with no detail to an anonymous caller, and touches nothing', async () => {
    const h = harness({ rows: [invoiceRow(ACCOUNT_B, 1)] });

    for (const body of [{}, { accountId: ACCOUNT_B }]) {
      const res = await handleProcessPendingInvoices(post(body), h.deps);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'Unauthorized' });
    }

    expect(h.createClient).not.toHaveBeenCalled();
    expect(h.fromCalls).toEqual([]);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('answers 401 to a bearer token the auth server rejects (forged, expired or the anon key)', async () => {
    const h = harness({ userId: null, rows: [invoiceRow(ACCOUNT_B, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_B }, 'anon-key-jwt'), h.deps);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(h.getUser).toHaveBeenCalledTimes(1);
    expect(h.fromCalls).toEqual([]);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('answers 403 to a valid user who holds no permission on the account they name', async () => {
    const h = harness({ userId: USER_A, permittedAccounts: [], rows: [invoiceRow(ACCOUNT_A, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A }, 'user-jwt'), h.deps);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'Forbidden' });
    expect(h.fromCalls).toEqual([]);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('answers 403 to a user with permission on account A who asks for account B', async () => {
    const h = harness({
      userId: USER_A,
      permittedAccounts: [ACCOUNT_A],
      rows: [invoiceRow(ACCOUNT_B, 1)],
    });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_B }, 'user-jwt'), h.deps);

    expect(res.status).toBe(403);
    expect(h.hasProcessPermission).toHaveBeenCalledWith(expect.anything(), USER_A, ACCOUNT_B);
    expect(h.fromCalls).toEqual([]);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('answers 400 (not "everything") to a user token with no accountId', async () => {
    // 400 rather than 403: the caller is authenticated and the request is simply
    // malformed, so the answer reveals nothing about any account. What matters is that a
    // user token can never fall through to the "all accounts" path a service call has.
    const h = harness({
      userId: USER_A,
      permittedAccounts: [ACCOUNT_A],
      rows: [invoiceRow(ACCOUNT_B, 1)],
    });

    for (const body of [{}, { accountId: null }, { accountId: 42 }, { accountId: 'not-a-uuid' }]) {
      const res = await handleProcessPendingInvoices(post(body, 'user-jwt'), h.deps);
      expect(res.status).toBe(400);
    }

    expect(h.fromCalls).toEqual([]);
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it('lets the service role key in with no accountId, and processes across accounts', async () => {
    const h = harness({ rows: [invoiceRow(ACCOUNT_A, 1), invoiceRow(ACCOUNT_B, 2)] });

    const res = await handleProcessPendingInvoices(post({}, SERVICE_KEY), h.deps);

    expect(res.status).toBe(200);
    expect(h.getUser).not.toHaveBeenCalled();
    expect(h.eqCalls.some(([column]) => column === 'account_id')).toBe(false);
    expect(h.invoke).toHaveBeenCalledTimes(2);
    expect(((await res.json()) as { processed: number }).processed).toBe(2);
  });

  it('accepts the service role key held under the alternative env name, and scopes when asked', async () => {
    const h = harness({ rows: [invoiceRow(ACCOUNT_A, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A }, ALT_SERVICE_KEY), h.deps);

    expect(res.status).toBe(200);
    expect(h.eqCalls).toContainEqual(['account_id', ACCOUNT_A]);
  });
});

describe('process-pending-invoices: a user only ever sees their own account', () => {
  it('scopes the query to the account and returns only that account\'s rows', async () => {
    const h = harness({ userId: USER_A, permittedAccounts: [ACCOUNT_A], rows: [invoiceRow(ACCOUNT_A, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A, batchSize: 3 }, 'user-jwt'), h.deps);
    const body = (await res.json()) as { results: Array<{ invoiceId: string }> };

    expect(res.status).toBe(200);
    expect(h.eqCalls).toContainEqual(['account_id', ACCOUNT_A]);
    expect(h.limitCalls).toEqual([3]);
    expect(body.results.map((r) => r.invoiceId)).toEqual([invoiceRow(ACCOUNT_A, 1).id]);
    expect(h.invoke).toHaveBeenCalledTimes(1);
  });

  it('does not trust the query: a row of another account that comes back is never processed or returned', async () => {
    const h = harness({
      userId: USER_A,
      permittedAccounts: [ACCOUNT_A],
      rows: [invoiceRow(ACCOUNT_B, 9), invoiceRow(ACCOUNT_A, 1)],
    });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A }, 'user-jwt'), h.deps);
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(h.invoke).toHaveBeenCalledTimes(1);
    expect(text).not.toContain(invoiceRow(ACCOUNT_B, 9).id);
    expect(text).not.toContain('file-9.pdf');
  });

  it('lets the owner of a personal account in without a permission lookup', async () => {
    const h = harness({ userId: USER_A, permittedAccounts: [], rows: [invoiceRow(USER_A, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: USER_A }, 'user-jwt'), h.deps);

    expect(res.status).toBe(200);
    expect(h.hasProcessPermission).not.toHaveBeenCalled();
  });

  it('compares the account id lowercase', async () => {
    const h = harness({ userId: USER_A, permittedAccounts: [ACCOUNT_A], rows: [invoiceRow(ACCOUNT_A, 1)] });

    const res = await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A.toUpperCase() }, 'user-jwt'), h.deps);

    expect(res.status).toBe(200);
    expect(h.eqCalls).toContainEqual(['account_id', ACCOUNT_A]);
  });
});

describe('process-pending-invoices: other behaviour', () => {
  it('clamps batchSize to 1..20 and defaults to 5', async () => {
    const h = harness({ userId: USER_A, permittedAccounts: [ACCOUNT_A], rows: [] });

    for (const batchSize of [undefined, 0, -4, 1.5, 'many', 500]) {
      await handleProcessPendingInvoices(post({ accountId: ACCOUNT_A, batchSize }, 'user-jwt'), h.deps);
    }

    expect(h.limitCalls).toEqual([5, 1, 1, 5, 5, 20]);
  });

  it('keeps the error detail out of a 500', async () => {
    const h = harness({});
    h.createClient.mockImplementation(() => {
      throw new Error('SUPABASE_URL is secret-host.internal');
    });

    const res = await handleProcessPendingInvoices(post({}, SERVICE_KEY), h.deps);

    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secret-host');
  });

  it('answers a CORS preflight without authentication', async () => {
    const h = harness({});
    const res = await handleProcessPendingInvoices(
      new Request('https://functions.test/process-pending-invoices', { method: 'OPTIONS' }),
      h.deps,
    );
    expect(res.status).toBe(200);
  });
});
