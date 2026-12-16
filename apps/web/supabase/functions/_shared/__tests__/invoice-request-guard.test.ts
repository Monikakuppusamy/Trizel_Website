// @vitest-environment node
/**
 * Wiring tests for the gate in front of process-invoice. invoice-ownership.test.ts proves
 * the pure helpers; these prove guardInvoiceRequest actually uses them, in order, so
 * deleting the user-authorization step or the decideInvoiceDownload call fails a test.
 */

import { describe, expect, it, vi } from 'vitest';

import { guardInvoiceRequest } from '../invoice-request-guard';
import type { InvoiceGuardDeps } from '../invoice-request-guard';
import type { InvoiceFileRow } from '../invoice-ownership';

const SERVICE_KEY = 'service-role-key-value';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const ACCOUNT_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const INVOICE_ID = '11111111-1111-4111-8111-111111111111';

function rowFor(accountId: string, filePath?: string | null): InvoiceFileRow {
  return {
    id: INVOICE_ID,
    account_id: accountId,
    file_path: filePath === undefined ? `${accountId}/invoice.pdf` : filePath,
  };
}

function makeDeps(options: {
  userId?: string | null;
  row?: InvoiceFileRow | null;
  fetchError?: unknown;
  permittedAccounts?: string[];
}) {
  const getUser = vi.fn(async () => options.userId ?? null);
  const fetchInvoiceRow = vi.fn(async () => ({
    row: options.row ?? null,
    error: options.fetchError ?? null,
  }));
  const hasProcessPermission = vi.fn(async (_user: string, account: string) =>
    (options.permittedAccounts ?? []).includes(account),
  );
  const deps: InvoiceGuardDeps = {
    serviceRoleKeys: [SERVICE_KEY, undefined],
    getUser,
    fetchInvoiceRow,
    hasProcessPermission,
  };
  return { deps, getUser, fetchInvoiceRow, hasProcessPermission };
}

const bearer = (token: string) => `Bearer ${token}`;

describe('guardInvoiceRequest: authentication', () => {
  it('refuses a request with no Authorization header (401) before reading the database', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_B) });
    const result = await guardInvoiceRequest(null, { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: false, status: 401 });
    expect(d.fetchInvoiceRow).not.toHaveBeenCalled();
  });

  it('refuses a token the auth server rejects (401), for example the anon key', async () => {
    const d = makeDeps({ userId: null, row: rowFor(ACCOUNT_B) });
    const result = await guardInvoiceRequest(bearer('anon-key'), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: false, status: 401 });
    expect(d.fetchInvoiceRow).not.toHaveBeenCalled();
  });
});

describe('guardInvoiceRequest: user authorization on the row\'s account', () => {
  it('refuses (403) a valid user with no invoices.process on the invoice\'s account', async () => {
    const d = makeDeps({ userId: USER_ID, row: rowFor(ACCOUNT_B), permittedAccounts: [ACCOUNT_A] });
    const result = await guardInvoiceRequest(bearer('jwt'), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: false, status: 403 });
    expect(d.hasProcessPermission).toHaveBeenCalledWith(USER_ID, ACCOUNT_B);
  });

  it('gives a missing invoice the SAME 403 answer, so existence cannot be probed', async () => {
    const d = makeDeps({ userId: USER_ID, row: null, permittedAccounts: [ACCOUNT_A] });
    const missing = await guardInvoiceRequest(bearer('jwt'), { invoiceId: INVOICE_ID }, d.deps);

    const other = makeDeps({ userId: USER_ID, row: rowFor(ACCOUNT_B), permittedAccounts: [] });
    const forbidden = await guardInvoiceRequest(bearer('jwt'), { invoiceId: INVOICE_ID }, other.deps);

    expect(missing).toEqual(forbidden);
    expect(missing).toMatchObject({ ok: false, status: 403 });
  });

  it('allows a user with permission, and returns the account and path from the ROW', async () => {
    const d = makeDeps({ userId: USER_ID, row: rowFor(ACCOUNT_A), permittedAccounts: [ACCOUNT_A] });
    const result = await guardInvoiceRequest(bearer('jwt'), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({
      ok: true,
      accountId: ACCOUNT_A,
      storagePath: `${ACCOUNT_A}/invoice.pdf`,
    });
  });

  it('allows the owner of a personal account without a permission lookup', async () => {
    const d = makeDeps({ userId: USER_ID, row: rowFor(USER_ID) });
    const result = await guardInvoiceRequest(bearer('jwt'), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: true });
    expect(d.hasProcessPermission).not.toHaveBeenCalled();
  });
});

describe('guardInvoiceRequest: the row decides the file (decideInvoiceDownload is wired)', () => {
  it('refuses a body storagePath that differs from the row\'s file, even for a permitted user', async () => {
    const d = makeDeps({ userId: USER_ID, row: rowFor(ACCOUNT_A), permittedAccounts: [ACCOUNT_A] });
    const result = await guardInvoiceRequest(
      bearer('jwt'),
      { invoiceId: INVOICE_ID, storagePath: `${ACCOUNT_B}/secret.pdf` },
      d.deps,
    );

    expect(result).toMatchObject({ ok: false, status: 403 });
  });

  it('refuses a body accountId that differs from the row\'s account', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_A) });
    const result = await guardInvoiceRequest(
      bearer(SERVICE_KEY),
      { invoiceId: INVOICE_ID, accountId: ACCOUNT_B },
      d.deps,
    );

    expect(result).toMatchObject({ ok: false, status: 403 });
  });

  it('refuses a row whose file path is under another account, and marks the row terminal', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_A, `${ACCOUNT_B}/stolen.pdf`) });
    const result = await guardInvoiceRequest(bearer(SERVICE_KEY), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: false, status: 403, terminalRowId: INVOICE_ID });
  });

  it('refuses a row with no file (422, terminal)', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_A, null) });
    const result = await guardInvoiceRequest(bearer(SERVICE_KEY), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: false, status: 422, terminalRowId: INVOICE_ID });
  });
});

describe('guardInvoiceRequest: service role and request shape', () => {
  it('lets the service role key through without asking the auth server', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_A) });
    const result = await guardInvoiceRequest(bearer(SERVICE_KEY), { invoiceId: INVOICE_ID }, d.deps);

    expect(result).toMatchObject({ ok: true, accountId: ACCOUNT_A });
    expect(d.getUser).not.toHaveBeenCalled();
    expect(d.hasProcessPermission).not.toHaveBeenCalled();
  });

  it('answers 400 to a missing or malformed invoiceId and 500 to a failed row lookup', async () => {
    const d = makeDeps({ row: rowFor(ACCOUNT_A) });
    expect(await guardInvoiceRequest(bearer(SERVICE_KEY), {}, d.deps)).toMatchObject({ ok: false, status: 400 });
    expect(await guardInvoiceRequest(bearer(SERVICE_KEY), { invoiceId: 'nope' }, d.deps)).toMatchObject({
      ok: false,
      status: 400,
    });

    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = makeDeps({ fetchError: new Error('db down') });
    expect(
      await guardInvoiceRequest(bearer(SERVICE_KEY), { invoiceId: INVOICE_ID }, failing.deps),
    ).toMatchObject({ ok: false, status: 500 });
  });
});
