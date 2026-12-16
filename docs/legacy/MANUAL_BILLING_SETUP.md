# Manual Billing Setup Guide

## Overview

This guide explains how to configure the Trizel platform to use manual billing instead of external payment providers like Stripe, Paddle, or Lemon Squeezy. Manual billing is useful for:

- MVP/Testing phases
- Internal billing systems
- Custom invoice workflows
- Avoiding external payment provider setup

## Setup Steps

### 1. Run Database Migration

First, apply the migration to add the manual billing provider option:

```bash
# Reset and apply all migrations
pnpm supabase:web:reset

# Or apply just the specific migration
pnpm --filter web supabase:db:push
```

This creates two migrations:
1. `20250724000003_add_manual_billing_provider.sql` - Adds 'manual' to the billing_provider enum
2. `20250724000004_set_manual_billing_provider.sql` - Updates the config table to use manual billing

**Note**: Due to PostgreSQL enum handling, these are separate migrations. If the second migration fails, you can manually run:

```sql
UPDATE public.config SET billing_provider = 'manual';
```

Or use the provided script:
```bash
# Run in Supabase SQL editor or via CLI
psql -f apps/web/scripts/set-manual-billing.sql
```

### 2. Verify Configuration

Check that the billing provider is set to 'manual':

```sql
-- Check current billing provider
SELECT billing_provider FROM public.config;

-- If needed, manually update to manual
UPDATE public.config SET billing_provider = 'manual';
```

### 3. Install Dependencies

The manual billing package needs to be installed:

```bash
# Install dependencies to link the new package
pnpm install

# The package will be automatically available since it uses TypeScript source files directly
# No build step required
```

## How Manual Billing Works

### Subscription Creation
When a subscription is approved with manual billing:
1. A local subscription record is created in the database
2. No external payment provider is contacted
3. Subscription is marked with `manual_billing: true` in metadata

### Billing Management
- **Checkout**: Returns a mock session directing to manual checkout page
- **Portal**: Redirects to internal billing management
- **Cancellation**: Handled through the UI
- **Usage Tracking**: Stored in database, no external reporting

### Mock Responses
The manual billing service returns appropriate mock data:
- Session IDs prefixed with `manual_`
- Active subscription status
- Empty usage data
- Success responses for all operations

## Benefits

1. **No External Dependencies**
   - No API keys required
   - No webhook configuration
   - No payment provider accounts

2. **Faster Development**
   - Skip payment integration during MVP
   - Test billing features without real payments
   - Simplified local development

3. **Custom Workflows**
   - Handle payments offline
   - Custom invoicing systems
   - Manual approval processes

## Limitations

With manual billing:
- No automatic payment processing
- No real checkout sessions
- No payment method management
- Usage must be tracked manually
- Invoices must be generated separately

## Switching to External Provider

To switch from manual to an external provider later:

1. Update the database:
   ```sql
   UPDATE public.config SET billing_provider = 'stripe'; -- or 'paddle', 'lemon-squeezy'
   ```

2. Set environment variables:
   ```env
   STRIPE_SECRET_KEY=sk_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   ```

3. Configure the provider in their dashboard
4. Update webhook URLs
5. Migrate existing subscriptions

## Testing Manual Billing

1. **Create Account**: Sign up and create a team account
2. **Select Plan**: Choose a pricing tier during onboarding
3. **View Billing**: Check the billing page shows usage without errors
4. **Approve Subscription**: Admin approves subscription request
5. **Check Status**: Verify subscription is active

## Troubleshooting

### Error: "Please provide the variable STRIPE_SECRET_KEY"
**Solution**: Run the migration to set billing provider to 'manual'

### Error: "Manual billing package not found"
**Solution**: Build the manual billing package: `pnpm --filter @kit/manual-billing build`

### Subscriptions not activating
**Check**:
- Billing provider is set to 'manual'
- Webhook is configured in seed.sql
- Subscription request status is 'approved'

### Error: "paymentType Required"
**Solution**: Update the manual billing service to return the correct plan structure with `type: 'recurring'`

## Production Considerations

For production use of manual billing:
1. Implement proper invoice generation
2. Create payment tracking system
3. Set up manual payment reconciliation
4. Configure usage alerts
5. Document payment procedures

## Related Documentation

- [Subscription Approval Webhook Implementation](./SUBSCRIPTION_APPROVAL_WEBHOOK_IMPLEMENTATION.md)
- [Team Member Usage Tracking](./TEAM_MEMBER_USAGE_TRACKING.md)