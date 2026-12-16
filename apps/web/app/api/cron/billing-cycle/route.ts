import { NextResponse } from 'next/server';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

// This cron job processes billing cycles that have ended
export async function GET(request: Request) {
  const logger = await getLogger();
  const ctx = { namespace: 'cron.billing-cycle' };

  try {
    // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
    if (cronRequestRefusal(request.headers.get('authorization'))) {
      logger.warn(ctx, 'Unauthorized cron request');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    logger.info(ctx, 'Processing ended billing cycles');

    const adminClient = getSupabaseServerAdminClient();
    const today = new Date();

    // Find billing cycles that ended yesterday
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const endDate = yesterday.toISOString().split('T')[0]!;

    // Get all billing cycles that ended
    const { data: endedCycles, error } = await adminClient
      .from('billing_cycles')
      .select('*')
      .eq('period_end', endDate)
      .eq('status', 'active');

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to fetch ended billing cycles');
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }

    if (!endedCycles || endedCycles.length === 0) {
      logger.info(ctx, 'No billing cycles ended yesterday');
      return NextResponse.json({ processed: 0 });
    }

    logger.info(ctx, `Found ${endedCycles.length} ended billing cycles`);

    // Process each ended billing cycle
    let processed = 0;
    let errors = 0;

    for (const cycle of endedCycles) {
      try {
        // Call the process_billing_cycle_end function
        const { error: processError } = await adminClient.rpc('process_billing_cycle_end', {
          p_billing_cycle_id: cycle.id,
        });

        if (processError) {
          logger.error(
            { ...ctx, cycleId: cycle.id, error: processError },
            'Failed to process billing cycle',
          );
          errors++;
          continue;
        }

        // Mark the cycle as completed
        const { error: updateError } = await adminClient
          .from('billing_cycles')
          .update({ status: 'completed' })
          .eq('id', cycle.id);

        if (updateError) {
          logger.error(
            { ...ctx, cycleId: cycle.id, error: updateError },
            'Failed to update billing cycle status',
          );
          errors++;
          continue;
        }

        processed++;
        logger.info({ ...ctx, cycleId: cycle.id }, 'Billing cycle processed successfully');
      } catch (error) {
        logger.error(
          { ...ctx, cycleId: cycle.id, error },
          'Unexpected error processing billing cycle',
        );
        errors++;
      }
    }

    logger.info(
      { ...ctx, processed, errors, total: endedCycles.length },
      'Billing cycle processing completed',
    );

    return NextResponse.json({
      processed,
      errors,
      total: endedCycles.length,
    });
  } catch (error) {
    logger.error({ ...ctx, error }, 'Cron job failed');
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}