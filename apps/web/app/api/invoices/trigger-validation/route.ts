import { timingSafeEqual } from 'node:crypto';

import { NextRequest, NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { createRateValidationService } from '@kit/team-accounts/server/services';
import { z } from 'zod';

/**
 * Webhook endpoint for triggering invoice validation when a rate card is approved.
 *
 * This endpoint is called by:
 * 1. Database webhook when rate_cards.approval_status changes to 'approved'
 * 2. Can also be called manually to re-validate invoices for a vendor
 *
 * Security: the X-Supabase-Event-Signature header must equal SUPABASE_DB_WEBHOOK_SECRET. When that
 * variable is unset the route refuses to run (TRZ-100): there is no default secret to fall back to.
 */

// Schema for the webhook payload from database trigger
const TriggerValidationRequestSchema = z.object({
  // From the rate card record
  rate_card_id: z.string().uuid().optional(),

  // Required to identify which invoices to validate
  vendor_account_id: z.string().uuid(),
  shipper_account_id: z.string().uuid(),

  // Database webhook metadata
  type: z.string().optional(),
  table: z.string().optional(),
  record: z.record(z.any()).optional(),
  old_record: z.record(z.any()).optional(),
});

// The variable every environment defines for Supabase database webhooks: CI, the .env files,
// turbo.json and scripts/setup-webhooks.sql, which sends its value to this route. /api/db/webhook
// verifies the same one.
const WEBHOOK_SECRET_ENV = 'SUPABASE_DB_WEBHOOK_SECRET';

function signatureMatches(provided: string | null, expected: string) {
  if (provided === null) {
    return false;
  }

  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);

  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

export async function POST(request: NextRequest) {
  const logger = await getLogger();
  const ctx = { name: 'trigger-validation-api' };

  try {
    // Read per request, so a missing secret refuses every call instead of falling back to a default.
    const webhookSecret = process.env[WEBHOOK_SECRET_ENV];

    if (!webhookSecret) {
      logger.error(ctx, `${WEBHOOK_SECRET_ENV} is not set; refusing to run invoice validation`);
      return NextResponse.json(
        { error: `${WEBHOOK_SECRET_ENV} is not set; this webhook does not run without it` },
        { status: 500 }
      );
    }

    if (!signatureMatches(request.headers.get('x-supabase-event-signature'), webhookSecret)) {
      logger.warn(ctx, 'Invalid webhook signature');
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Parse request body
    const body = await request.json();

    // TRZ-360 (Monika's review of #773): a database webhook's body is the whole rate_cards row, record and old_record, so
    // only what identifies it is logged, as /api/db/webhook does.
    logger.info(
      {
        ...ctx,
        table: body?.table,
        type: body?.type,
        recordId: body?.record?.id ?? body?.rate_card_id,
      },
      'Received validation trigger request',
    );

    // Handle database webhook format (payload is nested in record)
    let payload = body;
    if (body.type === 'UPDATE' && body.record) {
      // Extract vendor and shipper account IDs from the rate card record
      const record = body.record;

      // Get vendor_account_id from vendor_relationships table
      const client = getSupabaseServerAdminClient();

      if (record.vendor_relationship_id) {
        const { data: vendorRel } = await client
          .from('vendor_relationships')
          .select('vendor_account_id')
          .eq('id', record.vendor_relationship_id)
          .single();

        payload = {
          rate_card_id: record.id,
          vendor_account_id: vendorRel?.vendor_account_id,
          shipper_account_id: record.account_id,
        };
      } else {
        payload = {
          rate_card_id: record.id,
          vendor_account_id: record.vendor_account_id,
          shipper_account_id: record.account_id,
        };
      }
    }

    // Validate the payload
    const validationResult = TriggerValidationRequestSchema.safeParse(payload);

    if (!validationResult.success) {
      logger.warn({ ...ctx, errors: validationResult.error.errors }, 'Invalid request payload');
      return NextResponse.json(
        { error: 'Invalid request payload', details: validationResult.error.errors },
        { status: 400 }
      );
    }

    const { vendor_account_id, shipper_account_id, rate_card_id } = validationResult.data;

    // Use admin client to bypass RLS for service-level operations
    const adminClient = getSupabaseServerAdminClient();

    // Call the database function to get invoices needing validation
    const { data: invoicesToValidate, error: rpcError } = await adminClient
      .rpc('queue_invoices_for_validation', {
        p_vendor_account_id: vendor_account_id,
        p_shipper_account_id: shipper_account_id,
      });

    if (rpcError) {
      logger.error({ ...ctx, error: rpcError }, 'Failed to query invoices for validation');
      return NextResponse.json(
        { error: 'Failed to query invoices' },
        { status: 500 }
      );
    }

    const invoiceIds = invoicesToValidate?.map((row: { invoice_id: string }) => row.invoice_id) || [];

    logger.info(
      { ...ctx, invoiceCount: invoiceIds.length, rateCardId: rate_card_id },
      'Found invoices to validate'
    );

    if (invoiceIds.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No invoices pending validation for this vendor',
        invoicesValidated: 0,
      });
    }

    // Validate each invoice asynchronously
    const validationService = createRateValidationService(adminClient);

    const results = await Promise.allSettled(
      invoiceIds.map(async (invoiceId: string) => {
        try {
          const result = await validationService.validateInvoice(invoiceId, shipper_account_id);
          return { invoiceId, status: 'success', validationId: result?.id };
        } catch (error) {
          logger.error(
            { ...ctx, invoiceId, error },
            'Failed to validate invoice'
          );
          return { invoiceId, status: 'failed', error: String(error) };
        }
      })
    );

    // Summarize results
    const successCount = results.filter(r => r.status === 'fulfilled' && (r.value as any).status === 'success').length;
    const failedCount = results.length - successCount;

    logger.info(
      { ...ctx, successCount, failedCount, total: results.length },
      'Validation trigger completed'
    );

    return NextResponse.json({
      success: true,
      message: `Validated ${successCount} of ${results.length} invoices`,
      invoicesValidated: successCount,
      invoicesFailed: failedCount,
      rateCardId: rate_card_id,
    });
  } catch (error) {
    logger.error({ ...ctx, error }, 'Validation trigger failed');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Health check endpoint
export async function GET() {
  return NextResponse.json({ status: 'ok', endpoint: 'trigger-validation' });
}
