# Email Invoice Extraction Implementation Analysis

## Overview
The Trizel AI platform has implemented an email-to-invoice extraction system that allows users to receive invoices via email at a dedicated inbox address. The system uses Resend webhooks for email ingestion and Google's Gemini AI API for invoice extraction.

## Architecture Flow

```
User sends email → Resend Email Service → /api/email/ingest webhook
                                          ↓
                              Verify Resend signature
                                          ↓
                       Extract team slug from recipient
                                          ↓
                       Store in incoming_emails table
                                          ↓
                       Upload attachments to storage
                                          ↓
                    Mark email as 'processing' status
                                          ↓
                  Supabase Edge Function (Deno)
                    /supabase/functions/process-incoming-emails/
                                          ↓
                       Call Google Gemini API
                                          ↓
                  Parse structured JSON response
                                          ↓
            Create invoice_line_items from extracted data
                                          ↓
                       Store token usage metrics
                                          ↓
                       Update email status to 'processed'
```

## 1. Webhook Endpoint: Email Ingestion

**Location:** `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/email/ingest/route.ts`

### What It Does
- Receives POST requests from Resend webhook
- Verifies webhook signature using HMAC-SHA256
- Extracts team slug from recipient email address format: `invoices+{team-slug}@trizel.ai`
- Parses raw email data including subject, body, and attachments
- Stores email data in database
- Uploads attachments to Supabase storage
- Enqueues email for processing

### Key Features
- **Signature Verification**: Uses `NEXT_RESEND_WEBHOOK_SECRET` environment variable
- **Email Format**: Expects emails to `invoices+{team-slug}@trizel.ai`
- **Attachment Handling**: Base64 decodes attachments and stores in `email-attachments` bucket
- **Account Lookup**: Resolves account from team slug
- **Status Management**: Sets email status to 'processing' for later queue processing

### Response Codes
- 200: Email successfully processed
- 400: Missing fields or invalid format
- 401: Missing signature or invalid signature
- 404: Account not found
- 500: Database or storage failure

## 2. Email Storage Schema

**Location:** `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations/20250710120000_create_email_ingestion_schema.sql`

### Tables Created

#### `incoming_emails` Table
```sql
- id: UUID (Primary Key)
- account_id: UUID (FK to accounts)
- sender: text
- recipient: text
- subject: text
- body_text: text
- body_html: text
- headers: JSONB
- status: ENUM ('pending', 'processing', 'processed', 'failed')
- received_at: timestamptz
- processed_at: timestamptz
- error_message: text
- created_at: timestamptz
- updated_at: timestamptz
```

#### `email_attachments` Table
```sql
- id: UUID (Primary Key)
- incoming_email_id: UUID (FK to incoming_emails)
- file_name: text
- mime_type: text
- size_bytes: integer
- storage_path: text
- created_at: timestamptz
```

### RLS Policies
- Account members can view/manage emails for their account
- Service role can bypass RLS for processing

## 3. Email Processing Function (Deno/Edge)

**Location:** `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/functions/process-incoming-emails/index.ts`

### Processing Steps

1. **Fetch Pending Emails**: Queries emails with 'processing' status (batch of 5)

2. **Download Attachments**: Retrieves attachments from storage, converts to Base64

3. **API Key Resolution**: 
   - Tries to load account-specific Gemini API key from database
   - Falls back to `NEXT_GEMINI_API_KEY` environment variable
   - Tracks whether custom key is used

4. **Gemini API Call**: Uses `gemini-pro-vision` model with structured prompt

5. **Invoice Schema Extraction**: Parses JSON response into:
   ```javascript
   {
     invoice_id: string,
     vendor_name: string,
     customer_name: string,
     invoice_date: YYYY-MM-DD,
     due_date: YYYY-MM-DD,
     total_amount: number,
     total_currency: ISO 4217 code,
     origin: string,
     destination: string,
     line_items: [
       {
         charge_code: string,
         description: string,
         quantity: number,
         unit_price: number,
         line_total: number,
         currency: string
       }
     ]
   }
   ```

6. **Vendor Matching**: Case-insensitive lookup of vendor name in accounts table

7. **Invoice Creation**: Inserts invoice as 'draft' status with extracted_data

8. **Token Usage Tracking**: Stores AI token consumption in `ai_token_usage` table

9. **Line Item Processing**:
   - Looks up vendor charge code mappings in `vendor_charge_code_mappings`
   - Creates invoice line items with resolved charge codes

10. **Status Update**: Marks email as 'processed' or 'failed' with error message

### Configuration
- Processes emails in batches of 5
- Uses `email-attachments` storage bucket
- Falls back gracefully if attachments fail to download

## 4. Email Ingest API Endpoints

### GET `/api/incoming-emails`
- **Auth**: Required
- **Query Params**:
  - `account_id` (uuid, required)
  - `status` (optional): 'pending' | 'processing' | 'processed' | 'failed' | 'ignored'
- **Returns**: Array of email records with sender, subject, status

### PUT `/api/incoming-emails/[emailId]/status`
- **Auth**: Required
- **Body**: `{ status: 'pending' | 'processing' | 'processed' | 'failed' | 'ignored' }`
- **Purpose**: Update email processing status manually

## 5. Storage Configuration

### Missing Component: `email-attachments` Bucket
**ISSUE IDENTIFIED**: The code references `storage.buckets.from('email-attachments')` but there's NO migration that creates this bucket!

**Required Migration** (Missing):
```sql
INSERT INTO storage.buckets (id, name, public)
VALUES ('email-attachments', 'email-attachments', false)
ON CONFLICT (id) DO NOTHING;

-- RLS Policy for authenticated users
CREATE POLICY "email_attachments_upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'email-attachments');

CREATE POLICY "email_attachments_download"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = 'email-attachments');
```

## 6. Environment Variables Required

```env
# Resend Configuration
NEXT_RESEND_WEBHOOK_SECRET=...      # For webhook signature verification
RESEND_API_KEY=...                   # For sending emails via Resend

# Gemini AI Configuration
NEXT_GEMINI_API_KEY=...              # Default Gemini API key
GEMINI_API_KEY=...                   # Alternative env var

# Email Configuration
EMAIL_SENDER=noreply@trizel.ai       # From address for system emails
```

## 7. Database Configuration

### Indexes for Performance
- `idx_incoming_emails_account_id`: For filtering by account
- `idx_incoming_emails_status`: For finding emails by status
- `idx_email_attachments_incoming_email_id`: For attachment lookup

### Trigger Functions
- `set_incoming_emails_updated_at`: Auto-update timestamp on record changes

## Issues & Observations

### 1. CRITICAL: Missing Storage Bucket
**Status**: Unimplemented
**Impact**: Attachment upload will FAIL at runtime
**File**: `/api/email/ingest/route.ts` line 142-144 tries to upload to non-existent bucket

### 2. Missing Process Queue Trigger
**Status**: Partial Implementation
**Details**: The `/api/process-email-queue` endpoint exists but:
- Only processes `email_queue` table (different from `incoming_emails`)
- The Deno function is never explicitly invoked
- No cron job or scheduled trigger shown

### 3. Email Attachment Bucket Storage Path
**Current Implementation** (Line 139):
```typescript
const storagePath = `${accountId}/${newEmail.id}/${fileName}`;
```
**Note**: This properly includes account isolation

### 4. Token Usage Tracking
**Implementation Status**: Complete
- Extracts token counts from Gemini API response
- Stores in `ai_token_usage` table
- Tracks custom vs platform API key usage
- Source field set to 'email'

### 5. Vendor Lookup Robustness
**Concern**: Case-insensitive search may match wrong vendor
- No partial match or fuzzy matching
- Will fail silently if vendor not found (sets vendor_account_id to NULL)

### 6. Security Considerations

**RLS Policies**: 
- Only account members can access emails
- Service role can bypass for processing

**Signature Verification**: 
- HMAC-SHA256 signature validation implemented
- Prevents unauthorized webhook calls

**No Validation**:
- Email body is stored as-is (potential for large text)
- No content scanning or malware detection
- HTML email stored without sanitization

### 7. Error Handling
- Graceful attachment skip (continues on individual attachment failure)
- Email marked as 'failed' with error_message
- Token storage failure logged but doesn't block processing
- Vendor lookup failure logged but doesn't block invoice creation

## Integration Points

### Related Tables
- `accounts`: For vendor lookup
- `invoices`: Destination for processed emails
- `invoice_line_items`: Created from line item extraction
- `ai_token_usage`: Token consumption tracking
- `vendor_charge_code_mappings`: Charge code resolution
- `email_attachments`: Attachment metadata

### Related API Routes
- `/api/invoices/[invoiceId]`: View extracted invoices
- `/api/invoices/validate`: Validate invoice against rates
- `/api/vendor/charge-code-mappings`: Manage vendor charge codes

## Workflow: End-to-End

1. **Email Reception** (Real-time)
   - User sends invoice to `invoices+myteam@trizel.ai`
   - Resend receives email
   - Resend calls webhook with payload

2. **Ingestion** (Seconds)
   - Webhook endpoint validates signature
   - Extracts account from slug
   - Stores email record
   - Uploads attachments
   - Sets status to 'processing'

3. **Processing** (Minutes - on demand)
   - Deno function fetches 'processing' emails
   - Downloads attachments from storage
   - Calls Gemini API
   - Parses invoice data
   - Creates database records
   - Updates status to 'processed'

4. **Review** (Manual)
   - User views invoice in draft state
   - Can edit extracted data
   - Can approve for validation

## Deployment Notes

### Pre-requisites
1. Configure Resend webhook in Resend dashboard pointing to `/api/email/ingest`
2. Set `NEXT_RESEND_WEBHOOK_SECRET` from Resend dashboard
3. Configure Gemini API key
4. Create the missing `email-attachments` storage bucket

### Testing
1. Send test email to `invoices+{team-slug}@trizel.ai`
2. Verify email appears in incoming_emails table
3. Manually invoke Deno function or wait for scheduled trigger
4. Check invoice creation and line items

## Recommendations

1. **Create Storage Bucket Migration** - Add missing bucket creation
2. **Implement Scheduled Processing** - Add cron trigger for Deno function
3. **Add Email Content Validation** - Sanitize HTML, validate size limits
4. **Improve Vendor Matching** - Add fuzzy matching or manual selection UI
5. **Add Webhook Retry Logic** - Handle transient failures gracefully
6. **Implement Email Encryption** - Encrypt sensitive email content at rest
7. **Add Attachment Scanning** - Scan attachments for malware
8. **Rate Limiting** - Add rate limits to prevent abuse
