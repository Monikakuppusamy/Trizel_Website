# Rate Validation Engine Implementation Guide

## Overview

The Rate Validation Engine is a comprehensive system that automatically validates invoice line items against configured rate cards, identifies discrepancies, and provides tools for resolution. The system is designed to work in a serverless environment (Vercel) with Supabase as the backend.

## Architecture

### Core Components

1. **Database Schema** (`20250624120003_rate_validation_engine_schema.sql`)
   - `invoice_validation_results` - Stores overall validation results
   - `line_item_validations` - Stores individual line item validation details
   - `rate_matching_rules` - Configurable rules for matching invoice items to rate cards
   - `validation_config` - Account-level validation settings
   - `validation_queue` - Queue for pending validations
   - `validation_audit_log` - Audit trail for all validation actions

2. **Validation Service** (`rate-validation.service.ts`)
   - Core validation logic
   - Rate matching algorithms
   - Discrepancy detection
   - Confidence scoring

3. **Webhook Integration** (`/api/db/webhook`)
   - Real-time validation triggers
   - Processes invoice inserts/updates
   - Handles line item changes

4. **Cron Job** (`/api/cron/validate-invoices`)
   - Batch processing for pending validations
   - Runs every 5 minutes in production
   - Processes up to 10 invoices per run

5. **UI Components**
   - Invoice validation tab
   - Discrepancy resolution interface
   - Validation history viewer

## Features

### Automatic Validation Triggers

1. **Database Triggers**
   - Invoice insert → Queue for validation
   - Invoice update (status, amount, carrier) → Re-queue if needed
   - Line item changes → Re-validate parent invoice

2. **Webhook Processing**
   - Real-time processing for immediate feedback
   - Fallback to queue for reliability

3. **Batch Processing**
   - Cron job processes pending validations
   - Prevents overwhelming the system
   - Handles failures gracefully

### Rate Matching Algorithm

The system uses a sophisticated matching algorithm:

1. **Direct Matching**
   - Exact charge code match
   - Route matching (origin/destination)
   - Service scope validation

2. **Rule-Based Matching**
   - Charge code mappings
   - Description pattern matching
   - Custom business rules

3. **Confidence Scoring**
   - Route match: 40% weight
   - Charge code match: 30% weight
   - Amount proximity: 20% weight
   - UOM match: 10% weight

### Discrepancy Detection

- **Overcharge Detection**: Billed amount > Expected amount
- **Undercharge Detection**: Billed amount < Expected amount
- **Unmatched Items**: No matching rate found
- **Tolerance Settings**: Configurable per account

### Resolution Workflow

1. **Resolution Types**
   - Accept Billed: Keep the invoiced amount
   - Use Expected: Apply the rate card amount
   - Adjust Rate: Set a custom rate
   - Dispute: Flag for further investigation

2. **Approval Process**
   - Invite approvers via email
   - Track approval status
   - Audit trail for all actions

3. **Email Notifications**
   - Validation complete notifications
   - Discrepancy alerts
   - Resolution invitations

## Configuration

### Environment Variables

```bash
# Email Configuration
EMAIL_FROM=noreply@yourdomain.com
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_xxxxxxxxxxxxx

# Webhook Security
SUPABASE_DB_WEBHOOK_SECRET=your-webhook-secret

# Cron Security
CRON_SECRET=your-cron-secret

# Site URL
NEXT_PUBLIC_SITE_URL=https://your-app.com
```

### Database Configuration

1. **Validation Config**
   ```sql
   -- Set tolerance for an account
   UPDATE validation_config 
   SET 
     tolerance_percent = 5,
     tolerance_fixed = 10,
     auto_approve_threshold = 100
   WHERE account_id = 'xxx';
   ```

2. **Matching Rules**
   ```sql
   -- Add charge code mapping rule
   INSERT INTO rate_matching_rules (
     account_id,
     rule_name,
     rule_type,
     match_config,
     priority
   ) VALUES (
     'account-id',
     'Ocean Freight Mapping',
     'charge_code',
     '{"charge_code_mapping": {"INV_CODE_1": ["RATE_CODE_1", "RATE_CODE_2"]}}',
     10
   );
   ```

## API Endpoints

### Webhook Endpoint
```
POST /api/db/webhook
Headers:
  - X-Supabase-Event-Signature: webhook-secret
Body: Supabase webhook payload
```

### Cron Endpoint
```
GET /api/cron/validate-invoices
Headers:
  - Authorization: Bearer {CRON_SECRET}
```

## Usage Guide

### 1. Initial Setup

```bash
# Run migrations
pnpm supabase:web:reset

# Generate types
pnpm supabase:web:typegen
```

### 2. Configure Webhooks (Production)

In Supabase Dashboard:
1. Go to Database → Webhooks
2. Create webhooks for:
   - `invoices` table (INSERT, UPDATE)
   - `invoice_line_items` table (INSERT, UPDATE, DELETE)
3. Point to: `https://your-app.vercel.app/api/db/webhook`
4. Add secret in headers

### 3. Configure Cron Job (Production)

In `vercel.json`:
```json
{
  "crons": [
    {
      "path": "/api/cron/validate-invoices",
      "schedule": "*/5 * * * *"
    }
  ]
}
```

### 4. Set Environment Variables

In Vercel Dashboard:
- Add all required environment variables
- Ensure CRON_SECRET is set for cron authentication

## Testing

### Local Testing

1. **Test Webhook**
   ```bash
   # Insert test invoice
   # Check logs for validation
   pnpm dev
   ```

2. **Test Email (Inbucket)**
   - Visit http://localhost:54324
   - All emails appear here

3. **Manual Validation**
   ```typescript
   // In your test file
   const service = createRateValidationService(client);
   await service.validateInvoice(invoiceId, accountId);
   ```

### Production Testing

1. **Monitor Webhooks**
   - Supabase Dashboard → Webhooks → Recent Deliveries
   - Check for 200 responses

2. **Monitor Cron Jobs**
   - Vercel Dashboard → Functions → Logs
   - Filter by `/api/cron/validate-invoices`

3. **Check Emails**
   - Resend Dashboard → Emails
   - Verify delivery status

## Troubleshooting

### Common Issues

1. **Validation Not Running**
   - Check webhook delivery in Supabase
   - Verify cron job is enabled in Vercel
   - Check validation_queue table

2. **Email Not Sending**
   - Verify RESEND_API_KEY is set
   - Check Resend dashboard for errors
   - Ensure EMAIL_FROM domain is verified

3. **Rate Matching Failures**
   - Check rate_matching_rules configuration
   - Verify rate card dates are valid
   - Review charge code mappings

### Debug Queries

```sql
-- Check pending validations
SELECT * FROM validation_queue WHERE status = 'pending';

-- Check validation results
SELECT * FROM invoice_validation_results 
WHERE invoice_id = 'xxx'
ORDER BY created_at DESC;

-- Check line item details
SELECT * FROM line_item_validations
WHERE validation_result_id = 'xxx';

-- View audit log
SELECT * FROM validation_audit_log
WHERE invoice_id = 'xxx'
ORDER BY created_at DESC;
```

## Performance Optimization

1. **Database Indexes**
   - All foreign keys are indexed
   - Composite indexes on frequently queried columns
   - Partial indexes for active records

2. **Batch Processing**
   - Process multiple invoices in parallel
   - Limit to 10 per cron run to avoid timeouts
   - Use database functions for complex queries

3. **Caching**
   - Rate cards cached during validation
   - Matching rules cached per account

## Security Considerations

1. **Row Level Security**
   - All tables have RLS enabled
   - Policies ensure account isolation
   - Admin operations require proper permissions

2. **Webhook Security**
   - Signature verification on all webhooks
   - Secret rotation recommended quarterly

3. **Data Privacy**
   - No PII in logs
   - Audit trail tracks user actions
   - Email addresses validated before sending

## Future Enhancements

1. **Machine Learning**
   - Pattern recognition for better matching
   - Anomaly detection for unusual charges
   - Predictive analytics for cost savings

2. **Advanced Features**
   - Bulk validation UI
   - Rate card versioning improvements
   - Multi-currency support enhancements

3. **Integrations**
   - ERP system connectors
   - Automated dispute management
   - Financial reporting dashboards