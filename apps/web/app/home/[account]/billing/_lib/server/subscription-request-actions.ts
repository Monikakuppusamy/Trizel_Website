'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getMailer } from '@kit/mailers';
import { getLogger } from '@kit/shared/logger';
import {
  renderSubscriptionRequestSubmittedEmail,
  renderSubscriptionRequestAdminNotificationEmail,
  renderSubscriptionRequestApprovedEmail,
  renderSubscriptionActivatedEmail,
  renderSubscriptionRequestRejectedEmail,
} from '@kit/email-templates';

// Module-load Zod validation for the two email-sender env vars consumed by this
// file (Phase 49 EMDOMAIN-02 / D-03 hard-fail). One multi-var object schema
// replaces 5 inline EMAIL_SENDER chained fallbacks and 1 SUPPORT_EMAIL fallback.
// Tripwire #3 from PATTERNS.md mandates ONE multi-var schema (not 5+ singles).
const senderEnv = z
  .object({
    emailSender: z
      .string({ required_error: 'EMAIL_SENDER is required' })
      .min(1),
    supportEmail: z
      .string({ required_error: 'SUPPORT_EMAIL is required' })
      .min(1),
  })
  .parse({
    emailSender: process.env.EMAIL_SENDER,
    supportEmail: process.env.SUPPORT_EMAIL,
  });

const CreateSubscriptionRequestSchema = z.object({
  slug: z.string().min(1),
  productId: z.string().min(1),
  planId: z.string().min(1),
  accountId: z.string().uuid(),
});

/**
 * Create a subscription request for admin approval
 */
export const createSubscriptionRequest = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    
    console.log('[createSubscriptionRequest] Request data:', {
      productId: data.productId,
      planId: data.planId,
      accountId: data.accountId,
    });
    
    // Extract plan interval from planId (e.g., 'shipper_starter-monthly' -> 'month')
    const planInterval = data.planId.includes('yearly') ? 'year' : 'month';
    
    // Find the pricing tier based on productId (matching tier_name)
    const { data: pricingTier, error: tierError } = await client
      .from('pricing_tiers')
      .select('id, display_name, monthly_price, annual_price, tier_name')
      .eq('tier_name', data.productId)
      .single();
    
    console.log('[createSubscriptionRequest] Pricing tier query result:', {
      pricingTier,
      tierError,
      queryUsed: `tier_name = ${data.productId}`
    });
      
    if (tierError || !pricingTier) {
      console.error('[createSubscriptionRequest] Failed to find pricing tier:', {
        productId: data.productId,
        error: tierError
      });
      throw new Error(`Pricing tier not found for product: ${data.productId}`);
    }
    
    // Check if there's already a pending request
    const { data: existingRequest } = await client
      .from('subscription_requests')
      .select('id')
      .eq('account_id', data.accountId)
      .eq('status', 'pending')
      .single();
      
    if (existingRequest) {
      throw new Error('There is already a pending subscription request for this account');
    }
    
    // Create the subscription request
    const { data: request, error } = await client
      .from('subscription_requests')
      .insert({
        account_id: data.accountId,
        pricing_tier_id: pricingTier.id,
        plan_interval: planInterval,
        requested_by: user.id,
        metadata: {
          productId: data.productId,
          planId: data.planId,
          planName: pricingTier.display_name,
          price: planInterval === 'month' ? pricingTier.monthly_price : pricingTier.annual_price,
        }
      })
      .select()
      .single();
      
    if (error) {
      console.error('Error creating subscription request:', error);
      throw new Error('Failed to create subscription request');
    }
    
    // Send email notifications
    const logger = await getLogger();
    const mailer = await getMailer();
    
    try {
      // Get account details for email
      const { data: account } = await client
        .from('accounts')
        .select('name, slug, email')
        .eq('id', data.accountId)
        .single();
        
      // Send confirmation email to user
      if (account?.email) {
        const { html, subject } = await renderSubscriptionRequestSubmittedEmail({
          recipientName: (user as any).displayName || (user as any).user_metadata?.name || user.email,
          planName: pricingTier.display_name,
          planPrice: (planInterval === 'month' ? pricingTier.monthly_price : pricingTier.annual_price) ?? 0,
          billingInterval: planInterval as 'month' | 'year',
          accountName: account.name,
          requestDate: new Date().toISOString(),
        });

        await mailer.sendEmail({
          to: account.email,
          from: senderEnv.emailSender,
          subject,
          html,
        });

        logger.info({ requestId: request.id }, 'Subscription request confirmation email sent');
      }

      // Send notification to admins
      const adminEmailData = {
        accountName: account?.name || 'Unknown',
        accountType: (await client.from('accounts').select('account_type').eq('id', data.accountId).single()).data?.account_type || 'unknown',
        planName: pricingTier.display_name,
        planPrice: ((planInterval === 'month' ? pricingTier.monthly_price : pricingTier.annual_price) ?? 0) as number,
        billingInterval: planInterval as 'month' | 'year',
        requestedBy: (user as any).displayName || (user as any).user_metadata?.name || user.email || user.email || 'Unknown',
        requestedByEmail: user.email || 'unknown@email.com',
        requestDate: new Date().toISOString(),
        adminDashboardUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/admin/subscription-requests`,
      };
      
      const { html: adminHtml, subject: adminSubject } = await renderSubscriptionRequestAdminNotificationEmail(adminEmailData as any);
      
      // TODO: Get admin emails from config or database
      const adminEmails = process.env.ADMIN_NOTIFICATION_EMAILS?.split(',') || [];
      
      for (const adminEmail of adminEmails) {
        await mailer.sendEmail({
          to: adminEmail.trim(),
          from: senderEnv.emailSender,
          subject: adminSubject,
          html: adminHtml,
        });
      }
      
    } catch (emailError) {
      logger.error({ error: emailError }, 'Failed to send subscription request emails');
      // Don't throw - email failure shouldn't prevent request creation
    }
    
    return {
      success: true,
      requestId: request.id,
      message: 'Your subscription request has been submitted for approval. You will be notified once it is reviewed.',
    };
  },
  {
    auth: true,
    schema: CreateSubscriptionRequestSchema,
  },
);

/**
 * Get pending subscription requests (for admins)
 */
export const getPendingSubscriptionRequests = enhanceAction(
  async (_, user) => {
    const client = getSupabaseServerClient();
    
    // Verify user is super admin using regular client (which has user context)
    const { data: isSuperAdmin } = await client
      .rpc('is_super_admin');
      
    if (!isSuperAdmin) {
      throw new Error('Unauthorized');
    }
    
    // Now use admin client to fetch all requests
    const adminClient = getSupabaseServerAdminClient();
    
    const { data: requests, error } = await adminClient
      .from('subscription_requests')
      .select(`
        *,
        account:accounts!account_id(name, slug),
        pricing_tier:pricing_tiers!pricing_tier_id(display_name, monthly_price, annual_price)
      `)
      .eq('status', 'pending')
      .order('requested_at', { ascending: false });
    
    console.log('[getPendingSubscriptionRequests] Query result:', {
      requestsCount: requests?.length || 0,
      error,
      requests: requests?.map(r => ({
        id: r.id,
        status: r.status,
        account_id: r.account_id,
        requested_at: r.requested_at,
      }))
    });
      
    if (error) {
      console.error('[getPendingSubscriptionRequests] Error:', error);
      throw new Error('Failed to fetch subscription requests');
    }
    
    return requests || [];
  },
  {
    auth: true,
  },
);

/**
 * Approve or reject a subscription request (admin only)
 */
export const reviewSubscriptionRequest = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    
    // Verify user is super admin using regular client (which has user context)
    const { data: isSuperAdmin } = await client
      .rpc('is_super_admin');
      
    if (!isSuperAdmin) {
      throw new Error('Unauthorized');
    }
    
    // Now use admin client for the rest of the operations
    const adminClient = getSupabaseServerAdminClient();
    
    // First, get the full request details including related data
    const { data: requestDetails } = await adminClient
      .from('subscription_requests')
      .select(`
        *,
        account:accounts!account_id(name, slug),
        pricing_tier:pricing_tiers!pricing_tier_id(display_name, monthly_price, annual_price)
      `)
      .eq('id', data.requestId)
      .single();
    
    if (!requestDetails) {
      throw new Error('Subscription request not found');
    }
    
    // Update the request
    const { data: request, error } = await adminClient
      .from('subscription_requests')
      .update({
        status: data.status,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        review_notes: data.notes,
      })
      .eq('id', data.requestId)
      .select()
      .single();
      
    if (error) {
      throw new Error('Failed to update subscription request');
    }
    
    // Create notification for the requester using existing notifications structure
    const notificationMessage = data.status === 'approved'
      ? `Your subscription request for ${requestDetails.pricing_tier.display_name} plan has been approved. Your billing will be processed shortly.`
      : `Your subscription request for ${requestDetails.pricing_tier.display_name} plan has been rejected. ${data.notes ? `Reason: ${data.notes}` : 'Please contact support for more information.'}`;
    
    const notificationType = data.status === 'approved' ? 'info' : 'warning';
    
    const { error: notificationError } = await adminClient
      .from('notifications')
      .insert({
        account_id: requestDetails.account_id,
        type: notificationType,
        body: notificationMessage,
        link: `/home/${requestDetails.account.slug}/billing`,
        channel: 'in_app',
        dismissed: false,
      });
      
    if (notificationError) {
      console.error('Failed to create notification:', notificationError);
    }
    
    // Send email notification
    const logger = await getLogger();
    const mailer = await getMailer();
    
    try {
      // Get user details
      const { data: userDetails } = await adminClient
        .from('accounts')
        .select('email, name, primary_owner_user_id')
        .eq('id', requestDetails.account_id)
        .single();
        
      if (userDetails?.email) {
        const billingPageUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/home/${requestDetails.account.slug}/billing`;
        
        if (data.status === 'approved') {
          const { html, subject } = await renderSubscriptionRequestApprovedEmail({
            planName: requestDetails.pricing_tier.display_name,
            planPrice: (requestDetails.plan_interval === 'month'
              ? requestDetails.pricing_tier.monthly_price
              : requestDetails.pricing_tier.annual_price) ?? 0,
            billingInterval: requestDetails.plan_interval as 'month' | 'year',
            accountName: requestDetails.account.name,
            approvalNotes: data.notes,
            billingPageUrl,
          });
          
          await mailer.sendEmail({
            to: userDetails.email,
            from: senderEnv.emailSender,
            subject,
            html,
          });
        } else {
          const { html, subject } = await renderSubscriptionRequestRejectedEmail({
            planName: requestDetails.pricing_tier.display_name,
            accountName: requestDetails.account.name,
            rejectionReason: data.notes,
            contactEmail: senderEnv.supportEmail,
          });
          
          await mailer.sendEmail({
            to: userDetails.email,
            from: senderEnv.emailSender,
            subject,
            html,
          });
        }
        
        logger.info({ requestId: data.requestId, status: data.status }, 'Subscription review email sent');
      }
    } catch (emailError) {
      logger.error({ error: emailError }, 'Failed to send subscription review email');
    }
    
    return {
      success: true,
      message: `Subscription request ${data.status}`,
    };
  },
  {
    auth: true,
    schema: z.object({
      requestId: z.string().uuid(),
      status: z.enum(['approved', 'rejected']),
      notes: z.string().optional(),
    }),
  },
);

/**
 * Get approved subscription requests awaiting activation (for admins)
 */
export const getApprovedSubscriptionRequests = enhanceAction(
  async (_, user) => {
    const client = getSupabaseServerClient();
    
    // Verify user is super admin using regular client (which has user context)
    const { data: isSuperAdmin } = await client
      .rpc('is_super_admin');
      
    if (!isSuperAdmin) {
      throw new Error('Unauthorized');
    }
    
    // Now use admin client to fetch all requests
    const adminClient = getSupabaseServerAdminClient();
    
    const { data: requests, error } = await adminClient
      .from('subscription_requests')
      .select(`
        *,
        account:accounts!account_id(name, slug),
        pricing_tier:pricing_tiers!pricing_tier_id(display_name, monthly_price, annual_price)
      `)
      .eq('status', 'approved')
      .order('reviewed_at', { ascending: false });
      
    if (error) {
      console.error('[getApprovedSubscriptionRequests] Error:', error);
      throw new Error('Failed to fetch approved subscription requests');
    }
    
    return requests || [];
  },
  {
    auth: true,
  },
);

/**
 * Activate a subscription request (admin only)
 */
export const activateSubscriptionRequest = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    
    // Verify user is super admin using regular client
    const { data: isSuperAdmin } = await client
      .rpc('is_super_admin');
      
    if (!isSuperAdmin) {
      throw new Error('Unauthorized');
    }
    
    const adminClient = getSupabaseServerAdminClient();
    
    // Get the request details (include tier_name for subscription item IDs)
    const { data: requestDetails } = await adminClient
      .from('subscription_requests')
      .select(`
        *,
        account:accounts!account_id(name, slug, email),
        pricing_tier:pricing_tiers!pricing_tier_id(display_name, monthly_price, annual_price, tier_name)
      `)
      .eq('id', data.requestId)
      .single();

    if (!requestDetails) {
      throw new Error('Subscription request not found');
    }

    // Start a transaction by creating the subscription first
    const now = new Date();
    const billingStartDate = now.toISOString();
    
    // Calculate period end based on interval
    const periodEnd = new Date(now);
    if (requestDetails.plan_interval === 'month') {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    } else {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    }
    
    // First, check if account has a billing customer or create one
    const { data: billingCustomer } = await adminClient
      .from('billing_customers')
      .select('id, account_id, customer_id')
      .eq('account_id', requestDetails.account_id)
      .single();
      
    let billingCustomerId: number;
    
    if (!billingCustomer) {
      // Create a billing customer record for manual billing
      const { data: newCustomer, error: customerError } = await adminClient
        .from('billing_customers')
        .insert({
          account_id: requestDetails.account_id,
          customer_id: `manual_${requestDetails.account_id}`, // Placeholder customer ID
          email: requestDetails.account.email || `billing@${requestDetails.account.slug}.com`,
          provider: 'manual' // Using manual billing provider
        })
        .select()
        .single();
        
      if (customerError) {
        console.error('Failed to create billing customer:', customerError);
        throw new Error('Failed to create billing customer');
      }
      
      billingCustomerId = newCustomer.id;
    } else {
      billingCustomerId = billingCustomer.id;
    }
    
    // First, update the subscription request with the subscription ID
    // This allows the trigger to find the pricing info
    const { error: updateError } = await adminClient
      .from('subscription_requests')
      .update({
        subscription_id: data.subscriptionId,
      })
      .eq('id', data.requestId);
      
    if (updateError) {
      console.error('Failed to update subscription request:', updateError);
      throw new Error('Failed to update subscription request with subscription ID');
    }
    
    // Now create the subscription record
    const { data: subscription, error: subError } = await adminClient
      .from('subscriptions')
      .insert({
        account_id: requestDetails.account_id,
        status: 'active',
        billing_provider: 'manual', // Changed to manual for proper billing cycle creation
        billing_customer_id: billingCustomerId,
        id: data.subscriptionId,
        period_starts_at: billingStartDate,
        period_ends_at: periodEnd.toISOString(),
        currency: 'USD',
        active: true,
        cancel_at_period_end: false,
        created_at: now.toISOString(),
        trial_ends_at: null, // No trial for manual subscriptions
      })
      .select()
      .single();
      
    if (subError) {
      console.error('Failed to create subscription:', subError);
      // Rollback the subscription_id update
      await adminClient
        .from('subscription_requests')
        .update({ subscription_id: null })
        .eq('id', data.requestId);
      throw new Error('Failed to create subscription record');
    }
    
    // Create subscription item
    const price = requestDetails.plan_interval === 'month' 
      ? requestDetails.pricing_tier.monthly_price 
      : requestDetails.pricing_tier.annual_price;
      
    const { error: itemError } = await adminClient
      .from('subscription_items')
      .insert({
        id: `si_${crypto.randomUUID()}`,
        subscription_id: subscription.id,
        price_amount: (price ?? 0) * 100, // Convert to cents
        quantity: 1,
        type: 'flat',
        interval: requestDetails.plan_interval,
        interval_count: 1,
        product_id: `manual_${requestDetails.pricing_tier.tier_name || 'unknown'}`,
        variant_id: `${requestDetails.pricing_tier.tier_name || 'unknown'}-${requestDetails.plan_interval === 'month' ? 'monthly' : 'yearly'}`,
      });
      
    if (itemError) {
      console.error('Failed to create subscription item:', itemError);
      // Rollback: delete subscription and reset subscription_id on request
      await adminClient.from('subscriptions').delete().eq('id', subscription.id);
      await adminClient
        .from('subscription_requests')
        .update({ subscription_id: null })
        .eq('id', data.requestId);
      throw new Error('Failed to create subscription item');
    }

    // Now update the request to activated status
    const { error } = await adminClient
      .from('subscription_requests')
      .update({
        status: 'activated',
        activated_by: user.id,
        activated_at: now.toISOString(),
        metadata: {
          ...(typeof requestDetails.metadata === 'object' && requestDetails.metadata !== null ? requestDetails.metadata : {}),
          activation_notes: data.notes,
        } as any
      })
      .eq('id', data.requestId);

    if (error) {
      // Rollback: delete subscription and reset subscription_id on request
      await adminClient.from('subscriptions').delete().eq('id', subscription.id);
      await adminClient
        .from('subscription_requests')
        .update({ subscription_id: null })
        .eq('id', data.requestId);
      throw new Error('Failed to activate subscription request');
    }
    
    // Create notification for the user
    const { error: notificationError } = await adminClient
      .from('notifications')
      .insert({
        account_id: requestDetails.account_id,
        type: 'info',
        body: `Your ${requestDetails.pricing_tier.display_name} subscription has been activated! You can now access all features included in your plan.`,
        link: `/home/${requestDetails.account.slug}/billing`,
        channel: 'in_app',
        dismissed: false,
      });
      
    if (notificationError) {
      console.error('Failed to create notification:', notificationError);
    }
    
    // Send activation email
    const logger = await getLogger();
    const mailer = await getMailer();
    
    try {
      // Get user details
      const { data: userDetails } = await adminClient
        .from('accounts')
        .select('email, name')
        .eq('id', requestDetails.account_id)
        .single();
        
      if (userDetails?.email) {
        const { html, subject } = await renderSubscriptionActivatedEmail({
          planName: requestDetails.pricing_tier.display_name,
          planPrice: (requestDetails.plan_interval === 'month'
            ? requestDetails.pricing_tier.monthly_price
            : requestDetails.pricing_tier.annual_price) ?? 0,
          billingInterval: requestDetails.plan_interval as 'month' | 'year',
          accountName: requestDetails.account.name,
          subscriptionId: subscription.id,
          nextBillingDate: periodEnd.toISOString(),
          billingPageUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/home/${requestDetails.account.slug}/billing`,
        });
        
        await mailer.sendEmail({
          to: userDetails.email,
          from: senderEnv.emailSender,
          subject,
          html,
        });
        
        logger.info({ requestId: data.requestId, subscriptionId: subscription.id }, 'Subscription activation email sent');
      }
    } catch (emailError) {
      logger.error({ error: emailError }, 'Failed to send subscription activation email');
    }
    
    return {
      success: true,
      message: 'Subscription activated successfully',
    };
  },
  {
    auth: true,
    schema: z.object({
      requestId: z.string().uuid(),
      subscriptionId: z.string().min(1),
      notes: z.string().optional(),
    }),
  },
);