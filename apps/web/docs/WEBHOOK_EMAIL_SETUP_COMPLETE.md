# Complete Webhook and Email Setup Guide

## Table of Contents
1. [Local Development Setup](#local-development-setup)
2. [Production Webhook Setup](#production-webhook-setup)
3. [Email Configuration](#email-configuration)
4. [Creating Custom Email Templates](#creating-custom-email-templates)
5. [Testing Guide](#testing-guide)

## Local Development Setup

### 1. Supabase Local Webhooks

The webhooks are automatically created when you run migrations:

```bash
pnpm supabase:reset
```

This creates webhooks pointing to `http://host.docker.internal:3000/api/db/webhook`

### 2. Local Email Testing with Inbucket

Supabase includes Inbucket for local email testing:

- **Web Interface**: http://localhost:54324
- **View all emails**: No real emails are sent
- **Test email workflows**: See exactly what users would receive

### 3. Environment Variables for Local

`.env.local`:
```bash
# Webhook Secret
SUPABASE_DB_WEBHOOK_SECRET=WEBHOOKSECRET

# Email (local uses Inbucket automatically)
EMAIL_FROM=noreply@localhost
EMAIL_PROVIDER=development
```

## Production Webhook Setup

### Step 1: Generate Secrets

```bash
# Generate webhook secret
openssl rand -hex 32

# Generate cron secret
openssl rand -hex 32
```

### Step 2: Vercel Environment Variables

Add in Vercel Dashboard:
```bash
SUPABASE_DB_WEBHOOK_SECRET=your-webhook-secret
CRON_SECRET=your-cron-secret
RESEND_API_KEY=re_live_xxxxxxxxxxxxx
EMAIL_FROM=noreply@yourdomain.com
EMAIL_PROVIDER=resend
```

### Step 3: Create Webhooks in Supabase

Go to **Database → Webhooks** and create:

#### Invoice Insert Webhook
- **Name**: `invoice_validation_insert`
- **Table**: `invoices`
- **Events**: INSERT
- **URL**: `https://your-app.vercel.app/api/db/webhook`
- **Headers**: `Content-Type: application/json`
- **Secret**: Your webhook secret

#### Invoice Update Webhook
- **Name**: `invoice_validation_update`
- **Table**: `invoices`
- **Events**: UPDATE
- **URL**: Same as above
- **Secret**: Same as above

#### Line Items Webhook
- **Name**: `line_item_changes`
- **Table**: `invoice_line_items`
- **Events**: INSERT, UPDATE, DELETE
- **URL**: Same as above
- **Secret**: Same as above

## Email Configuration

### Using Resend (Recommended)

1. **Setup Resend**:
   - Sign up at [resend.com](https://resend.com)
   - Add and verify your domain
   - Create API key

2. **MakerKit Email Integration**:
   The email system is already configured. Just add your API key!

### Email Templates Structure

MakerKit uses React Email for templates:

```
packages/email-templates/src/
├── components/          # Reusable email components
│   ├── header.tsx
│   ├── footer.tsx
│   └── cta-button.tsx
├── emails/             # Email templates
│   ├── invite.email.tsx
│   ├── otp.email.tsx
│   └── account-delete.email.tsx
└── locales/           # Translations
    └── en/
        └── *.json
```

## Creating Custom Email Templates

### 1. Create Template for Invoice Validation

Create `/packages/email-templates/src/emails/invoice-validation.email.tsx`:

```tsx
import {
  Body,
  Head,
  Html,
  Link,
  Preview,
  Text,
  render,
} from '@react-email/components';

import { EmailContent } from '../components/content';
import { CtaButton } from '../components/cta-button';
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';

interface InvoiceValidationEmailProps {
  recipientName: string;
  invoiceNumber: string;
  discrepancyCount: number;
  totalSavings: number;
  reviewLink: string;
  productName: string;
}

export async function renderInvoiceValidationEmail(props: InvoiceValidationEmailProps) {
  const subject = `Action Required: ${props.discrepancyCount} discrepancies found in Invoice ${props.invoiceNumber}`;
  
  const html = await render(
    <Html>
      <Head />
      <Preview>{subject}</Preview>
      <Body>
        <EmailWrapper>
          <EmailHeader productName={props.productName} />
          
          <EmailHeading>
            Invoice Validation Alert
          </EmailHeading>
          
          <EmailContent>
            <Text>Hello {props.recipientName},</Text>
            
            <Text>
              Our automated validation system has identified <strong>{props.discrepancyCount} discrepancies</strong> in 
              invoice <strong>{props.invoiceNumber}</strong> with potential savings of 
              <strong> ${props.totalSavings.toFixed(2)}</strong>.
            </Text>
            
            <Text>
              Please review and resolve these discrepancies at your earliest convenience.
            </Text>
            
            <CtaButton href={props.reviewLink}>
              Review Discrepancies
            </CtaButton>
          </EmailContent>
          
          <EmailFooter productName={props.productName} />
        </EmailWrapper>
      </Body>
    </Html>
  );

  return { html, subject };
}
```

### 2. Create Email Service

Create `/apps/web/app/home/[account]/invoices/_lib/server/email.service.ts`:

```typescript
import { renderInvoiceValidationEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';

export async function sendInvoiceValidationEmail(params: {
  recipientEmail: string;
  recipientName: string;
  invoiceNumber: string;
  discrepancyCount: number;
  totalSavings: number;
  invoiceId: string;
  accountSlug: string;
}) {
  const mailer = await getMailer();
  
  const reviewLink = `${process.env.NEXT_PUBLIC_SITE_URL}/home/${params.accountSlug}/invoices/${params.invoiceId}`;
  
  const { html, subject } = await renderInvoiceValidationEmail({
    recipientName: params.recipientName,
    invoiceNumber: params.invoiceNumber,
    discrepancyCount: params.discrepancyCount,
    totalSavings: params.totalSavings,
    reviewLink,
    productName: 'Trizel AI',
  });
  
  return mailer.sendEmail({
    to: params.recipientEmail,
    from: process.env.EMAIL_FROM!,
    subject,
    html,
  });
}
```

## Testing Guide

### Local Testing

1. **Test Webhooks**:
   ```bash
   # Create a test invoice
   # Check logs for webhook execution
   pnpm dev
   ```

2. **View Emails**:
   - Go to http://localhost:54324
   - All emails appear here instantly
   - Click to view full content

3. **Test Validation Flow**:
   ```sql
   -- Insert test invoice in Supabase Studio
   INSERT INTO invoices (account_id, invoice_number, status, ...)
   VALUES (...);
   ```

### Production Testing

1. **Verify Webhooks**:
   - Supabase Dashboard → Database → Webhooks
   - Check "Recent Deliveries" tab
   - Look for successful 200 responses

2. **Monitor Cron Jobs**:
   - Vercel Dashboard → Functions → Logs
   - Filter by `/api/cron/validate-invoices`

3. **Email Testing**:
   - Use Resend dashboard to see sent emails
   - Check delivery status and opens

## Troubleshooting

### Webhook Issues

1. **401 Unauthorized**:
   - Check `SUPABASE_DB_WEBHOOK_SECRET` matches
   - Verify webhook signature in Supabase

2. **Webhook Not Firing**:
   - Check webhook is enabled in Supabase
   - Verify table and event selections
   - Check "Recent Deliveries" for errors

### Email Issues

1. **Emails Not Sending (Local)**:
   - Check http://localhost:54324
   - Emails should appear immediately

2. **Emails Not Sending (Production)**:
   - Verify `RESEND_API_KEY` is set
   - Check Resend dashboard for errors
   - Verify domain is configured

### Validation Not Running

1. **Check Cron Logs**:
   ```bash
   vercel logs --filter /api/cron/validate-invoices
   ```

2. **Manually Trigger**:
   ```bash
   curl -X GET https://your-app.vercel.app/api/cron/validate-invoices \
     -H "Authorization: Bearer YOUR_CRON_SECRET"
   ```

## Best Practices

1. **Security**:
   - Always verify webhook signatures
   - Use environment variables for secrets
   - Implement rate limiting

2. **Performance**:
   - Process webhooks quickly (< 5s)
   - Use background jobs for heavy work
   - Batch email sends

3. **Monitoring**:
   - Log all webhook events
   - Track email delivery rates
   - Monitor validation queue size

## Next Steps

1. **Enhanced Notifications**:
   - Add SMS notifications for urgent discrepancies
   - Create daily digest emails
   - Implement in-app notifications

2. **Webhook Optimization**:
   - Add retry logic
   - Implement dead letter queue
   - Add webhook event replay

3. **Email Improvements**:
   - A/B test email templates
   - Add email preferences
   - Track engagement metrics