
'use client';

import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { DataTable } from '@kit/ui/data-table';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';

interface ReviewInvoicesListProps {
  accountId: string;
  accountSlug: string;
}

function useProcessingInvoices(accountId: string) {
  const queryKey = useMemo(() => ['processing-invoices', accountId], [accountId]);

  const { data, isLoading, error } = useQuery({
    queryKey: queryKey,
    queryFn: async () => {
      const response = await fetch(`/api/invoices?account_id=${accountId}&status=processing`);
      if (!response.ok) {
        throw new Error('Failed to fetch processing invoices');
      }
      return response.json();
    },
  });

  return { data, isLoading, error };
}

export function ReviewInvoicesList({ accountId, accountSlug }: ReviewInvoicesListProps) {
  const { data: processingInvoices, isLoading, error } = useProcessingInvoices(accountId);
  const queryClient = useQueryClient();

  const updateInvoiceStatusMutation = useMutation({
    mutationFn: async ({ invoiceId, status }: { invoiceId: string; status: string }) => {
      const response = await fetch(`/api/invoices/${invoiceId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update invoice status');
      }
      return response.json();
    },
    onSuccess: () => {
      toast.success('Invoice status updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['processing-invoices', accountId] });
      queryClient.invalidateQueries({ queryKey: ['invoices', accountId] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to update invoice status.');
    },
  });

  const handleApprove = (invoiceId: string) => {
    updateInvoiceStatusMutation.mutate({ invoiceId, status: 'validated' });
  };

  const handleReject = (invoiceId: string) => {
    updateInvoiceStatusMutation.mutate({ invoiceId, status: 'disputed' });
  };

  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Existing memoization pattern
  const columns = useMemo(() => [
    {
      header: 'Invoice ID',
      accessorKey: 'invoice_number',
    },
    {
      header: 'Vendor',
      accessorKey: 'vendor_name',
    },
    {
      header: 'Total Amount',
      accessorKey: 'total_amount',
      cell: ({ row }: { row: any }) => `${row.original.currency_id || 'N/A'} ${row.original.total_amount}`,
    },
    {
      header: 'Invoice Date',
      accessorKey: 'invoice_date',
    },
    {
      header: 'Due Date',
      accessorKey: 'due_date',
    },
    {
      id: 'actions',
      cell: ({ row }: { row: any }) => (
        <div className="flex space-x-2">
          <Button variant="outline" size="sm" onClick={() => console.log('Edit', row.original.id)}>Edit</Button>
          <Button size="sm" onClick={() => handleApprove(row.original.id)}>Approve</Button>
          <Button variant="destructive" size="sm" onClick={() => handleReject(row.original.id)}>Reject</Button>
        </div>
      ),
    },
  ], []);

  if (isLoading) {
    return <div>Loading invoices for review...</div>;
  }

  if (error) {
    return <div>Error loading invoices: {error.message}</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoices for Review</CardTitle>
        <CardDescription>
          Invoices that have been AI-processed and are awaiting your validation.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={processingInvoices || []}
        />
      </CardContent>
    </Card>
  );
}
