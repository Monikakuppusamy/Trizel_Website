
'use client';

import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

import { DataTable } from '@kit/ui/data-table';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';
import { formatDateTime } from '~/lib/utils/date-format';

interface FailedInvoicesListProps {
  accountId: string;
  accountSlug: string;
}

function useFailedEmails(accountId: string) {
  const queryKey = useMemo(() => ['failed-emails', accountId], [accountId]);

  const { data, isLoading, error } = useQuery({
    queryKey: queryKey,
    queryFn: async () => {
      const response = await fetch(`/api/incoming-emails?account_id=${accountId}&status=failed`);
      if (!response.ok) {
        throw new Error('Failed to fetch failed emails');
      }
      return response.json();
    },
  });

  return { data, isLoading, error };
}

export function FailedInvoicesList({ accountId, accountSlug }: FailedInvoicesListProps) {
  const { data: failedEmails, isLoading, error } = useFailedEmails(accountId);
  const queryClient = useQueryClient();

  const updateEmailStatusMutation = useMutation({
    mutationFn: async ({ emailId, status }: { emailId: string; status: string }) => {
      const response = await fetch(`/api/incoming-emails/${emailId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update email status');
      }
      return response.json();
    },
    onSuccess: () => {
      toast.success('Email status updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['failed-emails', accountId] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to update email status.');
    },
  });

  const handleRetry = (emailId: string) => {
    updateEmailStatusMutation.mutate({ emailId, status: 'processing' });
  };

  const handleDismiss = (emailId: string) => {
    updateEmailStatusMutation.mutate({ emailId, status: 'ignored' }); // Or another appropriate status
  };

  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Existing memoization pattern
  const columns = useMemo(() => [
    {
      header: 'Received At',
      accessorKey: 'received_at',
      cell: ({ row }: { row: any }) => formatDateTime(row.original.received_at),
    },
    {
      header: 'Sender',
      accessorKey: 'sender',
    },
    {
      header: 'Subject',
      accessorKey: 'subject',
    },
    {
      header: 'Error Message',
      accessorKey: 'error_message',
    },
    {
      id: 'actions',
      cell: ({ row }: { row: any }) => (
        <div className="flex space-x-2">
          <Button size="sm" onClick={() => handleRetry(row.original.id)}>Retry</Button>
          <Button variant="outline" size="sm" onClick={() => handleDismiss(row.original.id)}>Dismiss</Button>
        </div>
      ),
    },
  ], []);

  if (isLoading) {
    return <div>Loading failed emails...</div>;
  }

  if (error) {
    return <div>Error loading failed emails: {error.message}</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Failed Invoices</CardTitle>
        <CardDescription>
          Emails that could not be processed automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable 
          columns={columns}
          data={failedEmails || []}
        />
      </CardContent>
    </Card>
  );
}
