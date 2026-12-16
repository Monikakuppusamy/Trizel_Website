# Enhanced Invoice Extraction Feature Flag

## Overview

The `enableEnhancedInvoiceExtraction` feature flag allows administrators to toggle the display of enhanced invoice extraction features without code changes.

## Configuration

### Environment Variable

Add to your `.env` or `.env.local` file:

```bash
# Enable enhanced invoice extraction features
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=true
```

### Default Behavior

- **Default Value**: `true` (feature enabled)
- **Location**: `/apps/web/config/feature-flags.config.ts`

## What This Flag Controls

When `enableEnhancedInvoiceExtraction` is `true`, the invoice detail page displays:

1. **Tax Summary Card**
   - Total before tax
   - Tax amount (GST/VAT)
   - Taxable vs non-taxable amounts
   - Tax breakdown visualization

2. **Multi-Currency Line Items**
   - Currency-specific line items
   - Exchange rate formulas
   - Subtotals per currency
   - Grand total in base currency

3. **Voyage Details Card**
   - Vessel name and voyage number
   - HAWB/MAWB (air freight)
   - HBL/MBL (sea freight)

4. **Route Timeline Card**
   - Origin and destination ports
   - Location codes
   - Departure and arrival dates
   - Service scope badges

5. **Purchase Orders List**
   - PO numbers as clickable badges
   - Copy-to-clipboard functionality

6. **Container Details Grid**
   - Container numbers
   - Seal numbers
   - Container types and sizes

## Usage in Code

### Import the Feature Flag

```typescript
import featuresFlagConfig from '~/config/feature-flags.config';
```

### Check the Flag

```typescript
if (featuresFlagConfig.enableEnhancedInvoiceExtraction) {
  // Render enhanced components
}
```

### Example in Invoice Detail Page

```typescript
import featuresFlagConfig from '~/config/feature-flags.config';
import { hasAnyEnhancedData } from '../_lib/schemas/enhanced-extracted-data.schema';

function InvoiceDetailView({ invoice }) {
  const extractedData = invoice.extracted_data;

  // Only show enhanced data if:
  // 1. Feature flag is enabled
  // 2. Invoice has enhanced data
  const showEnhancedData =
    featuresFlagConfig.enableEnhancedInvoiceExtraction &&
    hasAnyEnhancedData(extractedData);

  return (
    <div>
      {/* Basic invoice data (always shown) */}
      <BasicInvoiceInfo invoice={invoice} />

      {/* Enhanced data (conditionally shown) */}
      {showEnhancedData && (
        <div>
          {hasTaxBreakdown(extractedData) && (
            <TaxSummaryCard
              taxBreakdown={extractedData.tax_breakdown}
              currency={extractedData.currency}
            />
          )}

          {hasMultiCurrency(extractedData) && (
            <MultiCurrencyLineItems
              lineItems={extractedData.line_items}
              baseCurrency={extractedData.currency}
            />
          )}

          {/* ... other enhanced components */}
        </div>
      )}
    </div>
  );
}
```

## Use Cases

### 1. Gradual Rollout

Enable the feature for testing while keeping it hidden from production users:

```bash
# Staging environment
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=true

# Production environment
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=false
```

### 2. A/B Testing

Toggle the feature on/off to measure user engagement with enhanced data:

```typescript
// Track feature usage
if (featuresFlagConfig.enableEnhancedInvoiceExtraction) {
  analytics.track('enhanced_extraction_viewed', {
    invoice_id: invoice.id,
    has_tax_breakdown: hasTaxBreakdown(extractedData),
    has_multi_currency: hasMultiCurrency(extractedData),
  });
}
```

### 3. Temporary Disable

If AI extraction quality degrades, quickly disable enhanced features:

```bash
# Temporarily disable if extraction quality issues
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=false
```

### 4. Customer-Specific Configuration

For multi-tenant setups, combine with account-level settings:

```typescript
const accountSettings = await getAccountSettings(accountId);

const showEnhancedData =
  featuresFlagConfig.enableEnhancedInvoiceExtraction &&
  accountSettings.enableAdvancedInvoiceFeatures &&
  hasAnyEnhancedData(extractedData);
```

## Important Notes

### Backward Compatibility

- **The feature flag does NOT affect data extraction**
- AI will continue to extract enhanced data regardless of flag setting
- Flag only controls UI display of extracted data
- Old invoices without enhanced data will work correctly with flag on or off

### Data Persistence

- Enhanced data is always saved to the database when extracted
- Flag change does not trigger data migration
- Disabling the flag hides UI components but preserves data

### Performance

- Feature flag check is very fast (simple boolean)
- No performance impact from enabling/disabling
- Components use conditional rendering (React's built-in optimization)

## Testing the Feature Flag

### Test with Flag Enabled

```bash
# .env.local
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=true
```

1. Upload invoice with enhanced data
2. Verify all enhanced components render
3. Check for proper data display

### Test with Flag Disabled

```bash
# .env.local
NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION=false
```

1. View same invoice
2. Verify enhanced components are hidden
3. Confirm basic invoice data still displays

### Test Backward Compatibility

With flag enabled:
1. View old invoice (pre-enhanced extraction)
2. Verify no enhanced components render (no data)
3. Confirm no errors or visual artifacts

## Troubleshooting

### Enhanced Data Not Showing (Flag Enabled)

Check in order:

1. **Flag actually enabled?**
   ```typescript
   console.log(featuresFlagConfig.enableEnhancedInvoiceExtraction); // Should be true
   ```

2. **Invoice has enhanced data?**
   ```typescript
   console.log(hasAnyEnhancedData(extractedData)); // Should be true
   ```

3. **Data properly extracted?**
   ```typescript
   console.log(invoice.extracted_data);
   // Check for tax_breakdown, voyage_details, etc.
   ```

### Components Still Showing (Flag Disabled)

- Check environment variable is set correctly
- Restart development server after changing `.env` file
- Clear Next.js cache: `rm -rf .next`

## Migration Guide

### Before Feature Flag (Old Code)

```typescript
// Always show enhanced components
{hasTaxBreakdown(extractedData) && (
  <TaxSummaryCard taxBreakdown={extractedData.tax_breakdown} />
)}
```

### After Feature Flag (New Code)

```typescript
// Conditionally show based on flag
{featuresFlagConfig.enableEnhancedInvoiceExtraction &&
  hasTaxBreakdown(extractedData) && (
    <TaxSummaryCard taxBreakdown={extractedData.tax_breakdown} />
  )}
```

## Related Documentation

- Feature Flags Config: `/apps/web/config/feature-flags.config.ts`
- Type Guards: `/apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts`
- Invoice Detail Page: `/apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`

## Changelog

- **2025-11-22**: Feature flag added as part of Task Group 8 (Backward Compatibility)
- Default value: `true` (enabled)
- Purpose: Allow toggling enhanced features for testing, rollout, and A/B testing
