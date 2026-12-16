
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

const GetIncomingEmailsQuerySchema = z.object({
  account_id: z.string().uuid(),
  status: z.enum(['pending', 'processing', 'processed', 'failed', 'ignored']).optional(),
});

export const GET = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    const searchParams = request.nextUrl.searchParams;

    const params = {
      account_id: searchParams.get('account_id'),
      status: searchParams.get('status'),
    };

    const validation = GetIncomingEmailsQuerySchema.safeParse(params);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
    }

    let query = client
      .from('incoming_emails')
      .select('id, sender, recipient, subject, received_at, status, error_message')
      .eq('account_id', validation.data.account_id)
      // This list feeds the Failed Invoices tab, whose Retry is only allowed on invoice mail.
      // Shipment mail is read under a different permission and must not appear here.
      .eq('entity_type', 'invoice');

    if (validation.data.status) {
      query = query.eq('status', validation.data.status as any);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching incoming emails:', error);
      return NextResponse.json({ error: 'Failed to fetch incoming emails' }, { status: 500 });
    }

    return NextResponse.json(data);
  },
  {
    auth: true,
  }
);
