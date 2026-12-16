# Subscription Approval Webhook Implementation

## Overview

This document describes the webhook implementation for automatically creating subscriptions when admin approves a subscription request. The system supports multiple billing providers including Stripe, Paddle, Lemon Squeezy, and manual billing.

## Architecture

### Components

1. **Database Webhook Router** (`packages/database-webhooks/src/server/services/database-webhook-router.service.ts`)
   - Routes webhook events to appropriate handlers
   - Handles `subscription_requests` table updates
   - Triggers subscription creation when status changes to 'approved'

2. **Subscription Requests Webhook Service** (`packages/database-webhooks/src/subscriptions/subscription-requests-webhook.service.ts`)
   - Processes approved subscription requests
   - Creates subscriptions with configured billing provider
   - Sends activation emails
   - Handles fallback for manual billing

3. **Database Migration** (`apps/web/supabase/migrations/20250724000001_add_subscription_requests_webhook.sql`)
   - Creates webhook trigger function
   - Sets up trigger for subscription request updates

4. **Local Development Webhook** (`apps/web/supabase/seeds/seed.sql`)
   - Configures webhook for local development
   - Points to `http://host.docker.internal:3000/api/db/webhook`

## Workflow

### 1. Admin Approves Request
When an admin approves a subscription request through the admin dashboard:
- Status changes from 'pending' to 'approved'
- Database trigger fires webhook event

### 2. Webhook Processing
The webhook handler:
1. Validates the status change (old status ≠ 'approved', new status = 'approved')
2. Fetches account and pricing tier details
3. Checks billing provider configuration

### 3. Subscription Creation

#### With Billing Provider (Stripe/Paddle/Lemon-Squeezy)
- Creates or retrieves customer ID in billing system
- Maps internal pricing tier to provider's plan ID
- Creates subscription via billing gateway
- Updates request with subscription ID

#### Without Billing Provider (Manual)
- Creates local subscription record
- Marks as manual billing in metadata
- Updates request as activated

### 4. Email Notification
- Sends activation email to requesting user
- Includes:
  - Plan details
  - Billing information
  - Next billing date
  - Link to billing page

## Configuration

### Environment Variables
```env
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

### Billing Provider Setup
The billing provider is configured in the `config` table:
```sql
-- Check current provider
SELECT billing_provider FROM config;

-- Update provider (stripe, paddle, lemon-squeezy, manual)
UPDATE config SET billing_provider = 'stripe';
```

## Error Handling

### Failed Processing
If subscription creation fails:
- Request status reverts to 'pending'
- Review notes updated with error message
- Error logged for debugging
- Admin notified to handle manually

### Email Failures
- Email failures don't break the webhook
- Errors logged but process continues
- Subscription still activated

## Manual Billing Mode

When no external billing provider is configured:
- System creates local subscription records
- Marks subscriptions as "manual billing"
- No external payment processing
- Suitable for:
  - MVP/testing phases
  - Internal billing systems
  - Custom invoice workflows

## Testing

### Local Development
1. Ensure webhook is configured in seed.sql
2. Approve a subscription request:
   ```sql
   UPDATE subscription_requests 
   SET status = 'approved', 
       reviewed_by = auth.uid(),
       reviewed_at = NOW()
   WHERE id = 'request-id';
   ```
3. Check logs for webhook processing
4. Verify subscription creation

### Production Setup
1. Create webhook in Supabase Dashboard:
   - URL: `https://your-domain.com/api/db/webhook`
   - Events: UPDATE on `subscription_requests`
   - Add secret header: `X-Supabase-Event-Signature`

2. Configure billing provider
3. Test with staging account

## Extending the System

### Adding New Billing Providers
1. Update `BillingProviderSchema` in billing core
2. Implement provider strategy
3. Add mapping logic in webhook service

### Custom Subscription Logic
1. Extend `createSubscriptionWithProvider` method
2. Add custom fields to subscription metadata
3. Implement provider-specific features

## Security Considerations

1. **Webhook Authentication**
   - Validates `X-Supabase-Event-Signature` header
   - Ensures requests come from Supabase

2. **Admin-Only Updates**
   - RLS policies restrict approval to super admins
   - Webhook uses admin client for operations

3. **Data Validation**
   - Validates all required fields exist
   - Checks account and pricing tier validity
   - Prevents duplicate processing

## Monitoring

### Key Metrics
- Webhook processing time
- Success/failure rates
- Email delivery status
- Billing provider API calls

### Logs
All operations logged with context:
```typescript
logger.info({
  name: 'subscription.requests.webhook',
  requestId: request.id,
  accountId: request.account_id,
  billingProvider: provider
}, 'Processing subscription...');
```

## Troubleshooting

### Common Issues

1. **"Customer not set up in billing system"**
   - Customer needs to be created in billing provider
   - Check billing_customers table
   - Manually create customer if needed

2. **"No billing provider configured"**
   - Check config table
   - System falls back to manual billing
   - Configure provider if external billing needed

3. **Webhook not firing**
   - Verify webhook configuration
   - Check Supabase webhook logs
   - Ensure trigger conditions met

### Debug Steps
1. Check webhook logs in Supabase Dashboard
2. Review application logs for errors
3. Verify database state:
   ```sql
   -- Check request status
   SELECT * FROM subscription_requests WHERE id = 'xxx';
   
   -- Check if subscription created
   SELECT * FROM subscriptions WHERE account_id = 'xxx';
   
   -- Check webhook configuration
   SELECT * FROM config;
   ```

## Future Enhancements

1. **Retry Logic**
   - Add retry mechanism for failed webhook processing
   - Queue system for resilience

2. **Billing Provider Abstraction**
   - Better mapping between internal plans and provider plans
   - Configuration UI for plan mappings

3. **Audit Trail**
   - Track all subscription lifecycle events
   - Better visibility for support teams

4. **Automated Testing**
   - Integration tests for each provider
   - Webhook simulation tests