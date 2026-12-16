# API Specification

This is the API specification for the spec detailed in @agent-os/specs/2025-10-02-invoice-validation-completion/spec.md

> Created: 2025-10-02
> Version: 1.0.0

## Endpoints

### POST /api/invoices/upload

**Purpose:** Handle direct file upload with AI processing queue
**Parameters:**
- files: File[] (multipart form data)
- accountId: string (UUID)
**Response:**
```json
{
  "success": true,
  "uploadedFiles": [
    {
      "id": "uuid",
      "fileName": "string",
      "processingJobId": "uuid",
      "status": "uploaded"
    }
  ]
}
```
**Errors:** 400 (Invalid file), 413 (File too large), 500 (Server error)

### GET /api/invoices/processing-status/[jobId]

**Purpose:** Check AI processing status for uploaded files
**Parameters:**
- jobId: string (UUID path parameter)
**Response:**
```json
{
  "status": "processing|completed|failed",
  "progress": 75,
  "extractedData": {
    "invoiceNumber": "string",
    "amount": "number",
    "date": "string",
    "lineItems": []
  },
  "error": "string|null"
}
```
**Errors:** 404 (Job not found), 500 (Server error)

### POST /api/invoices/confirm-extraction

**Purpose:** Confirm AI-extracted data and trigger validation
**Parameters:**
```json
{
  "jobId": "uuid",
  "confirmedData": {
    "invoiceNumber": "string",
    "amount": "number",
    "date": "string",
    "lineItems": []
  },
  "accountId": "uuid"
}
```
**Response:**
```json
{
  "success": true,
  "invoiceId": "uuid",
  "validationTriggered": true
}
```
**Errors:** 400 (Invalid data), 404 (Job not found), 500 (Validation failed)

### POST /api/invoices/bulk-validate

**Purpose:** Trigger bulk validation for selected invoices
**Parameters:**
```json
{
  "invoiceIds": ["uuid"],
  "accountId": "uuid",
  "validationOptions": {
    "immediate": true,
    "notifyOnComplete": true
  }
}
```
**Response:**
```json
{
  "success": true,
  "bulkJobId": "uuid",
  "queuedCount": 5,
  "estimatedCompletion": "2025-10-02T10:30:00Z"
}
```
**Errors:** 400 (Invalid invoice IDs), 403 (Unauthorized), 500 (Processing failed)

### GET /api/invoices/bulk-status/[bulkJobId]

**Purpose:** Check status of bulk validation operation
**Parameters:**
- bulkJobId: string (UUID path parameter)
**Response:**
```json
{
  "status": "processing|completed|partial_failure",
  "totalItems": 10,
  "completedItems": 7,
  "failedItems": 1,
  "results": [
    {
      "invoiceId": "uuid",
      "status": "completed|failed|pending",
      "validationId": "uuid|null",
      "error": "string|null"
    }
  ]
}
```
**Errors:** 404 (Job not found), 500 (Server error)

## Server Actions

### uploadInvoiceFilesAction
**Purpose:** Handle file upload and trigger AI processing
**Implementation:** Uses enhanceAction with file validation schema
**Business Logic:**
- Validate file types (PDF, Excel, images)
- Upload to Supabase Storage with account organization
- Create invoice records with 'processing' status
- Queue for AI processing with priority flag
- Return processing job IDs for status tracking

### confirmExtractionAction
**Purpose:** Process user confirmation of AI-extracted data
**Implementation:** Enhanced action with extraction data validation
**Business Logic:**
- Validate user corrections to AI extraction
- Create final invoice record with confirmed data
- Trigger validation against rate cards
- Update processing status to 'validated'
- Send notifications to relevant users

### bulkValidateInvoicesAction
**Purpose:** Coordinate bulk validation operations
**Implementation:** Enhanced action with batch processing logic
**Business Logic:**
- Validate user permissions for all selected invoices
- Create bulk operation tracking record
- Queue individual validations with bulk job reference
- Update bulk status as individual validations complete
- Send completion notifications when bulk job finishes

## Database Functions

### Enhanced Processing Functions
**Modify existing function:** `process-incoming-emails/index.ts`
- Add support for direct upload processing
- Implement priority queue (direct uploads first)
- Add status update callbacks to database
- Enhanced error handling and retry logic

### Real-time Notification Functions
**New functions needed:**
- `notify_processing_status_change()` - Trigger realtime updates for processing
- `notify_validation_complete()` - Trigger realtime updates for validation completion
- `notify_bulk_operation_progress()` - Update bulk operation status

### Bulk Operation Functions
**New functions needed:**
- `create_bulk_validation_job()` - Initialize bulk operation tracking
- `update_bulk_job_progress()` - Update progress as individual items complete
- `complete_bulk_validation_job()` - Finalize bulk operation with summary