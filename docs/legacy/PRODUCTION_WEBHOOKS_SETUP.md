# Production Webhooks Setup Guide

This document outlines all the webhooks that need to be configured in the production environment for the Trizel platform.

## Overview

Webhooks are used to trigger various automated processes in the platform, including:
- Sending invitation emails
- Processing subscription changes
- Tracking usage events
- Handling account deletions
- Processing incoming invoice emails

## Webhook Endpoint

All webhooks should point to the following endpoint:
```
https://trizel.ai/api/db/webhook
```

## Required Webhooks

### 1. Team Invitations Webhook
**Table**: `invitations`  
**Events**: INSERT  
**Description**: Sends invitation emails when new team members are invited

**Configuration**:
- Name: `webhook_on_invitations_insert`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

### 2. Subscriptions Webhook
**Table**: `subscriptions`  
**Events**: DELETE  
**Description**: Handles subscription cleanup when subscriptions are deleted

**Configuration**:
- Name: `webhook_on_subscriptions_delete`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

### 3. Accounts Webhook
**Table**: `accounts`  
**Events**: DELETE  
**Description**: Handles account cleanup and related data when accounts are deleted

**Configuration**:
- Name: `webhook_on_accounts_delete`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

### 4. Subcontractor Invitations Webhook
**Table**: `subcontractor_invitations`  
**Events**: INSERT  
**Description**: Sends invitation emails to partner network (subcontractor) companies

**Configuration**:
- Name: `webhook_on_subcontractor_invitations_insert`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

### 5. Subscription Requests Webhook
**Table**: `subscription_requests`  
**Events**: UPDATE  
**Description**: Triggers when subscription requests are approved (status changes to 'approved')

**Configuration**:
- Name: `webhook_on_subscription_requests_update`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

### 6. Billing Usage Events Webhook
**Table**: `billing_usage_events`  
**Events**: INSERT  
**Description**: Processes usage events for metered billing and usage alerts

**Configuration**:
- Name: `webhook_on_billing_usage_events_insert`
- Method: POST
- URL: `https://trizel.ai/api/db/webhook`
- Headers:
  ```json
  {
    "x-webhook-secret": "your-webhook-secret",
    "Content-Type": "application/json"
  }
  ```

## Setup Instructions

### Step 1: Generate Webhook Secret

Generate a secure webhook secret for production:
```bash
openssl rand -hex 32
```

### Step 2: Set Environment Variables

Add the webhook secret to your production environment:
```env
WEBHOOK_SECRET=your-generated-secret
```

### Step 3: Create Webhooks in Supabase Dashboard

1. Go to your Supabase Dashboard
2. Navigate to Database → Webhooks
3. Click "Create new webhook"
4. For each webhook listed above:
   - Enter the webhook name
   - Select the appropriate table
   - Choose the event type(s)
   - Enter the webhook URL
   - Add the required headers (including your webhook secret)
   - Enable the webhook

### Step 4: Test Webhooks

After creating each webhook, test it by:
1. Creating/updating/deleting a record in the respective table
2. Checking your application logs to ensure the webhook was received
3. Verifying the expected action occurred (email sent, data processed, etc.)

## Security Considerations

1. **Webhook Secret**: Always use a strong, unique webhook secret for production
2. **HTTPS Only**: Ensure your webhook endpoint uses HTTPS
3. **Request Validation**: The webhook handler validates the `x-webhook-secret` header
4. **Rate Limiting**: Consider implementing rate limiting on your webhook endpoint
5. **Error Handling**: Webhooks should handle errors gracefully and retry if needed

## Monitoring

Monitor webhook health by:
1. Checking Supabase Dashboard → Database → Webhooks for delivery status
2. Setting up alerts for webhook failures
3. Logging all webhook receipts and processing in your application
4. Implementing webhook retry logic for failed deliveries

## Troubleshooting

### Common Issues

1. **Webhook not firing**
   - Check if the webhook is enabled in Supabase Dashboard
   - Verify the table and event type are correct
   - Check if RLS policies are preventing the webhook from seeing the data

2. **Authentication errors**
   - Verify the webhook secret matches between Supabase and your application
   - Ensure headers are correctly formatted

3. **Network errors**
   - Verify your webhook endpoint is publicly accessible
   - Check if your domain has proper SSL certificates
   - Review firewall/security group settings

### Debug Mode

For debugging, you can temporarily log webhook payloads:
```typescript
// In your webhook handler
console.log('Webhook received:', {
  table: body.table,
  type: body.type,
  record: body.record
});
```

## Webhook Payload Format

All webhooks send a payload in this format:
```json
{
  "type": "INSERT" | "UPDATE" | "DELETE",
  "table": "table_name",
  "record": { /* new record data */ },
  "old_record": { /* previous record data (UPDATE/DELETE only) */ },
  "schema": "public"
}
```

## External Webhooks (Email Service)

### Email Ingestion Webhook (Resend)
**Service**: Resend Email Service  
**Endpoint**: `/api/email/ingest`  
**Description**: Processes incoming emails sent to `invoices+<account_slug>@trizel.ai`

**Resend Configuration**:
1. Set up email routing rule in Resend dashboard:
   - Pattern: `invoices+*@trizel.ai`
   - Webhook URL: `https://trizel.ai/api/email/ingest`
   - Method: POST
   
2. Configure webhook signing secret:
   ```env
   NEXT_RESEND_WEBHOOK_SECRET=your-resend-webhook-secret
   ```

3. Required additional environment variables:
   ```env
   NEXT_GEMINI_API_KEY=your-gemini-api-key  # For AI invoice parsing
   ```

**Email Processing Flow**:
1. Customer sends invoice to `invoices+abc-logistics@trizel.ai`
2. Resend receives email and triggers webhook
3. Webhook handler (`/api/email/ingest`) saves email to database
4. Supabase Edge Function (`process-incoming-emails`) processes the email:
   - Extracts invoice data using Gemini AI
   - Creates draft invoice in the system
   - Stores attachments

**Note**: You'll also need to:
- Deploy the `process-incoming-emails` Supabase Edge Function
- Set up a cron job to trigger the edge function periodically

## Features That Don't Use Webhooks

The following features send emails directly from the application code without webhooks:

### Outbound Invoice Emails
- **Invoice Approval Requests** - Emails sent when approval is requested
- **Invoice Validation Reports** - Emails sent after validation completes
- **Invoice Status Updates** - Emails sent when invoice status changes

These are handled synchronously within the application to ensure immediate delivery and better error handling.

## Notes

- Webhooks are critical for email notifications and automated processes
- Missing webhooks will result in emails not being sent and some features not working
- Always test webhooks in a staging environment before production
- Keep webhook endpoints simple and fast to avoid timeouts
- Consider using a queue system for heavy processing tasks
- Invoice-related emails are sent directly without webhooks for better reliability