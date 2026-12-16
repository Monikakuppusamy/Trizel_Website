# Invoice Validation Workflow

## Overview

The invoice validation system automatically validates invoices against configured rate cards when they are ingested into the system. This document explains how the validation workflow operates in a serverless environment (Vercel).

## Automatic Validation Triggers

### 1. Database Triggers (Already Implemented)

When an invoice is inserted or updated, PostgreSQL triggers automatically create a "pending" validation record:

```sql
-- Triggers on invoice insert
CREATE TRIGGER queue_validation_on_invoice_insert
    AFTER INSERT ON public.invoices
    FOR EACH ROW
    EXECUTE FUNCTION public.queue_invoice_validation();

-- Triggers on invoice update (status changes, amount changes, etc.)
CREATE TRIGGER queue_validation_on_invoice_update
    AFTER UPDATE ON public.invoices
    FOR EACH ROW
    WHEN (conditions...)
    EXECUTE FUNCTION public.queue_invoice_validation();
```

### 2. Processing Methods

#### A. Vercel Cron Jobs (Recommended for Production)

**Configuration**: `vercel.json`
```json
{
  "crons": [
    {
      "path": "/api/cron/validate-invoices",
      "schedule": "*/5 * * * *"  // Runs every 5 minutes
    }
  ]
}
```

**Endpoint**: `/api/cron/validate-invoices`
- Fetches up to 10 pending validations
- Processes them in parallel
- Updates validation status
- Runs every 5 minutes (configurable)

#### B. Supabase Webhooks (Real-time Processing)

**Endpoint**: `/api/db/webhook`
- Receives real-time notifications when invoices are created/updated
- Can trigger immediate validation for high-priority invoices
- Queues regular invoices for batch processing

#### C. Manual API Endpoint

**Endpoint**: `/api/invoices/validate`
- Can be called programmatically after invoice ingestion
- Supports immediate validation or queuing
- Useful for integration with external systems

## Validation Process Flow

```mermaid
graph TD
    A[Invoice Ingested] --> B{Database Trigger}
    B --> C[Create Pending Validation]
    C --> D{Processing Method}
    D -->|Cron Job| E[Batch Process Every 5 min]
    D -->|Webhook| F[Immediate for High Priority]
    D -->|API Call| G[On-Demand Validation]
    E --> H[Validation Service]
    F --> H
    G --> H
    H --> I[Match Against Rate Cards]
    I --> J[Calculate Discrepancies]
    J --> K[Save Results]
    K --> L[Update Invoice Status]
```

## Discrepancy Resolution Workflow

### 1. Detection
- Validation identifies discrepancies between invoiced and expected rates
- Results are stored with confidence scores and match details

### 2. Notification (To Be Implemented)
- Account managers receive notifications about discrepancies
- Email alerts for high-value discrepancies
- Dashboard notifications

### 3. Resolution Process

#### A. Review by Account Manager
1. View validation results in invoice detail page
2. Review each discrepancy with match details
3. Choose resolution action:
   - Accept billed amount
   - Use expected rate
   - Adjust to custom rate
   - Dispute the charge

#### B. Approval Workflow (Partially Implemented)
1. Account Manager can invite approvers via `inviteApproversAction`
2. Approvers receive email with link to review
3. Approvers can approve/reject resolutions
4. Final approval updates invoice status

### 4. Resolution Actions

**Server Actions Available**:
- `resolveLineItemAction` - Resolve individual line item
- `inviteApproversAction` - Invite approvers to review
- `completeResolutionAction` - Finalize all resolutions

## Configuration Requirements

### Environment Variables

```env
# Webhook Security
SUPABASE_DB_WEBHOOK_SECRET=your-webhook-secret

# Cron Job Security (Set in Vercel Dashboard)
CRON_SECRET=your-cron-secret

# Optional: High Priority Threshold
HIGH_PRIORITY_INVOICE_THRESHOLD=10000
```

### Supabase Setup

1. **Enable Webhooks** in Supabase Dashboard:
   - Go to Database > Webhooks
   - Create webhook for `invoices` table (INSERT, UPDATE)
   - Create webhook for `invoice_line_items` table (ALL)
   - Set endpoint to `https://your-domain.vercel.app/api/db/webhook`

2. **Enable Required Extensions**:
   ```sql
   CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
   CREATE EXTENSION IF NOT EXISTS "pg_cron"; -- For self-hosted only
   ```

## Performance Considerations

### Serverless Limitations
- Function timeout: 10 seconds (Pro: 60 seconds)
- Memory: 1024 MB default (configurable)
- Concurrent executions: 1000 (Pro: higher)

### Optimization Strategies

1. **Batch Processing**:
   - Process max 10 invoices per cron run
   - Use parallel processing with `Promise.allSettled`

2. **Priority Queue**:
   - High-value invoices get immediate validation
   - Regular invoices processed in batches

3. **Caching**:
   - Rate cards cached in memory during validation run
   - Reduces database queries

## Monitoring

### Metrics to Track
- Pending validation queue size
- Average validation duration
- Success/failure rates
- Discrepancy detection rate

### Logging
All validation activities are logged with structured logging:
```typescript
logger.info({
  invoiceId,
  accountId,
  duration,
  matched,
  discrepancies,
}, 'Invoice validation completed');
```

## Future Enhancements

1. **Email Notifications**:
   - Integrate with email service for approver notifications
   - Daily digest of validation results

2. **Machine Learning**:
   - Improve rate matching with ML models
   - Predict likely discrepancies

3. **Bulk Operations**:
   - Validate multiple invoices in UI
   - Bulk resolution actions

4. **Integration APIs**:
   - Webhook for external systems
   - REST API for validation status

## Troubleshooting

### Common Issues

1. **Validations Not Running**:
   - Check cron job logs in Vercel dashboard
   - Verify CRON_SECRET is set
   - Check Supabase webhook delivery status

2. **No Rate Cards Found**:
   - Ensure rate cards are configured for the carrier
   - Check date validity of rate cards
   - Verify lane pairs match invoice routes

3. **Performance Issues**:
   - Reduce batch size in cron job
   - Increase function memory in vercel.json
   - Optimize database queries with indexes