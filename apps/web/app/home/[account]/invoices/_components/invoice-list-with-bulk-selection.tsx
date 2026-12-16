'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Eye, MoreHorizontal, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';

import { useBulkSelection } from '../_lib/hooks/use-bulk-selection';
import { BulkOperationsToolbar } from './bulk-operations-toolbar';

interface Invoice {
  id: string;
  invoice_number: string;
  bol_number: string | null;
  status: string;
  total_amount: number | null;
  invoice_date: string | null;
  due_date: string | null;
  created_at: string;
  carrier: { carrier_name: string } | null;
  organization: { org_name: string } | null;
  currency: { currency_code: string } | null;
  discrepancy_count: number;
  discrepancy_amount: number;
}

interface InvoiceListWithBulkSelectionProps {
  invoices: Invoice[];
  accountId: string;
  accountSlug: string;
  searchTerm: string;
  statusFilter: string;
  enableBulkSelection?: boolean;
  onRefresh?: () => void;
}

export function InvoiceListWithBulkSelection({
  invoices,
  accountId,
  accountSlug,
  searchTerm,
  statusFilter,
  enableBulkSelection = true,
  onRefresh,
}: InvoiceListWithBulkSelectionProps) {
  const filteredInvoices = useMemo(() => {
    return invoices.filter((invoice) => {
      const matchesSearch =
        searchTerm === '' ||
        invoice.invoice_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.bol_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.carrier?.carrier_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.organization?.org_name.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'all' || invoice.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [invoices, searchTerm, statusFilter]);

  // Only allow selection of invoices that can be validated
  const selectableInvoices = useMemo(() => {
    return filteredInvoices.filter((invoice) => {
      // Only allow selection of invoices that are ready for validation
      return ['received', 'extracted', 'validation_failed'].includes(invoice.status);
    });
  }, [filteredInvoices]);

  const {
    selectedIds,
    selectedCount,
    isSelected,
    toggleSelection,
    selectAll,
    deselectAll,
    allSelected,
    someSelected,
  } = useBulkSelection({
    items: selectableInvoices,
    maxSelection: 100,
  });

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      received: {
        label: 'Received',
        className:
          'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-600',
        icon: Clock,
      },
      processing: {
        label: 'Processing',
        className:
          'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        icon: Clock,
      },
      extracted: {
        label: 'Extracted',
        className:
          'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700',
        icon: CheckCircle,
      },
      validated: {
        label: 'Validated',
        className:
          'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-300 dark:border-purple-700',
        icon: CheckCircle,
      },
      discrepancy_found: {
        label: 'Discrepancy',
        className:
          'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border-orange-300 dark:border-orange-700',
        icon: AlertTriangle,
      },
      approved: {
        label: 'Approved',
        className:
          'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 border-green-300 dark:border-green-700',
        icon: CheckCircle,
      },
      disputed: {
        label: 'Disputed',
        className:
          'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border-red-300 dark:border-red-700',
        icon: AlertTriangle,
      },
      paid: {
        label: 'Paid',
        className:
          'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
        icon: CheckCircle,
      },
      validation_failed: {
        label: 'Validation Failed',
        className:
          'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border-red-300 dark:border-red-700',
        icon: AlertTriangle,
      },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.received;
    const StatusIcon = config.icon;

    return (
      <Badge variant="outline" className={`flex items-center gap-1 ${config.className}`}>
        <StatusIcon className="h-3 w-3" />
        {config.label}
      </Badge>
    );
  };

  const formatCurrency = (amount: number | null, currencyCode: string = 'USD') => {
    if (!amount) return '-';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
    }).format(amount);
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const getDueDateStatus = (dueDate: string | null, status: string) => {
    if (!dueDate || status === 'paid') return null;

    const today = new Date();
    const due = new Date(dueDate);
    const daysUntilDue = Math.floor((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (daysUntilDue < 0) {
      return {
        type: 'overdue',
        text: `Overdue by ${Math.abs(daysUntilDue)} days`,
        className: 'text-red-600 dark:text-red-400 font-semibold',
        rowClassName: 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800',
      };
    } else if (daysUntilDue <= 7) {
      return {
        type: 'dueSoon',
        text: `Due in ${daysUntilDue} days`,
        className: 'text-orange-600 dark:text-orange-400 font-medium',
        rowClassName: 'bg-orange-50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-800',
      };
    }
    return null;
  };

  const isInvoiceSelectable = (invoice: Invoice) => {
    return ['received', 'extracted', 'validation_failed'].includes(invoice.status);
  };

  if (filteredInvoices.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-muted-foreground">No invoices found matching your criteria.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Bulk operations toolbar */}
      {enableBulkSelection && selectableInvoices.length > 0 && (
        <BulkOperationsToolbar
          selectedCount={selectedCount}
          totalCount={selectableInvoices.length}
          onSelectAll={selectAll}
          onDeselectAll={deselectAll}
          allSelected={allSelected}
          someSelected={someSelected}
          selectedInvoiceIds={selectedIds}
          accountId={accountId}
          onValidationComplete={onRefresh}
        />
      )}

      {/* Invoice table */}
      <Table>
        <TableHeader>
          <TableRow>
            {enableBulkSelection && selectableInvoices.length > 0 && (
              <TableHead className="w-[50px]">
                <span className="sr-only">Select</span>
              </TableHead>
            )}
            <TableHead>Invoice #</TableHead>
            <TableHead>BOL/AWB</TableHead>
            <TableHead>Carrier</TableHead>
            <TableHead>Organization</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Discrepancies</TableHead>
            <TableHead>Invoice Date</TableHead>
            <TableHead>Due Date</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredInvoices.map((invoice) => {
            const dueDateStatus = getDueDateStatus(invoice.due_date, invoice.status);
            const selectable = isInvoiceSelectable(invoice);
            const selected = isSelected(invoice.id);

            return (
              <TableRow
                key={invoice.id}
                className={`
                  ${dueDateStatus?.rowClassName || ''}
                  ${selected ? 'bg-blue-50 dark:bg-blue-950/20' : ''}
                `}
              >
                {enableBulkSelection && selectableInvoices.length > 0 && (
                  <TableCell>
                    {selectable && (
                      <Checkbox
                        checked={selected}
                        onCheckedChange={() => toggleSelection(invoice.id)}
                        aria-label={`Select invoice ${invoice.invoice_number}`}
                      />
                    )}
                  </TableCell>
                )}
                <TableCell className="font-medium">
                  <Link
                    href={`/home/${accountSlug}/invoices/${invoice.id}`}
                    className="text-primary hover:underline"
                  >
                    {invoice.invoice_number}
                  </Link>
                </TableCell>
                <TableCell>{invoice.bol_number || '-'}</TableCell>
                <TableCell>{invoice.carrier?.carrier_name || '-'}</TableCell>
                <TableCell>{invoice.organization?.org_name || '-'}</TableCell>
                <TableCell>
                  {formatCurrency(invoice.total_amount, invoice.currency?.currency_code)}
                </TableCell>
                <TableCell>{getStatusBadge(invoice.status)}</TableCell>
                <TableCell>
                  {invoice.discrepancy_count > 0 ? (
                    <div className="flex items-center gap-1">
                      <Badge variant="destructive" className="text-xs">
                        {invoice.discrepancy_count}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatCurrency(invoice.discrepancy_amount, invoice.currency?.currency_code)}
                      </span>
                    </div>
                  ) : (
                    <Badge variant="secondary" className="text-xs">
                      None
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{formatDate(invoice.invoice_date || invoice.created_at)}</TableCell>
                <TableCell>
                  {invoice.due_date ? (
                    <div>
                      <div>{formatDate(invoice.due_date)}</div>
                      {dueDateStatus && (
                        <div className={`text-xs ${dueDateStatus.className}`}>
                          {dueDateStatus.text}
                        </div>
                      )}
                    </div>
                  ) : (
                    '-'
                  )}
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="h-8 w-8 p-0">
                        <span className="sr-only">Open menu</span>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link href={`/home/${accountSlug}/invoices/${invoice.id}`}>
                          <Eye className="h-4 w-4 mr-2" />
                          View Details
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem>Download</DropdownMenuItem>
                      {invoice.status === 'received' && (
                        <DropdownMenuItem>Process Invoice</DropdownMenuItem>
                      )}
                      {invoice.status === 'validated' && (
                        <DropdownMenuItem>Request Approval</DropdownMenuItem>
                      )}
                      {invoice.status === 'approved' && (
                        <DropdownMenuItem>Mark as Paid</DropdownMenuItem>
                      )}
                      {invoice.discrepancy_count > 0 && invoice.status !== 'paid' && (
                        <DropdownMenuItem>Resolve Discrepancies</DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {filteredInvoices.length > 10 && (
        <div className="flex justify-center">
          <Button variant="outline">Load More</Button>
        </div>
      )}
    </div>
  );
}
