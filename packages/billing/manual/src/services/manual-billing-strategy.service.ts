import { BillingStrategyProviderService } from '@kit/billing';
import { UpsertSubscriptionParams } from '@kit/billing/types';

/**
 * Manual Billing Strategy Service
 *
 * This service implements a manual billing strategy for systems that don't use
 * external payment providers like Stripe, Paddle, or Lemon Squeezy.
 *
 * All methods return mock/empty responses since actual billing is handled manually.
 */
export class ManualBillingStrategyService implements BillingStrategyProviderService {
  async createCheckoutSession(params: { accountId: string; plan: unknown; returnUrl: string }) {
    // For manual billing, we don't create actual checkout sessions
    // Return a mock token that indicates manual processing
    return {
      checkoutToken: `manual_${params.accountId}_${Date.now()}`,
    };
  }

  async retrieveCheckoutSession(params: { sessionId: string }) {
    // Return mock session data matching the expected interface
    return {
      checkoutToken: params.sessionId,
      status: 'complete' as const,
      isSessionOpen: false,
      customer: {
        email: null,
      },
    };
  }

  async createBillingPortalSession(params: { returnUrl: string; customerId: string }) {
    // For manual billing, redirect to the account's billing page
    // The returnUrl should already contain the correct path
    return {
      url: params.returnUrl || `/home/billing`,
    };
  }

  async cancelSubscription(params: { subscriptionId: string; invoiceNow?: boolean }) {
    // Manual cancellation is handled through the UI
    // Return success
    void params;
    return {
      success: true,
    };
  }

  async reportUsage(params: { id: string; eventName?: string; usage: { quantity: number; action?: 'increment' | 'set' } }) {
    // Usage is tracked in our database, no external reporting needed
    void params;
    return {
      success: true,
    };
  }

  async queryUsage(params: { id: string; customerId: string; filter: unknown }) {
    // Return empty usage for manual billing
    void params;
    return {
      value: 0,
    };
  }

  async getPlanById(planId: string) {
    // Parse the planId to extract interval information
    // Expected format: "tier_name-interval" (e.g., "shipper_starter-monthly")
    const isYearly = planId.includes('yearly') || planId.includes('annual');

    // Return a mock plan for manual billing
    return {
      id: planId,
      name: 'Manual Plan',
      description: 'Manually managed billing plan',
      amount: 0,
      interval: isYearly ? 'year' : 'month',
      type: 'recurring' as const,
      intervalCount: 1,
    };
  }

  async updateSubscriptionItem(params: { subscriptionId: string; subscriptionItemId: string; quantity: number }) {
    // Manual updates are handled through the UI
    void params;
    return {
      success: true,
    };
  }

  async getSubscription(subscriptionId: string) {
    const now = Math.floor(Date.now() / 1000);
    const thirtyDaysFromNow = now + 30 * 24 * 60 * 60;

    // Return a subscription matching UpsertSubscriptionParams interface
    // For manual billing, we don't have a target_account_id since subscriptions
    // are managed externally. We use a placeholder that indicates manual management.
    const result: UpsertSubscriptionParams & { target_account_id: string | undefined } = {
      target_subscription_id: subscriptionId,
      target_account_id: undefined as unknown as string,
      target_customer_id: `manual_customer_${subscriptionId}`,
      billing_provider: 'manual',
      status: 'active',
      currency: 'usd',
      cancel_at_period_end: false,
      period_starts_at: new Date(now * 1000).toISOString(),
      period_ends_at: new Date(thirtyDaysFromNow * 1000).toISOString(),
      trial_starts_at: undefined,
      trial_ends_at: undefined,
      active: true,
      line_items: [],
    };

    return result;
  }
}
