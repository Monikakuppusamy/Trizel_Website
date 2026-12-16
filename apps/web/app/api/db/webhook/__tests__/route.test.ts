import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TRZ-360: the database webhook checks the caller's secret before anything else, in constant time, and no log line
 * carries the secret, the header the caller sent, or any part of either. These tests fail if either comes back.
 */

const ENV = 'SUPABASE_DB_WEBHOOK_SECRET';
const CONFIGURED = 'a-configured-secret-for-this-test';

const handleWebhook = vi.fn(async () => undefined);

vi.mock('server-only', () => ({}));
vi.mock('@kit/next/routes', () => ({
  enhanceRouteHandler:
    (fn: (ctx: { request: NextRequest }) => unknown) => async (request: NextRequest) =>
      fn({ request }),
}));
vi.mock('@kit/database-webhooks', () => ({
  getDatabaseWebhookHandlerService: () => ({ handleWebhook }),
}));
vi.mock('@kit/monitoring/server', () => ({
  getServerMonitoringService: async () => ({ ready: async () => undefined, captureException: async () => undefined }),
}));

import { POST as handler } from '../route';

// The mocked enhanceRouteHandler above passes the request through alone; the real type also takes the route context.
const POST = handler as unknown as (request: NextRequest) => Promise<Response>;

function post(signature: string | undefined, body: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (signature !== undefined) headers['x-supabase-event-signature'] = signature;
  return new NextRequest('http://localhost/api/db/webhook', { method: 'POST', headers, body });
}

const ROW = JSON.stringify({ table: 'invitations', type: 'INSERT', record: { id: 'row-1', email: 'someone@example.com' } });

let logged: string[] = [];
const keep = (...args: unknown[]) => {
  logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
};

beforeEach(() => {
  vi.stubEnv(ENV, CONFIGURED);
  handleWebhook.mockClear();
  logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation(keep);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the database webhook checks the secret first', () => {
  it('refuses a call with no secret, or a wrong one, before reading or answering the body', async () => {
    for (const signature of [undefined, '', 'wrong', `${CONFIGURED}x`, CONFIGURED.slice(0, -1)]) {
      for (const body of ['', '{}', ROW]) {
        const res = await POST(post(signature, body));
        expect(res.status, `signature ${JSON.stringify(signature)}, body ${JSON.stringify(body)}`).toBe(401);
      }
    }
    expect(handleWebhook).not.toHaveBeenCalled();
  });

  it('refuses every call when the secret is not set, and processes nothing', async () => {
    vi.stubEnv(ENV, '');
    const res = await POST(post('', ROW));
    expect(res.status).toBe(500);
    expect(handleWebhook).not.toHaveBeenCalled();
  });

  it('processes the right secret', async () => {
    expect((await POST(post(CONFIGURED, '{}'))).status).toBe(200);
    expect((await POST(post(CONFIGURED, ROW))).status).toBe(200);
    expect(handleWebhook).toHaveBeenCalledTimes(1);
  });
});

describe('no log line carries the secret', () => {
  it('logs neither the secret, the header sent, nor any part of them', async () => {
    const wrong = 'a-wrong-secret-sent-by-a-caller';
    await POST(post(CONFIGURED, ROW));
    await POST(post(wrong, ROW));
    await POST(post(CONFIGURED, '{not json'));

    const all = logged.join('\n');
    expect(logged.length).toBeGreaterThan(0);
    // any ten characters of either value, which is how much the old code wrote
    for (const secret of [CONFIGURED, wrong]) {
      for (let i = 0; i + 10 <= secret.length; i++) {
        expect(all).not.toContain(secret.slice(i, i + 10));
      }
    }
  });

  it("does not log a body it could not parse, which can carry a row's data", async () => {
    await POST(post(CONFIGURED, '{"record":{"email":"someone@example.com"'));
    expect(logged.join('\n')).not.toContain('someone@example.com');
  });
});
