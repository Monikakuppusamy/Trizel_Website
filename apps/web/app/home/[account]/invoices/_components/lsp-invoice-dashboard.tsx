'use client';

import { useState, useCallback, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { formatDate } from '~/lib/utils/date-format';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { FileText, Clock, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

import { ListCutNotice } from '~/components/list-cut-notice';

import type { LspInvoiceListData, LspInvoiceSummary } from '../_lib/server/lsp-invoices.loader';
import { InvoiceListPagination } from './invoice-list-pagination';

interface LspInvoiceDashboardProps {
  accountId: string;
  accountSlug: string;
  accountName: string;
  initialData: LspInvoiceListData;
}

export function LspInvoiceDashboard({
  accountId,
  accountSlug,
  accountName,
  initialData,
}: LspInvoiceDashboardProps) {
  // TRZ-523: the server renders the page in the URL (`?page=`); paging and refresh ask it to render again, so the list
  // is always the latest server data rather than a copy held here.
  const data = initialData;
  const router = useRouter();
  const pathname = usePathname();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isRefreshing, startRefreshTransition] = useTransition();

  // Filter invoices based on task status
  const filteredInvoices = data.invoices.filter((invoice) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'open') return invoice.open_task_count > 0;
    if (statusFilter === 'in_progress') return invoice.in_progress_task_count > 0;
    if (statusFilter === 'resolved')
      return invoice.resolved_task_count > 0 && invoice.open_task_count === 0;
    return true;
  });

  // Reloads the list and the summary from the server, on the page already shown.
  const handleRefresh = useCallback(() => {
    startRefreshTransition(() => {
      router.refresh();
    });
  }, [router]);

  const handlePageChange = useCallback(
    (page: number) => {
      startRefreshTransition(() => {
        router.push(`${pathname}?page=${page}`, { scroll: false });
      });
    },
    [router, pathname],
  );

  const getStatusBadge = (invoice: LspInvoiceSummary) => {
    if (invoice.open_task_count > 0) {
      return (
        <Badge variant="destructive" className="flex items-center gap-1">
          <AlertCircle className="h-3 w-3" />
          {invoice.open_task_count} open
        </Badge>
      );
    }
    if (invoice.in_progress_task_count > 0) {
      return (
        <Badge variant="default" className="flex items-center gap-1 bg-blue-500">
          <Clock className="h-3 w-3" />
          {invoice.in_progress_task_count} in progress
        </Badge>
      );
    }
    if (invoice.total_task_count > 0) {
      return (
        <Badge variant="secondary" className="flex items-center gap-1 bg-green-100 text-green-800">
          <CheckCircle2 className="h-3 w-3" />
          All resolved
        </Badge>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <ListCutNotice truncated={data.truncated} shown={data.summary.total_invoices} noun="invoices" />

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Invoices</CardTitle>
            <FileText className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.summary.total_invoices}</div>
            <p className="text-muted-foreground text-xs">
              From vendor relationships
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Open Tasks</CardTitle>
            <AlertCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">
              {data.summary.total_open_tasks}
            </div>
            <p className="text-muted-foreground text-xs">
              Requiring attention
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Invoices with Tasks</CardTitle>
            <Clock className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.summary.invoices_with_open_tasks}
            </div>
            <p className="text-muted-foreground text-xs">
              Need your review
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">My Assigned</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.summary.total_assigned_tasks}
            </div>
            <p className="text-muted-foreground text-xs">
              Tasks assigned to you
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Invoice List */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Invoice Tasks</CardTitle>
            <CardDescription>
              View and manage tasks assigned to you on shipper invoices
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Invoices</SelectItem>
                <SelectItem value="open">Open Tasks</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefresh}
              disabled={isRefreshing}
              aria-label="Refresh invoices"
              data-test="lsp-invoice-refresh"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {filteredInvoices.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center">
              <FileText className="mx-auto mb-4 h-12 w-12 opacity-50" />
              <p>No invoices found</p>
              <p className="mt-1 text-sm">
                {statusFilter !== 'all'
                  ? 'Try changing the filter'
                  : 'You have no assigned tasks or vendor relationships with shippers'}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Shipper</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Tasks</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">
                      {invoice.invoice_number || 'N/A'}
                    </TableCell>
                    <TableCell>
                      {invoice.shipper?.name || 'Unknown'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{invoice.status}</Badge>
                    </TableCell>
                    <TableCell>{getStatusBadge(invoice)}</TableCell>
                    <TableCell className="text-right">
                      {invoice.total_amount?.toLocaleString('en-US', {
                        style: 'currency',
                        currency: invoice.currency_code || 'USD',
                      }) || '-'}
                    </TableCell>
                    <TableCell>
                      {invoice.invoice_date
                        ? formatDate(invoice.invoice_date)
                        : '-'}
                    </TableCell>
                    <TableCell>
                      <Button asChild variant="ghost" size="sm">
                        <Link
                          href={`/home/${accountSlug}/invoices/${invoice.id}?tab=comments`}
                        >
                          View
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="mt-4">
            <InvoiceListPagination
              page={data.paging.page}
              pageSize={data.paging.pageSize}
              totalCount={data.paging.totalCount}
              disabled={isRefreshing}
              onPageChange={handlePageChange}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
