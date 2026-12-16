import { NextResponse } from 'next/server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

// This should be called by a cron job
export async function GET(request: Request) {
  const logger = await getLogger();
  // TRZ-314: fails closed. The old check compared the header with the secret interpolated into a string, which without it accepted
  // the literal `Bearer undefined` (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    logger.warn('Unauthorized cron request');
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const client = getSupabaseServerAdminClient();

  try {
    // Process pending usage events
    logger.info('Processing usage events batch');
    await client.rpc('schedule_process_usage_events');

    // Check if we need to finalize monthly billing cycles
    const today = new Date();
    const isFirstDayOfMonth = today.getDate() === 1;

    if (isFirstDayOfMonth) {
      logger.info('Finalizing monthly billing cycles');
      await client.rpc('finalize_monthly_billing_cycles');
    }

    return NextResponse.json({ 
      success: true,
      processed: true,
      finalized: isFirstDayOfMonth 
    });
  } catch (error) {
    logger.error({ error }, 'Error in billing cron job');
    return NextResponse.json(
      { error: 'Failed to process billing' },
      { status: 500 }
    );
  }
}