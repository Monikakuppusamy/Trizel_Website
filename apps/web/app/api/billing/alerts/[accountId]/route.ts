import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

interface RouteParams {
  params: Promise<{
    accountId: string;
  }>;
}

const CreateAlertSchema = z.object({
  metric_type: z.enum([
    'invoices_processed',
    'storage_gb',
    'users_active',
    'rate_cards_active',
  ]),
  threshold_percentage: z.number().min(1).max(100),
});

export const GET = enhanceRouteHandler(
  async ({ request, user }: any) => {
    const url = new URL(request.url);
    const accountId = url.pathname.split('/').at(-1)!;
    const client = getSupabaseServerClient();

    // Check if user has permission to manage billing
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'billing.manage',
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }

    const { data: alerts, error } = await client
      .from('usage_alerts')
      .select('*')
      .eq('account_id', accountId)
      .order('metric_type');

    if (error) {
      console.error('Failed to fetch alerts:', error);
      return NextResponse.json(
        { error: 'Failed to fetch alerts' },
        { status: 500 }
      );
    }

    return NextResponse.json(alerts || []);
  },
  {
    auth: true,
  }
);

export const POST = enhanceRouteHandler(
  async ({ body, user, request }: any) => {
    const url = new URL(request.url);
    const accountId = url.pathname.split('/').at(-1)!;
    const client = getSupabaseServerClient();

    // Check if user has permission to manage billing
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'billing.manage',
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 403 }
      );
    }

    const { data: alert, error } = await client
      .from('usage_alerts')
      .insert({
        account_id: accountId,
        metric_type: body.metric_type,
        threshold_percentage: body.threshold_percentage,
      })
      .select()
      .single();

    if (error) {
      console.error('Failed to create alert:', error);
      return NextResponse.json(
        { error: 'Failed to create alert' },
        { status: 500 }
      );
    }

    return NextResponse.json(alert);
  },
  {
    auth: true,
    schema: CreateAlertSchema,
  }
);