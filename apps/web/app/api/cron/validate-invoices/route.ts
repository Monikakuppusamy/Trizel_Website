import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { createRateValidationService } from '@kit/team-accounts/server/services';

import { InvoiceEmailService } from '~/home/[account]/invoices/_lib/server/email.service';
import { sendValidationNotification } from '~/home/[account]/invoices/_lib/server/validation-notification.service';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

// Batch size for processing - increased from 10 to 50 for better throughput
const BATCH_SIZE = 50;

// Maximum retry attempts before permanent failure
const MAX_RETRY_ATTEMPTS = 3;

interface PendingValidation {
  invoice_id: string;
  account_id: string;
  previous_status?: string;
}

interface ValidationResultSummary {
  invoiceId: string;
  accountId: string;
  status: 'completed' | 'failed' | 'skipped' | 'pending_retry' | 'max_retries_exceeded';
  validationId?: string;
  error?: string;
  attempt?: number;
  isRevalidation?: boolean;
}

// This endpoint is called by Vercel Cron to process pending validations
export async function GET(request: Request) {
  const logger = await getLogger();

  // Verify this is a valid cron request from Vercel
  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();
  const adminClient = getSupabaseServerAdminClient();

  try {
    logger.info({ batchSize: BATCH_SIZE }, 'Starting invoice validation cron job...');

    // Get pending validations - now returns invoice_id and account_id directly
    const { data: pendingValidations, error: fetchError } = await adminClient
      .rpc('get_pending_validations', { p_limit: BATCH_SIZE });

    if (fetchError) {
      logger.error({ error: fetchError }, 'Failed to fetch pending validations');
      throw fetchError;
    }

    if (!pendingValidations || pendingValidations.length === 0) {
      logger.info('No pending validations found');
      return NextResponse.json({
        success: true,
        message: 'No pending validations',
        processed: 0,
        completed: 0,
        failed: 0,
        pendingRetry: 0,
        maxRetriesExceeded: 0,
        revalidations: 0,
        duration: Date.now() - startTime,
      });
    }

    logger.info({ count: pendingValidations.length }, 'Found invoices needing validation');

    // Check which invoices are re-validations (previously had pending_rate_card status)
    // by looking at processing_notes for the re-queue marker set by the approval handler.
    const invoiceIds = (pendingValidations as PendingValidation[]).map(p => p.invoice_id);
    const { data: invoiceDetails } = await adminClient
      .from('invoices')
      .select('id, processing_notes')
      .in('id', invoiceIds);

    const revalidationInvoiceIds = new Set(
      invoiceDetails
        ?.filter(inv => inv.processing_notes?.includes('Re-queued for validation after rate card'))
        .map(inv => inv.id) || []
    );

    // Process each invoice
    const results: ValidationResultSummary[] = [];

    for (const pending of pendingValidations as PendingValidation[]) {
      const isRevalidation = revalidationInvoiceIds.has(pending.invoice_id);
      const ctx = {
        invoiceId: pending.invoice_id,
        accountId: pending.account_id,
        isRevalidation,
      };

      try {
        if (isRevalidation) {
          logger.info(ctx, 'Processing re-validation for invoice previously in pending_rate_card status');
        } else {
          logger.info(ctx, 'Processing invoice validation...');
        }

        // Mark as in progress and get/create validation record
        // This new function handles the case where no validation record exists
        const { data: validationId, error: markError } = await adminClient
          .rpc('mark_validation_in_progress_by_invoice', {
            p_invoice_id: pending.invoice_id,
            p_account_id: pending.account_id,
          });

        if (markError) {
          logger.warn({ ...ctx, error: markError }, 'Could not mark validation as in progress');
          results.push({
            ...ctx,
            invoiceId: pending.invoice_id,
            accountId: pending.account_id,
            status: 'skipped',
            error: markError.message,
            isRevalidation,
          });
          continue;
        }

        // Create validation service
        const validationService = createRateValidationService(adminClient);

        // Perform validation
        const validationResult = await validationService.validateInvoice(
          pending.invoice_id,
          pending.account_id
        );

        logger.info({ ...ctx, validationId: validationResult?.id }, 'Validation completed successfully');

        // Plan 50-18: promote extracted -> validated / discrepancy_found based on validation result.
        // WHERE status='extracted' precondition guards against T-50-18-03 race with user-initiated
        // status changes (e.g. user disputes mid-validation). Affected-row count of 0 is logged
        // as a warning but does NOT fail the batch — the validation itself succeeded.
        try {
          const discrepancyCount = validationResult?.total_discrepancies ?? 0;
          const targetStatus: 'validated' | 'discrepancy_found' =
            discrepancyCount === 0 ? 'validated' : 'discrepancy_found';

          const { data: promoted, error: promoteError } = await adminClient
            .from('invoices')
            .update({ status: targetStatus, last_modified: new Date().toISOString() })
            .eq('id', pending.invoice_id)
            .eq('status', 'extracted') // T-50-18-03 precondition
            .select('id');

          if (promoteError) {
            logger.error(
              { ...ctx, error: promoteError, targetStatus },
              'Plan 50-18: failed to promote invoice status post-validation',
            );
          } else if (!promoted || promoted.length === 0) {
            logger.warn(
              { ...ctx, targetStatus },
              'Plan 50-18: invoice no longer in extracted state — skipping status promotion (likely user-initiated transition)',
            );
          } else {
            logger.info(
              { ...ctx, targetStatus, discrepancyCount },
              'Plan 50-18: promoted invoice status post-validation',
            );
          }
        } catch (promotionError) {
          // Defensive: never let promotion failure abort the cron batch
          logger.error(
            { ...ctx, error: promotionError },
            'Plan 50-18: unexpected error during status promotion',
          );
        }

        // Send email notifications if discrepancies found
        try {
          if (validationResult?.id) {
            const emailService = new InvoiceEmailService(adminClient);
            await emailService.sendValidationNotifications(
              validationResult.id,
              pending.account_id
            );
            logger.info(ctx, 'Email notifications sent');
          }
        } catch (emailError) {
          logger.error({ ...ctx, error: emailError }, 'Failed to send email notifications');
          // Don't fail the validation if email fails
        }

        // Send in-app notification for validation completion (TG13.3)
        try {
          if (validationResult) {
            await sendValidationNotification({
              accountId: pending.account_id,
              invoiceId: pending.invoice_id,
              validationResult: {
                id: validationResult.id,
                invoice_id: validationResult.invoice_id,
                validation_status: validationResult.validation_status || 'completed',
                total_discrepancies: validationResult.total_discrepancies || 0,
                total_overcharge_amount: validationResult.total_overcharge_amount || 0,
                total_line_items: validationResult.total_line_items || 0,
                matched_line_items: validationResult.matched_line_items || 0,
              },
            });
            logger.info(ctx, 'In-app validation notification sent');
          }
        } catch (notificationError) {
          logger.error({ ...ctx, error: notificationError }, 'Failed to send in-app validation notification');
          // Don't fail the validation if notification fails
        }

        results.push({
          ...ctx,
          invoiceId: pending.invoice_id,
          accountId: pending.account_id,
          status: 'completed',
          validationId: validationResult?.id,
          isRevalidation,
        });

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error({ ...ctx, error }, 'Validation failed');

        // Get current attempt count from validation result if exists
        const { data: existingValidation } = await adminClient
          .from('invoice_validation_results')
          .select('validation_attempts')
          .eq('invoice_id', pending.invoice_id)
          .maybeSingle();

        const currentAttempts = existingValidation?.validation_attempts || 0;

        // Schedule retry with exponential backoff
        const { data: retryResult, error: retryError } = await adminClient
          .rpc('mark_validation_failed_with_retry', {
            p_invoice_id: pending.invoice_id,
            p_account_id: pending.account_id,
            p_error_message: errorMessage,
            p_current_attempts: currentAttempts,
          });

        if (retryError) {
          logger.error({ ...ctx, error: retryError }, 'Failed to schedule retry');
        }

        const retryInfo = retryResult?.[0];
        const isPermanentFailure = retryInfo?.is_permanent_failure || currentAttempts >= MAX_RETRY_ATTEMPTS;

        if (isPermanentFailure) {
          logger.warn({ ...ctx, attempts: currentAttempts + 1 }, 'Max retries exceeded, marking as permanently failed');
          results.push({
            ...ctx,
            invoiceId: pending.invoice_id,
            accountId: pending.account_id,
            status: 'max_retries_exceeded',
            error: errorMessage,
            attempt: currentAttempts + 1,
            isRevalidation,
          });
        } else {
          logger.info(
            { ...ctx, nextRetry: retryInfo?.retry_after, attempt: currentAttempts + 1 },
            'Scheduled for retry'
          );
          results.push({
            ...ctx,
            invoiceId: pending.invoice_id,
            accountId: pending.account_id,
            status: 'pending_retry',
            error: errorMessage,
            attempt: currentAttempts + 1,
            isRevalidation,
          });
        }
      }
    }

    // Count results
    const completed = results.filter(r => r.status === 'completed').length;
    const failed = results.filter(r => r.status === 'failed').length;
    const skipped = results.filter(r => r.status === 'skipped').length;
    const pendingRetry = results.filter(r => r.status === 'pending_retry').length;
    const maxRetriesExceeded = results.filter(r => r.status === 'max_retries_exceeded').length;
    const revalidations = results.filter(r => r.isRevalidation).length;

    const duration = Date.now() - startTime;

    logger.info({
      processed: pendingValidations.length,
      completed,
      failed,
      skipped,
      pendingRetry,
      maxRetriesExceeded,
      revalidations,
      duration,
    }, 'Invoice validation cron job completed');

    return NextResponse.json({
      success: true,
      processed: pendingValidations.length,
      completed,
      failed,
      skipped,
      pendingRetry,
      maxRetriesExceeded,
      revalidations,
      duration,
      // Include details for debugging (only in non-production or if there are issues)
      ...(process.env.NODE_ENV !== 'production' || failed > 0 || maxRetriesExceeded > 0
        ? { details: results }
        : {}),
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error({ error, duration }, 'Invoice validation cron job failed');

    return NextResponse.json(
      {
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error',
        duration,
      },
      { status: 500 }
    );
  }
}

// Also support POST for flexibility
export async function POST(request: Request) {
  return GET(request);
}
