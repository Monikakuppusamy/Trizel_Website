import { NextRequest, NextResponse } from 'next/server';
import { createMiddlewareClient } from '@kit/supabase/middleware-client';
// @ts-expect-error - Module may not be available in all environments
import { createRealTimeUsageService } from '@kit/usage-tracking/server';

/**
 * Middleware to track API usage for billing
 */
export async function trackApiUsage(
  request: NextRequest,
  response: NextResponse,
) {
  // Only track API routes
  if (!request.nextUrl.pathname.startsWith('/api/')) {
    return;
  }

  // Skip internal API routes
  const skipPaths = ['/api/db/webhook', '/api/auth/', '/api/healthcheck'];
  if (skipPaths.some(path => request.nextUrl.pathname.startsWith(path))) {
    return;
  }

  const supabase = createMiddlewareClient(request, response);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  // Get account ID from user
  const { data: account } = await supabase
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user.id)
    .single();

  if (!account) {
    // Try to get from membership
    const { data: membership } = await supabase
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', user.id)
      .limit(1)
      .single();

    if (!membership) {
      return;
    }

    const usageService = createRealTimeUsageService(supabase);
    await usageService.trackApiCall(
      membership.account_id,
      request.nextUrl.pathname,
      {
        method: request.method,
        user_id: user.id,
      },
    ).catch((error: unknown) => {
      console.error('Failed to track API usage:', error);
    });
  } else {
    const usageService = createRealTimeUsageService(supabase);
    await usageService.trackApiCall(
      account.id,
      request.nextUrl.pathname,
      {
        method: request.method,
        user_id: user.id,
      },
    ).catch((error: unknown) => {
      console.error('Failed to track API usage:', error);
    });
  }
}