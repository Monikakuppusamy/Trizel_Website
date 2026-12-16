import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

const DetailsQuerySchema = z.object({
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  invoiceId: z.string().uuid().optional(),
  provider: z.enum(['gemini', 'claude', 'openai']).optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
});

/**
 * GET /api/token-usage/[accountId]/details
 * Get per-invoice token usage breakdown with filters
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
      dateFrom: url.searchParams.get('dateFrom') || undefined,
      dateTo: url.searchParams.get('dateTo') || undefined,
      invoiceId: url.searchParams.get('invoiceId') || undefined,
      provider: url.searchParams.get('provider') || undefined,
      page: url.searchParams.get('page') || '1',
      limit: url.searchParams.get('limit') || '50',
    };

    const validated = DetailsQuerySchema.parse(queryParams);

    // Build query with invoice metadata
    let query = client
      .from('ai_token_usage')
      .select(`
        *,
        invoices (
          id,
          invoice_number,
          invoice_date,
          total_amount,
          currency_id
        )
      `, { count: 'exact' })
      .eq('account_id', accountId)
      .order('processing_timestamp', { ascending: false });

    // Apply filters
    if (validated.dateFrom) {
      query = query.gte('processing_timestamp', validated.dateFrom);
    }

    if (validated.dateTo) {
      query = query.lte('processing_timestamp', validated.dateTo);
    }

    if (validated.invoiceId) {
      query = query.eq('invoice_id', validated.invoiceId);
    }

    if (validated.provider) {
      query = query.eq('provider', validated.provider);
    }

    // Apply pagination
    const offset = (validated.page - 1) * validated.limit;
    query = query.range(offset, offset + validated.limit - 1);

    const { data, error, count } = await query;

    if (error) {
      console.error('Error fetching token usage details:', error);
      return NextResponse.json(
        { error: 'Failed to fetch token usage details' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      data: data || [],
      pagination: {
        page: validated.page,
        limit: validated.limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / validated.limit),
      },
    });
  },
  {
    auth: true,
  },
);

