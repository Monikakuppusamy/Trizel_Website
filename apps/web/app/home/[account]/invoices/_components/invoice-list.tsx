'use client';

import { useMemo, useTransition } from 'react';
import Link from 'next/link';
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
import { Eye, MoreHorizontal, AlertTriangle, CheckCircle, Clock, Trash2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { toast } from '@kit/ui/sonner';
import { deleteInvoiceAction } from '../_lib/server/invoice-actions';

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

interface InvoiceListProps {
  invoices: Invoice[];
  accountSlug: string;
  searchTerm: string;
  statusFilter: string;
  onDeleteSuccess?: () => void;
}

export function InvoiceList({ invoices, accountSlug, searchTerm, statusFilter, onDeleteSuccess }: InvoiceListProps) {
  const [isPending, startTransition] = useTransition();

  const filteredInvoices = useMemo(() => {
    return invoices.filter((invoice) => {
      const matchesSearch = searchTerm === '' ||
        invoice.invoice_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.bol_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.carrier?.carrier_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        invoice.organization?.org_name.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'all' || invoice.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [invoices, searchTerm, statusFilter]);

  const handleDeleteInvoice = async (invoiceId: string, invoiceNumber: string) => {
    if (!confirm(`Are you sure you want to delete invoice ${invoiceNumber}? This action cannot be undone.`)) {
      return;
    }

    startTransition(async () => {
      try {
        const result = await deleteInvoiceAction({ invoiceId });

        if (result.success) {
          toast.success('Invoice deleted successfully');
          // Refresh the invoice list from the dashboard
          onDeleteSuccess?.();
        } else {
          toast.error(result.error || 'Failed to delete invoice');
        }
      } catch (error) {
        console.error('Error deleting invoice:', error);
        toast.error('An error occurred while deleting the invoice');
      }
    });
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      received: { 
        label: 'Received', 
        className: 'bg-muted text-muted-foreground border-border',
        icon: Clock 
      },
      processing: {
        label: 'Processing',
        className: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-700',
        icon: Clock
      },
      extracted: {
        // Plan 50-18: AI extraction complete, awaiting validation. Sky tone is distinct
        // from processing's blue and validated's purple per CONTEXT.md scope-table row 6.
        label: 'Extracted',
        className: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-700',
        icon: CheckCircle,
      },
      validated: {
        label: 'Validated', 
        className: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-300 dark:border-purple-700',
        icon: CheckCircle 
      },
      discrepancy_found: { 
        label: 'Discrepancy', 
        className: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border-orange-300 dark:border-orange-700',
        icon: AlertTriangle 
      },
      approved: { 
        label: 'Approved', 
        className: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300 border-green-300 dark:border-green-700',
        icon: CheckCircle 
      },
      disputed: { 
        label: 'Disputed', 
        className: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border-red-300 dark:border-red-700',
        icon: AlertTriangle 
      },
      paid: { 
        label: 'Paid', 
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
        icon: CheckCircle 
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
        rowClassName: 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800'
      };
    } else if (daysUntilDue <= 7) {
      return {
        type: 'dueSoon',
        text: `Due in ${daysUntilDue} days`,
        className: 'text-orange-600 dark:text-orange-400 font-medium',
        rowClassName: 'bg-orange-50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-800'
      };
    }
    return null;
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
      <Table>
        <TableHeader>
          <TableRow>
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
            
            return (
              <TableRow 
                key={invoice.id} 
                className={dueDateStatus?.rowClassName || ''}
              >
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
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-red-600 dark:text-red-400"
                      onClick={() => handleDeleteInvoice(invoice.id, invoice.invoice_number)}
                      disabled={isPending}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete Invoice
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
