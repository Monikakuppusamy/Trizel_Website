import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

import { type KeysetQuery, compareNullable, fetchAllRows } from '~/lib/server/fetch-all-rows';

/** TRZ-359 · the most rows one token-usage export writes; past it the response carries X-Export-Truncated. */
const EXPORT_MAX_ROWS = 100_000;

const ExportQuerySchema = z.object({
  format: z.enum(['csv', 'excel', 'json']).optional().default('csv'),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  invoiceId: z.string().uuid().optional(),
  provider: z.enum(['gemini', 'claude', 'openai']).optional(),
});

/**
 * GET /api/token-usage/[accountId]/export
 * Export token usage data in various formats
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
      format: url.searchParams.get('format') || 'csv',
      dateFrom: url.searchParams.get('dateFrom') || undefined,
      dateTo: url.searchParams.get('dateTo') || undefined,
      invoiceId: url.searchParams.get('invoiceId') || undefined,
      provider: url.searchParams.get('provider') || undefined,
    };

    const validated = ExportQuerySchema.parse(queryParams);

    // Build query. TRZ-359: a function, read a page at a time by fetchAllRows up to EXPORT_MAX_ROWS, then newest
    // first; one select stopped at PostgREST's 1,000-row cap and the export was silently short.
    const buildQuery = () => {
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
        `)
        .eq('account_id', accountId);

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

      return query;
    };

    type ExportRow = { id: string; processing_timestamp: string | null } & Record<string, unknown>;
    let data: ExportRow[];
    let truncated: boolean;
    try {
      const read = await fetchAllRows(
        // The embedded select's inferred row type is not { id: string }; `*` includes `id` (the cursor).
        buildQuery as unknown as () => KeysetQuery<ExportRow>,
        { label: 'token-usage-export', maxRows: EXPORT_MAX_ROWS },
      );
      data = read.rows.sort((a, b) => compareNullable(a.processing_timestamp, b.processing_timestamp, false));
      truncated = read.truncated;
    } catch (error) {
      console.error('Error fetching token usage for export:', error);
      return NextResponse.json(
        { error: 'Failed to fetch token usage data' },
        { status: 500 }
      );
    }
    // Says when the file stopped at EXPORT_MAX_ROWS with more rows matching (TRZ-359).
    const cutHeaders: Record<string, string> = truncated ? { 'X-Export-Truncated': String(data.length) } : {};

    // Format data based on export format
    if (validated.format === 'json') {
      return NextResponse.json(data || [], {
        headers: {
          ...cutHeaders,
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="token-usage-${accountId}-${new Date().toISOString()}.json"`,
        },
      });
    }

    if (validated.format === 'csv') {
      // Convert to CSV
      const headers = [
        'Date',
        'Invoice Number',
        'Provider',
        'Model',
        'Input Tokens',
        'Output Tokens',
        'Total Tokens',
        'Source',
        'Uses Custom API Key',
      ];

      const rows = (data || []).map((record: any) => [
        new Date(record.processing_timestamp).toISOString(),
        record.invoices?.invoice_number || '',
        record.provider || '',
        record.model_name || '',
        record.input_tokens || 0,
        record.output_tokens || 0,
        record.total_tokens || 0,
        record.source || '',
        record.uses_custom_api_key ? 'Yes' : 'No',
      ]);

      const csvContent = [
        headers.join(','),
        ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
      ].join('\n');

      return new NextResponse(csvContent, {
        headers: {
          ...cutHeaders,
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="token-usage-${accountId}-${new Date().toISOString()}.csv"`,
        },
      });
    }

    // Excel format (simplified - could use a library like exceljs for better formatting)
    // For now, return CSV with .xlsx extension
    const headers = [
      'Date',
      'Invoice Number',
      'Provider',
      'Model',
      'Input Tokens',
      'Output Tokens',
      'Total Tokens',
      'Source',
      'Uses Custom API Key',
    ];

    const rows = (data || []).map((record: any) => [
      new Date(record.processing_timestamp).toISOString(),
      record.invoices?.invoice_number || '',
      record.provider || '',
      record.model_name || '',
      record.input_tokens || 0,
      record.output_tokens || 0,
      record.total_tokens || 0,
      record.source || '',
      record.uses_custom_api_key ? 'Yes' : 'No',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    return new NextResponse(csvContent, {
      headers: {
        ...cutHeaders,
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="token-usage-${accountId}-${new Date().toISOString()}.xlsx"`,
      },
    });
  },
  {
    auth: true,
  },
);

