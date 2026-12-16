# Webhook and Email Setup Guide

## Table of Contents
1. [Local Development Setup](#local-development-setup)
2. [Production Webhook Setup](#production-webhook-setup)
3. [Email Configuration](#email-configuration)
4. [Testing Guide](#testing-guide)

## Local Development Setup

### 1. Supabase Local Webhooks

The webhooks are automatically created when you run migrations in local development:

```bash
pnpm supabase:reset
```

This creates webhooks that point to `http://host.docker.internal:3000/api/db/webhook` for:
- Invoice inserts
- Invoice updates (status, amount, carrier changes)
- Line item changes (insert, update, delete)

### 2. Local Email Testing with Inbucket

Supabase local development includes Inbucket, a mock SMTP server:

- **Web Interface**: http://localhost:54324
- **SMTP Port**: 54325
- **POP3 Port**: 54326

All emails sent in local development are captured here instead of being sent to real addresses.

### 3. Environment Variables for Local Development

Create or update `.env.local`:

```bash
# Webhook Secret (for local development)
SUPABASE_DB_WEBHOOK_SECRET=WEBHOOKSECRET

# Email Configuration (local)
RESEND_API_KEY=re_development_key  # Not used locally
EMAIL_FROM=noreply@localhost
EMAIL_PROVIDER=development

# Optional: Override email behavior
NEXT_PUBLIC_EMAIL_TESTING_MODE=true
```

## Production Webhook Setup

### Step 1: Generate Webhook Secret

Generate a secure webhook secret:

```bash
openssl rand -hex 32
```

### Step 2: Add Environment Variables

In Vercel Dashboard, add:

```bash
SUPABASE_DB_WEBHOOK_SECRET=your-generated-secret
CRON_SECRET=another-secure-secret
```

### Step 3: Create Webhooks in Supabase Dashboard

1. Go to your Supabase project dashboard
2. Navigate to **Database → Webhooks**
3. Click **"Create Webhook"** for each of the following:

#### Webhook 1: Invoice Validation Insert
- **Name**: `invoice_validation_insert`
- **Table**: `invoices`
- **Events**: ☑️ INSERT
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://your-app.vercel.app/api/db/webhook`
- **Headers**:
  ```json
  {
    "Content-Type": "application/json"
  }
  ```
- **Secret**: Your generated webhook secret

#### Webhook 2: Invoice Validation Update
- **Name**: `invoice_validation_update`
- **Table**: `invoices`
- **Events**: ☑️ UPDATE
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://your-app.vercel.app/api/db/webhook`
- **Headers**: Same as above
- **Secret**: Same as above

#### Webhook 3: Line Item Changes
- **Name**: `line_item_validation_changes`
- **Table**: `invoice_line_items`
- **Events**: ☑️ INSERT ☑️ UPDATE ☑️ DELETE
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://your-app.vercel.app/api/db/webhook`
- **Headers**: Same as above
- **Secret**: Same as above

### Step 4: Update Webhook Handler

Update `/api/db/webhook/route.ts` to handle invoice webhooks:

```typescript
// Add to the existing webhook handler
if (payload.table === 'invoices') {
  await handleInvoiceWebhook(payload);
}

if (payload.table === 'invoice_line_items') {
  await handleLineItemWebhook(payload);
}
```

## Email Configuration

### 1. Resend Setup (Production)

#### Step 1: Configure Resend

1. Sign in to [Resend Dashboard](https://resend.com)
2. Add and verify your domain
3. Create API Key with `Send emails` permission

#### Step 2: Environment Variables

Add to Vercel:

```bash
RESEND_API_KEY=re_live_xxxxxxxxxxxxx
EMAIL_FROM=noreply@yourdomain.com
EMAIL_PROVIDER=resend
```

### 2. Email Templates

MakerKit uses React Email templates. Check existing templates:

<function_calls>
<invoke name="LS">
<parameter name="path">/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/email-templates/src