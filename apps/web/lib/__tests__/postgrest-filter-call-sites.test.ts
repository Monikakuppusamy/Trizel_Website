import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FilterValueError } from '~/lib/postgrest-filter';
import { parseLogicTree } from '~/test/postgrest-logic-tree';

/**
 * Call sites that put request input into a PostgREST filter string (`.or(...)`), one test per family: free-text search,
 * account and user ids, an access check, and codes read from an uploaded file. Each test runs the real function against a
 * mock client that records every `.or()` string, then reads that string the way PostgREST does. An ordinary value must give
 * the same conditions as before; a hostile one must not add a condition.
 *
 * This proves what the app sends. It does not prove what the database returns (no database here).
 */

type Call = { table: string; method: string; args: unknown[] };
const calls: Call[] = [];
let user: { id: string } | null = null;

function chain(table: string): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ table, method, args });
      return o;
    };
  for (const m of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'range', 'is', 'not', 'gte', 'lt', 'lte', 'ilike', 'update']) {
    o[m] = record(m);
  }
  const result = { data: null, error: null, count: 0 };
  o.single = async () => result;
  o.maybeSingle = async () => result;
  o.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
  return o;
}

const client = {
  from: (table: string) => chain(table),
  auth: { getUser: async () => ({ data: { user } }) },
};

vi.mock('@kit/supabase/server-client', () => ({ getSupabaseServerClient: () => client }));

const orStrings = (table?: string): string[] =>
  calls.filter((c) => c.method === 'or' && (table === undefined || c.table === table)).map((c) => c.args[0] as string);

const ACCOUNT = '3f2b8c1e-9a4d-4e7f-8b2c-1d5e6f7a8b9c';
const USER = '0c9d8e7f-6a5b-4c3d-8e1f-0a9b8c7d6e5f';
const INVOICE = '11111111-2222-4333-8444-555555555555';

beforeEach(() => {
  calls.length = 0;
  user = null;
});

// TRZ-524 (#665) removed searchCarriers and its `.or()` on carriers: the carrier picker and the list filters now read
// the full carrier list (no request input in any filter string) and match what was typed in the browser, with
// matchesCarrierSearch. So the carrier picker is no longer a call site of this file's kind; these tests pin that a
// hostile search there is only ever text.
describe('free-text search: the carrier picker (TRZ-524: matched in the browser, no filter string)', () => {
  const carriers = [
    { carrier_name: 'Maersk Line', carrier_code: 'MAEU' },
    { carrier_name: 'MSC', carrier_code: 'MSCU' },
  ];

  it('an ordinary search matches by name or code, as before', async () => {
    const { matchesCarrierSearch } = await import('../../app/home/[account]/rate-cards/_lib/carrier-search');
    expect(carriers.filter((c) => matchesCarrierSearch(c, 'maersk')).map((c) => c.carrier_code)).toEqual(['MAEU']);
    expect(carriers.filter((c) => matchesCarrierSearch(c, 'mscu')).map((c) => c.carrier_code)).toEqual(['MSCU']);
  });

  it.each(['x%,id.not.is.null', 'a),or(id.gt.0', 'q"),carrier_code.eq.("z', '\\",id.gt.0,x.eq.\\"'])(
    'a hostile search %j is only text: it matches no carrier',
    async (term) => {
      const { matchesCarrierSearch } = await import('../../app/home/[account]/rate-cards/_lib/carrier-search');
      expect(carriers.filter((c) => matchesCarrierSearch(c, term))).toEqual([]);
    },
  );
});

describe('account and user ids: the task summary', () => {
  it('uuids give the same two conditions as before', async () => {
    const { getTaskSummary } = await import('../../app/home/[account]/tasks/_lib/server/tasks.loader');
    await getTaskSummary(ACCOUNT, 'lsp', USER);
    const ors = orStrings('invoice_comments');
    expect(ors.length).toBeGreaterThan(0);
    for (const or of ors) {
      expect(parseLogicTree(or)).toEqual([
        { column: 'assignee_user_id', operator: 'eq', value: USER },
        { column: 'assignee_account_id', operator: 'eq', value: ACCOUNT },
      ]);
    }
  });

  it.each([`${ACCOUNT},assignee_account_id.not.is.null`, 'not-a-uuid', ''])(
    'an account id %j that is not a uuid is refused before any filter is sent (the summary reports nothing)',
    async (accountId) => {
      const { getTaskSummary } = await import('../../app/home/[account]/tasks/_lib/server/tasks.loader');
      const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await expect(getTaskSummary(accountId, 'lsp', USER)).resolves.toEqual({ openCount: 0, overdueCount: 0, dueTodayCount: 0 });
      expect(err.mock.calls.some((c) => c.some((a) => a instanceof FilterValueError))).toBe(true);
      err.mockRestore();
      expect(orStrings()).toEqual([]);
    },
  );
});

describe('access check: can an LSP open an invoice', () => {
  it('a valid account and signed-in user send the same task check as before', async () => {
    user = { id: USER };
    const { canLspAccessInvoice } = await import('../../app/home/[account]/invoices/_lib/server/lsp-invoices.loader');
    await canLspAccessInvoice(ACCOUNT, INVOICE);
    expect(parseLogicTree(orStrings('invoice_comments')[0]!)).toEqual([
      { column: 'assignee_user_id', operator: 'eq', value: USER },
      { column: 'assignee_account_id', operator: 'eq', value: ACCOUNT },
    ]);
  });

  it('an account id that would widen the task check gets no access and sends no filter', async () => {
    user = { id: USER };
    const { canLspAccessInvoice } = await import('../../app/home/[account]/invoices/_lib/server/lsp-invoices.loader');
    await expect(canLspAccessInvoice(`${ACCOUNT},assignee_account_id.not.is.null`, INVOICE)).resolves.toBe(false);
    expect(calls).toEqual([]);
  });

  it('with no signed-in user the task check is skipped, as the empty id it used to send was refused', async () => {
    const { canLspAccessInvoice } = await import('../../app/home/[account]/invoices/_lib/server/lsp-invoices.loader');
    await canLspAccessInvoice(ACCOUNT, INVOICE);
    expect(orStrings('invoice_comments')).toEqual([]);
  });
});

describe('codes from an uploaded rate-card file: the carrier check', () => {
  const card = (shippingLine: string) => [
    { rateCardName: 'Card', lanes: [{ originPort: 'INMAA', destinationPort: 'USNYC', shippingLine }] },
  ];

  it('an ordinary carrier cell gives the same code-or-name check as before', async () => {
    const { validateRateCardData } = await import('../../app/home/[account]/rate-cards/_lib/rate-card-validation');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await validateRateCardData(card('Maersk') as any, client as any);
    expect(parseLogicTree(orStrings('carriers')[0]!)).toEqual([
      { column: 'carrier_code', operator: 'eq', value: 'MAERSK' },
      { column: 'carrier_name', operator: 'ilike', value: 'MAERSK' },
    ]);
  });

  it('a hostile carrier cell stays one operand on each column', async () => {
    const cell = 'x,id.not.is.null),or(id.gt.0';
    const { validateRateCardData } = await import('../../app/home/[account]/rate-cards/_lib/rate-card-validation');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await validateRateCardData(card(cell) as any, client as any);
    expect(parseLogicTree(orStrings('carriers')[0]!)).toEqual([
      { column: 'carrier_code', operator: 'eq', value: cell.toUpperCase() },
      { column: 'carrier_name', operator: 'ilike', value: cell.toUpperCase() },
    ]);
  });

  it('a carrier cell longer than any code or name is reported as not found, not sent', async () => {
    const { validateRateCardData } = await import('../../app/home/[account]/rate-cards/_lib/rate-card-validation');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await validateRateCardData(card('C'.repeat(5_000)) as any, client as any);
    expect(orStrings('carriers')).toEqual([]);
    expect(result.warnings.some((w) => w.field === 'shippingLine')).toBe(true);
  });
});
