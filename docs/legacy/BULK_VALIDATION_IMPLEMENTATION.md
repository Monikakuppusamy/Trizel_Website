# Bulk Validation Implementation Guide

## Overview

The bulk validation feature allows users to select and validate multiple invoices simultaneously, improving efficiency when processing large batches of invoices. This document describes the implementation, architecture, and usage of the bulk validation system.

## Features

- Multi-select checkboxes for invoice selection
- "Select All" / "Deselect All" functionality
- Bulk operations toolbar with action controls
- Real-time progress tracking during validation
- Individual invoice status monitoring
- Error handling with partial failure support
- Maximum batch size limit (100 invoices)
- Confirmation dialog for large batches

## Architecture

### Components

#### 1. InvoiceListWithBulkSelection
**Location:** `apps/web/app/home/[account]/invoices/_components/invoice-list-with-bulk-selection.tsx`

Main component that extends the standard invoice list with bulk selection capabilities.

**Props:**
- `invoices`: Array of invoice objects
- `accountId`: Account UUID
- `accountSlug`: Account slug for routing
- `searchTerm`: Search filter
- `statusFilter`: Status filter
- `enableBulkSelection`: Toggle bulk selection (default: true)
- `onRefresh`: Callback after validation completes

**Features:**
- Filters selectable invoices (only 'received', 'extracted', 'validation_failed')
- Renders checkboxes for selectable invoices
- Highlights selected rows
- Integrates with BulkOperationsToolbar

#### 2. BulkOperationsToolbar
**Location:** `apps/web/app/home/[account]/invoices/_components/bulk-operations-toolbar.tsx`

Toolbar component that displays selection state and provides bulk actions.

**Props:**
- `selectedCount`: Number of selected items
- `totalCount`: Total selectable items
- `onSelectAll`: Select all callback
- `onDeselectAll`: Deselect all callback
- `allSelected`: Boolean flag
- `someSelected`: Boolean flag (indeterminate state)
- `selectedInvoiceIds`: Array of selected IDs
- `accountId`: Account UUID
- `onValidationComplete`: Callback after validation

**Features:**
- Master checkbox with indeterminate state
- Selected count badge
- Clear selection button
- Validate selected button
- Real-time progress indicator
- Success/error status display

### Hooks

#### 1. useBulkSelection
**Location:** `apps/web/app/home/[account]/invoices/_lib/hooks/use-bulk-selection.ts`

Manages multi-select state and operations.

**API:**
```typescript
const {
  selectedIds,           // Array of selected IDs
  selectedCount,         // Count of selections
  isSelected,            // Check if ID is selected
  toggleSelection,       // Toggle single item
  selectAll,             // Select all items
  deselectAll,           // Clear all selections
  toggleAll,             // Toggle all items
  selectMultiple,        // Select multiple items
  deselectMultiple,      // Deselect multiple items
  allSelected,           // All items selected flag
  someSelected,          // Some items selected flag
  maxReached,            // Max selection reached flag
} = useBulkSelection({ items, maxSelection: 100 });
```

#### 2. useBulkValidationProgress
**Location:** `apps/web/app/home/[account]/invoices/_lib/hooks/use-bulk-validation-progress.ts`

Tracks bulk validation progress with real-time updates via Supabase subscriptions.

**API:**
```typescript
const {
  batch,                 // Batch record with progress
  isConnected,           // Realtime connection status
  error,                 // Error state
  progressPercentage,    // Completion percentage
  isComplete,            // Completion flag
  isProcessing,          // Processing flag
} = useBulkValidationProgress({
  batchId,
  accountId,
  onComplete,
  onError,
});
```

#### 3. useBulkInvoiceStatuses
**Location:** `apps/web/app/home/[account]/invoices/_lib/hooks/use-bulk-validation-progress.ts`

Tracks individual invoice statuses during bulk validation.

**API:**
```typescript
const {
  statuses,              // Map of invoice ID to status
  isConnected,           // Realtime connection status
  getStatus,             // Get status for specific invoice
} = useBulkInvoiceStatuses(invoiceIds, accountId);
```

### Server Actions

#### 1. bulkValidateInvoicesAction
**Location:** `apps/web/app/home/[account]/invoices/_lib/server/bulk-validation-actions.ts`

Server action that processes bulk validation requests.

**Input Schema:**
```typescript
{
  invoiceIds: string[];  // Array of invoice UUIDs (1-100)
  accountId: string;     // Account UUID
}
```

**Process:**
1. Validates all invoices exist and belong to account
2. Creates batch tracking record in database
3. Processes invoices sequentially
4. Updates progress after each invoice
5. Returns summary with completed/failed counts

**Response:**
```typescript
{
  success: boolean;
  data?: {
    batchId: string;
    results: ValidationResult[];
    summary: {
      total: number;
      completed: number;
      failed: number;
    };
  };
  error?: string;
}
```

#### 2. getBulkValidationStatusAction
Gets current status of a bulk validation batch.

#### 3. cancelBulkValidationAction
Cancels an in-progress bulk validation batch.

### Database Schema

#### bulk_validation_batches Table
**Location:** `apps/web/supabase/migrations/20251119000000_create_bulk_validation_batches.sql`

Stores batch validation tracking information.

**Columns:**
- `id`: UUID (primary key)
- `account_id`: UUID (foreign key to accounts)
- `invoice_ids`: UUID[] (array of invoice IDs)
- `total_count`: Integer (total invoices in batch)
- `completed_count`: Integer (successfully validated)
- `failed_count`: Integer (validation failures)
- `status`: Enum ('pending', 'processing', 'completed', 'completed_with_errors', 'failed', 'cancelled')
- `last_processed_invoice_id`: UUID (nullable)
- `created_by`: UUID (user who started batch)
- `created_at`: Timestamp
- `completed_at`: Timestamp (nullable)

**Indexes:**
- `account_id`
- `status`
- `created_by`
- `created_at DESC`

**RLS Policies:**
- Users can view batches for accounts they're members of
- Users with 'invoices.validate' permission can create/update batches

## Usage Example

```tsx
import { InvoiceListWithBulkSelection } from './invoice-list-with-bulk-selection';

function InvoicesPage({ accountId, accountSlug }) {
  const [invoices, setInvoices] = useState([]);

  const handleRefresh = useCallback(() => {
    // Refetch invoices after validation
    fetchInvoices();
  }, []);

  return (
    <InvoiceListWithBulkSelection
      invoices={invoices}
      accountId={accountId}
      accountSlug={accountSlug}
      searchTerm=""
      statusFilter="all"
      enableBulkSelection={true}
      onRefresh={handleRefresh}
    />
  );
}
```

## User Flow

1. **Selection Phase**
   - User views invoice list
   - Checkboxes appear for selectable invoices
   - User can click individual checkboxes or use "Select All"
   - Selected count displays in toolbar

2. **Validation Phase**
   - User clicks "Validate Selected" button
   - For batches >10, confirmation dialog appears
   - Progress indicator shows with real-time updates
   - Each invoice is validated sequentially

3. **Completion Phase**
   - Progress reaches 100%
   - Summary shows completed vs failed counts
   - Success/warning toast notification
   - Invoice list refreshes automatically
   - User can dismiss progress indicator

## Error Handling

### Validation Failures
- Individual invoice failures don't stop the batch
- Failed invoices are marked with status and error message
- Batch completes with 'completed_with_errors' status
- User sees count of failed validations

### Network Errors
- Action returns error response
- Progress indicator removed
- Error toast notification shown
- User can retry validation

### Partial Failures
- Some invoices succeed, others fail
- Batch tracks both completed and failed counts
- User notified of partial success
- Failed invoices can be retried separately

## Performance Considerations

### Sequential Processing
- Invoices validated one at a time
- Prevents database connection exhaustion
- Ensures consistent validation quality
- ~2-3 seconds per invoice on average

### Batch Size Limits
- Maximum 100 invoices per batch
- Frontend enforces limit
- Backend validates limit
- Prevents timeout issues

### Real-time Updates
- Uses Supabase subscriptions
- Minimal bandwidth overhead
- Automatic reconnection handling
- Graceful degradation if unavailable

## Testing

### Unit Tests
**Location:** `apps/web/app/home/[account]/invoices/_components/__tests__/bulk-operations.test.tsx`

Tests cover:
- Hook functionality (selection, toggle, limits)
- Component rendering
- User interactions
- State management

### Integration Tests
Test scenarios:
- Select/deselect all functionality
- Validate small batch (5 invoices)
- Validate large batch (50+ invoices)
- Handle partial failures
- Progress tracking accuracy
- Real-time update delivery

### Manual Testing Checklist
- [ ] Select individual invoices
- [ ] Use "Select All" checkbox
- [ ] Clear selections with X button
- [ ] Validate 1 invoice
- [ ] Validate 10 invoices
- [ ] Validate 50+ invoices (check confirmation)
- [ ] Verify progress updates
- [ ] Check success notification
- [ ] Test with validation failures
- [ ] Verify list refresh after completion
- [ ] Test with network disruption
- [ ] Verify max selection (100) enforced

## Security

### Authorization
- RLS policies enforce account access
- 'invoices.validate' permission required
- User must be account member
- Server validates all invoice ownership

### Input Validation
- Invoice IDs validated as UUIDs
- Batch size limited to 100
- Account ID verified
- Zod schema validation

### Rate Limiting
- Sequential processing prevents abuse
- Database connection pooling
- Timeout protection

## Future Enhancements

1. **Parallel Processing** - Process multiple invoices concurrently (with limits)
2. **Batch Priority** - Allow urgent batches to jump queue
3. **Scheduled Validation** - Queue validation for off-peak hours
4. **Notification Center** - Send completion notifications
5. **Batch History** - View past bulk validation operations
6. **CSV Export** - Export validation results
7. **Retry Failed** - Bulk retry only failed invoices
8. **Filters** - Bulk validate by date range or carrier

## Troubleshooting

### Issue: Checkboxes not appearing
**Solution:** Verify invoices have status 'received', 'extracted', or 'validation_failed'

### Issue: Progress not updating
**Solution:** Check Supabase realtime connection and database permissions

### Issue: Validation button disabled
**Solution:** Ensure at least one invoice is selected

### Issue: Batch fails entirely
**Solution:** Check server logs for error details, verify account permissions

### Issue: Some invoices always fail
**Solution:** Check rate card data availability and invoice data completeness

## Related Documentation

- [Rate Validation Engine Guide](./RATE_VALIDATION_ENGINE_GUIDE.md)
- [Invoice Processing Pipeline](./INVOICE_PROCESSING_PIPELINE.md)
- [Real-time Features](./REALTIME_FEATURES.md)
