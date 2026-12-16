# Invoice Extraction Confirmation Flow

## Overview

The extraction confirmation flow allows users to review and correct AI-extracted invoice data before proceeding with validation. This ensures data accuracy and gives users control over the validation process.

## Architecture

### Components

1. **ExtractionPreview** (`_components/extraction-preview.tsx`)
   - Main component for displaying and editing extracted data
   - Supports inline editing with validation
   - Calculates line item amounts automatically
   - Provides save draft and confirm actions

2. **ExtractionConfirmationDialog** (`_components/extraction-confirmation-dialog.tsx`)
   - Dialog wrapper for the preview component
   - Handles data loading and error states
   - Provides modal interface for confirmation

3. **InvoiceUploadWithConfirmation** (`_components/invoice-upload-with-confirmation.tsx`)
   - Integrates upload and confirmation flows
   - Shows confirmation dialog after processing completes

### Server Actions

Located in `_lib/server/extraction-actions.ts`:

1. **confirmExtractionAction**
   - Saves confirmed data to database
   - Updates invoice status to 'validated'
   - Triggers validation readiness
   - Supports draft mode for partial confirmations

2. **saveDraftAction**
   - Saves partial confirmation data
   - Allows resuming confirmation later
   - Preserves user progress

3. **getInvoiceExtractionAction**
   - Fetches invoice data for confirmation
   - Validates permissions
   - Returns extracted data and metadata

### State Management

The confirmation flow tracks these states:

- **pending**: Initial state when extraction completes
- **draft**: User has saved partial confirmation
- **confirmed**: User has confirmed all data
- **validation-ready**: Invoice ready for validation engine

## Data Flow

```
1. Upload Invoice
   ↓
2. AI Extraction (Edge Function)
   ↓
3. Store extracted_data in database
   ↓
4. Invoice status: 'processing'
   ↓
5. User opens confirmation dialog
   ↓
6. User reviews/edits data
   ↓
7a. Save Draft (optional)
    - Status stays 'processing'
    - extracted_data.confirmation_status: 'draft'
   ↓
7b. Confirm Data
    - Status changes to 'validated'
    - extracted_data.confirmation_status: 'confirmed'
    - Invoice ready for validation
```

## Usage Examples

### Basic Confirmation

```tsx
import { ExtractionPreview } from './_components/extraction-preview';

function MyComponent() {
  return (
    <ExtractionPreview
      invoiceId="invoice-uuid"
      accountId="account-uuid"
      extractedData={data}
      onConfirmSuccess={() => console.log('Confirmed!')}
    />
  );
}
```

### With Dialog

```tsx
import { ExtractionConfirmationDialog } from './_components/extraction-confirmation-dialog';

function MyComponent() {
  const [open, setOpen] = useState(false);

  return (
    <ExtractionConfirmationDialog
      open={open}
      onOpenChange={setOpen}
      invoiceId="invoice-uuid"
      accountId="account-uuid"
      onConfirmSuccess={() => console.log('Confirmed!')}
    />
  );
}
```

### With Upload Integration

```tsx
import { InvoiceUploadWithConfirmation } from './_components/invoice-upload-with-confirmation';

function UploadPage() {
  return (
    <InvoiceUploadWithConfirmation
      accountId="account-uuid"
      accountSlug="account-slug"
    />
  );
}
```

## Schema Validation

All data is validated using Zod schemas defined in `_lib/schemas/extraction-confirmation.schema.ts`:

- **ExtractedDataSchema**: Validates complete invoice data
- **ExtractedLineItemSchema**: Validates individual line items
- **ConfirmExtractionSchema**: Validates confirmation requests
- **SaveDraftSchema**: Validates draft save requests

### Required Fields

- invoice_number
- invoice_date
- total_amount
- currency
- line_items (at least one)

### Optional Fields

- bol_number
- booking_date
- bol_date
- carrier_name
- origin
- destination

## Testing

Tests are located in:
- `_lib/schemas/__tests__/extraction-confirmation.schema.test.ts`
- `_lib/server/__tests__/extraction-actions.test.ts`
- `_components/__tests__/extraction-preview.test.tsx`

Run tests:
```bash
pnpm test
```

## Security

- All actions require authentication (`auth: true`)
- Permission checks via `has_permission` RPC
- Invoice must be in 'processing' status to confirm
- Users can only confirm invoices for their account

## Future Enhancements

1. Auto-save drafts periodically
2. Comparison view showing changes from original extraction
3. Confidence scores for extracted fields
4. Bulk confirmation for multiple invoices
5. Historical extraction comparison
6. Smart defaults based on past confirmations

## Related Documentation

- Main spec: `/agent-os/specs/2025-10-02-invoice-validation-completion/spec.md`
- Tasks: `/agent-os/specs/2025-10-02-invoice-validation-completion/tasks.md`
- Upload actions: `_lib/server/upload-actions.ts`
- Real-time hooks: `_lib/hooks/use-invoice-realtime.ts`
