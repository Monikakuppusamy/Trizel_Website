import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface RouteParams {
  params: Promise<{
    accountId: string;
    alertId: string;
  }>;
}

export const DELETE = enhanceRouteHandler(
  async ({ request, user }: any) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const alertId = pathParts[pathParts.length - 1]!;
    const accountId = pathParts[pathParts.length - 2]!;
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

    const { error } = await client
      .from('usage_alerts')
      .delete()
      .eq('id', alertId)
      .eq('account_id', accountId);

    if (error) {
      console.error('Failed to delete alert:', error);
      return NextResponse.json(
        { error: 'Failed to delete alert' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  },
  {
    auth: true,
  }
);