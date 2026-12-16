/**
 * TRZ-086 · Sentry for the domestic API: off without a DSN, the environment name the alerts match on, and only stack
 * traces and error messages leave. @sentry/node is replaced by a recorder, so nothing is sent anywhere.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
const captureException = vi.fn();

vi.mock('@sentry/node', () => ({ init, captureException }));

async function freshModule() {
  vi.resetModules();
  return import('./monitoring');
}

beforeEach(() => {
  init.mockReset();
  captureException.mockReset();
});

describe('initMonitoring', () => {
  it('MON-01: sends nothing without SENTRY_DSN', async () => {
    const m = await freshModule();

    expect(m.initMonitoring({})).toBe(false);
    m.captureServerError(new Error('boom'), '/fin/invoices');

    expect(init).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('MON-02: with a DSN, starts once, with the environment name and personal data off', async () => {
    const m = await freshModule();

    expect(m.initMonitoring({ SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1', SENTRY_ENVIRONMENT: 'staging' })).toBe(true);
    expect(m.initMonitoring({ SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1' })).toBe(true);

    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0]?.[0]).toMatchObject({
      dsn: 'https://k@o1.ingest.us.sentry.io/1',
      environment: 'staging',
      sendDefaultPii: false,
    });
    expect(init.mock.calls[0]?.[0].tracesSampleRate).toBeUndefined();
  });

  it('MON-03: an unset environment is "development", never "production"', async () => {
    const m = await freshModule();

    m.initMonitoring({ SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1' });

    expect(init.mock.calls[0]?.[0].environment).toBe('development');
    expect(m.sentryEnvironment('  ')).toBe('development');
    expect(m.sentryEnvironment(' production ')).toBe('production');
  });

  it('MON-04: a 500 is reported with the route path only, its query cut', async () => {
    const m = await freshModule();
    const error = new Error('boom');

    m.initMonitoring({ SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1' });
    m.captureServerError(error, '/fin/invoices?customer=ops@broekman.example');

    expect(captureException).toHaveBeenCalledWith(error, { tags: { route: '/fin/invoices' } });
  });
});

describe('scrubEvent', () => {
  it('PII-01: removes the user, the request body, headers, cookies and query, the extra data and the breadcrumbs', async () => {
    const m = await freshModule();
    const event = m.scrubEvent({
      type: undefined,
      message: 'boom',
      exception: { values: [{ type: 'Error', value: 'boom', stacktrace: { frames: [{ filename: 'server.ts', lineno: 9 }] } }] },
      user: { id: 'u-1', email: 'ops@broekman.example', ip_address: '203.0.113.9' },
      request: {
        url: 'http://api.example/fin/invoices?email=ops@broekman.example',
        method: 'POST',
        data: '{"phone":"+91 90000 00000"}',
        headers: { authorization: 'Bearer x' },
        cookies: { sb: '1' },
        query_string: 'email=ops@broekman.example',
      },
      extra: { body: { name: 'A Person' } },
      breadcrumbs: [{ message: 'ops@broekman.example' }],
    } as Parameters<typeof m.scrubEvent>[0]);

    expect(event.user).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    expect(event.request).toEqual({ url: 'http://api.example/fin/invoices', method: 'POST' });
    expect(event.exception?.values?.[0]?.stacktrace?.frames?.[0]).toEqual({ filename: 'server.ts', lineno: 9 });
    expect(JSON.stringify(event)).not.toMatch(/broekman|203\.0\.113|Bearer|\+91|A Person/);
  });

  it('PII-02: the beforeSend the API starts with is the scrubber', async () => {
    const m = await freshModule();

    m.initMonitoring({ SENTRY_DSN: 'https://k@o1.ingest.us.sentry.io/1' });
    const beforeSend = init.mock.calls[0]?.[0].beforeSend;
    const sent = beforeSend({ type: undefined, user: { email: 'a@b.example' } }, {});

    expect(sent.user).toBeUndefined();
  });
});

describe('a request body that is not JSON', () => {
  const bodies = ['ops@zq-mail.example', '{"username": "ops", "password": pw-zq-123}'];

  it('BODY-01: JSON.parse\'s error on a malformed body is recognised, and other errors are not', async () => {
    const m = await freshModule();

    for (const body of bodies) {
      let error: unknown;
      try {
        JSON.parse(body);
      } catch (e) {
        error = e;
      }
      expect(m.isMalformedJsonBody(error)).toBe(true);
    }

    expect(m.isMalformedJsonBody(new Error('boom'))).toBe(false);
    expect(m.isMalformedJsonBody(new SyntaxError('Invalid regular expression'))).toBe(false);
    expect(m.isMalformedJsonBody('not JSON')).toBe(false);
  });

  it('PII-03: a SyntaxError that still reaches Sentry keeps its type and stack, not the body its message quotes', async () => {
    const m = await freshModule();

    for (const body of bodies) {
      let message = '';
      try {
        JSON.parse(body);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/zq/);

      const event = m.scrubEvent({
        type: undefined,
        exception: { values: [{ type: 'SyntaxError', value: message, stacktrace: { frames: [{ filename: 'server.ts', lineno: 572 }] } }] },
      } as Parameters<typeof m.scrubEvent>[0]);

      expect(event.exception?.values?.[0]?.type).toBe('SyntaxError');
      expect(event.exception?.values?.[0]?.value).toBe(m.SYNTAX_ERROR_VALUE);
      expect(event.exception?.values?.[0]?.stacktrace?.frames?.[0]).toEqual({ filename: 'server.ts', lineno: 572 });
      expect(JSON.stringify(event)).not.toMatch(/zq/);
    }
  });
});

describe('sentryEnvironmentWarning', () => {
  it('MON-05: warns for a name no alert matches, and not for the three it knows or an unset one', async () => {
    const m = await freshModule();

    expect(m.sentryEnvironmentWarning('prod')).toContain('"prod"');
    expect(m.sentryEnvironmentWarning('Production')).toContain('"Production"');
    for (const name of ['development', 'staging', ' production ', '', undefined]) {
      expect(m.sentryEnvironmentWarning(name)).toBeNull();
    }
  });
});
