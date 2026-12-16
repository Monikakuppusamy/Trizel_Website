# Billing Cycles and Email Sequences Implementation

## Overview
This document explains how billing cycles are created when subscriptions are activated and how email sequences are triggered based on usage and billing events.

## Billing Cycle Creation

### When Subscription is Activated
1. **Admin activates subscription** via the admin dashboard
2. **Subscription record is created** with `billing_provider = 'manual'` and metadata containing pricing tier info
3. **Trigger fires** (`handle_subscription_activation_trigger`) on subscription insert/update
4. **Billing cycle is created** with:
   - Start date: Current date
   - End date: +1 month or +1 year based on plan interval
   - Base amount: Monthly or annual price from pricing tier
   - Status: 'active'
   - Links to subscription and pricing tier

### What Gets Initialized
- **Billing Cycle Record**: Tracks the billing period and amounts
- **Usage Tracking Records**: Initialized to 0 for all metric types:
  - invoices_processed
  - users_active
  - storage_gb
  - api_calls
  - rate_cards_active
  - custom_integrations
- **Usage Alert Records**: Created for threshold monitoring (50%, 75%, 90%, 100%)

## Email Sequences

### Available Email Sequences
Based on the `usage_email_sequences` table, the following sequences are configured:

1. **Welcome to Your New Plan**
   - Trigger: New subscription activation
   - When: Immediately after billing cycle creation

2. **Monthly Billing Summary**
   - Trigger: End of billing period
   - When: Last day of the billing cycle
   - Content: Usage summary, charges, next billing date

3. **Usage Alert - 50% Reached**
   - Trigger: When usage reaches 50% of limit
   - Metric: invoices_processed

4. **Usage Alert - 75% Reached**
   - Trigger: When usage reaches 75% of limit
   - Metric: invoices_processed

5. **Usage Alert - 90% Reached**
   - Trigger: When usage reaches 90% of limit
   - Metric: invoices_processed

6. **Usage Limit Exceeded**
   - Trigger: When usage exceeds 100% of limit
   - Metric: invoices_processed

### How Email Sequences Work

#### 1. Usage Tracking
- Every time an invoice is processed, rate card created, user added, etc., the `usage_tracking` table is updated
- The `usage_realtime_events` table captures real-time events

#### 2. Usage Alert Monitoring
- The `check_usage_alerts` function runs periodically (can be scheduled via cron)
- It calculates usage percentages against limits
- When a threshold is crossed, it updates the `usage_alerts` table

#### 3. Email Triggering
- When `usage_alerts.triggered` changes from false to true
- The `process_usage_alert_email` function is called
- It finds the matching email sequence from `usage_email_sequences`
- Creates an entry in `billing_usage_events` table
- The webhook system processes this and sends the email

#### 4. Monthly Billing Summary
- Can be triggered by a scheduled function at month end
- Or manually by admin through the dashboard
- Aggregates all usage and charges for the period

### Setting Up Email Delivery

To enable email delivery for billing events:

1. **Configure Email Provider** in your environment:
   ```env
   EMAIL_SENDER=billing@yourcompany.com
   EMAIL_FROM=YourCompany Billing <billing@yourcompany.com>
   SUPPORT_EMAIL=support@yourcompany.com
   ```

2. **Schedule Cron Jobs** for periodic checks:
   ```sql
   -- Check usage alerts every hour
   SELECT cron.schedule(
     'check-usage-alerts',
     '0 * * * *', -- Every hour
     'SELECT public.check_usage_alerts();'
   );
   
   -- Send monthly billing summaries
   SELECT cron.schedule(
     'monthly-billing-summary',
     '0 9 L * *', -- 9 AM on last day of month
     'SELECT public.send_monthly_billing_summaries();'
   );
   ```

3. **Create Email Templates** in `@kit/email-templates`:
   - usage-alert-50.tsx
   - usage-alert-75.tsx
   - usage-alert-90.tsx
   - usage-limit-exceeded.tsx
   - monthly-billing-summary.tsx

### Manual Billing Workflow

For manual billing without Stripe:

1. **Subscription Activation**
   - Creates billing cycle automatically
   - Initializes usage tracking
   - Sets up alert thresholds

2. **During Billing Period**
   - Usage is tracked automatically
   - Alerts are sent at thresholds
   - Customers can view usage in dashboard

3. **End of Billing Period**
   - Monthly summary email is sent
   - New billing cycle is created
   - Previous cycle marked as 'pending' payment

4. **Backoffice Processing**
   - Admin reviews billing cycles in 'pending' status
   - Generates invoices
   - Marks as 'paid' when payment received

### Viewing Billing Information

Customers can see:
- **Current billing cycle** dates and status
- **Usage metrics** with progress bars
- **Estimated charges** based on current usage
- **Next billing date**
- **Historical billing cycles**

This is displayed in the billing page tabs:
- Usage tab: Current usage dashboard
- Billing tab: Subscription and billing cycle info
- Alerts tab: Configure alert preferences

## Testing the Implementation

1. **Apply the migration**:
   ```bash
   npx supabase migration up
   ```

2. **Activate a subscription** from admin dashboard

3. **Check billing_cycles table**:
   ```sql
   SELECT * FROM billing_cycles 
   WHERE account_id = 'your-account-id'
   ORDER BY created_at DESC;
   ```

4. **Check usage tracking**:
   ```sql
   SELECT * FROM usage_tracking
   WHERE account_id = 'your-account-id'
   AND period_start = CURRENT_DATE;
   ```

5. **Simulate usage** to trigger alerts:
   ```sql
   -- Simulate invoice processing
   INSERT INTO billing_usage_events (
     account_id, event_type, event_name, 
     metadata, quantity
   ) VALUES (
     'your-account-id', 
     'usage_tracked', 
     'invoice_processed',
     '{"invoice_id": "test-123"}',
     1
   );
   ```