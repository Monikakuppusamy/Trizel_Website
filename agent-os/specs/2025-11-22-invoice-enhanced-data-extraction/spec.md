# Specification: Invoice Enhanced Data Extraction

## Goal
Enhance the existing Gemini AI invoice extraction system to capture comprehensive freight invoice data including tax breakdowns, multi-currency support, voyage/vessel details, route information, purchase orders, and container details to provide complete invoice visibility and validation.

## User Stories
- As a freight accounting user, I want to see detailed tax breakdowns (GST/non-taxable amounts) so that I can verify tax calculations and compliance
- As a freight operations user, I want to view multi-currency line items with exchange rates so that I can understand the true cost across different currencies
- As a logistics coordinator, I want to see voyage, vessel, route, PO, and container details so that I can match invoices to shipments and verify charges

## Specific Requirements

**Tax Breakdown Extraction**
- Extract total amount before tax from invoice footer/summary sections
- Capture tax amount, taxable amounts, and non-taxable amounts from tax summary tables
- Extract GST/VAT percentage and calculated amounts per line item where applicable
- Store tax rate (e.g., 10%, 0%) for each line item in the extracted data
- Support multiple tax categories (GST Sales, GST Free, Zero-rated, etc.)

**Multi-Currency Line Item Support**
- Detect and store currency code for each individual line item (AUD, USD, NZD, EUR, etc.)
- Extract exchange rates when line items are converted between currencies
- Capture both original currency amount and converted amount for each line
- Store exchange rate metadata including the conversion formula (e.g., "505 NZD × 0.90235644 = 455.69 AUD")
- Calculate and display totals per currency and grand total in base currency

**Voyage and Vessel Details**
- Extract vessel name and voyage number from invoice headers
- Capture HAWB (House Air Waybill) number for air freight
- Capture MAWB (Master Air Waybill) number for air freight
- Extract HBL/MBL numbers for sea freight as alternatives to HAWB/MAWB
- Store voyage reference as structured data for shipment matching

**Route Information Extraction**
- Extract origin port/location with proper location code identification
- Capture destination port/location with location codes
- Extract departure date in YYYY-MM-DD format from various date formats
- Extract arrival date/ETA in YYYY-MM-DD format
- Store service scope (port-to-port, door-to-door, etc.) when specified

**Purchase Order Tracking**
- Extract all PO numbers referenced in the invoice as an array
- Support multiple PO formats (numeric, alphanumeric with prefixes)
- Parse PO numbers from various invoice sections (header, line items, footer)
- Store as structured array for easy filtering and matching

**Container Details Capture**
- Extract container numbers from invoice or accompanying documents
- Capture seal numbers associated with each container
- Store container type/size when specified (20', 40', 40HC, etc.)
- Support multiple containers per invoice with proper association
- Link containers to their seal numbers in structured format

**Gemini Prompt Enhancement**
- Update existing prompt in `/apps/web/supabase/functions/process-invoice/index.ts` to request all new fields
- Provide clear field descriptions and examples for accurate AI extraction
- Specify expected data formats (dates as YYYY-MM-DD, currencies as 3-letter codes)
- Include fallback logic for fields that may not exist in all invoices

**Data Model Updates**
- Extend the `extracted_data` JSONB field structure to include all new fields
- Maintain backward compatibility with existing invoice records
- Use optional/nullable fields for new data points to support varied invoice formats
- Structure data to enable easy querying and filtering at the database level

## Visual Design

**No visual mockups provided**
- UI components will follow existing design patterns from current invoice detail page
- Use Card components from shadcn/ui for sectioned display
- Table components for line items with multi-currency columns
- Badge components for highlighting tax rates and currency codes

## Existing Code to Leverage

**Gemini AI Extraction Function (`/apps/web/supabase/functions/process-invoice/index.ts`)**
- Current prompt structure requesting invoice_number, dates, BOL, carrier, origin, destination, total_amount, currency, line_items
- Base64 PDF processing logic with Gemini 2.5 Flash API
- JSON parsing with multiple fallback patterns for reliable extraction
- Error handling and retry logic for failed extractions
- Extend this existing prompt to include all new fields without breaking current functionality

**Extracted Line Items Component (`/apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx`)**
- Card-based display with table for line items
- Currency formatting using Intl.NumberFormat
- Total calculation and display footer
- Extend this component to show currency per line item, tax rates, and exchange rate information

**Invoice Detail View (`/apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`)**
- Comprehensive invoice display with tabs for details, validation, audit, comments
- Metrics cards showing key invoice information
- Shipment journey visualization with origin/destination
- Add new display sections for tax summary, multi-currency breakdown, voyage info, PO list, and container details

**Database Type Definitions (`/apps/web/lib/database.types.ts`)**
- Generated types from Supabase schema including invoices table
- JSONB field `extracted_data` already exists on invoices table
- Use TypeScript interfaces to define structure of enhanced extracted_data
- Ensure type safety when accessing nested JSONB fields

**Existing UI Components from shadcn/ui**
- Card, CardHeader, CardTitle, CardContent, CardDescription for sectioned displays
- Table, TableHeader, TableBody, TableRow, TableCell for tabular data
- Badge component for highlighting currency codes and tax rates
- Separator for visual division between sections

## Integration with Rate Validation

After extraction completes, the invoice enters the existing rate validation workflow. This spec focuses **only on data extraction** - the validation logic remains unchanged.

### Validation Workflow (Existing System)
1. **Line Items Created**: Extracted line items are inserted into `invoice_line_items` table
2. **Validation Triggered**: `RateValidationService.validateInvoice()` is called automatically
3. **Lane Matching**: System finds applicable rate cards using:
   - Route matching (origin/destination from extracted data)
   - Invoice date for validity period filtering
   - Precedence rules (spot rates > regular rates, shorter validity > longer validity)
4. **Discrepancy Detection**: Compares extracted rates/amounts against matched rate card charges
5. **Status Update**: Invoice status auto-updated to `validated` or `discrepancy_found` based on results

### Data Requirements for Successful Validation
Extraction accuracy directly impacts validation quality. These fields are **critical for validation**:

| Field | Purpose in Validation | Required |
|-------|----------------------|----------|
| `charge_code_id` | Matches against rate card charges | Yes |
| `origin_location` | Lane pair matching | Yes |
| `destination_location` | Lane pair matching | Yes |
| `port_of_loading` | Port-to-port service scope matching | Conditional |
| `port_of_discharge` | Port-to-port service scope matching | Conditional |
| `rate` | Discrepancy calculation (invoiced vs expected) | Yes |
| `total_amount` | Discrepancy calculation | Yes |
| `quantity` | Expected amount calculation | Yes |
| `uom` (unit of measurement) | Quantity-based rate validation | Yes |
| `invoice_date` | Validity period filtering | Yes |

### Enhanced Data Impact on Validation
The new fields captured by this spec **improve validation accuracy** but don't change validation logic:

- **Tax Breakdown**: Helps explain amount differences that aren't true discrepancies
- **Multi-Currency**: Enables proper validation of converted amounts against base currency rates
- **Voyage Details**: Provides additional context for manual discrepancy review
- **Container Information**: Helps verify per-container charges match invoice quantities
- **Purchase Orders**: Enables linking validation results to specific PO budgets

### Reference Documentation
- **Lane Precedence Logic**: `/docs/LANE_PRECEDENCE_VALIDATION.md`
- **Validation Service**: `/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- **Lane Selection**: `/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`

## Out of Scope
- Modifying the invoice approval workflow or validation rules
- Creating new database tables for tax or currency data (use JSONB structure)
- Building a separate exchange rate management system
- Implementing real-time currency conversion or live exchange rates
- Automated matching of PO numbers to external systems
- Automated container tracking integration with shipping lines
- Modifying the invoice upload or email parsing flow
- Creating separate pages or routes for new data - all displays on existing invoice detail page
- Implementing OCR improvements or switching to different AI models
- Building export functionality specifically for enhanced data (use existing export)
- Creating new permissions or access controls for enhanced data fields
- **Changing rate validation logic, lane precedence rules, or discrepancy calculation algorithms**
