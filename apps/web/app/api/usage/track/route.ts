import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

// Schema for tracking usage events
const TrackUsageSchema = z.object({
  accountId: z.string().uuid(),
  metricType: z.enum([
    'invoices_processed',
    'rate_cards_active', 
    'users_active',
    'api_calls',
    'storage_gb',
    'email_notifications'
  ]),
  quantity: z.number().int().positive().default(1),
  metadata: z.record(z.any()).optional()
});

export const POST = enhanceRouteHandler(
  async function ({ body }) {
    const client = getSupabaseServerClient();
    
    // Track the usage event
    const { data, error } = await client.rpc('track_usage_event', {
      p_account_id: body.accountId,
      p_metric_type: body.metricType,
      p_quantity: body.quantity,
      p_metadata: body.metadata || {}
    });

    if (error) {
      console.error('Error tracking usage:', error);
      return NextResponse.json(
        { error: 'Failed to track usage' },
        { status: 500 }
      );
    }

    return NextResponse.json({ 
      success: true, 
      eventId: data 
    });
  },
  {
    auth: true,
    schema: TrackUsageSchema,
  },
);