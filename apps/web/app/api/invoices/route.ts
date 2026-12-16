
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

const GetInvoicesQuerySchema = z.object({
  account_id: z.string().uuid(),
  status: z.string().optional(),
});

export const GET = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    const searchParams = request.nextUrl.searchParams;

    const params = {
      account_id: searchParams.get('account_id'),
      status: searchParams.get('status'),
    };

    const validation = GetInvoicesQuerySchema.safeParse(params);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
    }

    let query = client
      .from('invoices')
      .select(`
        id,
        invoice_number,
        invoice_date,
        due_date,
        total_amount,
        currency_id,
        status,
        vendor_name:accounts!vendor_account_id(name)
      `)
      .eq('account_id', validation.data.account_id);

    if (validation.data.status) {
      query = query.eq('status', validation.data.status as any);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching invoices:', error);
      return NextResponse.json({ error: 'Failed to fetch invoices' }, { status: 500 });
    }

    // Flatten the vendor_name from the nested object
    const invoices = data?.map(invoice => ({
      ...invoice,
      vendor_name: invoice.vendor_name?.name || 'N/A',
    }));

    return NextResponse.json(invoices);
  },
  {
    auth: true,
  }
);
