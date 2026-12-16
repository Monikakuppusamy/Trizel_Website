'use client';

import { Fragment, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@kit/ui/tooltip';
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
  Tag,
  Clock,
  HelpCircle,
  Info,
  TrendingUp,
  TrendingDown,
  Pencil,
  ArrowRightLeft,
  ShieldAlert,
} from 'lucide-react';

/**
 * Interface for extracted line items (from invoices.extracted_data.line_items)
 */
interface ExtractedLineItem {
  charge_code: string | null;
  description: string | null;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
  unit_of_measurement?: string | null;
  charge_segment?: 'ORG' | 'PTP' | 'DEST' | 'MGMT' | null;
  currency_code?: string | null;
  exchange_rate?: number | null;
  original_amount?: number | null;
  converted_amount?: number | null;
  exchange_rate_formula?: string | null;
  tax_info?: {
    tax_rate?: number;
    tax_category?: string;
    gst_amount?: number;
  } | null;
}

/**
 * Exchange rate comparison data stored in match_criteria JSONB
 */
interface ExchangeRateComparison {
  invoiceRate: number;
  rateCardRate: number;
  difference: number;
  source: 'invoice' | 'exchange_rates_table';
  hasMarkup: boolean;
}

/**
 * Tolerance details stored in match_criteria JSONB
 */
interface ToleranceApplied {
  percent: number;
  fixed: number;
  strategy: string;
  threshold: number;
  withinTolerance: boolean;
}

/**
 * Interface for validation results (from line_item_validations table)
 */
interface LineItemValidation {
  line_item_id: string;
  validation_status: string;
  invoiced_rate: number | null;
  expected_rate: number | null;
  invoiced_amount: number | null;
  expected_amount: number | null;
  amount_difference: number | null;
  rate_difference: number | null;
  match_confidence: number | null;
  matched_rate_card_id: string | null;
  matched_lane_pair_id: string | null;
  discrepancy_type: string | null;
  charge_segment?: 'ORG' | 'PTP' | 'DEST' | 'MGMT' | null;
  match_criteria?: {
    chargeSegment?: string;
    rateCardName?: string;
    route?: string;
    chargeCurrency?: string;
    exchangeRate?: ExchangeRateComparison;
    toleranceApplied?: ToleranceApplied;
    [key: string]: unknown;
  };
}

interface UnifiedLineItemsViewProps {
  extractedLineItems: ExtractedLineItem[];
  validationResults?: LineItemValidation[];
  invoiceStatus: string;
  currency: string;
  onResolveDiscrepancy?: (itemIndex: number) => void;
  onEditLineItem?: (itemIndex: number) => void;
  canEdit?: boolean;
}

/**
 * UnifiedLineItemsView Component
 *
 * Displays ALL line items from extracted_data.line_items with validation status joined.
 * This replaces the dual "Extracted Line Items" + "Invoice Line Items" display.
 *
 * Status badges (V1 color coding - FR7):
 * - Matched (green checkmark): Item validated against rate card successfully
 * - Discrepancy (red warning): Rate or amount mismatch outside tolerance
 * - Unapproved Charge (red shield): Charge exists on invoice but not in rate card
 * - Exchange Rate Markup (red exchange): Invoice exchange rate higher than rate card
 * - Manual Review (yellow clock): Requires manual review
 * - Adhoc (purple tag): No rate card match found
 * - Pending (gray clock): Awaiting rate card approval
 * - Not Validated (gray question): Validation not yet run
 */
export function UnifiedLineItemsView({
  extractedLineItems,
  validationResults = [],
  invoiceStatus,
  currency,
  onResolveDiscrepancy,
  onEditLineItem,
  canEdit = false,
}: UnifiedLineItemsViewProps) {
  const [showDetails, setShowDetails] = useState(true);

  const formatAmount = (amount: number | null, overrideCurrency?: string | null) => {
    if (amount === null || amount === undefined) return '-';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: overrideCurrency || currency,
    }).format(amount);
  };

  /**
   * Resolve the original charge currency for a cross-currency line item.
   * Priority:
   *   1. Validation match_criteria.chargeCurrency (from rate card - deterministic)
   *   2. Extracted line item currency_code (if different from invoice base currency)
   *   3. Parse from exchange_rate_formula (handles any vendor format)
   */
  const getOriginalCurrency = (item: ExtractedLineItem, validation?: LineItemValidation): string | null => {
    // 1. Deterministic: use the matched rate card's charge currency
    const rateCardCurrency = validation?.match_criteria?.chargeCurrency as string | undefined;
    if (rateCardCurrency && rateCardCurrency !== currency) {
      return rateCardCurrency;
    }

    // 2. Extracted currency_code if it differs from invoice base currency
    if (item.currency_code && item.currency_code !== currency) {
      return item.currency_code;
    }

    // 3. Fallback: parse currency codes from the formula and return the first
    //    one that differs from the invoice base currency.
    //    Handles all vendor formats:
    //      "1,200.00 USD × 1.55 = 1,860.00 AUD"
    //      "NZD 220.00 @ 1.031417"
    //      "1004 NZD 37.40 @ 1.031417"
    if (item.exchange_rate && item.exchange_rate_formula) {
      const currencyCodes = item.exchange_rate_formula.match(/[A-Z]{3}/g) || [];
      const originalCurrency = currencyCodes.find((c) => c !== currency);
      if (originalCurrency) return originalCurrency;
    }

    return null;
  };

  // Create a map of validation results by line number (index)
  const validationByIndex = new Map<number, LineItemValidation>();
  validationResults.forEach((validation, index) => {
    validationByIndex.set(index, validation);
  });

  /**
   * Resolve the charge segment for a line item from validation or extracted data
   */
  const getChargeSegment = (
    validation: LineItemValidation | undefined,
    extractedItem: ExtractedLineItem,
  ): string | null => {
    return (
      validation?.match_criteria?.chargeSegment ??
      validation?.charge_segment ??
      extractedItem.charge_segment ??
      null
    );
  };

  /**
   * Get the appropriate status badge for a line item with V1 color coding
   */
  const getLineItemStatusBadge = (
    validation: LineItemValidation | undefined,
    currentInvoiceStatus: string
  ) => {
    // Check for pending_rate_card invoice status first
    if (currentInvoiceStatus === 'pending_rate_card') {
      return (
        <Badge className="bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 flex items-center gap-1">
          <Clock className="h-3 w-3" />
          Pending Rate Card
        </Badge>
      );
    }

    // No validation result yet
    if (!validation) {
      return (
        <Badge className="bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 flex items-center gap-1">
          <HelpCircle className="h-3 w-3" />
          Not Validated
        </Badge>
      );
    }

    // Check validation status with V1 color coding
    switch (validation.validation_status) {
      case 'matched':
        return (
          <Badge className="bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300 flex items-center gap-1">
            <CheckCircle className="h-3 w-3" />
            Matched
          </Badge>
        );

      case 'discrepancy':
        // Show specific discrepancy type badge if available
        if (validation.discrepancy_type === 'unapproved_charge') {
          return (
            <Badge className="bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300 flex items-center gap-1">
              <ShieldAlert className="h-3 w-3" />
              Unapproved Charge
            </Badge>
          );
        }
        if (validation.discrepancy_type === 'exchange_rate_markup') {
          return (
            <Badge className="bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300 flex items-center gap-1">
              <ArrowRightLeft className="h-3 w-3" />
              FX Markup
            </Badge>
          );
        }
        return (
          <Badge className="bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300 flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" />
            Discrepancy
          </Badge>
        );

      case 'manual_review':
        return (
          <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300 flex items-center gap-1">
            <Clock className="h-3 w-3" />
            Manual Review
          </Badge>
        );

      case 'unmatched':
        return (
          <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-300 flex items-center gap-1">
            <Tag className="h-3 w-3" />
            Adhoc
          </Badge>
        );

      default:
        return (
          <Badge className="bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 flex items-center gap-1">
            <HelpCircle className="h-3 w-3" />
            {validation.validation_status}
          </Badge>
        );
    }
  };

  /**
   * Calculate totals for summary cards
   */
  const calculateTotals = () => {
    let billedTotal = 0;
    let expectedTotal = 0;
    let totalDiscrepancy = 0;
    let matchedCount = 0;
    let discrepancyCount = 0;
    let unmatchedCount = 0;
    let unapprovedChargeCount = 0;
    let exchangeRateMarkupCount = 0;

    extractedLineItems.forEach((item, index) => {
      const amount = item.amount || 0;
      billedTotal += amount;

      const validation = validationByIndex.get(index);
      if (validation) {
        expectedTotal += validation.expected_amount || amount;
        totalDiscrepancy += validation.amount_difference || 0;

        if (validation.validation_status === 'matched') matchedCount++;
        else if (validation.validation_status === 'discrepancy') {
          discrepancyCount++;
          if (validation.discrepancy_type === 'unapproved_charge') unapprovedChargeCount++;
          if (validation.discrepancy_type === 'exchange_rate_markup') exchangeRateMarkupCount++;
        }
        else if (validation.validation_status === 'unmatched') unmatchedCount++;
      }
    });

    return {
      billedTotal,
      expectedTotal,
      totalDiscrepancy,
      matchedCount,
      discrepancyCount,
      unmatchedCount,
      unapprovedChargeCount,
      exchangeRateMarkupCount,
    };
  };

  const totals = calculateTotals();
  const isPendingRateCard = invoiceStatus === 'pending_rate_card';
  const hasValidations = validationResults.length > 0;

  return (
    <div className="space-y-6">
      {/* Pending Rate Card Banner */}
      {isPendingRateCard && (
        <Alert className="border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/20">
          <Clock className="h-4 w-4 text-blue-600" />
          <AlertTitle className="text-blue-800 dark:text-blue-300">
            Awaiting Vendor Rate Card
          </AlertTitle>
          <AlertDescription className="text-blue-700 dark:text-blue-400">
            Vendor has no approved rate card. Validation will run automatically when a rate card is approved.
          </AlertDescription>
        </Alert>
      )}

      {/* Summary Cards */}
      {hasValidations && !isPendingRateCard && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Billed</p>
                  <p className="text-2xl font-bold">{formatAmount(totals.billedTotal)}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Expected Total</p>
                  <p className="text-2xl font-bold">{formatAmount(totals.expectedTotal)}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className={totals.totalDiscrepancy > 0 ? 'border-red-200 dark:border-red-800' : ''}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Discrepancy</p>
                  <p className={`text-2xl font-bold ${totals.totalDiscrepancy > 0 ? 'text-red-600' : totals.totalDiscrepancy < 0 ? 'text-green-600' : ''}`}>
                    {formatAmount(Math.abs(totals.totalDiscrepancy))}
                    {totals.totalDiscrepancy !== 0 && (
                      totals.totalDiscrepancy > 0 ? (
                        <TrendingUp className="inline h-4 w-4 ml-1" />
                      ) : (
                        <TrendingDown className="inline h-4 w-4 ml-1" />
                      )
                    )}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Validation Status</p>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <Badge variant="default" className="bg-green-100 text-green-800">
                      {totals.matchedCount} Matched
                    </Badge>
                    {totals.discrepancyCount > 0 && (
                      <Badge variant="destructive">
                        {totals.discrepancyCount} Issues
                      </Badge>
                    )}
                    {totals.unapprovedChargeCount > 0 && (
                      <Badge className="bg-red-100 text-red-800">
                        {totals.unapprovedChargeCount} Unapproved
                      </Badge>
                    )}
                    {totals.exchangeRateMarkupCount > 0 && (
                      <Badge className="bg-orange-100 text-orange-800">
                        {totals.exchangeRateMarkupCount} FX Markup
                      </Badge>
                    )}
                    {totals.unmatchedCount > 0 && (
                      <Badge className="bg-purple-100 text-purple-800">
                        {totals.unmatchedCount} Adhoc
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Line Items Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">
            Line Items ({extractedLineItems.length})
          </CardTitle>
          {hasValidations && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowDetails(!showDetails)}
            >
              {showDetails ? 'Hide Details' : 'Show Details'}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]">#</TableHead>
                  <TableHead>Charge Code</TableHead>
                  <TableHead>Description</TableHead>
                  {showDetails && hasValidations && (
                    <TableHead>Segment</TableHead>
                  )}
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  {showDetails && hasValidations && (
                    <>
                      <TableHead className="text-right">Expected Amount</TableHead>
                      <TableHead className="text-right">Difference</TableHead>
                    </>
                  )}
                  <TableHead>Status</TableHead>
                  {canEdit && <TableHead className="w-[100px]">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {extractedLineItems.map((item, index) => {
                  const validation = validationByIndex.get(index);
                  const hasDiscrepancy = validation?.validation_status === 'discrepancy';
                  const isManualReview = validation?.validation_status === 'manual_review';
                  const difference = validation?.amount_difference || 0;
                  const segment = getChargeSegment(validation, item);
                  const exchangeRate = validation?.match_criteria?.exchangeRate;

                  return (
                    <Fragment key={`item-${index}`}>
                      <TableRow
                        data-test={`line-item-row-${index}`}
                        className={
                          hasDiscrepancy
                            ? 'bg-red-50/50 dark:bg-red-950/10'
                            : isManualReview
                              ? 'bg-yellow-50/50 dark:bg-yellow-950/10'
                              : ''
                        }
                      >
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>
                          <code className="text-sm bg-muted px-1 py-0.5 rounded">
                            {item.charge_code || '-'}
                          </code>
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate">
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="cursor-default">{item.description || '-'}</span>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p className="max-w-[300px]">{item.description}</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </TableCell>
                        {showDetails && hasValidations && (
                          <TableCell>
                            {segment ? (
                              <Badge variant="outline" className="text-xs font-mono">
                                {segment}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-xs">-</span>
                            )}
                          </TableCell>
                        )}
                        <TableCell className="text-right">{item.quantity ?? '-'}</TableCell>
                        <TableCell className="text-right">
                          {(() => {
                            const originalCurrency = getOriginalCurrency(item, validation);
                            if (originalCurrency && item.exchange_rate) {
                              // Cross-currency charge: show rate in original currency
                              return (
                                <div>
                                  {formatAmount(item.rate, originalCurrency)}
                                  <div className="text-xs text-muted-foreground">
                                    {originalCurrency} @ {item.exchange_rate}
                                  </div>
                                </div>
                              );
                            }
                            return formatAmount(item.rate);
                          })()}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {(() => {
                            const originalCurrency = getOriginalCurrency(item, validation);
                            if (originalCurrency && item.exchange_rate && item.converted_amount) {
                              // Cross-currency: show converted amount in base currency with original below
                              return (
                                <div>
                                  {formatAmount(item.converted_amount)}
                                  <div className="text-xs text-muted-foreground">
                                    ({formatAmount(item.original_amount ?? null, originalCurrency)})
                                  </div>
                                </div>
                              );
                            }
                            return formatAmount(item.amount);
                          })()}
                        </TableCell>
                        {showDetails && hasValidations && (
                          <>
                            <TableCell className="text-right">
                              {validation?.expected_amount !== null && validation?.expected_amount !== undefined
                                ? formatAmount(validation.expected_amount)
                                : '-'}
                            </TableCell>
                            <TableCell className="text-right">
                              {difference !== 0 ? (
                                <span className={difference > 0 ? 'text-red-600' : 'text-green-600'}>
                                  {difference > 0 ? '+' : ''}
                                  {formatAmount(difference)}
                                </span>
                              ) : (
                                '-'
                              )}
                            </TableCell>
                          </>
                        )}
                        <TableCell>
                          {validation?.match_criteria?.rateCardName ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span>{getLineItemStatusBadge(validation, invoiceStatus)}</span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="space-y-1">
                                    <p className="font-medium">Rate Card: {validation.match_criteria.rateCardName}</p>
                                    {validation.match_criteria.route && (
                                      <p className="text-muted-foreground">Route: {validation.match_criteria.route}</p>
                                    )}
                                    {segment && (
                                      <p className="text-muted-foreground">Segment: {segment}</p>
                                    )}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            getLineItemStatusBadge(validation, invoiceStatus)
                          )}
                        </TableCell>
                        {canEdit && (
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {onEditLineItem && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => onEditLineItem(index)}
                                  title="Edit line item"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              )}
                              {hasDiscrepancy && onResolveDiscrepancy && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => onResolveDiscrepancy(index)}
                                >
                                  Resolve
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>

                      {/* Exchange Rate Comparison Sub-row */}
                      {showDetails && hasValidations && exchangeRate && (
                        <TableRow
                          key={`fx-${index}`}
                          className="bg-orange-50/30 dark:bg-orange-950/10 border-t-0"
                        >
                          <TableCell />
                          <TableCell colSpan={canEdit ? 9 : 8}>
                            <div className="flex items-center gap-4 text-sm py-1">
                              <ArrowRightLeft className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400 flex-shrink-0" />
                              <span className="text-muted-foreground">
                                Invoice Rate: <span className="font-mono font-medium text-foreground">{exchangeRate.invoiceRate.toFixed(4)}</span>
                              </span>
                              <span className="text-muted-foreground">
                                Rate Card Rate: <span className="font-mono font-medium text-foreground">{exchangeRate.rateCardRate.toFixed(4)}</span>
                              </span>
                              {exchangeRate.hasMarkup && (
                                <Badge className="bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-300 text-xs">
                                  +{(exchangeRate.difference * 100).toFixed(2)}% markup
                                </Badge>
                              )}
                              <span className="text-xs text-muted-foreground">
                                (Source: {exchangeRate.source === 'invoice' ? 'Invoice' : 'Exchange Rates Table'})
                              </span>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {extractedLineItems.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              <Info className="h-8 w-8 mx-auto mb-2" />
              <p>No line items extracted from this invoice.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
