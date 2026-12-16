import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TRZ-100: the trigger-validation webhook has no default secret.
 *
 * The route runs invoice validation on the service-role client, so the shared secret is its only
 * gate. It used to fall back to a string published in the repository when the variable was unset,
 * and it read SUPABASE_WEBHOOK_SECRET, which no environment defines. These tests fail if either
 * comes back.
 */

const ENV = 'SUPABASE_DB_WEBHOOK_SECRET';
const OLD_ENV = 'SUPABASE_WEBHOOK_SECRET';
// The value the old code fell back to. A caller can read it in the repository.
const PUBLISHED_DEFAULT = 'WEBHOOKSECRET';
const CONFIGURED = 'a-configured-secret-for-this-test';

const VENDOR = '11111111-1111-4111-8111-111111111111';
const SHIPPER = '22222222-2222-4222-8222-222222222222';

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  fatal: vi.fn(),
};

const rpc = vi.fn(async () => ({ data: [], error: null }));
const from = vi.fn();
const getAdminClient = vi.fn(() => ({ rpc, from }));
const createRateValidationService = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => mockLogger),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => getAdminClient(),
}));

vi.mock('@kit/team-accounts/server/services', () => ({
  createRateValidationService: (...args: unknown[]) =>
    createRateValidationService(...args),
}));

function post(signature?: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };

  if (signature !== undefined) {
    headers['x-supabase-event-signature'] = signature;
  }

  return new NextRequest('http://localhost/api/invoices/trigger-validation', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      vendor_account_id: VENDOR,
      shipper_account_id: SHIPPER,
    }),
  });
}

async function callRoute(signature?: string) {
  const { POST } = await import('../route');
  return POST(post(signature));
}

function expectNothingProcessed() {
  expect(getAdminClient).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
  expect(createRateValidationService).not.toHaveBeenCalled();
}

describe('POST /api/invoices/trigger-validation · the shared secret (TRZ-100)', () => {
  const saved = { [ENV]: process.env[ENV], [OLD_ENV]: process.env[OLD_ENV] };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env[ENV];
    delete process.env[OLD_ENV];
  });

  afterEach(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  describe('when the secret is not set', () => {
    it('refuses the repository-published value instead of falling back to it', async () => {
      const response = await callRoute(PUBLISHED_DEFAULT);

      expect(response.status).toBe(500);
      expectNothingProcessed();
    });

    it('names the missing variable in the error', async () => {
      const response = await callRoute(PUBLISHED_DEFAULT);
      const body = await response.json();

      expect(body.error).toContain(ENV);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining(ENV),
      );
    });

    it('refuses a request with no signature', async () => {
      const response = await callRoute();

      expect(response.status).toBe(500);
      expectNothingProcessed();
    });

    it('treats an empty value as unset', async () => {
      process.env[ENV] = '';

      const response = await callRoute('');

      expect(response.status).toBe(500);
      expectNothingProcessed();
    });

    it(`does not read ${OLD_ENV}, which no environment defines`, async () => {
      process.env[OLD_ENV] = CONFIGURED;

      const response = await callRoute(CONFIGURED);

      expect(response.status).toBe(500);
      expectNothingProcessed();
    });
  });

  describe(`when ${ENV} is set`, () => {
    beforeEach(() => {
      process.env[ENV] = CONFIGURED;
    });

    it('runs validation for the matching signature', async () => {
      const response = await callRoute(CONFIGURED);

      expect(response.status).toBe(200);
      expect(rpc).toHaveBeenCalledWith('queue_invoices_for_validation', {
        p_vendor_account_id: VENDOR,
        p_shipper_account_id: SHIPPER,
      });
    });

    it('rejects the repository-published value', async () => {
      const response = await callRoute(PUBLISHED_DEFAULT);

      expect(response.status).toBe(401);
      expectNothingProcessed();
    });

    it.each([
      ['no signature', undefined],
      ['an empty signature', ''],
      ['a prefix of the secret', CONFIGURED.slice(0, -1)],
      ['the secret with a character appended', `${CONFIGURED}x`],
    ])('rejects %s', async (_label, signature) => {
      const response = await callRoute(signature);

      expect(response.status).toBe(401);
      expectNothingProcessed();
    });

    it('logs which rate card a database webhook is about, never the row it carries', async () => {
      const { POST } = await import('../route');
      const RATE_CARD = '33333333-3333-4333-8333-333333333333';

      const response = await POST(
        new NextRequest('http://localhost/api/invoices/trigger-validation', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-supabase-event-signature': CONFIGURED },
          body: JSON.stringify({
            type: 'UPDATE',
            table: 'rate_cards',
            record: {
              id: RATE_CARD,
              account_id: SHIPPER,
              vendor_account_id: VENDOR,
              name: 'row-content-that-must-not-be-logged',
              notes: 'more-row-content',
            },
            old_record: { id: RATE_CARD, name: 'old-row-content' },
          }),
        }),
      );

      expect(response.status).toBe(200);

      const logged = JSON.stringify([
        ...mockLogger.warn.mock.calls,
        ...mockLogger.info.mock.calls,
        ...mockLogger.error.mock.calls,
      ]);

      expect(logged).toContain(RATE_CARD);
      expect(logged).not.toContain('row-content-that-must-not-be-logged');
      expect(logged).not.toContain('more-row-content');
      expect(logged).not.toContain('old-row-content');
    });

    it('does not log the signature a caller sent', async () => {
      await callRoute('a-guess-at-the-secret');

      const logged = JSON.stringify([
        ...mockLogger.warn.mock.calls,
        ...mockLogger.info.mock.calls,
        ...mockLogger.error.mock.calls,
      ]);

      expect(logged).not.toContain('a-guess-at-the-secret');
    });
  });
});
