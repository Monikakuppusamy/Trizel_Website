'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { 
  CheckCircle,
  AlertTriangle,
  Edit,
  Eye,
  TrendingUp,
  TrendingDown,
  Check,
  X
} from 'lucide-react';

interface LineItem {
  id: string;
  description: string;
  service_code: string;
  charge_name?: string;
  quantity: number;
  unit: string;
  billed_rate: number;
  expected_rate: number | null;
  billed_total: number;
  expected_total: number | null;
  status: 'match' | 'mismatch' | 'not_validated';
  discrepancy_amount: number;
  validation_status?: string;
  matched_rate_card?: {
    id: string;
    name?: string;
    code?: string;
    rate_card_name?: string;
    rate_card_id?: string;
    carrier_name?: string;
  } | null;
  resolution?: {
    resolution_type?: string;
    resolved_rate?: number;
    resolution_notes?: string;
    status?: string;
  } | null;
}

interface InvoiceLineItemsProps {
  lineItems: LineItem[];
  currency: string;
  accountSlug: string;
  onResolveDiscrepancy: (itemId: string) => void;
}

export function InvoiceLineItems({ lineItems, currency, accountSlug, onResolveDiscrepancy }: InvoiceLineItemsProps) {
  const [showComparison, setShowComparison] = useState(true);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  const getStatusIcon = (item: LineItem) => {
    if (item.status === 'not_validated') {
      return <AlertTriangle className="h-4 w-4 text-gray-400 dark:text-gray-500" />;
    }
    if (item.validation_status === 'unmatched') {
      return <AlertTriangle className="h-4 w-4 text-purple-500 dark:text-purple-400" />;
    }
    if (item.status === 'match') {
      return <CheckCircle className="h-4 w-4 text-green-500 dark:text-green-400" />;
    }
    return <AlertTriangle className="h-4 w-4 text-red-500 dark:text-red-400" />;
  };

  const getStatusBadge = (item: LineItem) => {
    if (item.status === 'not_validated') {
      return (
        <Badge className="bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
          Not Validated
        </Badge>
      );
    }
    if (item.validation_status === 'unmatched') {
      return (
        <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-300">
          Adhoc
        </Badge>
      );
    }
    return (
      <Badge variant={item.status === 'match' ? 'default' : 'destructive'}>
        {item.status === 'match' ? 'Match' : 'Mismatch'}
      </Badge>
    );
  };

  const getTotals = () => {
    // Filter out not_validated items from expected totals calculation
    const validatedItems = lineItems.filter(item => item.status !== 'not_validated');
    const hasAnyValidation = validatedItems.length > 0;

    return lineItems.reduce(
      (acc, item) => ({
        billed: acc.billed + item.billed_total,
        // Only sum expected values for validated items
        expected: acc.expected + (item.expected_total ?? 0),
        discrepancy: acc.discrepancy + item.discrepancy_amount,
        hasAnyValidation,
      }),
      { billed: 0, expected: 0, discrepancy: 0, hasAnyValidation: false }
    );
  };

  const totals = getTotals();
  const discrepancyItems = lineItems.filter(item => 
    item.status === 'mismatch' || item.validation_status === 'unmatched'
  );

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      {discrepancyItems.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-red-800 dark:text-red-400">Items with Issues</p>
                  <p className="text-2xl font-bold text-red-900 dark:text-red-100">{discrepancyItems.length}</p>
                </div>
                <AlertTriangle className="h-8 w-8 text-red-500 dark:text-red-400" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-orange-800 dark:text-orange-400">
                    {totals.discrepancy > 0 ? 'Total Overcharge' : 'Total Undercharge'}
                  </p>
                  <p className="text-2xl font-bold text-orange-900 dark:text-orange-100">
                    {formatCurrency(Math.abs(totals.discrepancy))}
                  </p>
                </div>
                {totals.discrepancy > 0 ? (
                  <TrendingUp className="h-8 w-8 text-orange-500 dark:text-orange-400" />
                ) : (
                  <TrendingDown className="h-8 w-8 text-blue-500 dark:text-blue-400" />
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-green-800 dark:text-green-400">Potential Savings</p>
                  <p className="text-2xl font-bold text-green-900 dark:text-green-100">
                    {formatCurrency(totals.discrepancy < 0 ? Math.abs(totals.discrepancy) : 0)}
                  </p>
                </div>
                <TrendingDown className="h-8 w-8 text-green-500 dark:text-green-400" />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Line Items Table */}
      <Card className="dark:bg-slate-900 dark:border-slate-700">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="dark:text-slate-100">Invoice Line Items</CardTitle>
              <CardDescription className="dark:text-slate-400">
                Detailed breakdown comparing billed vs expected rates
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={showComparison ? "default" : "outline"}
                size="sm"
                onClick={() => setShowComparison(!showComparison)}
              >
                <Eye className="h-4 w-4 mr-2" />
                {showComparison ? 'Hide' : 'Show'} Comparison
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Billed Rate</TableHead>
                  {showComparison && <TableHead>Expected Rate</TableHead>}
                  <TableHead>Billed Total</TableHead>
                  {showComparison && <TableHead>Expected Total</TableHead>}
                  {showComparison && <TableHead>Difference</TableHead>}
                  {showComparison && <TableHead>Rate Card</TableHead>}
                  <TableHead className="w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lineItems.map((item) => (
                  <TableRow 
                    key={item.id}
                    className={item.status === 'mismatch' && item.validation_status !== 'unmatched' ? 'bg-red-50 dark:bg-red-950/10' : ''}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getStatusIcon(item)}
                        {getStatusBadge(item)}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div>
                        <p className="font-medium dark:text-slate-100">{item.description}</p>
                        <p className="text-sm text-muted-foreground dark:text-slate-400">{item.service_code}</p>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <span className="font-medium dark:text-slate-100">{item.quantity}</span>
                      <span className="text-sm text-muted-foreground dark:text-slate-400 ml-1">{item.unit}</span>
                    </TableCell>
                    
                    <TableCell>
                      <span className={item.status === 'mismatch' ? 'text-red-600 dark:text-red-400 font-semibold' : 'dark:text-slate-100'}>
                        {formatCurrency(item.billed_rate)}
                      </span>
                    </TableCell>
                    
                    {showComparison && (
                      <TableCell>
                        {item.status === 'not_validated' || item.expected_rate === null ? (
                          <span className="text-gray-400 dark:text-gray-500 font-medium">-</span>
                        ) : item.validation_status === 'unmatched' ? (
                          <span className="text-purple-600 dark:text-purple-400 font-medium">-</span>
                        ) : (
                          <span className="text-green-600 dark:text-green-400 font-medium">
                            {formatCurrency(item.expected_rate)}
                          </span>
                        )}
                      </TableCell>
                    )}
                    
                    <TableCell>
                      <span className={`font-semibold ${item.status === 'mismatch' ? 'text-red-600 dark:text-red-400' : 'dark:text-slate-100'}`}>
                        {formatCurrency(item.billed_total)}
                      </span>
                    </TableCell>
                    
                    {showComparison && (
                      <TableCell>
                        {item.status === 'not_validated' || item.expected_total === null ? (
                          <span className="text-gray-400 dark:text-gray-500 font-medium">-</span>
                        ) : item.validation_status === 'unmatched' ? (
                          <span className="text-purple-600 dark:text-purple-400 font-medium">-</span>
                        ) : (
                          <span className="text-green-600 dark:text-green-400 font-medium">
                            {formatCurrency(item.expected_total)}
                          </span>
                        )}
                      </TableCell>
                    )}

                    {showComparison && (
                      <TableCell>
                        {item.status === 'not_validated' ? (
                          <span className="text-gray-400 dark:text-gray-500 font-medium">-</span>
                        ) : item.validation_status === 'unmatched' ? (
                          <span className="text-purple-600 dark:text-purple-400 font-medium">N/A</span>
                        ) : item.discrepancy_amount !== 0 ? (
                          <div className="flex items-center gap-1">
                            <span className={`font-semibold ${
                              item.discrepancy_amount > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'
                            }`}>
                              {item.discrepancy_amount > 0 ? '+' : ''}{formatCurrency(Math.abs(item.discrepancy_amount))}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground dark:text-slate-500">-</span>
                        )}
                      </TableCell>
                    )}
                    
                    {showComparison && (
                      <TableCell>
                        {item.status === 'not_validated' ? (
                          <span className="text-gray-400 dark:text-gray-500 text-sm">Not validated</span>
                        ) : item.validation_status === 'unmatched' ? (
                          <span className="text-purple-600 dark:text-purple-400 text-sm font-medium">No match</span>
                        ) : item.matched_rate_card ? (
                          <Link
                            href={`/home/${accountSlug}/rate-cards/${item.matched_rate_card.id}`}
                            className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline text-sm"
                          >
                            {item.matched_rate_card.name || item.matched_rate_card.code || item.matched_rate_card.rate_card_id || item.matched_rate_card.rate_card_name || 'View Rate Card'}
                          </Link>
                        ) : item.validation_status === 'matched' ? (
                          <span className="text-green-600 dark:text-green-400 text-sm">Rate card matched</span>
                        ) : (
                          <span className="text-muted-foreground dark:text-slate-500 text-sm">-</span>
                        )}
                      </TableCell>
                    )}
                    
                    <TableCell>
                      {(item.status === 'mismatch' || item.validation_status === 'unmatched') && (
                        item.resolution ? (
                          <div className="flex items-center gap-2">
                            {item.resolution.resolution_type === 'accept_invoiced' && (
                              <Badge variant="secondary" className="text-xs">
                                <Check className="h-3 w-3 mr-1" />
                                Accepted Invoice
                              </Badge>
                            )}
                            {item.resolution.resolution_type === 'accept_expected' && (
                              <Badge variant="default" className="text-xs bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300">
                                <Check className="h-3 w-3 mr-1" />
                                Accepted Expected
                              </Badge>
                            )}
                            {item.resolution.resolution_type === 'negotiate_rate' && (
                              <Badge variant="outline" className="text-xs">
                                Negotiated: {formatCurrency(item.resolution.resolved_rate || 0)}
                              </Badge>
                            )}
                            {item.resolution.resolution_type === 'dispute_charge' && (
                              <Badge variant="destructive" className="text-xs">
                                <X className="h-3 w-3 mr-1" />
                                Disputed
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onResolveDiscrepancy(item.id)}
                          >
                            <Edit className="h-3 w-3 mr-1" />
                            Resolve
                          </Button>
                        )
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Totals Summary */}
          <div className="mt-6 pt-4 border-t dark:border-slate-700">
            <div className="flex justify-end">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-8">
                  <span className="font-medium dark:text-slate-300">Billed Total:</span>
                  <span className="font-semibold dark:text-slate-100">{formatCurrency(totals.billed)}</span>
                </div>
                {showComparison && (
                  <>
                    <div className="flex items-center justify-between gap-8">
                      <span className="font-medium dark:text-slate-300">Expected Total:</span>
                      {totals.hasAnyValidation ? (
                        <span className="font-semibold text-green-600 dark:text-green-400">{formatCurrency(totals.expected)}</span>
                      ) : (
                        <span className="font-semibold text-gray-400 dark:text-gray-500">-</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-8 pt-2 border-t dark:border-slate-700">
                      <span className="font-semibold dark:text-slate-300">Difference:</span>
                      {totals.hasAnyValidation ? (
                        <span className={`font-bold text-lg ${
                          totals.discrepancy > 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'
                        }`}>
                          {totals.discrepancy > 0 ? '+' : ''}{formatCurrency(Math.abs(totals.discrepancy))}
                        </span>
                      ) : (
                        <span className="font-bold text-lg text-gray-400 dark:text-gray-500">-</span>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
