import { timingSafeEqual } from 'node:crypto';

import { getDatabaseWebhookHandlerService } from '@kit/database-webhooks';
import { getServerMonitoringService } from '@kit/monitoring/server';
import { enhanceRouteHandler } from '@kit/next/routes';

// The shared secret the database webhook sends in X-Supabase-Event-Signature (scripts/setup-webhooks.sql), the same one
// /api/invoices/trigger-validation verifies.
const WEBHOOK_SECRET_ENV = 'SUPABASE_DB_WEBHOOK_SECRET';

function signatureMatches(provided: string | null, expected: string) {
  if (provided === null) {
    return false;
  }

  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);

  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

/**
 * @name POST
 * @description The database webhook. TRZ-360: the caller's secret is checked first, in constant time, before the body
 * is read or answered; and no log line carries the secret, the header the caller sent, or any part of either.
 */
export const POST = enhanceRouteHandler(
  async ({ request }) => {
    const service = getDatabaseWebhookHandlerService();

    try {
      // Read per request, so a missing secret refuses every call instead of falling back to anything.
      const webhookSecret = process.env[WEBHOOK_SECRET_ENV];

      if (!webhookSecret) {
        console.error(`${WEBHOOK_SECRET_ENV} is not set; refusing the database webhook`);
        return new Response(null, { status: 500 });
      }

      const signature = request.headers.get('X-Supabase-Event-Signature');

      if (!signatureMatches(signature, webhookSecret)) {
        return new Response('Invalid signature', { status: 401 });
      }

      // Get the raw text first to check if body is empty
      const rawBody = await request.clone().text();

      // If body is empty or just '{}', return early with success
      // This can happen with some webhook configurations
      if (!rawBody || rawBody.trim() === '' || rawBody.trim() === '{}') {
        console.log('Webhook received with empty body - skipping processing');
        return new Response(null, { status: 200 });
      }

      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        // The body can carry a row's data; say only how long it was.
        console.error('Failed to parse webhook body:', { length: rawBody.length });
        return new Response('Invalid JSON body', { status: 400 });
      }

      console.log('Webhook received:', {
        table: body.table,
        type: body.type,
        record: body.record?.id,
      });

      // handle the webhook event
      await service.handleWebhook({
        body,
        signature: signature as string,
      });

      // return a successful response
      return new Response(null, { status: 200 });
    } catch (error) {
      console.error('Webhook error:', {
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
      });

      const service = await getServerMonitoringService();

      await service.ready();
      await service.captureException(error as Error);

      // return an error response with proper status
      if (error instanceof Error && error.message === 'Invalid signature') {
        return new Response('Invalid signature', { status: 401 });
      }

      return new Response(null, { status: 500 });
    }
  },
  {
    auth: false,
  },
);
