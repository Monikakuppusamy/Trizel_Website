import { NextRequest, NextResponse } from 'next/server';

import { z } from 'zod';

import { getLogger } from '@kit/shared/logger';
import { requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { ExchangeRateService } from '~/home/[account]/rate-cards/_lib/server/exchange-rate-service';

const NAMESPACE = 'api.exchange-rates';

const QueryParamsSchema = z.object({
  base: z
    .string()
    .length(3, 'base must be a 3-letter currency code')
    .toUpperCase(),
  currencies: z
    .string()
    .min(3, 'currencies must contain at least one 3-letter code')
    .transform((val) => val.split(',').map((c) => c.trim().toUpperCase()))
    .pipe(
      z
        .array(z.string().length(3, 'Each currency code must be 3 letters'))
        .min(1, 'At least one target currency is required'),
    ),
  // Optional account scope so the service applies Tier 1 (account custom
  // rates) before OXR. RLS on account_exchange_rates ensures a caller can only
  // ever read their own account's custom rates, so passing a foreign id simply
  // falls through to OXR rather than leaking data.
  accountId: z.string().uuid().optional(),
});

/**
 * Client-facing endpoint for exchange rate lookup.
 * Returns cached rates for requested currency pairs.
 * If no rates are cached for today, triggers a fetch-and-cache first.
 *
 * Query params:
 *   - base: 3-letter base currency code (required)
 *   - currencies: comma-separated 3-letter target currency codes (required)
 *
 * Returns: { base, rate_date, rates: { [currency]: number } }
 */
export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const ctx = { name: NAMESPACE };

  try {
    // Authenticate via session
    const client = getSupabaseServerClient();
    const userResult = await requireUser(client, { verifyMfa: false });

    if (userResult.error) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 },
      );
    }

    // Parse and validate query params
    const searchParams = request.nextUrl.searchParams;
    const rawParams = {
      base: searchParams.get('base') ?? '',
      currencies: searchParams.get('currencies') ?? '',
      accountId: searchParams.get('accountId') || undefined,
    };

    const parseResult = QueryParamsSchema.safeParse(rawParams);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid query parameters',
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const { base, currencies, accountId } = parseResult.data;

    logger.info(
      { ...ctx, base, currencies, accountId },
      'Exchange rate lookup requested',
    );

    const service = new ExchangeRateService();
    const rateDate = new Date().toISOString().split('T')[0]!;
    const rateMap = await service.getRates(base, currencies, undefined, accountId);

    // Include the base currency itself with rate 1.0
    const rates: Record<string, number> = {};

    for (const currency of currencies) {
      if (currency === base) {
        rates[currency] = 1.0;
      } else {
        rates[currency] = rateMap[currency] ?? 1.0;
      }
    }

    return NextResponse.json({
      base,
      rate_date: rateDate,
      rates,
    });
  } catch (error) {
    logger.error({ ...ctx, error }, 'Exchange rate lookup failed');

    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Internal server error',
      },
      { status: 500 },
    );
  }
}
