import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

const AUTO_REJECT_REASON = 'Auto-rejected: validity period expired';

export async function GET(request: Request) {
  const logger = await getLogger();

  // Verify cron secret
  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();
  const adminClient = getSupabaseServerAdminClient();

  try {
    logger.info('Starting auto-reject expired rate cards cron job...');

    // Find rate cards that are pending approval but have expired validity
    const { data: expiredRateCards, error: fetchError } = await adminClient
      .from('rate_cards')
      .select('id, rate_card_name, effective_to, approval_status, vendor_name, account_id')
      .in('approval_status', ['submitted', 'under_review', 'pending_approval'])
      .lt('effective_to', new Date().toISOString().split('T')[0])
      .not('effective_to', 'is', null);

    if (fetchError) {
      logger.error({ error: fetchError }, 'Failed to fetch expired rate cards');
      throw fetchError;
    }

    if (!expiredRateCards || expiredRateCards.length === 0) {
      logger.info('No expired pending rate cards found');
      return NextResponse.json({
        success: true,
        message: 'No expired pending rate cards',
        rejected: 0,
        duration: Date.now() - startTime,
      });
    }

    logger.info(
      { count: expiredRateCards.length },
      'Found expired pending rate cards to auto-reject',
    );

    let rejectedCount = 0;
    let failedCount = 0;

    for (const rateCard of expiredRateCards) {
      const ctx = {
        rateCardId: rateCard.id,
        rateCardName: rateCard.rate_card_name,
        effectiveTo: rateCard.effective_to,
        vendorName: rateCard.vendor_name,
      };

      try {
        // Update the rate card status to rejected
        const { error: updateError } = await adminClient
          .from('rate_cards')
          .update({
            approval_status: 'rejected',
            rejection_reason: AUTO_REJECT_REASON,
            rejected_at: new Date().toISOString(),
            is_active: false,
          })
          .eq('id', rateCard.id);

        if (updateError) {
          logger.error({ ...ctx, error: updateError }, 'Failed to auto-reject rate card');
          failedCount++;
          continue;
        }

        // Also reject any pending approval records for this rate card. Once the database trigger
        // rate_card_close_round exists (migration 20261127130000) the trigger has already marked them
        // expired in the update above, so this matches no row and the history says expired. It is kept
        // as a belt for the window in which the app is deployed before that migration: then no trigger
        // exists and this update is what closes the approvals (as rejected).
        const { error: approvalError } = await adminClient
          .from('rate_card_approvals')
          .update({
            approval_status: 'rejected',
            comments: AUTO_REJECT_REASON,
            approved_at: new Date().toISOString(),
          })
          .eq('rate_card_id', rateCard.id)
          .eq('approval_status', 'pending');

        if (approvalError) {
          logger.warn(
            { ...ctx, error: approvalError },
            'Failed to update approval records (rate card already rejected)',
          );
        }

        logger.info(ctx, 'Auto-rejected expired rate card');
        rejectedCount++;
      } catch (error) {
        logger.error({ ...ctx, error }, 'Error processing rate card auto-rejection');
        failedCount++;
      }
    }

    const duration = Date.now() - startTime;

    logger.info(
      { rejected: rejectedCount, failed: failedCount, duration },
      'Auto-reject expired rate cards cron job completed',
    );

    return NextResponse.json({
      success: true,
      total: expiredRateCards.length,
      rejected: rejectedCount,
      failed: failedCount,
      duration,
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error({ error, duration }, 'Auto-reject expired rate cards cron job failed');

    return NextResponse.json(
      {
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error',
        duration,
      },
      { status: 500 },
    );
  }
}
