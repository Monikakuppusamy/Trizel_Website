import 'server-only';

import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Check if an account has access to features based on subscription status
 * Redirects to billing page if access is restricted
 */
export async function checkAccountSubscriptionAccess(
  accountId: string,
  accountSlug: string,
  accountType: 'shipper' | 'lsp' | null
) {
  // Only check for shipper and LSP accounts
  if (!accountType || (accountType !== 'shipper' && accountType !== 'lsp')) {
    return;
  }

  const client = getSupabaseServerClient();
  
  const { data: subscriptionStatus } = await client
    .rpc('check_subscription_access', { 
      target_account_id: accountId 
    })
    .single();

  // If they don't have access, redirect to billing page
  if (!subscriptionStatus?.has_access) {
    const message = subscriptionStatus?.message || 'You need an active subscription to access this feature';
    const status = subscriptionStatus?.subscription_status || 'none';
    
    redirect(`/home/${accountSlug}/billing?restricted=true&status=${status}&message=${encodeURIComponent(message)}`);
  }
}