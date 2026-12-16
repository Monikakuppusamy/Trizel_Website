import { SupabaseClient } from '@supabase/supabase-js';

import { Database } from '@kit/supabase/database';
import { getLogger } from '@kit/shared/logger';
import { createBillingGatewayService } from '@kit/billing-gateway';
import { createAccountsApi } from '@kit/accounts/api';
import { createTeamAccountsApi } from '@kit/team-accounts/api';

type SubscriptionRequest = Database['public']['Tables']['subscription_requests']['Row'];

export function createSubscriptionRequestsWebhookService(
  adminClient: SupabaseClient<Database>,
) {
  return new SubscriptionRequestsWebhookService(adminClient);
}

/**
 * @name SubscriptionRequestsWebhookService
 * @description Service that handles subscription request webhook events
 */
class SubscriptionRequestsWebhookService {
  private readonly namespace = 'subscription.requests.webhook';

  constructor(private readonly adminClient: SupabaseClient<Database>) {}

  /**
   * @name handleSubscriptionApproval
   * @description Handle when a subscription request is approved
   * @param request The approved subscription request
   */
  async handleSubscriptionApproval(request: SubscriptionRequest) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      requestId: request.id,
      accountId: request.account_id,
    };

    logger.info(ctx, 'Processing approved subscription request...');

    try {
      // Get the account details
      const { data: account, error: accountError } = await this.adminClient
        .from('accounts')
        .select('*, account_type')
        .eq('id', request.account_id)
        .single();

      if (accountError || !account) {
        logger.error({ ...ctx, error: accountError }, 'Failed to fetch account');
        throw new Error('Account not found');
      }

      // Get the pricing tier details
      const { data: pricingTier, error: tierError } = await this.adminClient
        .from('pricing_tiers')
        .select('*')
        .eq('id', request.pricing_tier_id)
        .single();

      if (tierError || !pricingTier) {
        logger.error({ ...ctx, error: tierError }, 'Failed to fetch pricing tier');
        throw new Error('Pricing tier not found');
      }

      // Get billing configuration
      const { data: config, error: configError } = await this.adminClient
        .from('config')
        .select('billing_provider')
        .single();

      if (configError || !config?.billing_provider) {
        logger.error({ ...ctx, error: configError }, 'Failed to fetch billing configuration');
        
        // If no billing provider is configured, just update the request status
        logger.info(ctx, 'No billing provider configured, skipping subscription creation');
        
        await this.updateRequestWithoutBilling(request.id);
        return;
      }

      // Create subscription based on billing provider
      const billingProvider = config.billing_provider;
      logger.info({ ...ctx, billingProvider }, 'Creating subscription with billing provider');

      const subscriptionId = await this.createSubscriptionWithProvider(
        billingProvider,
        account,
        pricingTier,
        request.plan_interval as 'month' | 'year',
      );

      // Update the subscription request with the subscription ID
      await this.updateRequestWithSubscription(request.id, subscriptionId);

      // Send activation email
      await this.sendActivationEmail(request, account, pricingTier);

      logger.info(
        { ...ctx, subscriptionId }, 
        'Subscription created and activated successfully'
      );

    } catch (error) {
      logger.error(
        { ...ctx, error },
        'Failed to process subscription approval'
      );

      // Update request status to indicate processing failed
      await this.adminClient
        .from('subscription_requests')
        .update({
          status: 'pending',
          review_notes: 'Automatic processing failed. Please contact support.',
        })
        .eq('id', request.id);

      throw error;
    }
  }

  /**
   * Create subscription with the configured billing provider
   */
  private async createSubscriptionWithProvider(
    provider: Database['public']['Enums']['billing_provider'],
    account: any,
    pricingTier: any,
    interval: 'month' | 'year',
  ): Promise<string> {
    const logger = await getLogger();
    
    // For MVP, if no external billing provider is being used,
    // we'll create a local subscription record
    if (provider === 'manual' || !provider) {
      logger.info(
        { accountId: account.id },
        'Creating manual subscription record'
      );

      // For manual billing, we create a subscription record directly
      // Generate a unique subscription ID for manual billing
      const subscriptionId = `manual_${account.id}_${Date.now()}`;

      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + (interval === 'year' ? 12 : 1));

      // First, get or create a billing customer for this account
      const { data: existingCustomer } = await this.adminClient
        .from('billing_customers')
        .select('id')
        .eq('account_id', account.id)
        .maybeSingle();

      let billingCustomerId: number;

      if (existingCustomer) {
        billingCustomerId = existingCustomer.id;
      } else {
        // Create a new billing customer for manual billing
        const { data: newCustomer, error: customerError } = await this.adminClient
          .from('billing_customers')
          .insert({
            account_id: account.id,
            customer_id: `manual_${account.id}`,
            provider: 'manual',
          })
          .select('id')
          .single();

        if (customerError || !newCustomer) {
          throw new Error('Failed to create billing customer');
        }
        billingCustomerId = newCustomer.id;
      }

      const { data: subscription, error } = await this.adminClient
        .from('subscriptions')
        .insert({
          id: subscriptionId,
          account_id: account.id,
          billing_customer_id: billingCustomerId,
          billing_provider: 'manual',
          status: 'active',
          active: true,
          currency: 'usd',
          cancel_at_period_end: false,
          period_starts_at: now.toISOString(),
          period_ends_at: periodEnd.toISOString(),
        })
        .select()
        .single();

      if (error) {
        throw error;
      }

      return subscription.id;
    }

    // For external providers (stripe, paddle, lemon-squeezy)
    const billingGateway = createBillingGatewayService(provider);
    
    // Get or create customer ID
    const accountsApi = account.is_personal_account 
      ? createAccountsApi(this.adminClient)
      : createTeamAccountsApi(this.adminClient);
      
    const customerId = await accountsApi.getCustomerId(account.id);
    
    if (!customerId) {
      // Create customer in billing provider
      // This would need to be implemented based on your billing setup
      logger.warn(
        { accountId: account.id },
        'Customer ID not found, manual intervention required'
      );
      throw new Error('Customer not set up in billing system');
    }

    // Map pricing tier to billing provider plan
    const planId = this.mapPricingTierToPlan(pricingTier, interval, provider);

    // Create subscription via billing gateway
    const checkoutSession = await billingGateway.createCheckoutSession({
      accountId: account.id,
      customerId,
      returnUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/home/${account.slug || account.id}/billing`,
      plan: {
        id: planId,
        name: pricingTier.name,
        lineItems: [
          {
            id: planId,
            name: pricingTier.name,
            type: 'flat' as const,
            cost: 0, // Cost would be configured in billing provider
          },
        ],
        paymentType: 'recurring' as const,
        interval: interval === 'year' ? 'year' : 'month',
      },
      variantQuantities: [],
    });

    return checkoutSession.checkoutToken;
  }

  /**
   * Map internal pricing tier to billing provider plan ID
   */
  private mapPricingTierToPlan(
    pricingTier: any,
    interval: 'month' | 'year',
    provider: string,
  ): string {
    // This mapping would be configured based on your billing setup
    // For now, return a placeholder
    return `${pricingTier.id}_${interval}_${provider}`;
  }

  /**
   * Update request when no billing provider is configured
   */
  private async updateRequestWithoutBilling(requestId: string) {
    const { error } = await this.adminClient
      .from('subscription_requests')
      .update({
        activated_at: new Date().toISOString(),
        metadata: {
          manual_activation: true,
          activated_without_billing: true,
        },
      })
      .eq('id', requestId);

    if (error) {
      throw error;
    }
  }

  /**
   * Update request with subscription details
   */
  private async updateRequestWithSubscription(
    requestId: string,
    subscriptionId: string,
  ) {
    const { error } = await this.adminClient
      .from('subscription_requests')
      .update({
        subscription_id: subscriptionId,
        activated_at: new Date().toISOString(),
      })
      .eq('id', requestId);

    if (error) {
      throw error;
    }
  }

  /**
   * Send activation email to the user
   */
  private async sendActivationEmail(
    request: SubscriptionRequest,
    account: any,
    pricingTier: any,
  ) {
    const logger = await getLogger();

    try {
      // subscription_requests.requested_by can be NULL after the requesting user
      // is deleted (Phase 32 ON DELETE SET NULL). Skip the activation email if
      // there is no one to send it to.
      if (!request.requested_by) {
        logger.warn(
          { requestId: request.id },
          'Subscription request has null requested_by (requester was deleted); skipping activation email',
        );
        return;
      }

      // Get user details
      const { data: user, error: userError } = await this.adminClient
        .from('accounts')
        .select('name, email')
        .eq('id', request.requested_by)
        .single();

      if (userError || !user?.email) {
        logger.error({ error: userError }, 'Failed to fetch user for email');
        return;
      }

      // Import email service
      const { renderSubscriptionActivatedEmail } = await import(
        '@kit/email-templates'
      );

      // Calculate next billing date
      const nextBillingDate = new Date();
      if (request.plan_interval === 'month') {
        nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
      } else {
        nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 1);
      }

      // Render and send email
      const { html, subject } = await renderSubscriptionActivatedEmail({
        recipientName: user.name,
        planName: pricingTier.name,
        planPrice: request.plan_interval === 'month' 
          ? pricingTier.monthly_price 
          : pricingTier.yearly_price,
        billingInterval: request.plan_interval as 'month' | 'year',
        accountName: account.name,
        subscriptionId: request.subscription_id || 'MANUAL',
        nextBillingDate: nextBillingDate.toISOString(),
        billingPageUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/home/${account.slug || account.id}/billing`,
      });

      // Here you would send the email using your email service
      // For example, using Resend or another email provider
      logger.info(
        { email: user.email, subject },
        'Subscription activation email would be sent here'
      );

    } catch (error) {
      logger.error(
        { error },
        'Failed to send subscription activation email'
      );
      // Don't throw - email failure shouldn't break the webhook
    }
  }
}