# Invoice Enhanced Data Extraction

## Overview

The Invoice Enhanced Data Extraction feature extends Trizel's existing Gemini AI-powered invoice processing system to capture comprehensive freight invoice data beyond basic fields. This includes tax breakdowns, multi-currency line items with exchange rates, voyage/vessel details, route information, purchase orders, and container details.

## Table of Contents

1. [Architecture](#architecture)
2. [Enhanced Data Fields](#enhanced-data-fields)
3. [AI Extraction Process](#ai-extraction-process)
4. [Data Structure](#data-structure)
5. [UI Components](#ui-components)
6. [Developer Guide](#developer-guide)
7. [User Guide](#user-guide)
8. [Troubleshooting](#troubleshooting)
9. [Testing](#testing)

---

## Architecture

### System Flow

```
Invoice Upload → Background Processing → AI Extraction → Enhanced Data Display
     ↓                    ↓                    ↓                    ↓
  Storage          Batch Processor        Gemini API        Enhanced Components
   (PDF)          (5 at a time)       (2.5 Flash Model)    (Tax, Currency, etc.)
```

### Integration Points

1. **Upload Phase**: Invoices uploaded to Supabase Storage with `status='received'`
2. **Background Processing**: `process-pending-invoices` Edge Function batches invoices
3. **AI Extraction**: `process-invoice` Edge Function sends PDF to Gemini AI
4. **Data Storage**: Enhanced data stored in `invoices.extracted_data` JSONB field
5. **Display**: Enhanced components render structured data on invoice detail page
6. **Validation**: Extracted data feeds into existing rate validation workflow

### Key Files

| File | Purpose |
|------|---------|
| `/apps/web/supabase/functions/process-invoice/index.ts` | Gemini AI extraction with enhanced prompt |
| `/apps/web/app/home/[account]/invoices/[id]/_components/` | Enhanced UI components |
| `/apps/web/app/home/[account]/invoices/_lib/schemas/` | TypeScript type definitions and Zod schemas |
| `/apps/web/app/home/[account]/invoices/_lib/utils/` | Helper utilities (currency formatting, type guards) |

---

## Enhanced Data Fields

### Tax Breakdown

Extracted from invoice tax summary tables (typically at bottom of invoice):

- **total_before_tax**: Total amount before tax/GST
- **tax_amount**: Total tax/GST amount charged
- **taxable_amount**: Portion subject to tax
- **non_taxable_amount**: Portion exempt from tax (GST-free items)

**Example**:
```json
{
  "tax_breakdown": {
    "total_before_tax": 685.69,
    "tax_amount": 23.00,
    "taxable_amount": 230.00,
    "non_taxable_amount": 455.69
  }
}
```

### Multi-Currency Line Items

Each line item can have its own currency with conversion details:

- **currency_code**: 3-letter ISO code (AUD, USD, NZD, EUR, etc.)
- **original_amount**: Amount in original currency
- **converted_amount**: Amount in base currency
- **exchange_rate**: Numerical rate (e.g., 0.90235644)
- **exchange_rate_formula**: Human-readable formula (e.g., "200.00 NZD × 0.90235644 = 180.47 AUD")

**Example Line Item with Currency Conversion**:
```json
{
  "description": "Security",
  "quantity": 1,
  "rate": 200.00,
  "amount": 180.47,
  "currency_code": "NZD",
  "original_amount": 200.00,
  "converted_amount": 180.47,
  "exchange_rate": 0.90235644,
  "exchange_rate_formula": "200.00 NZD × 0.90235644 = 180.47 AUD"
}
```

### Line Item Tax Information

Per-line tax details stored in `tax_info` object:

- **tax_rate**: Tax percentage (e.g., 10 for 10%, 0 for GST-free)
- **tax_category**: Tax classification (e.g., "GST Sales", "GST Free", "Zero-rated")
- **gst_amount**: Calculated GST/VAT for this line

**Example**:
```json
{
  "tax_info": {
    "tax_rate": 10.0,
    "tax_category": "GST Sales",
    "gst_amount": 11.00
  }
}
```

### Voyage and Vessel Details

Shipping voyage information:

- **vessel_name**: Name of vessel/ship (e.g., "OREA")
- **voyage_number**: Voyage reference (e.g., "2502")
- **hawb**: House Air Waybill (air freight)
- **mawb**: Master Air Waybill (air freight)
- **hbl**: House Bill of Lading (sea freight, e.g., "AKL250021753")
- **mbl**: Master Bill of Lading (sea freight, e.g., "ACD0805910")

**Example**:
```json
{
  "voyage_details": {
    "vessel_name": "OREA",
    "voyage_number": "2502",
    "hawb": null,
    "mawb": null,
    "hbl": "AKL250021753",
    "mbl": "ACD0805910"
  }
}
```

### Route Information

Origin, destination, and service scope details:

- **origin_port**: Origin location name
- **origin_location_code**: Origin code (e.g., "TAURANGA NZ")
- **destination_port**: Destination location name
- **destination_location_code**: Destination code (e.g., "MELBOURNE AU")
- **departure_date**: Departure date (YYYY-MM-DD format)
- **arrival_date**: Arrival/ETA date (YYYY-MM-DD format)
- **service_scope**: Service type (e.g., "CY TO CY", "DOOR TO DOOR")

**Example**:
```json
{
  "route_information": {
    "origin_port": "TAURANGA",
    "origin_location_code": "TAURANGA NZ",
    "destination_port": "MELBOURNE",
    "destination_location_code": "MELBOURNE AU",
    "departure_date": "2025-02-10",
    "arrival_date": "2025-02-18",
    "service_scope": "CY TO CY"
  }
}
```

### Purchase Orders

Array of PO numbers referenced in the invoice:

**Example**:
```json
{
  "purchase_orders": ["0004012701", "PO-2025-001", "4506521522"]
}
```

### Container Details

Array of container objects with seal and size information:

- **container_number**: Container ID (e.g., "CAIU9758668")
- **seal_number**: Seal number (e.g., "ANC08932")
- **container_type**: Type/size (e.g., "40HC", "20ft")
- **container_size**: Size only (e.g., "40", "20")

**Example**:
```json
{
  "containers": [
    {
      "container_number": "CAIU9758668",
      "seal_number": "ANC08932",
      "container_type": "40HC",
      "container_size": "40"
    },
    {
      "container_number": "CMAU5677766",
      "seal_number": "ANC08937",
      "container_type": "40HC",
      "container_size": "40"
    }
  ]
}
```

---

## AI Extraction Process

### Gemini Prompt Engineering

The enhanced prompt requests all new fields with explicit instructions:

**Key Prompt Features**:
1. **Explicit Field Requests**: Each field has clear extraction instructions
2. **Data Format Specifications**: Dates as YYYY-MM-DD, currencies as 3-letter ISO codes
3. **Fallback Logic**: Use `null` for missing single values, `[]` for missing arrays
4. **Example Outputs**: Two complete examples (multi-currency and single-currency)
5. **Location Hints**: Where to find each field on typical freight invoices

**Temperature & Parameters**:
- `temperature: 0.1` - Low temperature for deterministic extraction
- `topK: 1` - Take only the most likely token
- `topP: 0.95` - High confidence threshold
- `maxOutputTokens: 8192` - Allow for detailed extraction

### Extraction Workflow

```
1. Edge Function receives invoice ID and storage path
2. Download PDF from Supabase Storage
3. Convert PDF to base64 encoding
4. Send to Gemini 2.5 Flash API with enhanced prompt
5. Parse JSON response with multiple fallback patterns
6. Validate and apply default values for optional fields
7. Store in invoices.extracted_data as JSONB
8. Update invoice status to 'processing'
```

### JSON Parsing Patterns

The system tries multiple patterns to extract JSON from AI responses:

1. **Pattern 1**: JSON in code blocks (```json ... ```)
2. **Pattern 2**: First complete JSON object in response
3. **Pattern 3**: Cleaned response with markdown removed

### Fallback Logic

Applied to ensure data consistency:

```typescript
// Arrays default to empty arrays if not present or invalid
if (!invoiceData.purchase_orders || !Array.isArray(invoiceData.purchase_orders)) {
  invoiceData.purchase_orders = [];
}

if (!invoiceData.containers || !Array.isArray(invoiceData.containers)) {
  invoiceData.containers = [];
}

// Nested objects default to null if not present
if (!invoiceData.tax_breakdown) {
  invoiceData.tax_breakdown = null;
}

if (!invoiceData.voyage_details) {
  invoiceData.voyage_details = null;
}

if (!invoiceData.route_information) {
  invoiceData.route_information = null;
}
```

---

## Data Structure

### TypeScript Interfaces

Located in `/apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts`

**TaxBreakdown**:
```typescript
interface TaxBreakdown {
  total_before_tax: number | null;
  tax_amount: number | null;
  taxable_amount: number | null;
  non_taxable_amount: number | null;
}
```

**LineItemTax**:
```typescript
interface LineItemTax {
  tax_rate: number | null;
  tax_category: string | null;
  gst_amount: number | null;
}
```

**CurrencyLineItem** (extends basic line item):
```typescript
interface CurrencyLineItem {
  description: string;
  quantity: number;
  rate: number;
  amount: number;
  tax_info?: LineItemTax | null;
  currency_code?: string | null;
  original_amount?: number | null;
  converted_amount?: number | null;
  exchange_rate?: number | null;
  exchange_rate_formula?: string | null;
}
```

**VoyageDetails**:
```typescript
interface VoyageDetails {
  vessel_name: string | null;
  voyage_number: string | null;
  hawb: string | null;
  mawb: string | null;
  hbl: string | null;
  mbl: string | null;
}
```

**RouteInformation**:
```typescript
interface RouteInformation {
  origin_port: string | null;
  origin_location_code: string | null;
  destination_port: string | null;
  destination_location_code: string | null;
  departure_date: string | null; // YYYY-MM-DD
  arrival_date: string | null; // YYYY-MM-DD
  service_scope: string | null;
}
```

**ContainerDetail**:
```typescript
interface ContainerDetail {
  container_number: string | null;
  seal_number: string | null;
  container_type: string | null;
  container_size: string | null;
}
```

### Zod Validation Schemas

Runtime validation schemas ensure data integrity:

```typescript
const TaxBreakdownSchema = z.object({
  total_before_tax: z.number().nullable(),
  tax_amount: z.number().nullable(),
  taxable_amount: z.number().nullable(),
  non_taxable_amount: z.number().nullable(),
}).nullable();

const LineItemTaxSchema = z.object({
  tax_rate: z.number().nullable(),
  tax_category: z.string().nullable(),
  gst_amount: z.number().nullable(),
}).nullable();

// Date validation with YYYY-MM-DD format
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
```

### Type Guards

Helper functions for safe type checking:

```typescript
// Check if data has enhanced fields
function hasEnhancedData(data: unknown): data is EnhancedExtractedData {
  return data !== null && typeof data === 'object' &&
    ('tax_breakdown' in data || 'voyage_details' in data ||
     'route_information' in data || 'purchase_orders' in data ||
     'containers' in data);
}

// Check for multi-currency line items
function hasMultiCurrency(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  if (!('line_items' in data) || !Array.isArray(data.line_items)) return false;

  return data.line_items.some(item =>
    item.currency_code && item.exchange_rate !== null
  );
}
```

---

## UI Components

### Tax Summary Card

**File**: `tax-summary-card.tsx`

Displays tax breakdown from invoice tax summary section.

**Features**:
- Total before tax with currency formatting
- Tax amount with category badge
- Taxable vs non-taxable breakdown
- Dark mode support
- Graceful null handling

**Usage**:
```tsx
<TaxSummaryCard
  taxBreakdown={invoice.extracted_data?.tax_breakdown}
  currency={invoice.currency}
/>
```

### Multi-Currency Line Items

**File**: `multi-currency-line-items.tsx`

Displays line items with multiple currencies and exchange rates.

**Features**:
- Table with currency, original amount, exchange rate, converted amount columns
- Exchange rate formula display (e.g., "200.00 NZD × 0.90235644 = 180.47 AUD")
- Currency subtotals per currency code
- Grand total in base currency
- Responsive design with horizontal scroll
- Mobile-friendly (hides exchange rate column on small screens)

**Usage**:
```tsx
<MultiCurrencyLineItems
  lineItems={invoice.extracted_data?.line_items}
  baseCurrency={invoice.currency}
/>
```

### Enhanced Line Items Table

**File**: `extracted-line-items.tsx`

Extended to show tax rates and currency per line.

**New Features**:
- Tax rate badges (green for GST, gray for zero-rated)
- Currency badges per line item
- Conditional columns (only show when data exists)
- Multi-currency note at bottom

### Voyage Details Card

**File**: `voyage-details-card.tsx`

Displays vessel and voyage information.

**Features**:
- Vessel name with ship icon
- Voyage number badge
- HAWB/MAWB for air freight OR HBL/MBL for sea freight
- 2-column grid layout
- "N/A" for missing fields

**Usage**:
```tsx
<VoyageDetailsCard
  voyageDetails={invoice.extracted_data?.voyage_details}
/>
```

### Route Timeline Card

**File**: `route-timeline-card.tsx`

Displays route information with visual timeline.

**Features**:
- Origin and destination with map pin icons
- Port of loading and port of discharge
- Timeline: departure → transit → arrival
- Service scope badge (DOOR_TO_DOOR, PORT_TO_PORT, etc.)
- Date formatting

**Usage**:
```tsx
<RouteTimelineCard
  routeInfo={invoice.extracted_data?.route_information}
/>
```

### Purchase Orders List

**File**: `purchase-orders-list.tsx`

Displays PO numbers as clickable badges.

**Features**:
- Horizontal badge layout
- Copy-to-clipboard on click
- Toast notification on copy
- Empty state ("No PO numbers found")

**Usage**:
```tsx
<PurchaseOrdersList
  poNumbers={invoice.extracted_data?.purchase_orders}
/>
```

### Container Details Grid

**File**: `container-details-grid.tsx`

Displays container information in table format.

**Features**:
- Table with container number, seal number, type/size columns
- Container count badge in header
- Package icon per container
- Graceful null handling

**Usage**:
```tsx
<ContainerDetailsGrid
  containers={invoice.extracted_data?.containers}
/>
```

---

## Developer Guide

### Adding a New Enhanced Field

**Step 1**: Update TypeScript Interface
```typescript
// File: enhanced-extracted-data.schema.ts
export interface EnhancedExtractedData extends BaseExtractedData {
  // ... existing fields
  new_field: {
    property1: string | null;
    property2: number | null;
  } | null;
}
```

**Step 2**: Add Zod Schema
```typescript
const NewFieldSchema = z.object({
  property1: z.string().nullable(),
  property2: z.number().nullable(),
}).nullable();
```

**Step 3**: Update Gemini Prompt
```typescript
// File: process-invoice/index.ts
// Add to prompt text:
`=== NEW FIELD (OPTIONAL) ===
- new_field: Object containing:
  - property1: Description of property1
  - property2: Description of property2`
```

**Step 4**: Update Example Output in Prompt
```json
{
  // ... existing fields
  "new_field": {
    "property1": "example value",
    "property2": 123
  }
}
```

**Step 5**: Add Fallback Logic
```typescript
// File: process-invoice/index.ts
if (!invoiceData.new_field) {
  invoiceData.new_field = null;
}
```

**Step 6**: Create UI Component
```tsx
// File: new-field-card.tsx
export function NewFieldCard({ newField }: { newField: NewFieldType | null }) {
  if (!newField) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>New Field</CardTitle>
      </CardHeader>
      <CardContent>
        {/* Display logic */}
      </CardContent>
    </Card>
  );
}
```

**Step 7**: Integrate in Invoice Detail Page
```tsx
// File: invoice-detail-view-client.tsx
{hasEnhancedData(extractedData) && extractedData.new_field && (
  <NewFieldCard newField={extractedData.new_field} />
)}
```

**Step 8**: Write Tests
```typescript
// File: new-field.test.tsx
describe('NewFieldCard', () => {
  it('renders with complete data', () => {
    // Test implementation
  });

  it('handles null gracefully', () => {
    // Test implementation
  });
});
```

### Helper Utilities

**Currency Formatting**:
```typescript
import { formatCurrency } from '../_lib/utils/currency-helpers';

const formatted = formatCurrency(1234.56, 'AUD');
// Returns: "$1,234.56 AUD"
```

**Exchange Rate Formatting**:
```typescript
import { formatExchangeRate } from '../_lib/utils/currency-helpers';

const formula = formatExchangeRate(200.00, 0.90235644, 180.47, 'NZD', 'AUD');
// Returns: "200.00 NZD × 0.90235644 = 180.47 AUD"
```

**Type Guard Usage**:
```typescript
import { hasEnhancedData, hasMultiCurrency } from '../_lib/utils/type-guards';

if (hasEnhancedData(extractedData)) {
  // TypeScript now knows enhanced fields are available
  console.log(extractedData.tax_breakdown);
}

if (hasMultiCurrency(extractedData)) {
  // Show multi-currency component
}
```

### Backward Compatibility

All enhanced components use conditional rendering with null checks:

```tsx
{hasEnhancedData(extractedData) && extractedData.tax_breakdown && (
  <TaxSummaryCard
    taxBreakdown={extractedData.tax_breakdown}
    currency={currency}
  />
)}
```

**Old invoices without enhanced data**:
- Display exactly as before
- No errors thrown
- Type guards prevent rendering errors
- Graceful fallback UI

### Feature Flag (Optional)

To toggle enhanced data display on/off:

```typescript
// File: config/feature-flags.config.ts
export default {
  // ... existing flags
  enableEnhancedInvoiceExtraction: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION,
    true
  ),
};
```

**Usage in components**:
```tsx
import featureFlags from '~/config/feature-flags.config';

if (featureFlags.enableEnhancedInvoiceExtraction && hasEnhancedData(data)) {
  // Show enhanced components
}
```

---

## User Guide

### What Enhanced Data Means

When you upload a freight invoice, Trizel's AI extracts not just basic information (invoice number, dates, carrier) but also comprehensive details including:

- **Tax breakdowns** showing taxable vs non-taxable amounts
- **Multi-currency line items** with exchange rates
- **Voyage information** (vessel name, voyage number, bill of lading numbers)
- **Route details** (origin, destination, departure/arrival dates)
- **Purchase order numbers** for easy tracking
- **Container details** (numbers, seals, types)

### Viewing Enhanced Invoice Data

1. **Navigate to invoice detail page** by clicking an invoice from the list
2. **Enhanced Data Section** (below basic invoice info):
   - Tax Summary card (if invoice has tax information)
   - Multi-Currency Breakdown (if invoice has multiple currencies)
3. **Voyage & Route Section** (below enhanced data):
   - Voyage Details card (vessel, voyage number, BOL numbers)
   - Route Timeline (origin → destination with dates)
4. **Purchase Orders** (below line items):
   - Click any PO badge to copy to clipboard
5. **Container Details** (below purchase orders):
   - Table showing all containers with seal numbers

### Understanding Tax Breakdown

The Tax Summary card shows:
- **Total Before Tax**: Invoice total excluding GST/VAT
- **Tax Amount**: Total GST/VAT charged
- **Taxable Amount**: Portion subject to tax
- **Non-Taxable Amount**: GST-free portion (often international freight)

**Example**:
```
Total Before Tax: $685.69 AUD
Tax Amount: $23.00 AUD (GST)
├─ Taxable Amount: $230.00
└─ Non-Taxable Amount: $455.69
```

### Understanding Multi-Currency Invoices

When an invoice has charges in multiple currencies:

1. **Line Items Table** shows currency badges per line
2. **Multi-Currency Breakdown** displays:
   - Original amount in original currency
   - Exchange rate used
   - Converted amount in base currency
   - Exchange rate formula (e.g., "200.00 NZD × 0.90235644 = 180.47 AUD")
3. **Currency Subtotals** per currency at bottom
4. **Grand Total** in base currency

### Tax Rate Badges

Line items display color-coded tax badges:
- **Green "GST 10%"**: Item has 10% GST applied
- **Gray "GST Free"** or **"Zero-rated"**: Item is exempt from GST
- **Blue "Tax X%"**: Other tax types

### Copying Purchase Order Numbers

Click any PO number badge to copy it to clipboard. A toast notification confirms the copy.

### Container Information

The Container Details table shows:
- **Container Number**: Unique container ID (e.g., CAIU9758668)
- **Seal Number**: Security seal (e.g., ANC08932)
- **Type/Size**: Container type (e.g., 40HC, 20ft)

Use this to verify containers match your shipment records.

---

## Troubleshooting

### Enhanced Data Not Showing

**Problem**: Invoice detail page doesn't show enhanced components.

**Possible Causes**:
1. **Invoice processed before feature release**: Old invoices don't have enhanced data
2. **AI extraction failed**: Check invoice `processing_notes` field
3. **Invoice format not supported**: AI couldn't extract enhanced fields

**Solutions**:
- Check `invoice.extracted_data` in database to verify enhanced fields exist
- Look for `tax_breakdown`, `voyage_details`, etc. in extracted_data JSONB
- If fields are null or missing, AI didn't extract them (possibly not in invoice)
- Review Edge Function logs for extraction errors

### Partial Enhanced Data

**Problem**: Some enhanced components show, others don't.

**Expected Behavior**: Not all invoices contain all enhanced fields. For example:
- Air freight invoices have HAWB/MAWB but not HBL/MBL
- Some invoices don't have tax breakdowns (USD invoices often GST-free)
- Purchase orders may not be referenced on all invoices

**What to Check**:
```sql
SELECT
  invoice_number,
  extracted_data->'tax_breakdown' as tax,
  extracted_data->'voyage_details' as voyage,
  extracted_data->'purchase_orders' as pos,
  extracted_data->'containers' as containers
FROM invoices
WHERE id = 'YOUR_INVOICE_ID';
```

If a field is `null` or `[]`, the AI couldn't find that data in the invoice PDF.

### Multi-Currency Totals Don't Match Invoice Total

**Problem**: Multi-currency subtotals + grand total don't match invoice `total_amount`.

**Possible Causes**:
1. **Rounding differences**: Exchange rates may have rounding
2. **AI extraction error**: Extracted wrong amounts
3. **Invoice has additional fees**: Not captured in line items

**Debugging**:
```typescript
// Calculate totals manually
const lineItemsTotal = lineItems.reduce((sum, item) =>
  sum + (item.converted_amount || item.amount), 0
);

console.log('Line items total:', lineItemsTotal);
console.log('Invoice total:', invoiceData.total_amount);
console.log('Difference:', Math.abs(lineItemsTotal - invoiceData.total_amount));
```

**Acceptable difference**: Up to $0.05 due to rounding

### Exchange Rate Formula Missing

**Problem**: Multi-currency line item shows currency but no exchange rate formula.

**Possible Causes**:
1. **Invoice doesn't show exchange rate**: AI couldn't extract it
2. **Line item in base currency**: No conversion needed
3. **AI extraction incomplete**: Captured currency but not rate

**What to Check**:
- Look at original invoice PDF for exchange rate information
- Check if `exchange_rate` is null in extracted data
- Verify `currency_code` matches `invoice.currency` (no conversion needed)

### Tax Breakdown Doesn't Add Up

**Problem**: taxable_amount + non_taxable_amount ≠ total_before_tax

**Possible Causes**:
1. **Invoice has complex tax structure**: Multiple tax categories
2. **AI extraction error**: Extracted wrong values from tax table
3. **Invoice calculation error**: Source invoice has errors

**Debugging**:
```typescript
const { taxable_amount, non_taxable_amount, total_before_tax } = taxBreakdown;
const calculated_total = (taxable_amount || 0) + (non_taxable_amount || 0);

console.log('Taxable:', taxable_amount);
console.log('Non-taxable:', non_taxable_amount);
console.log('Calculated total:', calculated_total);
console.log('Stated total:', total_before_tax);
console.log('Difference:', Math.abs(calculated_total - (total_before_tax || 0)));
```

**When to investigate**:
- Difference > $1.00: Likely extraction error, review invoice PDF
- Difference < $1.00: Acceptable rounding difference

### Container Count Mismatch

**Problem**: Container details show different count than expected.

**Possible Causes**:
1. **Containers listed on separate document**: AI only processes invoice PDF
2. **Containers in cargo specification section**: AI may not find them
3. **Container information incomplete**: Only some containers extracted

**What to Check**:
- Review invoice PDF for "Containers:" or "Container Details" section
- Check accompanying documents (packing list, cargo manifest)
- Verify extracted container numbers match your shipping records

**Manual Addition**:
If containers aren't extracted, you can manually add them via invoice edit (future feature).

### AI Extraction Failed Completely

**Problem**: Invoice status stuck on "received" or "processing" with error in `processing_notes`.

**Common Errors**:
1. **"Failed to download file"**: Storage path incorrect or file deleted
2. **"File too large"**: PDF exceeds 10MB limit
3. **"AI processing failed"**: Gemini API error (rate limit, timeout)
4. **"Failed to parse AI extraction results"**: AI returned invalid JSON

**Solutions**:

**Error: File too large**
```bash
# Check file size
SELECT file_name, octet_length(file_path) as size_bytes
FROM invoices
WHERE id = 'YOUR_INVOICE_ID';

# Solution: Compress PDF before upload or increase limit
```

**Error: AI processing failed**
```bash
# Check Edge Function logs
supabase functions logs process-invoice --limit 50

# Look for Gemini API errors
# Common: Rate limit exceeded, API key invalid
```

**Error: Failed to parse extraction**
```bash
# View raw AI response in logs
# Look for malformed JSON or unexpected format
# May need to adjust JSON parsing patterns
```

**Retry Processing**:
```sql
-- Reset invoice to allow retry
UPDATE invoices
SET status = 'received',
    processing_notes = 'Ready for retry'
WHERE id = 'YOUR_INVOICE_ID';
```

Then trigger background processing manually or wait for next batch cycle.

### Date Format Issues

**Problem**: Dates showing as null or wrong format.

**Expected Format**: YYYY-MM-DD (e.g., "2025-02-18")

**Common Issues**:
- AI extracted date as "18-Feb-25" → should convert to "2025-02-18"
- AI extracted "10/02/2025" → ambiguous (US vs international format)

**Prompt Instructs**:
The Gemini prompt explicitly requests YYYY-MM-DD format and provides conversion examples.

**If Still Wrong**:
1. Check extracted_data in database
2. Review invoice PDF for actual date format
3. If consistently wrong, update prompt with more examples

### Performance Issues with Large Invoices

**Problem**: Invoices with 50+ line items or 20+ containers slow to display.

**Optimizations Applied**:
1. **Virtualization**: Large tables use virtual scrolling (future improvement)
2. **Pagination**: Line items paginated beyond 50 items (future improvement)
3. **Lazy Loading**: Enhanced components only render when data exists

**Current Limits**:
- Line items: Recommended max 100 per invoice
- Containers: Recommended max 50 per invoice

**If Exceeding Limits**:
- Performance may degrade
- Consider splitting multi-page invoices into separate invoice records

---

## Testing

### Sample Invoices

Two sample invoices are provided for testing:

**1. Multi-Currency Invoice (`CevaAU113_10746815_PAC20250218.pdf`)**
- Contains charges in AUD and NZD
- Shows exchange rate conversions
- Has complete tax breakdown
- Includes 2 containers
- Voyage and route information present

**Expected Extraction**:
```json
{
  "invoice_number": "113-10746815",
  "currency": "AUD",
  "total_amount": 708.69,
  "tax_breakdown": {
    "total_before_tax": 685.69,
    "tax_amount": 23.00,
    "taxable_amount": 230.00,
    "non_taxable_amount": 455.69
  },
  "line_items": [
    // Mix of AUD and NZD line items with exchange rates
  ],
  "voyage_details": {
    "vessel_name": "OREA",
    "voyage_number": "2502",
    "hbl": "AKL250021753",
    "mbl": "ACD0805910"
  },
  "containers": [
    {
      "container_number": "CAIU9758668",
      "seal_number": "ANC08932",
      "container_type": "40HC"
    },
    {
      "container_number": "CMAU5677766",
      "seal_number": "ANC08937",
      "container_type": "40HC"
    }
  ],
  "purchase_orders": ["0004012701"]
}
```

**2. Single-Currency Invoice (`CevaAU113_10746822_PAC20250218.pdf`)**
- All charges in USD
- GST-free (international freight)
- Includes 1 container
- Voyage and route information present

**Expected Extraction**:
```json
{
  "invoice_number": "113-10746822",
  "currency": "USD",
  "total_amount": 1430.00,
  "tax_breakdown": {
    "total_before_tax": 1430.00,
    "tax_amount": 0.00,
    "taxable_amount": 0.00,
    "non_taxable_amount": 1430.00
  },
  "line_items": [
    // All USD line items with GST Free tax category
  ],
  "voyage_details": {
    "vessel_name": "OREA",
    "voyage_number": "2502",
    "hbl": "AKL250021810",
    "mbl": "ACD0805964"
  },
  "containers": [
    {
      "container_number": "CMAU9813222",
      "seal_number": "A10180075",
      "container_type": "40HC"
    }
  ],
  "purchase_orders": ["0004012701"]
}
```

### Testing Enhanced Extraction

**Upload Sample Invoice**:
1. Navigate to `/home/[account]/invoices`
2. Click "Upload Invoice"
3. Select sample PDF from `/docs/invoice_samples/`
4. Wait for background processing (check processing status)
5. Once status changes to "processing", view invoice detail

**Verify Extraction**:
1. **Tax Summary Card** displays correctly
2. **Multi-Currency Breakdown** shows for multi-currency invoice
3. **Voyage Details Card** shows vessel and BOL numbers
4. **Route Timeline** displays origin, destination, dates
5. **Purchase Orders** shows clickable PO badges
6. **Container Details** shows container table

### Unit Test Coverage

74 tests total covering:
- **Type definitions** (8 tests)
- **AI extraction logic** (8 tests)
- **Tax summary component** (8 tests)
- **Multi-currency component** (8 tests)
- **Voyage/route components** (8 tests)
- **PO/container components** (8 tests)
- **Page integration** (8 tests)
- **Backward compatibility** (8 tests)
- **End-to-end workflows** (10 tests)

**Run Tests**:
```bash
# Run all feature tests
pnpm test apps/web/app/home/[account]/invoices

# Run specific test file
pnpm test extracted-line-items.test.tsx
```

### Manual Testing Checklist

- [ ] Upload multi-currency invoice - verify extraction
- [ ] Upload single-currency invoice - verify extraction
- [ ] Check old invoice (pre-enhancement) - verify backward compatibility
- [ ] Verify tax summary card displays correctly
- [ ] Verify multi-currency breakdown shows exchange rates
- [ ] Verify voyage details card shows BOL numbers
- [ ] Verify route timeline displays origin/destination
- [ ] Click PO badge - verify copy to clipboard works
- [ ] Check container details table displays correctly
- [ ] Test dark mode - all components styled correctly
- [ ] Test mobile view - responsive design works
- [ ] Test with missing enhanced data - components hide gracefully

---

## Changelog

### Version 1.0.0 (November 2025)

**Initial Release**

- Enhanced AI extraction prompt to request comprehensive invoice data
- Added tax breakdown extraction (total before tax, tax amount, taxable/non-taxable amounts)
- Implemented multi-currency line item support with exchange rates
- Added voyage and vessel details extraction (vessel name, voyage number, BOL numbers)
- Implemented route information extraction (origin, destination, dates, service scope)
- Added purchase order number extraction
- Implemented container details extraction (numbers, seals, types)
- Created 6 new UI components for enhanced data display
- Extended existing ExtractedLineItems component with tax and currency support
- Implemented type-safe data structures with TypeScript interfaces
- Added Zod schemas for runtime validation
- Created helper utilities for currency formatting and type guards
- Implemented backward compatibility for old invoices
- Added comprehensive test coverage (74 tests)
- Created developer and user documentation

---

## Future Enhancements

### Planned Features

1. **Advanced Tax Handling**
   - Multiple tax rates per invoice (e.g., 5% + 10% GST)
   - Tax jurisdiction detection (federal vs state)
   - Automatic tax compliance checks

2. **Enhanced Currency Features**
   - Historical exchange rate tracking
   - Multi-currency totals dashboard
   - Currency conversion accuracy reports

3. **Voyage Tracking Integration**
   - Link to real-time vessel tracking
   - Automatic ETA updates
   - Voyage status notifications

4. **Container Management**
   - Container tracking integration
   - Automated container status updates
   - Container demurrage calculations

5. **Purchase Order Matching**
   - Automatic PO-to-invoice matching
   - Budget vs actual comparisons
   - PO completion tracking

6. **Extraction Confidence Scoring**
   - AI confidence levels per field
   - Manual review flags for low-confidence extractions
   - Extraction accuracy reports

7. **Bulk Re-extraction**
   - Re-process old invoices with enhanced prompt
   - Batch migration utility for enhanced data

---

## Support

For issues or questions:
1. Check this documentation's troubleshooting section
2. Review Edge Function logs: `supabase functions logs process-invoice`
3. Inspect invoice `extracted_data` in database
4. Contact development team with invoice ID and error details

---

**Last Updated**: November 2025
**Version**: 1.0.0
**Feature**: Invoice Enhanced Data Extraction
