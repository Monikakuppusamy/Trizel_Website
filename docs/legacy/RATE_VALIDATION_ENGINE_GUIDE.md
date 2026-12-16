# 📊 Rate Validation Engine Guide

## Overview

The Rate Validation Engine is InAudit's core feature that automatically validates freight invoices against contracted rate cards to detect billing discrepancies. This guide explains how to use and test the validation engine.

## 🚀 Quick Start

### 1. Load Sample Data

The system includes sample invoices with intentional discrepancies for testing:

```bash
# Load the validation sample data
psql -h localhost -p 54322 -U postgres -d postgres -f apps/web/supabase/seed_validation_data.sql
```

This creates 4 test invoices:
- **INV-VAL-001**: Multiple overcharges ($230 total discrepancy)
- **INV-VAL-002**: Perfectly matches rate card
- **INV-VAL-003**: Mixed (undercharge + overcharge)
- **INV-VAL-004**: No matching rate card

### 2. Import Rate Cards

Use the sample rate cards file to populate rates:

```bash
# Navigate to the rate cards page
http://localhost:3000/home/makerkit/rate-cards

# Click "Import from Excel" and upload:
csv_templates/sample_rate_cards_2.csv
```

## 📋 How It Works

### Validation Process

1. **Invoice Creation/Update** → Automatic validation trigger
2. **Rate Matching** → Find applicable rate cards by:
   - Carrier
   - Route (origin/destination)
   - Service scope (PORT_TO_PORT, DOOR_TO_DOOR, etc.)
   - Date validity

3. **Line Item Analysis** → For each charge:
   - Match charge code
   - Compare rates
   - Calculate discrepancies
   - Assign confidence score

4. **Results Generation** → Summary with:
   - Total savings identified
   - Discrepancy count
   - Confidence score
   - Line-by-line analysis

### Confidence Scoring

The engine uses weighted criteria:
- **40%** - Route match (origin/destination)
- **30%** - Charge code match
- **20%** - Amount proximity
- **10%** - Unit of measure match

## 🧪 Testing the Engine

### View Invoice with Validation

1. Navigate to Invoices: `http://localhost:3000/home/makerkit/invoices`
2. Click on any invoice (e.g., INV-VAL-001)
3. Click the **"Rate Validation"** tab
4. Click **"Validate Invoice"** button

### Expected Results

#### For INV-VAL-001 (Overcharged):
```
Total Savings: $230.00
Discrepancies: 3
Confidence: 85%

Line Items:
- Basic Ocean Freight: Invoiced $1,350 vs Expected $1,200 (+$150)
- Bunker Adjustment: Invoiced $425 vs Expected $350 (+$75)
- Terminal Handling: Invoiced $275 vs Expected $275 (✓ Match)
- Final Delivery: Invoiced $225 vs Expected $220 (+$5)
- Special Handling: No matching rate (Unmatched)
```

#### For INV-VAL-002 (Correct):
```
Total Savings: $0.00
Discrepancies: 0
Confidence: 95%

All line items match rate card exactly ✓
```

## 🛠️ Configuration

### Matching Rules

Create custom matching rules in the database:

```sql
-- Example: Map invoice charge codes to rate card codes
INSERT INTO public.rate_matching_rules (
    account_id,
    rule_name,
    rule_type,
    priority,
    match_config
) VALUES (
    'your-account-id',
    'Ocean Freight Mapping',
    'charge_code',
    100,
    '{
        "charge_code_mapping": {
            "OCEAN_FRT": ["2001", "2002"],
            "FUEL_ADJ": ["2004"]
        },
        "tolerance": {
            "rate_variance_percent": 5,
            "amount_variance_fixed": 10
        }
    }'::jsonb
);
```

### Validation Exceptions

Handle known exceptions:

```sql
-- Example: Allow higher rates for expedited shipments
INSERT INTO public.validation_exceptions (
    account_id,
    exception_type,
    carrier_id,
    exception_reason,
    override_config
) VALUES (
    'your-account-id',
    'carrier',
    'carrier-id',
    'Expedited service premium rates',
    '{
        "custom_tolerance_percent": 15,
        "auto_approve": false
    }'::jsonb
);
```

## 📊 Validation States

### Invoice Level
- **pending** - Waiting for validation
- **in_progress** - Currently validating
- **completed** - Validation done
- **failed** - Validation error
- **outdated** - Invoice changed after validation

### Line Item Level
- **matched** - Rate matches within tolerance
- **discrepancy** - Rate mismatch detected
- **unmatched** - No matching rate found
- **manual_review** - Requires human review

## 🔍 Troubleshooting

### Common Issues

1. **No validation results showing**
   - Check if rate cards are loaded
   - Verify invoice has line items
   - Check browser console for errors

2. **Low confidence scores**
   - Verify route codes match between invoice and rate card
   - Check charge code mappings
   - Review tolerance settings

3. **All items showing as unmatched**
   - Confirm carrier matches
   - Check date validity of rate cards
   - Verify location codes are correct

### Debug Mode

Enable detailed logging:

```typescript
// In rate-validation.service.ts
const logger = await getLogger();
logger.setLevel('debug');
```

## 📈 Performance Tips

1. **Index Optimization**
   - Indexes are pre-created on key columns
   - Monitor slow queries with EXPLAIN ANALYZE

2. **Batch Processing**
   ```typescript
   // Validate multiple invoices
   const invoiceIds = ['id1', 'id2', 'id3'];
   await queueBatchValidation(accountId, invoiceIds);
   ```

3. **Caching**
   - Rate cards are cached during validation session
   - Clear cache after rate updates

## 🎯 Best Practices

1. **Rate Card Management**
   - Keep rate cards up-to-date
   - Use consistent charge codes
   - Set appropriate validity dates

2. **Validation Frequency**
   - Auto-validate on invoice upload
   - Re-validate after rate card updates
   - Schedule periodic bulk validations

3. **Exception Handling**
   - Document all exceptions
   - Review exceptions quarterly
   - Update matching rules based on patterns

## 📊 Reporting

Access validation metrics:

```sql
-- Account validation summary
SELECT * FROM public.validation_dashboard 
WHERE account_id = 'your-account-id';

-- Recent validations
SELECT 
    i.invoice_number,
    ivr.total_discrepancies,
    ivr.total_savings_amount,
    ivr.validation_completed_at
FROM public.invoice_validation_results ivr
JOIN public.invoices i ON ivr.invoice_id = i.id
WHERE ivr.account_id = 'your-account-id'
ORDER BY ivr.validation_completed_at DESC
LIMIT 10;
```

## 🔗 API Integration

### Trigger Validation

```typescript
import { validateInvoiceAction } from '@/app/home/[account]/invoices/_lib/server/validation-actions';

// Validate single invoice
const result = await validateInvoiceAction({
  invoiceId: 'invoice-uuid',
  accountId: 'account-uuid'
});

if (result.success) {
  console.log('Validation completed:', result.data);
}
```

### Get Results

```typescript
import { getValidationResultAction } from '@/app/home/[account]/invoices/_lib/server/validation-actions';

const result = await getValidationResultAction({
  invoiceId: 'invoice-uuid'
});

if (result.success) {
  const { 
    total_discrepancies,
    total_savings_amount,
    line_item_validations 
  } = result.data;
}
```

## 🚀 Next Steps

1. **Customize Matching Rules** - Tailor validation to your specific needs
2. **Set Up Notifications** - Alert on high-value discrepancies
3. **Generate Reports** - Export validation results for disputes
4. **Integrate Workflows** - Connect to approval processes

For more information, see the [technical documentation](SETUP_COMPLETE.md#rate-validation-engine---completed).