import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';

import {
  ExchangeRateService,
  FREIGHT_CURRENCIES,
} from '~/home/[account]/rate-cards/_lib/server/exchange-rate-service';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

const NAMESPACE = 'cron.refresh-exchange-rates';

/**
 * Cron job to refresh exchange rates from Open Exchange Rates API.
 * Fetches latest USD-based rates and upserts them for all freight currencies.
 * Designed to run daily; consumes ~30 of the 1,000 free-tier API calls/month.
 */
export async function GET(request: Request) {
  const logger = await getLogger();

  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();
  const ctx = { name: NAMESPACE };

  try {
    logger.info(ctx, 'Starting exchange rate refresh cron job');

    const service = new ExchangeRateService();
    const result = await service.fetchAndCacheRates();

    const duration = Date.now() - startTime;

    if (!result) {
      logger.error(
        { ...ctx, duration },
        'Exchange rate refresh failed: no rates returned from API',
      );

      return NextResponse.json(
        {
          success: false,
          error: 'Failed to fetch exchange rates from API',
          duration,
        },
        { status: 500 },
      );
    }

    const ratesUpdated = FREIGHT_CURRENCIES.filter(
      (c) => c !== 'USD' && result.rates[c] !== undefined,
    ).length;

    logger.info(
      { ...ctx, duration, ratesUpdated, rateDate: result.rateDate },
      'Exchange rate refresh cron job completed',
    );

    return NextResponse.json({
      success: true,
      duration,
      ratesUpdated,
      rateDate: result.rateDate,
    });
  } catch (error) {
    const duration = Date.now() - startTime;

    logger.error(
      { ...ctx, error, duration },
      'Exchange rate refresh cron job failed',
    );

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Internal server error',
        duration,
      },
      { status: 500 },
    );
  }
}
