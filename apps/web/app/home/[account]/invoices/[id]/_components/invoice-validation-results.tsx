'use client';

import { Fragment, useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import {
  CheckCircle2,
  AlertCircle,
  XCircle,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  FileCheck,
  Lock,
  Eye,
  EyeOff,
  ShieldAlert,
  ArrowRightLeft,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/utils';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

import { formatDateTime, formatCurrency } from '~/lib/utils/date-format';
import {
  validateInvoiceAction,
  getValidationResultAction,
  getValidationSummaryAction,
  getAvailableRateCardsAction,
} from '../../_lib/server/validation-actions';
import { ValidationHelpDialog } from '../../_components/validation-help-dialog';
import { RateCardSelector } from './rate-card-selector';

interface InvoiceValidationResultsProps {
  invoiceId: string;
  accountId: string;
  accountSlug?: string;
  initialValidationSummary?: any;
  // 3-letter ISO code of the invoice's currency. Used to render every amount
  // (summary cards, discrepancy text, per-line invoiced/expected/difference).
  // Falls back to USD only when the invoice carries no currency on the row.
  currencyCode?: string;
}

export function InvoiceValidationResults({
  invoiceId,
  accountId,
  accountSlug,
  initialValidationSummary,
  currencyCode = 'USD',
}: InvoiceValidationResultsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<any>(null);
  const [validationSummary, setValidationSummary] = useState(initialValidationSummary);
  // Auto-show details if there are discrepancies
  const [showDetails, setShowDetails] = useState(
    initialValidationSummary?.total_discrepancies > 0
  );
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [showBlurredPreview, setShowBlurredPreview] = useState(false);

  // Re-validation rate card selection state (TG11)
  const [showRateCardSelector, setShowRateCardSelector] = useState(false);
  const [selectedRateCardId, setSelectedRateCardId] = useState<string | undefined>(undefined);
  const [isCheckingRateCards, setIsCheckingRateCards] = useState(false);

  // Track whether we've already attempted to load details (prevents infinite retry on error)
  const [hasAttemptedLoad, setHasAttemptedLoad] = useState(false);

  // Re-fetch the validation summary on every mount.
  //
  // The parent (invoice-detail-view-client.tsx) conditionally renders this
  // component via `{activeTab === 'validation' && <InvoiceValidationResults />}`,
  // so every tab switch unmounts + remounts the component and re-seeds
  // `validationSummary` from `initialValidationSummary` — the server-rendered
  // snapshot from when the *page* was first loaded.
  //
  // Without this refetch, a user who lands on the page with an unvalidated
  // invoice, clicks Validate (in-memory state updates correctly), then
  // switches tabs, would see the post-mount remount fall back to the stale
  // "no validation yet" prop value and have to click Validate again.
  // Reported by Nagi on QA, 2026-05-25.
  useEffect(() => {
    let cancelled = false;
    getValidationSummaryAction({ invoiceId }).then((result) => {
      if (cancelled) return;
      if (result.success && result.data) {
        setValidationSummary(result.data);
        if ((result.data.total_discrepancies ?? 0) > 0) {
          setShowDetails(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [invoiceId]);

  // Auto-load validation details if there are discrepancies
  useEffect(() => {
    if (validationSummary?.total_discrepancies > 0 && showDetails && !validationResult && !isLoadingDetails && !hasAttemptedLoad) {
      setIsLoadingDetails(true);
      setHasAttemptedLoad(true);
      getValidationResultAction({ invoiceId }).then(result => {
        if (result.success && result.data) {
          setValidationResult(result.data);
        }
        setIsLoadingDetails(false);
      });
    }
  }, [validationSummary, showDetails, validationResult, invoiceId, isLoadingDetails, hasAttemptedLoad]);

  /**
   * Perform the actual validation with an optional rate card override.
   */
  const runValidation = async (rateCardId?: string) => {
    if (isValidating) return;

    setIsValidating(true);
    setValidationResult(null);

    try {
      const result = await validateInvoiceAction({
        invoiceId,
        accountId,
        ...(rateCardId ? { rateCardId } : {}),
      });

      if (result.success) {
        toast.success('Invoice validation completed');

        // Small delay to ensure database has processed the validation
        await new Promise(resolve => setTimeout(resolve, 500));

        // Fetch both results in parallel for better performance
        const [detailsResult, summaryResult] = await Promise.all([
          getValidationResultAction({ invoiceId }),
          getValidationSummaryAction({ invoiceId })
        ]);

        if (detailsResult.success && detailsResult.data) {
          setValidationResult(detailsResult.data);
        }

        // If we didn't get summary on first try, retry once more
        let finalSummary = summaryResult;
        if (!summaryResult.data || !summaryResult.success) {
          await new Promise(resolve => setTimeout(resolve, 1000));
          finalSummary = await getValidationSummaryAction({ invoiceId });
        }

        if (finalSummary.success && finalSummary.data) {
          setValidationSummary(finalSummary.data);

          // Auto-show details if there are discrepancies
          if ((finalSummary.data.total_discrepancies ?? 0) > 0) {
            setShowDetails(true);
          }
        } else {
          // Set a default completed state if we can't get the summary
          setValidationSummary({
            validation_status: 'completed',
            total_discrepancies: 0,
            total_savings: 0,
            last_validated: new Date().toISOString(),
            total_line_items: 0,
            matched_line_items: 0,
            unmatched_line_items: 0,
            expected_total: 0,
            line_item_validations: []
          });
        }
      } else {
        toast.error(result.error || 'Validation failed');
      }
    } catch (error) {
      console.error('Validation error:', error);
      toast.error('An error occurred during validation');
    } finally {
      setIsValidating(false);
      setShowRateCardSelector(false);
      setSelectedRateCardId(undefined);
    }
  };

  /**
   * Initial validation (no rate card selection needed)
   */
  const handleValidateInvoice = async () => {
    await runValidation();
  };

  /**
   * Re-validation flow: check available rate cards first, then show selector or validate directly.
   */
  const handleRevalidateInvoice = async () => {
    if (isValidating || isCheckingRateCards) return;

    setIsCheckingRateCards(true);

    try {
      const result = await getAvailableRateCardsAction({
        invoiceId,
        accountId,
      });

      if (result.success && result.data) {
        if (result.data.length > 1) {
          // Multiple rate cards available -- show the selector
          setShowRateCardSelector(true);
          setSelectedRateCardId(undefined);
        } else if (result.data.length === 1) {
          // Single rate card -- validate directly with it
          await runValidation(result.data[0]!.id);
        } else {
          // No rate cards -- validate without override (engine will handle pending_rate_card)
          await runValidation();
        }
      } else {
        // If fetching rate cards failed, proceed without override
        await runValidation();
      }
    } catch (error) {
      console.error('Failed to check available rate cards:', error);
      // Fall back to validation without rate card override
      await runValidation();
    } finally {
      setIsCheckingRateCards(false);
    }
  };

  /**
   * Confirm re-validation with selected rate card
   */
  const handleConfirmRevalidation = async () => {
    await runValidation(selectedRateCardId);
  };

  /**
   * Cancel rate card selection
   */
  const handleCancelRateCardSelection = () => {
    setShowRateCardSelector(false);
    setSelectedRateCardId(undefined);
  };

  const handleViewDetails = async () => {
    if (!showDetails && !validationResult && !isLoadingDetails) {
      // Fetch detailed results if not already loaded
      setIsLoadingDetails(true);
      const result = await getValidationResultAction({ invoiceId });
      if (result.success) {
        setValidationResult(result.data);
      } else {
        toast.error('Failed to load validation details');
      }
      setIsLoadingDetails(false);
    }
    setShowDetails(!showDetails);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'in_progress':
        return <RefreshCw className="h-5 w-5 text-blue-500 animate-spin" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return <AlertCircle className="h-5 w-5 text-gray-500" />;
    }
  };

  const getValidationStatusBadge = (status: string, discrepancyType?: string | null) => {
    switch (status) {
      case 'matched':
        return <Badge className="bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300">Matched</Badge>;
      case 'discrepancy':
        if (discrepancyType === 'unapproved_charge') {
          return <Badge className="bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300">Unapproved Charge</Badge>;
        }
        if (discrepancyType === 'exchange_rate_markup') {
          return <Badge className="bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-300">FX Markup</Badge>;
        }
        return <Badge className="bg-red-100 text-red-800 dark:bg-red-900/20 dark:text-red-300">Discrepancy</Badge>;
      case 'unmatched':
        return <Badge className="bg-purple-100 text-purple-800 dark:bg-purple-900/20 dark:text-purple-300">Adhoc</Badge>;
      case 'manual_review':
        return <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">Manual Review</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const formatInvoiceCurrency = (amount: number) => {
    return formatCurrency(amount, currencyCode);
  };

  /**
   * Count discrepancy types from the detailed validation result
   */
  const getDiscrepancyCounts = () => {
    if (!validationResult?.line_item_validations) {
      return { unapprovedChargeCount: 0, exchangeRateMarkupCount: 0, rateDiscrepancyCount: 0 };
    }

    let unapprovedChargeCount = 0;
    let exchangeRateMarkupCount = 0;
    let rateDiscrepancyCount = 0;

    const uniqueValidations = validationResult.line_item_validations.filter(
      (v: any, i: number, self: any[]) => i === self.findIndex((t: any) => t.line_item_id === v.line_item_id)
    );

    for (const v of uniqueValidations) {
      if (v.validation_status === 'discrepancy') {
        if (v.discrepancy_type === 'unapproved_charge') unapprovedChargeCount++;
        else if (v.discrepancy_type === 'exchange_rate_markup') exchangeRateMarkupCount++;
        else rateDiscrepancyCount++;
      }
    }

    return { unapprovedChargeCount, exchangeRateMarkupCount, rateDiscrepancyCount };
  };

  /**
   * Extract tolerance info from the first validation's match_criteria
   */
  const getToleranceInfo = (): string | null => {
    if (!validationResult?.line_item_validations?.length) return null;

    const firstWithTolerance = validationResult.line_item_validations.find(
      (v: any) => v.match_criteria?.toleranceApplied
    );

    if (!firstWithTolerance?.match_criteria?.toleranceApplied) return null;

    const tol = firstWithTolerance.match_criteria.toleranceApplied;
    const strategyLabel =
      tol.strategy === 'whichever_greater'
        ? 'whichever greater'
        : tol.strategy === 'percentage_only'
          ? 'percentage only'
          : 'fixed only';

    return `${tol.percent}% or $${tol.fixed} (${strategyLabel})`;
  };

  if (!validationSummary || (!validationSummary.validation_status && !isValidating)) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileCheck className="h-5 w-5" />
            Rate Validation
          </CardTitle>
          <CardDescription>
            Validate this invoice against your rate cards to detect discrepancies
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Not Validated</AlertTitle>
            <AlertDescription>
              This invoice has not been validated yet. Click below to start validation.
            </AlertDescription>
          </Alert>

          <div className="mt-4">
            <Button
              onClick={handleValidateInvoice}
              disabled={isValidating}
              className="w-full sm:w-auto"
              data-test="validate-invoice-button"
            >
              {isValidating ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  Validating...
                </>
              ) : (
                <>
                  <FileCheck className="mr-2 h-4 w-4" />
                  Validate Invoice
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Check if validation was completed
  const isValidated = validationSummary.validation_status === 'completed';
  const hasDiscrepancies = validationSummary.total_discrepancies > 0;
  const discrepancyCounts = getDiscrepancyCounts();
  const toleranceInfo = getToleranceInfo();

  // Show validate button only if never validated or failed
  const needsValidation = !validationSummary?.validation_status ||
                         validationSummary?.validation_status === 'pending' ||
                         validationSummary?.validation_status === 'failed' ||
                         validationSummary?.validation_status === 'in_progress';

  // Extract the matched rate card name from validation data
  const matchedRateCardName = (() => {
    // Try from detailed result first, then summary
    const validations = validationResult?.line_item_validations || validationSummary?.line_item_validations || [];
    const withRateCard = validations.find((v: any) =>
      v.match_criteria?.rateCardName || v.matched_rate_card?.rate_card_name || v.matched_rate_card?.name
    );
    if (withRateCard?.matched_rate_card?.rate_card_name) return withRateCard.matched_rate_card.rate_card_name;
    if (withRateCard?.matched_rate_card?.name) return withRateCard.matched_rate_card.name;
    if (withRateCard?.match_criteria?.rateCardName) return withRateCard.match_criteria.rateCardName;
    return null;
  })();

  const lastValidatedDateFormatted = validationSummary.last_validated ?
    formatDateTime(validationSummary.last_validated) : null;

  return (
    <div className="space-y-6">
      {/* Summary Card */}
      <Card className="dark:bg-slate-900 dark:border-slate-700">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CardTitle className="flex items-center gap-2 dark:text-slate-100">
                <FileCheck className="h-5 w-5 dark:text-slate-400" />
                Rate Validation Results
              </CardTitle>
              {getStatusIcon(validationSummary.validation_status)}
            </div>

            <div className="flex gap-2">
              {needsValidation ? (
                <Button
                  onClick={handleValidateInvoice}
                  disabled={isValidating || isPending}
                  data-test="validate-invoice-button"
                >
                  {isValidating ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Validating...
                    </>
                  ) : (
                    <>
                      <FileCheck className="mr-2 h-4 w-4" />
                      Validate Invoice
                    </>
                  )}
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleViewDetails}
                  >
                    {showDetails ? 'Hide Details' : 'View Details'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRevalidateInvoice}
                    disabled={isValidating || isPending || isCheckingRateCards}
                    data-test="re-validate-button"
                  >
                    <RefreshCw className={cn(
                      "h-4 w-4 mr-2",
                      (isValidating || isCheckingRateCards) && "animate-spin"
                    )} />
                    {isCheckingRateCards ? 'Checking...' : 'Re-validate'}
                  </Button>
                </>
              )}
            </div>
          </div>
          {lastValidatedDateFormatted && (
            <p className="text-sm text-muted-foreground dark:text-slate-400 mt-1">
              Last validated: {lastValidatedDateFormatted}
            </p>
          )}
        </CardHeader>

        <CardContent>
          {/* Rate Card Selector for Re-validation (TG11) */}
          {showRateCardSelector && (
            <div className="mb-6 p-4 border rounded-lg bg-muted/30 dark:bg-slate-800/50 dark:border-slate-700 space-y-4" data-test="rate-card-selection-panel">
              <div className="text-sm font-medium">
                Multiple rate cards are available for this vendor. Select one to re-validate against:
              </div>
              <RateCardSelector
                invoiceId={invoiceId}
                accountId={accountId}
                onSelect={(rateCardId) => setSelectedRateCardId(rateCardId)}
                disabled={isValidating}
              />
              <div className="flex gap-2 justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCancelRateCardSelection}
                  disabled={isValidating}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleConfirmRevalidation}
                  disabled={isValidating || !selectedRateCardId}
                  data-test="confirm-revalidation-button"
                >
                  {isValidating ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Validating...
                    </>
                  ) : (
                    <>
                      <FileCheck className="mr-2 h-4 w-4" />
                      Validate with Selected Rate Card
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Key Metrics -- V1: removed confidence score, added discrepancy breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <Card className="dark:bg-slate-800 dark:border-slate-700">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground dark:text-slate-400">
                      {(validationSummary.total_savings || 0) > 0 ? 'Total Overcharge' : 'Total Savings'}
                    </p>
                    {validationSummary.has_paid_access === false && validationSummary.total_discrepancies > 0 ? (
                      <div className="relative">
                        <p className="text-2xl font-bold text-green-600 dark:text-green-400 blur-sm select-none">
                          $X,XXX.XX
                        </p>
                        <div className="absolute inset-0 flex items-center">
                          <Badge variant="secondary" className="flex items-center gap-1">
                            <Lock className="h-3 w-3" />
                            Upgrade
                          </Badge>
                        </div>
                      </div>
                    ) : (
                      <p className="text-2xl font-bold text-green-600 dark:text-green-400">
                        {formatInvoiceCurrency(Math.abs(validationSummary.total_savings || 0))}
                      </p>
                    )}
                  </div>
                  {(validationSummary.total_savings || 0) > 0 ? (
                    <TrendingUp className="h-8 w-8 text-orange-600 dark:text-orange-400 opacity-20" />
                  ) : (
                    <TrendingDown className="h-8 w-8 text-green-600 dark:text-green-400 opacity-20" />
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="dark:bg-slate-800 dark:border-slate-700">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground dark:text-slate-400">Discrepancies Found</p>
                    <p className="text-2xl font-bold dark:text-slate-100">
                      {validationSummary.total_discrepancies || 0}
                    </p>
                    {/* Show discrepancy type breakdown when available */}
                    {(discrepancyCounts.unapprovedChargeCount > 0 || discrepancyCounts.exchangeRateMarkupCount > 0) && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {discrepancyCounts.rateDiscrepancyCount > 0 && (
                          <Badge variant="outline" className="text-xs text-red-700 dark:text-red-300 border-red-200 dark:border-red-800">
                            <AlertCircle className="h-3 w-3 mr-1" />
                            {discrepancyCounts.rateDiscrepancyCount} Rate
                          </Badge>
                        )}
                        {discrepancyCounts.unapprovedChargeCount > 0 && (
                          <Badge variant="outline" className="text-xs text-red-700 dark:text-red-300 border-red-200 dark:border-red-800">
                            <ShieldAlert className="h-3 w-3 mr-1" />
                            {discrepancyCounts.unapprovedChargeCount} Unapproved
                          </Badge>
                        )}
                        {discrepancyCounts.exchangeRateMarkupCount > 0 && (
                          <Badge variant="outline" className="text-xs text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800">
                            <ArrowRightLeft className="h-3 w-3 mr-1" />
                            {discrepancyCounts.exchangeRateMarkupCount} FX Markup
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                  <AlertCircle className="h-8 w-8 text-orange-600 dark:text-orange-400 opacity-20" />
                </div>
              </CardContent>
            </Card>

            <Card className="dark:bg-slate-800 dark:border-slate-700">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground dark:text-slate-400">Line Items</p>
                    <div className="flex items-center gap-2">
                      <p className="text-2xl font-bold dark:text-slate-100">
                        {validationSummary.matched_line_items || 0}/{validationSummary.total_line_items || 0}
                      </p>
                      <span className="text-sm text-muted-foreground dark:text-slate-400">matched</span>
                    </div>
                    {/* Show tolerance info when available */}
                    {toleranceInfo && (
                      <div className="flex items-center gap-1 mt-2">
                        <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">
                          Tolerance: {toleranceInfo}
                        </span>
                      </div>
                    )}
                  </div>
                  <CheckCircle2 className="h-8 w-8 text-blue-600 dark:text-blue-400 opacity-20" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Show message if no rate cards found (truly unmatched, not just discrepancies) */}
          {isValidated && validationSummary.matched_line_items === 0 &&
           validationSummary.total_discrepancies === 0 &&
           validationSummary.total_line_items > 0 && (
            <div className="space-y-4">
              <Alert className="mt-4 border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/20">
                <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                <AlertTitle className="text-red-900 dark:text-red-100">No Matching Rates Found</AlertTitle>
                <AlertDescription className="text-red-800 dark:text-red-300">
                  The validation engine couldn&apos;t find any matching rate cards for this invoice.
                  All {validationSummary.total_line_items} line items are unmatched.
                </AlertDescription>
              </Alert>
              <div className="flex justify-center">
                <ValidationHelpDialog />
              </div>
            </div>
          )}

          {/* Show upgrade banner for free users with discrepancies */}
          {isValidated && hasDiscrepancies && validationSummary.has_paid_access === false && (
            <Alert className="mt-4 border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20">
              <Lock className="h-4 w-4 text-amber-600" />
              <AlertTitle className="text-amber-900 dark:text-amber-100">Limited Access</AlertTitle>
              <AlertDescription className="space-y-2">
                <p className="text-amber-800 dark:text-amber-300">
                  We found {validationSummary.total_discrepancies} discrepancies in this invoice.
                  Upgrade to see detailed line-by-line analysis and exact savings amounts.
                </p>
                <div className="flex gap-2 mt-3">
                  <Button
                    size="sm"
                    onClick={() => router.push(`/home/${accountSlug}/billing`)}
                  >
                    Upgrade Now
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowBlurredPreview(true)}
                  >
                    Preview Benefits
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Show full message for paid users with discrepancies */}
          {isValidated && hasDiscrepancies && validationSummary.has_paid_access !== false && (
            <div className="space-y-4">
              <Alert className="mt-4" variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Discrepancies Found</AlertTitle>
                <AlertDescription>
                  This validation found {validationSummary.total_discrepancies} discrepancies
                  with potential savings of {formatInvoiceCurrency(validationSummary.total_savings || 0)}.
                  Review the detailed results below.
                </AlertDescription>
              </Alert>
              <div className="flex justify-center">
                <Button
                  onClick={() => {
                    const event = new CustomEvent('resolveDiscrepancies');
                    window.dispatchEvent(event);
                  }}
                  variant="destructive"
                >
                  <AlertCircle className="mr-2 h-4 w-4" />
                  Resolve All Discrepancies
                </Button>
              </div>
            </div>
          )}

          {/* Show success message if all matched */}
          {isValidated && validationSummary.matched_line_items === validationSummary.total_line_items &&
           validationSummary.total_discrepancies === 0 && validationSummary.total_line_items > 0 && (
            <Alert className="mt-4 border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/20">
              <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
              <AlertTitle className="text-green-800 dark:text-green-200">Perfect Match</AlertTitle>
              <AlertDescription className="text-green-700 dark:text-green-300">
                All {validationSummary.total_line_items} line items match
                {matchedRateCardName ? ` rate card "${matchedRateCardName}"` : ' the configured rate cards'}
                {' '}with no discrepancies found.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Detailed Results */}
      {showDetails && (
        <Card className="dark:bg-slate-900 dark:border-slate-700">
          <CardHeader>
            <CardTitle className="dark:text-slate-100">Line Item Validation Details</CardTitle>
            <CardDescription className="dark:text-slate-400">
              Detailed validation results for each line item
            </CardDescription>
          </CardHeader>

          <CardContent>
            {isLoadingDetails ? (
              <div className="flex items-center justify-center py-8">
                <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                <span className="ml-2 text-muted-foreground">Loading validation details...</span>
              </div>
            ) : validationResult && validationResult.has_paid_access === false && validationResult.preview_data ? (
              // Blurred view for free users
              <div className="relative">
                <div className="filter blur-sm select-none pointer-events-none opacity-50">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Line Item</TableHead>
                        <TableHead>Charge Code</TableHead>
                        <TableHead>Segment</TableHead>
                        <TableHead>Invoiced</TableHead>
                        <TableHead>Expected</TableHead>
                        <TableHead>Difference</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[1, 2, 3].map((i) => (
                        <TableRow key={i}>
                          <TableCell>Sample line item description...</TableCell>
                          <TableCell>CHG-XXX</TableCell>
                          <TableCell>PTP</TableCell>
                          <TableCell>$XXX.XX</TableCell>
                          <TableCell>$XXX.XX</TableCell>
                          <TableCell className="text-red-600">+$XX.XX</TableCell>
                          <TableCell><Badge>Discrepancy</Badge></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm rounded-lg">
                  <div className="text-center space-y-4 p-6">
                    <Lock className="h-10 w-10 mx-auto text-muted-foreground" />
                    <div>
                      <p className="font-semibold text-lg mb-2">
                        {validationResult.preview_data.message}
                      </p>
                      <p className="text-sm text-muted-foreground mb-4">
                        Unlock detailed line-by-line analysis to see exact overcharges and rate mismatches
                      </p>
                    </div>
                    <div className="flex gap-3 justify-center">
                      <Button
                        onClick={() => router.push(`/home/${accountSlug}/billing`)}
                        onMouseEnter={() => setShowBlurredPreview(true)}
                        onMouseLeave={() => setShowBlurredPreview(false)}
                      >
                        {showBlurredPreview ? <Eye className="h-4 w-4 mr-2" /> : <EyeOff className="h-4 w-4 mr-2" />}
                        Upgrade to View Details
                      </Button>
                      <Button variant="outline" onClick={() => setShowDetails(false)}>
                        Close
                      </Button>
                    </div>

                    {validationResult.upgrade_benefits && (
                      <div className="text-left bg-muted/30 rounded-lg p-4 mt-4">
                        <p className="font-medium text-sm mb-2">What you&apos;ll get:</p>
                        <ul className="text-sm text-muted-foreground space-y-1">
                          {validationResult.upgrade_benefits.map((benefit: string, i: number) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" />
                              <span>{benefit}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : validationResult ? (
              <div className="overflow-x-auto">
                <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Line Item</TableHead>
                    <TableHead>Charge Code</TableHead>
                    <TableHead>Segment</TableHead>
                    <TableHead>Invoiced</TableHead>
                    <TableHead>Expected</TableHead>
                    <TableHead>Difference</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Rate Card</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {validationResult.line_item_validations?.filter((validation: any, index: number, self: any[]) =>
                    // Remove duplicates based on line_item_id
                    index === self.findIndex((v: any) => v.line_item_id === validation.line_item_id)
                  ).map((validation: any, index: number) => {
                    const matchCriteria = validation.match_criteria || {};
                    const chargeSegment = matchCriteria.chargeSegment || null;
                    const exchangeRate = matchCriteria.exchangeRate;

                    return (
                      <Fragment key={`${validation.id}-${index}`}>
                        <TableRow>
                          <TableCell className="font-medium dark:text-slate-100">
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger className="text-left">
                                  <div className="max-w-[200px] truncate">
                                    {validation.line_item?.description || 'N/A'}
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p className="max-w-[300px]">
                                    {validation.line_item?.description || 'N/A'}
                                  </p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          </TableCell>

                          <TableCell>
                            {validation.line_item?.charge_code?.charge_code || 'N/A'}
                          </TableCell>

                          <TableCell>
                            {chargeSegment ? (
                              <Badge variant="outline" className="text-xs font-mono">
                                {chargeSegment}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground dark:text-slate-500 text-sm">-</span>
                            )}
                          </TableCell>

                          <TableCell>
                            <div>
                              <p className="font-medium dark:text-slate-100">
                                {formatInvoiceCurrency(validation.invoiced_amount || 0)}
                              </p>
                              <p className="text-xs text-muted-foreground dark:text-slate-400">
                                {validation.line_item?.quantity} {validation.line_item?.uom} @ {formatInvoiceCurrency(validation.invoiced_rate || 0)}
                              </p>
                            </div>
                          </TableCell>

                          <TableCell>
                            {validation.expected_amount ? (
                              <div>
                                <p className="font-medium dark:text-slate-100">
                                  {formatInvoiceCurrency(validation.expected_amount)}
                                </p>
                                <p className="text-xs text-muted-foreground dark:text-slate-400">
                                  @ {formatInvoiceCurrency(validation.expected_rate || 0)}
                                </p>
                              </div>
                            ) : (
                              <span className="text-muted-foreground dark:text-slate-500">-</span>
                            )}
                          </TableCell>

                          <TableCell>
                            {validation.amount_difference ? (
                              <div className={cn(
                                "font-medium",
                                validation.amount_difference > 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"
                              )}>
                                {validation.amount_difference > 0 ? '+' : ''}
                                {formatInvoiceCurrency(validation.amount_difference)}
                              </div>
                            ) : (
                              <span className="text-muted-foreground dark:text-slate-500">-</span>
                            )}
                          </TableCell>

                          <TableCell>
                            {getValidationStatusBadge(validation.validation_status, validation.discrepancy_type)}
                          </TableCell>

                          <TableCell>
                            {validation.matched_rate_card ? (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger>
                                    <Link
                                      href={`/home/${accountSlug || accountId}/rate-cards/${validation.matched_rate_card.id}`}
                                      className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline text-sm"
                                      target="_blank"
                                    >
                                      {validation.matched_rate_card.rate_card_id || validation.matched_rate_card.rate_card_name}
                                    </Link>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <div className="text-sm space-y-1">
                                      <p className="font-medium">{validation.matched_rate_card.rate_card_name || validation.matched_rate_card.rate_card_id}</p>
                                      <p className="text-muted-foreground">
                                        {validation.matched_rate_card.carrier?.carrier_name || 'Unknown Carrier'}
                                      </p>
                                      {matchCriteria.route && (
                                        <p className="text-muted-foreground">Route: {matchCriteria.route}</p>
                                      )}
                                      <p className="text-xs mt-1">Click to view rate card details</p>
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            ) : (
                              <span className="text-muted-foreground dark:text-slate-500 text-sm">No match</span>
                            )}
                          </TableCell>
                        </TableRow>

                        {/* Exchange Rate Comparison Sub-row */}
                        {exchangeRate && (
                          <TableRow
                            key={`fx-detail-${validation.id}-${index}`}
                            className="bg-orange-50/30 dark:bg-orange-950/10 border-t-0"
                          >
                            <TableCell />
                            <TableCell colSpan={7}>
                              <div className="flex items-center gap-4 text-sm py-1">
                                <ArrowRightLeft className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400 flex-shrink-0" />
                                <span className="text-muted-foreground">
                                  Invoice Rate: <span className="font-mono font-medium text-foreground">{exchangeRate.invoiceRate?.toFixed(4)}</span>
                                </span>
                                <span className="text-muted-foreground">
                                  Rate Card Rate: <span className="font-mono font-medium text-foreground">{exchangeRate.rateCardRate?.toFixed(4)}</span>
                                </span>
                                {exchangeRate.hasMarkup && (
                                  <Badge className="bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-300 text-xs">
                                    +{((exchangeRate.difference || 0) * 100).toFixed(2)}% markup
                                  </Badge>
                                )}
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
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                No validation details available
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
