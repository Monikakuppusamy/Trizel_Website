import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

import { fetchAllRows } from '~/lib/server/fetch-all-rows';

type UsageRow = { id: string; input_tokens: number | null; output_tokens: number | null; total_tokens: number | null };

/** TRZ-359 · the most usage rows one period total reads; past it the response says `truncated: true`. */
const TOKEN_TOTALS_MAX_ROWS = 500_000;

const TokenUsageQuerySchema = z.object({
  timeRange: z.enum(['24h', 'week', 'month']).optional().default('month'),
});

/**
 * GET /api/token-usage/[accountId]
 * Get current period token usage with comparison to previous period
 */
export const GET = enhanceRouteHandler(
  async function ({ request, user, params }) {
    const client = getSupabaseServerClient();
    const accountId = params.accountId;

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      );
    }

    // Check authorization: user must have access to account OR be super admin
    const isAdmin = await isSuperAdmin(client);
    
    if (!isAdmin) {
      // Check if user has access to this account
      const { data: hasAccess } = await client
        .from('accounts_memberships')
        .select('account_id')
        .eq('account_id', accountId)
        .eq('user_id', user!.id)
        .single();

      const { data: isOwner } = await client
        .from('accounts')
        .select('id')
        .eq('id', accountId)
        .eq('primary_owner_user_id', user!.id)
        .single();

      if (!hasAccess && !isOwner) {
        return NextResponse.json(
          { error: 'Unauthorized' },
          { status: 403 }
        );
      }
    }

    // Parse query parameters
    const url = new URL(request.url);
    const timeRange = url.searchParams.get('timeRange') || 'month';
    
    // Validate timeRange
    const validatedParams = TokenUsageQuerySchema.parse({ timeRange });

    // Calculate date ranges
    const now = new Date();
    let periodStart: Date;
    const periodEnd: Date = new Date(now);
    let previousPeriodStart: Date;
    let previousPeriodEnd: Date;

    switch (validatedParams.timeRange) {
      case '24h':
        periodStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        previousPeriodStart = new Date(periodStart.getTime() - 24 * 60 * 60 * 1000);
        previousPeriodEnd = periodStart;
        break;
      case 'week':
        periodStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        previousPeriodStart = new Date(periodStart.getTime() - 7 * 24 * 60 * 60 * 1000);
        previousPeriodEnd = periodStart;
        break;
      case 'month':
      default: {
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        previousPeriodStart = lastMonth;
        previousPeriodEnd = new Date(now.getFullYear(), now.getMonth(), 0);
        break;
      }
    }

    // TRZ-359: the totals are summed over EVERY usage row of the period, read a page at a time by fetchAllRows. One
    // select stopped at PostgREST's 1,000-row cap, so an account with more AI calls than that saw a total that was
    // too low, and a percentage change computed from two wrong totals.
    const readPeriod = (from: Date, to: Date) =>
      fetchAllRows<UsageRow>(
        () =>
          client
            .from('ai_token_usage')
            .select('id, input_tokens, output_tokens, total_tokens')
            .eq('account_id', accountId)
            .gte('processing_timestamp', from.toISOString())
            .lte('processing_timestamp', to.toISOString()),
        { label: 'token-usage-totals', maxRows: TOKEN_TOTALS_MAX_ROWS },
      );

    // Get current period usage
    let currentUsage: UsageRow[];
    let truncated = false;
    try {
      const read = await readPeriod(periodStart, periodEnd);
      currentUsage = read.rows;
      truncated = read.truncated;
    } catch (currentError) {
      console.error('Error fetching current token usage:', currentError);
      return NextResponse.json(
        { error: 'Failed to fetch token usage' },
        { status: 500 }
      );
    }

    // Get previous period usage for comparison
    let previousUsage: UsageRow[] | null = null;
    try {
      const read = await readPeriod(previousPeriodStart, previousPeriodEnd);
      previousUsage = read.rows;
      truncated ||= read.truncated;
    } catch (previousError) {
      console.error('Error fetching previous token usage:', previousError);
      // Continue without comparison if previous period fails
    }

    // Aggregate current period
    const current = {
      inputTokens: currentUsage.reduce((sum, r) => sum + (r.input_tokens || 0), 0) || 0,
      outputTokens: currentUsage.reduce((sum, r) => sum + (r.output_tokens || 0), 0) || 0,
      totalTokens: currentUsage.reduce((sum, r) => sum + (r.total_tokens || 0), 0) || 0,
    };

    // Aggregate previous period
    const previous = {
      inputTokens: previousUsage?.reduce((sum, r) => sum + (r.input_tokens || 0), 0) || 0,
      outputTokens: previousUsage?.reduce((sum, r) => sum + (r.output_tokens || 0), 0) || 0,
      totalTokens: previousUsage?.reduce((sum, r) => sum + (r.total_tokens || 0), 0) || 0,
    };

    // Calculate percentage change
    const calculateChange = (current: number, previous: number) => {
      if (previous === 0) return current > 0 ? 100 : 0;
      return ((current - previous) / previous) * 100;
    };

    return NextResponse.json({
      current: {
        ...current,
        period: {
          start: periodStart.toISOString(),
          end: periodEnd.toISOString(),
        },
      },
      previous: {
        ...previous,
        period: {
          start: previousPeriodStart.toISOString(),
          end: previousPeriodEnd.toISOString(),
        },
      },
      change: {
        inputTokens: calculateChange(current.inputTokens, previous.inputTokens),
        outputTokens: calculateChange(current.outputTokens, previous.outputTokens),
        totalTokens: calculateChange(current.totalTokens, previous.totalTokens),
      },
      breakdown: {
        input: current.inputTokens,
        output: current.outputTokens,
      },
      // TRZ-359: true when a period had more usage rows than one request reads; the totals are then lower bounds.
      truncated,
    });
  },
  {
    auth: true,
  },
);

