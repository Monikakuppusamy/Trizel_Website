import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface SubscriptionGuardProps {
  accountId: string;
  accountSlug: string;
  accountType: 'shipper' | 'lsp' | null;
  children: React.ReactNode;
}

export async function SubscriptionGuard({
  accountId,
  accountSlug,
  accountType,
  children,
}: SubscriptionGuardProps) {
  // Only check for shipper and LSP accounts
  if (!accountType || (accountType !== 'shipper' && accountType !== 'lsp')) {
    return <>{children}</>;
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

  return <>{children}</>;
}