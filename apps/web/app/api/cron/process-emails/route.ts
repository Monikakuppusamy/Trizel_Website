import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

/**
 * Cron job to process incoming emails and extract invoice data
 * This invokes the Supabase Edge Function 'process-incoming-emails'
 */
export async function GET(request: Request) {
  const logger = await getLogger();

  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();

  try {
    logger.info('Starting email processing cron job...');

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase configuration');
    }

    // Invoke the Edge Function
    const functionUrl = `${supabaseUrl}/functions/v1/process-incoming-emails`;

    logger.info({ functionUrl }, 'Invoking Edge Function...');

    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supabaseServiceKey}`,
      },
      body: JSON.stringify({}),
    });

    const result = await response.json();

    const duration = Date.now() - startTime;

    if (!response.ok) {
      logger.error(
        { status: response.status, result, duration },
        'Edge Function returned error',
      );
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Edge Function failed',
          duration,
        },
        { status: response.status },
      );
    }

    logger.info({ result, duration }, 'Email processing cron job completed');

    return NextResponse.json({
      success: true,
      ...result,
      duration,
    });
  } catch (error) {
    const duration = Date.now() - startTime;
    logger.error({ error, duration }, 'Email processing cron job failed');

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        duration,
      },
      { status: 500 },
    );
  }
}

// Also support POST for flexibility
export async function POST(request: Request) {
  return GET(request);
}
