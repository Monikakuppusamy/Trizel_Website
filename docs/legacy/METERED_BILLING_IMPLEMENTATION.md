# Metered Billing and Usage Tracking Implementation

## Overview

This document describes the comprehensive metered billing and usage tracking system implemented for the platform. The system automatically tracks usage events, calculates charges based on consumption, and integrates with the billing infrastructure.

## Architecture

### Core Components

1. **Billing Cycles** (`billing_cycles`)
   - Monthly billing periods for each account
   - Tracks base amount, overage charges, and total charges
   - Status: active, completed, invoiced, paid, overdue

2. **Metered Charges** (`metered_charges`)
   - Individual charge line items for overage usage
   - Links to billing cycles
   - Tracks quantity, unit price, and total amount

3. **Usage Realtime Events** (`usage_realtime_events`)
   - Real-time tracking of usage events
   - Processed asynchronously into usage_tracking
   - Stores metadata for detailed analytics

4. **Usage Tracking** (`usage_tracking`)
   - Aggregated daily usage metrics
   - Used for billing calculations and reporting

## Usage Metrics

The system tracks the following metrics:
- `invoices_processed` - Number of invoices processed
- `rate_cards_active` - Number of active rate cards
- `users_active` - Number of active users
- `api_calls` - API call count
- `storage_gb` - Storage usage in GB
- `email_notifications` - Email notifications sent

## Implementation Details

### Automatic Tracking

1. **Invoice Processing**
   - Automatically tracked when invoices are created or status changes
   - Trigger: `track_invoice_usage`

2. **API Calls**
   - Track via `track_api_call()` function
   - Can be called from application code

3. **Storage Usage**
   - Calculated periodically via `calculate_storage_usage()`
   - Aggregates file sizes from storage buckets

4. **Email Notifications**
   - Tracked when emails are sent
   - Trigger: `track_email_usage`

### Usage Tracking Functions

#### Track Usage Event
```sql
SELECT track_usage_event(
  p_account_id := 'account-uuid',
  p_metric_type := 'api_calls',
  p_quantity := 1,
  p_metadata := '{"endpoint": "/api/invoices"}'::jsonb
);
```

#### Track API Call
```sql
SELECT track_api_call(
  p_endpoint := '/api/invoices',
  p_method := 'POST',
  p_response_time_ms := 125
);
```

### Billing Cycle Management

1. **Ensure Billing Cycle**
   - Creates billing cycle for current period if not exists
   - Links to active subscription and pricing tier
   - Sets base amount from pricing tier

2. **Process Metered Charges**
   - Calculates overage charges for each metric
   - Creates charge records for overages
   - Updates billing cycle totals

3. **Finalize Billing Cycle**
   - Processes all charges at end of period
   - Generates usage summary
   - Creates next billing cycle

### Client-Side Usage

#### React Hook
```typescript
import { useTrackUsage } from '~/lib/hooks/use-track-usage';

function MyComponent() {
  const { trackUsage, trackApiCall } = useTrackUsage();

  const handleAction = async () => {
    // Track custom usage
    await trackUsage({
      metricType: 'invoices_processed',
      quantity: 1,
      metadata: { action: 'bulk_upload' }
    });

    // Track API call
    trackApiCall('/api/invoices', 'POST');
  };
}
```

#### Service Class
```typescript
import { createMeteredBillingService } from '~/lib/services/metered-billing.service';

const billingService = createMeteredBillingService(supabaseClient);

// Track usage
await billingService.trackUsage({
  accountId: 'account-uuid',
  metricType: 'api_calls',
  quantity: 1
});

// Get current usage
const usage = await billingService.getCurrentUsage('account-uuid');

// Get billing history
const history = await billingService.getBillingHistory('account-uuid');
```

## Cron Jobs

### Billing Processing (`/api/cron/billing`)

Runs every 5 minutes:
1. Processes pending usage events
2. Updates storage usage calculations

Runs on 1st of month:
1. Finalizes previous month's billing cycles
2. Creates new billing cycles

### Setup Cron Job

Add to your cron service:
```
*/5 * * * * curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://your-domain.com/api/cron/billing
```

## Database Views

### Current Usage View (`current_usage_view`)

Provides real-time view of:
- Current billing period
- Usage per metric
- Limits and overage status
- Potential overage charges

## Webhooks

The following webhooks are configured for local development:

1. `usage_realtime_events_insert` - Triggered on new usage events
2. `metered_charges_insert` - Triggered on new charges
3. `billing_cycles_update` - Triggered on billing cycle status changes

## Testing

### Track Test Usage
```sql
-- Track test invoice
SELECT track_usage_event(
  p_account_id := (SELECT id FROM accounts LIMIT 1),
  p_metric_type := 'invoices_processed',
  p_quantity := 1
);

-- Process events
SELECT process_usage_events_batch();

-- Check current usage
SELECT * FROM current_usage_view;
```

### Simulate Month End
```sql
-- Finalize billing for specific account
SELECT finalize_billing_cycle(
  p_account_id := 'account-uuid',
  p_period_end := '2024-01-31'::date
);
```

## Security

1. **RLS Policies**
   - Users can only view their own billing data
   - Track usage requires authentication
   - Admin functions require service role

2. **Function Security**
   - User functions use SECURITY DEFINER with auth checks
   - Admin functions restricted to service_role

## Integration Points

1. **Invoice Module** - Automatic tracking on invoice creation
2. **Email Service** - Tracks sent notifications
3. **API Routes** - Can track API usage
4. **Storage** - Periodic storage calculation
5. **Usage Dashboard** - Displays current usage and limits

## Next Steps

1. Configure production cron jobs
2. Set up monitoring for usage spikes
3. Implement usage-based pricing tiers
4. Add more granular usage metrics
5. Create billing reports and invoicing