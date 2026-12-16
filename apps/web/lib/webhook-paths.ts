/**
 * The routes a third party or the database calls with a POST and no browser session: proxy.ts lets them past its
 * session handling and its request-forgery check, and each route authenticates the caller itself (a signature or a
 * shared secret).
 *
 * TRZ-360: matched exactly, not by prefix. A prefix let any path that merely starts with one of these skip the proxy's
 * checks. /api/invoices/trigger-validation is here because the database webhook calls it, as it calls /api/db/webhook;
 * without the entry the request-forgery check refused that call before the route could verify its secret.
 */
export const WEBHOOK_PATHS: ReadonlySet<string> = new Set([
  '/api/email/ingest', // Resend inbound email
  '/api/db/webhook', // database webhooks
  '/api/invoices/trigger-validation', // database webhook: queue invoices for validation
  '/api/billing/webhook', // billing provider
  '/api/log-drain', // Vercel log drain
]);

export function isWebhookPath(pathname: string) {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  return WEBHOOK_PATHS.has(path);
}
