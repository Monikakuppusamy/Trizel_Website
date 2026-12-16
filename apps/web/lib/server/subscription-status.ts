import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { redirect } from 'next/navigation';

export type SubscriptionStatus = 
  | 'active'
  | 'trialing'
  | 'pending_activation'
  | 'pending_approval'
  | 'rejected'
  | 'cancelled'
  | 'none';

export interface AccountSubscriptionStatus {
  status: SubscriptionStatus;
  canAccessFeatures: boolean;
  message?: string;
}

/**
 * Check the subscription status for an account
 * This checks both active subscriptions and pending requests
 */
export async function getAccountSubscriptionStatus(
  accountId: string
): Promise<AccountSubscriptionStatus> {
  const client = getSupabaseServerClient();
  
  // First check for active subscriptions
  // Use maybeSingle() instead of single() to handle multiple subscriptions gracefully
  const { data: subscription } = await client
    .from('subscriptions')
    .select('status, active')
    .eq('account_id', accountId)
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (subscription?.active) {
    return {
      status: subscription.status as SubscriptionStatus,
      canAccessFeatures: true
    };
  }

  // Check for pending subscription requests
  const { data: request } = await client
    .from('subscription_requests')
    .select('status, activated_at')
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (request) {
    // If the request is activated, the subscription should be active
    if (request.status === 'activated' && request.activated_at) {
      return {
        status: 'active',
        canAccessFeatures: true
      };
    }

    if (request.status === 'approved' && !request.activated_at) {
      return {
        status: 'pending_activation',
        canAccessFeatures: false,
        message: 'Your subscription is approved but pending activation. Please complete payment to access all features.'
      };
    }

    if (request.status === 'pending') {
      return {
        status: 'pending_approval',
        canAccessFeatures: false,
        message: 'Your subscription request is pending admin approval.'
      };
    }

    if (request.status === 'rejected') {
      return {
        status: 'rejected',
        canAccessFeatures: false,
        message: 'Your subscription request was rejected. Please contact support.'
      };
    }
  }

  return {
    status: 'none',
    canAccessFeatures: false,
    message: 'No active subscription. Please subscribe to access all features.'
  };
}

/**
 * Require active subscription for a page/feature
 * Redirects to billing page if subscription is not active
 */
export async function requireActiveSubscription(
  accountId: string,
  accountSlug: string
): Promise<void> {
  const status = await getAccountSubscriptionStatus(accountId);
  
  if (!status.canAccessFeatures) {
    redirect(`/home/${accountSlug}/billing?status=${status.status}&message=${encodeURIComponent(status.message || '')}`);
  }
}

/**
 * Check if a feature should be disabled based on subscription status
 */
export async function isFeatureRestricted(
  accountId: string
): Promise<boolean> {
  const status = await getAccountSubscriptionStatus(accountId);
  return !status.canAccessFeatures;
}