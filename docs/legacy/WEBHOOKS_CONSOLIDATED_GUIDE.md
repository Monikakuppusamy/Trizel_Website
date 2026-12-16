# Webhooks Consolidated Guide

## Table of Contents
1. [Overview](#overview)
2. [Webhook Types](#webhook-types)
3. [Local Development Setup](#local-development-setup)
4. [Production Setup](#production-setup)
5. [Webhook Handlers](#webhook-handlers)
6. [Troubleshooting](#troubleshooting)
7. [Security Considerations](#security-considerations)

## Overview

This document consolidates all webhook configurations and documentation for the Trizel platform. Webhooks are used to trigger various automated processes including email notifications, billing events, usage tracking, and system integrations.

### Webhook Endpoint
- **Local Development**: `http://host.docker.internal:3000/api/db/webhook`
- **Production**: `https://trizel.ai/api/db/webhook`

## Webhook Types

### 1. Account Management Webhooks

#### Account Deletion Webhook
- **Trigger**: `accounts_teardown`
- **Event**: `DELETE` on `public.accounts`
- **Purpose**: Clean up account data when an account is deleted
- **Handler**: `AccountWebhooksService.handleAccountDeletedWebhook()`

#### Team Invitations Webhook
- **Trigger**: `invitations_insert`
- **Event**: `INSERT` on `public.invitations`
- **Purpose**: Send invitation emails when users are invited to teams
- **Handler**: `AccountInvitationsWebhookService.handleInvitationWebhook()`

#### Subcontractor Invitations Webhook
- **Trigger**: `subcontractor_invitations_insert`
- **Event**: `INSERT` on `public.subcontractor_invitations`
- **Purpose**: Send invitation emails for subcontractor relationships
- **Handler**: `SubcontractorInvitationsWebhookService.handleSubcontractorInvitationWebhook()`

### 2. Billing & Subscription Webhooks

#### Subscription Deletion Webhook
- **Trigger**: `subscriptions_delete`
- **Event**: `DELETE` on `public.subscriptions`
- **Purpose**: Handle subscription cancellation and cleanup
- **Handler**: `BillingWebhooksService.handleSubscriptionDeletedWebhook()`

#### Subscription Request Status Webhook
- **Trigger**: `subscription_request_status_update`
- **Event**: `UPDATE` on `public.subscription_requests` (when status changes)
- **Purpose**: Handle subscription request approval/rejection notifications
- **Handler**: `BillingWebhooksService.handleSubscriptionRequestStatusWebhook()`

#### Billing Usage Events Webhook
- **Trigger**: `billing_usage_events_insert`
- **Event**: `INSERT` on `public.billing_usage_events`
- **Purpose**: Send email notifications for billing usage events
- **Handler**: `BillingUsageEventsWebhookService.handleBillingUsageEventWebhook()`

#### Billing Cycles Update Webhook
- **Trigger**: `billing_cycles_update`
- **Event**: `UPDATE` on `public.billing_cycles` (when status changes)
- **Purpose**: Handle billing cycle status changes
- **Handler**: `BillingWebhooksService.handleBillingCycleStatusWebhook()`

#### Metered Charges Webhook
- **Trigger**: `metered_charges_insert`
- **Event**: `INSERT` on `public.metered_charges`
- **Purpose**: Handle metered billing charge events
- **Handler**: `MeteredChargesWebhookService.handleMeteredChargeWebhook()`

### 3. Invoice Validation Webhooks

#### Invoice Insert Webhook
- **Trigger**: `invoice_validation_insert`
- **Event**: `INSERT` on `public.invoices`
- **Purpose**: Trigger invoice validation when new invoices are created
- **Handler**: `InvoiceValidationWebhookService.handleInvoiceInsertWebhook()`

#### Invoice Update Webhook
- **Trigger**: `invoice_validation_update`
- **Event**: `UPDATE` on `public.invoices` (when status, amount, or carrier changes)
- **Purpose**: Re-validate invoices when critical fields are updated
- **Handler**: `InvoiceValidationWebhookService.handleInvoiceUpdateWebhook()`

#### Line Item Changes Webhook
- **Trigger**: `line_item_validation_changes`
- **Event**: `INSERT`, `UPDATE`, or `DELETE` on `public.invoice_line_items`
- **Purpose**: Re-validate invoices when line items are modified
- **Handler**: `InvoiceValidationWebhookService.handleLineItemChangesWebhook()`

### 4. Rate Card Management Webhooks

#### Rate Card Approvals Webhook
- **Trigger**: `rate_card_approvals_insert`
- **Event**: `INSERT` on `public.rate_card_approvals`
- **Purpose**: Send approval notifications and update rate card status
- **Handler**: `RateCardApprovalWebhookService.handleRateCardApprovalWebhook()`

### 5. Usage Tracking Webhooks

#### Real-time Usage Events Webhook
- **Trigger**: `usage_realtime_events_insert`
- **Event**: `INSERT` on `public.usage_realtime_events`
- **Purpose**: Process real-time usage data for monitoring and billing
- **Handler**: `UsageEventsWebhookService.handleUsageEventWebhook()`

### 6. External Billing Provider Webhooks

#### Stripe Webhooks
- **Endpoint**: `/api/billing/stripe/webhook`
- **Purpose**: Handle Stripe subscription, payment, and invoice events
- **Handler**: `StripeWebhookHandlerService`

#### Lemon Squeezy Webhooks
- **Endpoint**: `/api/billing/lemon-squeezy/webhook`
- **Purpose**: Handle Lemon Squeezy subscription and order events
- **Handler**: `LemonSqueezyWebhookHandlerService`

### 7. Email Service Webhooks

#### Resend Email Ingestion Webhook
- **Endpoint**: `/api/email/ingest`
- **Purpose**: Process incoming emails for invoice processing
- **Handler**: `EmailIngestionWebhookService`

## Local Development Setup

### 1. Automatic Webhook Creation
Webhooks are automatically created when you run:
```bash
pnpm supabase:reset
```

### 2. Environment Variables
Create `.env.local`:
```bash
# Webhook Secret (for local development)
SUPABASE_WEBHOOK_SECRET=WEBHOOKSECRET

# Email Configuration (local)
EMAIL_FROM=noreply@localhost
EMAIL_PROVIDER=development
NEXT_PUBLIC_EMAIL_TESTING_MODE=true
```

### 3. Local Email Testing
- **Inbucket Web Interface**: http://localhost:54324
- **SMTP Port**: 54325
- **POP3 Port**: 54326

All emails are captured in Inbucket instead of being sent to real addresses.

## Production Setup

### 1. Generate Webhook Secret
```bash
openssl rand -hex 32
```

### 2. Environment Variables
Add to production environment:
```bash
SUPABASE_WEBHOOK_SECRET=your-generated-secret
CRON_SECRET=another-secure-secret
```

### 3. Create Webhooks in Supabase Dashboard

Navigate to **Database → Webhooks** and create the following webhooks:

#### Required Headers for All Webhooks
```json
{
  "Content-Type": "application/json",
  "X-Supabase-Event-Signature": "eZsYgCNbdBVZMfjQWvfM"
}
```

#### Webhook Configuration Template
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://trizel.ai/api/db/webhook`
- **Timeout**: 5000ms

### 4. Webhook List for Production

| Webhook Name | Table | Events | Purpose |
|--------------|-------|--------|---------|
| `accounts_teardown` | `accounts` | DELETE | Account cleanup |
| `invitations_insert` | `invitations` | INSERT | Team invitations |
| `subscriptions_delete` | `subscriptions` | DELETE | Subscription cleanup |
| `subcontractor_invitations_insert` | `subcontractor_invitations` | INSERT | Subcontractor invitations |
| `subscription_request_status_update` | `subscription_requests` | UPDATE | Request status changes |
| `billing_usage_events_insert` | `billing_usage_events` | INSERT | Usage notifications |
| `invoice_validation_insert` | `invoices` | INSERT | Invoice validation |
| `invoice_validation_update` | `invoices` | UPDATE | Invoice re-validation |
| `line_item_validation_changes` | `invoice_line_items` | INSERT/UPDATE/DELETE | Line item validation |
| `rate_card_approvals_insert` | `rate_card_approvals` | INSERT | Rate card approvals |
| `usage_realtime_events_insert` | `usage_realtime_events` | INSERT | Real-time usage |
| `metered_charges_insert` | `metered_charges` | INSERT | Metered billing |
| `billing_cycles_update` | `billing_cycles` | UPDATE | Billing cycle changes |

## Webhook Handlers

### Main Webhook Router
- **File**: `packages/database-webhooks/src/server/services/database-webhook-router.service.ts`
- **Purpose**: Routes webhook events to appropriate handlers based on table name

### Handler Services

#### Account Management
- `AccountWebhooksService` - Account deletion cleanup
- `AccountInvitationsWebhookService` - Team invitation emails
- `SubcontractorInvitationsWebhookService` - Subcontractor invitation emails

#### Billing
- `BillingWebhooksService` - Subscription and billing events
- `BillingUsageEventsWebhookService` - Usage event notifications
- `StripeWebhookHandlerService` - Stripe integration
- `LemonSqueezyWebhookHandlerService` - Lemon Squeezy integration

#### Invoice Processing
- `InvoiceValidationWebhookService` - Invoice validation logic
- `EmailIngestionWebhookService` - Email processing

#### Usage Tracking
- `UsageEventsWebhookService` - Real-time usage processing

## Webhook Payload Format

All database webhooks send payloads in this format:
```json
{
  "type": "INSERT|UPDATE|DELETE",
  "table": "table_name",
  "schema": "public",
  "record": {
    // New record data (for INSERT/UPDATE)
  },
  "old_record": {
    // Previous record data (for UPDATE/DELETE)
  }
}
```

## Security Considerations

### 1. Webhook Secret Validation
- All webhooks must include the `X-Supabase-Event-Signature` header
- The signature must match the configured webhook secret
- Invalid signatures result in 400 Bad Request responses

### 2. HTTPS Only
- Production webhooks must use HTTPS endpoints
- Local development uses HTTP for testing

### 3. Request Validation
- Webhook handlers validate the signature before processing
- Malformed requests are rejected with appropriate error codes

### 4. Rate Limiting
- Consider implementing rate limiting on webhook endpoints
- Monitor webhook delivery status in Supabase Dashboard

## Troubleshooting

### Common Issues

#### 1. Webhook Not Firing
- Check if webhook is enabled in Supabase Dashboard
- Verify RLS policies aren't preventing webhook access
- Check webhook URL is publicly accessible

#### 2. Signature Validation Errors
- Verify webhook secret matches between Supabase and application
- Check `X-Supabase-Event-Signature` header is present
- Ensure secret is properly configured in environment variables

#### 3. Webhook Timeouts
- Keep webhook handlers fast and efficient
- Implement async processing for long-running tasks
- Monitor webhook processing times

#### 4. Email Not Sending
- Check email provider configuration
- Verify webhook is triggering email services
- Check application logs for email service errors

### Debugging

#### Enable Webhook Logging
```typescript
// In webhook handler
console.log('Webhook received:', {
  table: body.table,
  type: body.type,
  record: body.record,
  timestamp: new Date().toISOString()
});
```

#### Monitor Webhook Health
1. Check Supabase Dashboard → Database → Webhooks for delivery status
2. Set up alerts for webhook failures
3. Log all webhook receipts and processing
4. Implement webhook retry logic for failed deliveries

### Testing

#### Local Testing
1. Trigger database events that should fire webhooks
2. Check Inbucket for email delivery
3. Verify webhook logs in application console
4. Test webhook signature validation

#### Production Testing
1. Create test records to trigger webhooks
2. Monitor webhook delivery in Supabase Dashboard
3. Check application logs for webhook processing
4. Verify email delivery to test addresses

## Migration Notes

### From Seed.sql to Production
- Seed.sql webhooks are for local development only
- Production webhooks must be created manually in Supabase Dashboard
- Webhook secrets should be different between environments
- Local webhooks use `host.docker.internal:3000` while production uses actual domain

### Webhook Maintenance
- Regularly review webhook configurations
- Update webhook secrets periodically
- Monitor webhook performance and delivery rates
- Remove unused webhooks to reduce overhead

## Related Documentation

- [Production Webhooks Setup](./PRODUCTION_WEBHOOKS_SETUP.md)
- [Webhook Email Setup](./WEBHOOK_EMAIL_SETUP.md)
- [Invoice Validation Workflow](./INVOICE_VALIDATION_WORKFLOW.md)
- [Billing Integration Guide](./BILLING_INTEGRATION_GUIDE.md) 