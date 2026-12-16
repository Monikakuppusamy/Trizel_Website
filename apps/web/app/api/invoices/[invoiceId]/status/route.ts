
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

const UpdateInvoiceStatusBodySchema = z.object({
  status: z.enum(['pending', 'rejected', 'validated']),
});

export const PUT = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    const { pathname } = request.nextUrl;
    const invoiceId = pathname.split('/').pop(); // Extract invoiceId from URL

    if (!invoiceId) {
      return NextResponse.json({ error: 'Invoice ID is required' }, { status: 400 });
    }

    const body = await request.json();
    const validation = UpdateInvoiceStatusBodySchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid status provided' }, { status: 400 });
    }

    const { status } = validation.data;

    const { error } = await client
      .from('invoices')
      .update({ status } as any)
      .eq('id', invoiceId);

    if (error) {
      console.error('Error updating invoice status:', error);
      return NextResponse.json({ error: 'Failed to update invoice status' }, { status: 500 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
  {
    auth: true,
  }
);
