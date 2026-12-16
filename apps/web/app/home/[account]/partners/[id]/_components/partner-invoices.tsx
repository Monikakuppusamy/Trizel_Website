'use client';

import { useEffect, useState } from 'react';
import { FileText, Eye, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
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
import { Skeleton } from '@kit/ui/skeleton';
import { getSupabaseClient } from '@kit/supabase/client';
import { format } from 'date-fns';
import { formatCurrency } from '~/lib/utils/format';
import Link from 'next/link';

interface PartnerInvoicesProps {
  relationshipId: string;
  accountId: string;
}

interface Invoice {
  id: string;
  invoice_number: string;
  parent_invoice_id: string | null;
  total_amount: number;
  currency_code: string;
  status: string;
  markup_percentage: number;
  markup_type: string;
  created_at: string;
  parent_invoice?: {
    invoice_number: string;
  };
}

export function PartnerInvoices({
  relationshipId,
  accountId
}: PartnerInvoicesProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalMarkupEarned, setTotalMarkupEarned] = useState(0);

  useEffect(() => {
    loadInvoices();
  }, [relationshipId]);

  const loadInvoices = async () => {
    try {
      const supabase = getSupabaseClient();
      
      // Get invoices created through this partner relationship
      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          parent_invoice:parent_invoice_id(invoice_number)
        `)
        .eq('partner_relationship_id', relationshipId)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      
      setInvoices((data || []) as any);

      // Calculate total markup earned
      const totalMarkup = (data || []).reduce((sum: number, invoice: any) => {
        if (invoice.markup_type === 'percentage') {
          return sum + ((invoice.total_amount ?? 0) * (invoice.markup_percentage ?? 0));
        } else {
          return sum + (invoice.markup_percentage ?? 0);
        }
      }, 0);
      
      setTotalMarkupEarned(totalMarkup);
    } catch (error) {
      console.error('Error loading invoices:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      paid: 'default',
      pending: 'secondary',
      overdue: 'destructive',
      draft: 'outline',
    };

    return (
      <Badge variant={variants[status] || 'outline'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const calculateMarkupAmount = (invoice: Invoice) => {
    if (invoice.markup_type === 'percentage') {
      return invoice.total_amount * invoice.markup_percentage;
    }
    return invoice.markup_percentage;
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-48" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Card */}
      <Card>
        <CardHeader>
          <CardTitle>Invoice Summary</CardTitle>
          <CardDescription>
            Overview of invoices created through this partnership
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total Invoices</p>
              <p className="text-2xl font-bold">{invoices.length}</p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total Invoice Value</p>
              <p className="text-2xl font-bold">
                {formatCurrency(
                  invoices.reduce((sum, inv) => sum + inv.total_amount, 0)
                )}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Total Markup Earned</p>
              <p className="text-2xl font-bold text-green-600">
                {formatCurrency(totalMarkupEarned)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Invoices Table */}
      <Card>
        <CardHeader>
          <CardTitle>Invoices</CardTitle>
          <CardDescription>
            All invoices created for this partner
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No invoices created yet
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice Number</TableHead>
                  <TableHead>Parent Invoice</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Markup</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        {invoice.invoice_number}
                      </div>
                    </TableCell>
                    <TableCell>
                      {invoice.parent_invoice?.invoice_number || '-'}
                    </TableCell>
                    <TableCell>
                      {formatCurrency(invoice.total_amount, invoice.currency_code)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <TrendingUp className="h-3 w-3 text-green-600" />
                        <span className="text-sm text-green-600 font-medium">
                          {formatCurrency(calculateMarkupAmount(invoice), invoice.currency_code)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({invoice.markup_type === 'percentage' 
                            ? `${(invoice.markup_percentage * 100).toFixed(0)}%`
                            : 'fixed'
                          })
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {getStatusBadge(invoice.status)}
                    </TableCell>
                    <TableCell>
                      {format(new Date(invoice.created_at), 'MMM d, yyyy')}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/home/${accountId}/invoices/${invoice.id}`}>
                          <Eye className="h-4 w-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}