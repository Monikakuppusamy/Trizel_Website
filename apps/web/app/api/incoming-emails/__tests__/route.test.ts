import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';

// Records every filter the route puts on the query, then resolves like a Supabase query builder.
const calls: Array<[string, ...unknown[]]> = [];
let result: { data: unknown; error: unknown } = { data: [], error: null };

function makeQuery() {
  const q: any = {
    select: (...a: unknown[]) => (calls.push(['select', ...a]), q),
    eq: (...a: unknown[]) => (calls.push(['eq', ...a]), q),
    then: (resolve: (v: unknown) => unknown) => resolve(result),
  };
  return q;
}

const from = vi.fn(() => makeQuery());

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ from }),
}));

vi.mock('@kit/next/routes', () => ({
  enhanceRouteHandler: (handler: any) => handler,
}));

import { GET } from '../route';

function get(query: string) {
  const request = new NextRequest(`http://localhost:3000/api/incoming-emails?${query}`);
  return (GET as any)({ request });
}

describe('GET /api/incoming-emails', () => {
  beforeEach(() => {
    calls.length = 0;
    from.mockClear();
    result = { data: [], error: null };
  });

  it('lists only invoice mail, so shipment mail never reaches the Failed Invoices tab', async () => {
    const res = await get(`account_id=${ACCOUNT_ID}&status=failed`);
    expect(res.status).toBe(200);
    expect(from).toHaveBeenCalledWith('incoming_emails');
    expect(calls).toContainEqual(['eq', 'entity_type', 'invoice']);
    expect(calls).toContainEqual(['eq', 'account_id', ACCOUNT_ID]);
    expect(calls).toContainEqual(['eq', 'status', 'failed']);
  });

  it('refuses a request without a valid account id', async () => {
    const res = await get('account_id=not-a-uuid');
    expect(res.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
  });

  it('answers 500 when the query fails', async () => {
    result = { data: null, error: { message: 'boom' } };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await get(`account_id=${ACCOUNT_ID}&status=failed`);
    expect(res.status).toBe(500);
    spy.mockRestore();
  });
});
