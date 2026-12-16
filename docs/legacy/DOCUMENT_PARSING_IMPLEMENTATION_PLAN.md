# Document Parsing & Invoice Automation Plan

**Version:** 4.0  
**Status:** Approved  
**Owner:** Gemini  

## 1. Overview

This document outlines the implementation plan for a semi-automated invoice processing system. The goal is to ingest emailed invoice documents (PDF, PNG, JPG), use the Google Gemini API to extract structured data, and create `draft` invoices in the Trizel system for user review.

This plan incorporates a critical pre-emptive step: a **Vendor Charge Code Mapping** feature, which is essential for achieving high accuracy and scalability.

## 2. Core Prerequisite: Vendor Charge Code Mapping

Before we can automate invoice processing, we must first build the infrastructure for vendors to map their internal charge codes to Trizel's standardized charge codes.

### 2.1. Database Schema

A new table, `vendor_charge_code_mappings`, will be created.

```sql
CREATE TABLE public.vendor_charge_code_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_charge_code text NOT NULL,
    trizel_charge_code_id uuid NOT NULL REFERENCES public.charge_codes(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    -- A vendor can only map their specific code to one Trizel code.
    CONSTRAINT unique_vendor_charge_code_mapping UNIQUE (vendor_account_id, vendor_charge_code)
);

-- Add indexes for performance
CREATE INDEX idx_vendor_charge_code_mappings_vendor_id ON public.vendor_charge_code_mappings(vendor_account_id);

-- Enable RLS
ALTER TABLE public.vendor_charge_code_mappings ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Allow vendors to manage their own mappings"
ON public.vendor_charge_code_mappings
FOR ALL
USING (public.is_member_of(vendor_account_id));

CREATE POLICY "Allow service_role to bypass RLS"
ON public.vendor_charge_code_mappings
FOR ALL
USING (auth.role() = 'service_role');
```

### 2.2. Onboarding UI

A new step will be added to the vendor onboarding process and/or a new page in the vendor settings area. This UI will allow LSPs to:
1.  Upload or manually enter a list of their internal charge codes and descriptions.
2.  For each of their codes, select the corresponding Trizel charge code from a searchable dropdown list.
3.  Save these mappings to the new table.

## 3. Document Processing Engine

This engine will be a Supabase Edge Function responsible for orchestrating the extraction process.

### 3.1. Trigger Mechanism

- **Method:** A cron job will trigger a Supabase Edge Function.
- **Schedule:** Every 5 minutes.
- **Target:** The function will query the `incoming_emails` table for any records with `status = 'processing'`.

### 3.2. Gemini API Integration

- **OCR Capability:** The Gemini Pro Vision API inherently handles Optical Character Recognition (OCR) for text extraction from images and PDFs. This eliminates the need for a separate, dedicated OCR service.
- **API Key:** The Google Gemini API key will be stored as an environment variable, `GEMINI_API_KEY`, following the project's existing structure.
- **Prompting Strategy:** A "few-shot" prompting strategy will be used to maximize accuracy. The prompt sent to the Gemini API will contain:
    1.  **Clear Instructions:** A directive to act as an invoice-parsing AI.
    2.  **The Target JSON Schema:** The exact schema the output must conform to.
    3.  **Examples:** 2-3 complete examples showing an input (like an invoice OCR text) and the desired JSON output, covering different vendor formats (Toll, CEVA, GEODIS).

### 3.3. Target Extraction Schema

The Gemini API will be instructed to return data in the following JSON format:

```json
{
  "invoice_id": "string",
  "vendor_name": "string",
  "customer_name": "string",
  "invoice_date": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD",
  "total_amount": "number",
  "total_currency": "string",
  "origin": "string",
  "destination": "string",
  "line_items": [
    {
      "charge_code": "string",
      "description": "string",
      "quantity": "number",
      "unit_price": "number",
      "line_total": "number",
      "currency": "string"
    }
  ]
}
```

## 4. Post-Processing Workflow

Once the Edge Function receives the structured JSON from Gemini, it will execute the following steps:

1.  **Validate Schema:** Ensure the received JSON conforms to the target schema.
2.  **Identify Vendor:** Use the extracted `vendor_name` to look up the `vendor_account_id` from the `accounts` table (using fuzzy matching as a fallback).
3.  **Create Draft Invoice:** Insert a new record into the `invoices` table with `status = 'draft'`.
4.  **Process Line Items:** For each `line_item` in the JSON:
    a. **Match Charge Code:** Perform a direct lookup in the `vendor_charge_code_mappings` table using the `vendor_account_id` and the extracted `charge_code`.
    b. **Handle Unmapped Codes:** If no mapping exists, flag the line item for manual review. Do not halt the process.
    c. **Currency Conversion:** If a line item's currency differs from the `total_currency`, convert the value using the currency conversion service.
    d. **Insert Line Item:** Insert the processed data into the `invoice_line_items` table, linking it to the new `draft` invoice and the matched `trizel_charge_code_id`.
5.  **Update Email Status:** Update the `incoming_emails` record status to `processed`.

## 5. Failure Handling

- If Gemini fails to return valid JSON, the document is unreadable, or a critical error occurs, the `incoming_emails` record status will be updated to `failed`.
- The specific error message will be logged in the `error_message` column.
- A UI will be developed for administrators to view, inspect, and retry these failed jobs.

## 6. Implementation Steps

1.  **[DB]** Create and apply the migration for the `vendor_charge_code_mappings` table.
2.  **[Backend]** Build the API endpoints (CRUD) for managing these mappings.
3.  **[Frontend]** Build the UI component for vendors to create and manage their mappings.
4.  **[Backend]** Create the new Supabase Edge Function (`process-incoming-emails`).
5.  **[Backend]** Implement the Gemini API call within the function, including the prompt strategy.
6.  **[Backend]** Implement the full post-processing workflow (invoice creation, charge code lookup, etc.).
7.  **[Frontend]** Build the "Review Invoices" page for users to view and approve `draft` invoices.
8.  **[Frontend]** Build the UI for managing failed email processing jobs.
