import { describe, expect, it } from 'vitest';

import { isWebhookPath } from '../webhook-paths';

/**
 * TRZ-360: the proxy lets these routes past its session handling and its request-forgery check, so the list is exact:
 * a path that only starts with one of them goes through the checks like any other.
 */
describe('isWebhookPath', () => {
  it('admits each webhook route, with or without a trailing slash', () => {
    for (const path of ['/api/email/ingest', '/api/db/webhook', '/api/billing/webhook', '/api/log-drain']) {
      expect(isWebhookPath(path), path).toBe(true);
      expect(isWebhookPath(`${path}/`), `${path}/`).toBe(true);
    }
  });

  it('admits the database webhook\'s second route, trigger-validation', () => {
    expect(isWebhookPath('/api/invoices/trigger-validation')).toBe(true);
  });

  it('refuses a path that only starts with one of them', () => {
    for (const path of ['/api/db/webhook-test', '/api/db/webhooks', '/api/db/webhook/extra', '/api/log-drainage',
      '/api/email/ingest-other', '/api/billing/webhook/../alerts', '/api/invoices/trigger-validation-all']) {
      expect(isWebhookPath(path), path).toBe(false);
    }
  });

  it('refuses everything else', () => {
    for (const path of ['/', '/api', '/api/db', '/home/acme', '/api/invoices']) {
      expect(isWebhookPath(path), path).toBe(false);
    }
  });
});
