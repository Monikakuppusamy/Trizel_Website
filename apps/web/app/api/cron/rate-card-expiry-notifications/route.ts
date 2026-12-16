import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import featureFlags from '~/config/feature-flags.config';
import { createRateCardNotificationService } from '~/home/[account]/rate-cards/_lib/server/notification-service';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const WARNING_DAYS_BEFORE_EXPIRY = 2;

function toDateOnly(date: Date): string {
  return date.toISOString().split('T')[0]!;
}

/**
 * Cron job: emails rate_cards.manage-permission account members once when
 * an approved, active rate card is 2 days from expiring, and once again
 * when it has expired. Idempotency is tracked via
 * rate_cards.expiry_warning_sent_at / expired_notified_at.
 */
export async function GET(request: Request) {
  const logger = await getLogger();

  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!featureFlags.enableRateCardExpiryEmails) {
    return NextResponse.json({ success: true, skipped: 'feature_disabled' });
  }

  const startTime = Date.now();
  const adminClient = getSupabaseServerAdminClient();
  const notificationService = createRateCardNotificationService(adminClient);

  const today = toDateOnly(new Date());
  const in2Days = toDateOnly(new Date(Date.now() + WARNING_DAYS_BEFORE_EXPIRY * MS_PER_DAY));

  try {
    logger.info('Starting rate card expiry notifications cron job...');

    const [{ data: expiringSoon, error: expiringSoonError }, { data: expired, error: expiredError }] =
      await Promise.all([
        adminClient
          .from('rate_cards')
          .select('id, rate_card_name, vendor_name, account_id, effective_to')
          .eq('approval_status', 'approved')
          .eq('is_active', true)
          .eq('effective_to', in2Days)
          .is('expiry_warning_sent_at', null),
        adminClient
          .from('rate_cards')
          .select('id, rate_card_name, vendor_name, account_id, effective_to')
          .eq('approval_status', 'approved')
          .eq('is_active', true)
          .lt('effective_to', today)
          .is('expired_notified_at', null),
      ]);

    if (expiringSoonError) {
      logger.error({ error: expiringSoonError }, 'Failed to fetch rate cards expiring soon');
      throw expiringSoonError;
    }

    if (expiredError) {
      logger.error({ error: expiredError }, 'Failed to fetch expired rate cards');
      throw expiredError;
    }

    let expiringSoonSent = 0;
    let expiringSoonFailed = 0;

    for (const rateCard of expiringSoon ?? []) {
      const ctx = { rateCardId: rateCard.id, rateCardName: rateCard.rate_card_name };

      try {
        const result = await notificationService.notifyRateCardExpiringSoon({
          rateCardId: rateCard.id,
          rateCardName: rateCard.rate_card_name ?? 'Untitled Rate Card',
          vendorName: rateCard.vendor_name ?? 'Unknown Vendor',
          accountId: rateCard.account_id,
          effectiveTo: rateCard.effective_to ?? in2Days,
          daysRemaining: WARNING_DAYS_BEFORE_EXPIRY,
        });

        if (!result.success) {
          expiringSoonFailed++;
          continue;
        }

        const { error: updateError } = await adminClient
          .from('rate_cards')
          .update({ expiry_warning_sent_at: new Date().toISOString() })
          .eq('id', rateCard.id);

        if (updateError) {
          logger.error({ ...ctx, error: updateError }, 'Failed to flag expiry_warning_sent_at');
          expiringSoonFailed++;
          continue;
        }

        expiringSoonSent++;
      } catch (error) {
        logger.error({ ...ctx, error }, 'Error processing expiring-soon rate card notification');
        expiringSoonFailed++;
      }
    }

    let expiredSent = 0;
    let expiredFailed = 0;

    for (const rateCard of expired ?? []) {
      const ctx = { rateCardId: rateCard.id, rateCardName: rateCard.rate_card_name };

      try {
        const result = await notificationService.notifyRateCardExpired({
          rateCardId: rateCard.id,
          rateCardName: rateCard.rate_card_name ?? 'Untitled Rate Card',
          vendorName: rateCard.vendor_name ?? 'Unknown Vendor',
          accountId: rateCard.account_id,
          effectiveTo: rateCard.effective_to ?? today,
        });

        if (!result.success) {
          expiredFailed++;
          continue;
        }

        const { error: updateError } = await adminClient
          .from('rate_cards')
          .update({ expired_notified_at: new Date().toISOString() })
          .eq('id', rateCard.id);

        if (updateError) {
          logger.error({ ...ctx, error: updateError }, 'Failed to flag expired_notified_at');
          expiredFailed++;
          continue;
        }

        expiredSent++;
      } catch (error) {
        logger.error({ ...ctx, error }, 'Error processing expired rate card notification');
        expiredFailed++;
      }
    }

    const duration = Date.now() - startTime;

    logger.info(
      { expiringSoonSent, expiringSoonFailed, expiredSent, expiredFailed, duration },
      'Rate card expiry notifications cron job completed',
    );

    return NextResponse.json({
      success: true,
      expiringSoon: {
        total: expiringSoon?.length ?? 0,
        sent: expiringSoonSent,
        failed: expiringSoonFailed,
      },
      expired: {
        total: expired?.length ?? 0,
        sent: expiredSent,
        failed: expiredFailed,
      },
      duration,
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error({ error, duration }, 'Rate card expiry notifications cron job failed');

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
