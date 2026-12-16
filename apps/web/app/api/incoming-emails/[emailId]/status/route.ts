
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

import { statusUpdateErrorResponse } from './status-error';

const UpdateIncomingEmailStatusBodySchema = z.object({
  status: z.enum(['pending', 'processing', 'processed', 'failed', 'ignored']),
});

export const PUT = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    const { pathname } = request.nextUrl;
    const emailId = pathname.split('/').slice(-2, -1)[0]; // Extract emailId from URL

    if (!emailId) {
      return NextResponse.json({ error: 'Email ID is required' }, { status: 400 });
    }

    const body = await request.json();
    const validation = UpdateIncomingEmailStatusBodySchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ error: 'Invalid status provided' }, { status: 400 });
    }

    const { status } = validation.data;

    const { data, error } = await client
      .from('incoming_emails')
      .update({ status } as any)
      .eq('id', emailId)
      .select('id');

    if (error) {
      console.error('Error updating incoming email status:', error);
      const refusal = statusUpdateErrorResponse(error.code);
      return NextResponse.json({ error: refusal.message }, { status: refusal.status });
    }

    // Row level security hides mail the caller may not handle, so an update that
    // matches nothing is a 404, not a success.
    if (!data || data.length === 0) {
      return NextResponse.json({ error: 'Email not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true }, { status: 200 });
  },
  {
    auth: true,
  }
);
