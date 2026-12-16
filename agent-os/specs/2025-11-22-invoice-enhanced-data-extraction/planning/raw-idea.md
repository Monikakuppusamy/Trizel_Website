# Raw Idea: Invoice Enhanced Data Extraction

## Context
We have a working invoice AI extraction system using Gemini 2.5 Flash. Currently extracting basic invoice data (invoice number, date, line items with description/quantity/rate/amount). Need to enhance extraction and display to capture more detailed information.

## Requirements

Enhance invoice data extraction to capture and display:

### 1. Tax Breakdown
- Total before tax
- Tax amount
- Taxable amounts
- Non-taxable amounts
- GST calculations per line item

### 2. Multi-Currency Support
- Line items can be in different currencies (e.g., some in AUD, some in NZD)
- Exchange rates between currencies
- Currency conversion calculations

### 3. Voyage/Vessel Details
- Vessel name
- Voyage number
- HAWB number (House Air Waybill)
- MAWB number (Master Air Waybill)

### 4. Route Information
- Origin port
- Destination port
- Departure date
- Arrival date

### 5. Purchase Orders
- Array of PO numbers associated with the invoice

### 6. Container Details
- Container numbers
- Seal numbers for each container

## Sample Invoices

Two sample invoices in `docs/invoice_samples/`:

### Invoice 1: CevaAU113_10746815_PAC20250218.pdf (Multi-currency)
- Has both AUD and NZD line items
- Shows exchange rate (505 NZD × 0.90235644 = 455.69 AUD)
- Tax breakdown:
  - 685.69 before GST
  - GST Sales 10%: 230.00 (tax: 23.00)
  - GST Free: 455.69 (tax: 0.00)
  - Total: 708.69
- Voyage: OREA 2502
- HAWB: AKL250021753
- MAWB: ACD0805910
- Route: TAURANGA NZ → MELBOURNE AU
- Departure: 10-Feb-2025
- Arrival: 18-Feb-2025
- POs: 0004012701, 4506521522
- Containers: 10 x 40HC with seal numbers

### Invoice 2: CevaAU113_10746822_PAC20250218.pdf (Single currency)
- All charges in USD

## Current System

- Edge function at `apps/web/supabase/functions/process-invoice/index.ts`
- Uses Gemini 2.5 Flash API for extraction
- Stores in `invoices.extracted_data` JSONB field
- Invoice detail page at `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx`
- Already displays basic extracted line items via `extracted-line-items.tsx` component

## Technical Stack

- Next.js 15 App Router
- Supabase (PostgreSQL with JSONB)
- React 19
- TypeScript
- Gemini AI 2.5 Flash

## Goals

1. Update Gemini extraction prompt to capture all new fields
2. Design database schema for extracted_data JSONB structure
3. Create UI components to display enhanced data
4. Support both multi-currency and single-currency invoices
5. Maintain backward compatibility with existing invoices

## Success Criteria

- All new data fields are extracted from sample invoices
- Multi-currency calculations are accurate
- Tax breakdowns are correctly parsed
- Voyage and container details are displayed
- PO numbers are captured as an array
- UI clearly displays all extracted information
- Existing invoices continue to work without errors
