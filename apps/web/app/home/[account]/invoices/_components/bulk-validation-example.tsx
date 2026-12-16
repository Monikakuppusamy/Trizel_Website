/**
 * Example integration of bulk validation functionality
 * This file demonstrates how to use the bulk validation components together
 *
 * Usage:
 * 1. Import InvoiceListWithBulkSelection instead of InvoiceList
 * 2. Pass the required props including accountId and onRefresh callback
 * 3. The component handles all bulk selection and validation automatically
 */

'use client';

import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { InvoiceListWithBulkSelection } from './invoice-list-with-bulk-selection';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';

interface BulkValidationExampleProps {
  accountId: string;
  accountSlug: string;
}

export function BulkValidationExample({ accountId, accountSlug }: BulkValidationExampleProps) {
  // Fetch invoices with React Query for automatic refetching
  const {
    data: invoices,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['invoices', accountId],
    queryFn: async () => {
      const response = await fetch(`/api/invoices?account_id=${accountId}`);
      if (!response.ok) {
        throw new Error('Failed to fetch invoices');
      }
      return response.json();
    },
  });

  // Callback to refresh invoice list after validation
  const handleValidationComplete = useCallback(() => {
    // Refetch invoices to show updated validation statuses
    refetch();
  }, [refetch]);

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Loading Invoices...</CardTitle>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoices</CardTitle>
      </CardHeader>
      <CardContent>
        <InvoiceListWithBulkSelection
          invoices={invoices || []}
          accountId={accountId}
          accountSlug={accountSlug}
          searchTerm=""
          statusFilter="all"
          enableBulkSelection={true}
          onRefresh={handleValidationComplete}
        />
      </CardContent>
    </Card>
  );
}

/**
 * Features included:
 *
 * 1. Multi-select checkboxes on each invoice row
 * 2. "Select All" / "Deselect All" functionality via checkbox in toolbar
 * 3. Selected count display showing "X selected"
 * 4. Clear button to deselect all items
 * 5. "Validate Selected" button (only enabled when items are selected)
 * 6. Confirmation dialog for large batches (>10 invoices)
 * 7. Real-time progress tracking during validation
 * 8. Progress bar showing completion percentage
 * 9. Success/error status for each invoice
 * 10. Automatic list refresh after validation completes
 *
 * Bulk validation logic:
 * - Only invoices with status 'received', 'extracted', or 'validation_failed' can be selected
 * - Maximum 100 invoices per batch
 * - Processes invoices sequentially to manage resource usage
 * - Updates database with progress tracking
 * - Handles partial failures gracefully
 * - Provides detailed error messages for failed validations
 */
