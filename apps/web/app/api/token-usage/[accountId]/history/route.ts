import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

const HistoryQuerySchema = z.object({
  period: z.enum(['month', 'year', 'all']).optional().default('month'),
  provider: z.enum(['gemini', 'claude', 'openai']).optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
});

/**
 * GET /api/token-usage/[accountId]/history
 * Get historical token usage data with pagination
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
    const queryParams = {
      period: url.searchParams.get('period') || 'month',
      provider: url.searchParams.get('provider') || undefined,
      page: url.searchParams.get('page') || '1',
      limit: url.searchParams.get('limit') || '50',
    };

    const validated = HistoryQuerySchema.parse(queryParams);

    // Calculate date range based on period
    const now = new Date();
    let dateFrom: Date | null = null;

    if (validated.period === 'month') {
      dateFrom = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    } else if (validated.period === 'year') {
      dateFrom = new Date(now.getFullYear() - 1, 0, 1);
    }
    // 'all' means no date filter

    // Build query
    let query = client
      .from('ai_token_usage')
      .select('*', { count: 'exact' })
      .eq('account_id', accountId)
      .order('processing_timestamp', { ascending: false });

    // Apply filters
    if (dateFrom) {
      query = query.gte('processing_timestamp', dateFrom.toISOString());
    }

    if (validated.provider) {
      query = query.eq('provider', validated.provider);
    }

    // Apply pagination
    const offset = (validated.page - 1) * validated.limit;
    query = query.range(offset, offset + validated.limit - 1);

    const { data, error, count } = await query;

    if (error) {
      console.error('Error fetching token usage history:', error);
      return NextResponse.json(
        { error: 'Failed to fetch token usage history' },
        { status: 500 }
      );
    }

    // Group by month/year for breakdown
    const monthlyBreakdown: Record<string, {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      count: number;
    }> = {};

    data?.forEach((record) => {
      const date = new Date(record.processing_timestamp);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      
      if (!monthlyBreakdown[monthKey]) {
        monthlyBreakdown[monthKey] = {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          count: 0,
        };
      }

      monthlyBreakdown[monthKey].inputTokens += record.input_tokens || 0;
      monthlyBreakdown[monthKey].outputTokens += record.output_tokens || 0;
      monthlyBreakdown[monthKey].totalTokens += record.total_tokens || 0;
      monthlyBreakdown[monthKey].count += 1;
    });

    // Provider breakdown
    const providerBreakdown: Record<string, {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
      count: number;
    }> = {};

    data?.forEach((record) => {
      const provider = record.provider || 'unknown';
      if (!providerBreakdown[provider]) {
        providerBreakdown[provider] = {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          count: 0,
        };
      }

      providerBreakdown[provider].inputTokens += record.input_tokens || 0;
      providerBreakdown[provider].outputTokens += record.output_tokens || 0;
      providerBreakdown[provider].totalTokens += record.total_tokens || 0;
      providerBreakdown[provider].count += 1;
    });

    return NextResponse.json({
      data: data || [],
      pagination: {
        page: validated.page,
        limit: validated.limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / validated.limit),
      },
      breakdown: {
        monthly: monthlyBreakdown,
        byProvider: providerBreakdown,
      },
    });
  },
  {
    auth: true,
  },
);

