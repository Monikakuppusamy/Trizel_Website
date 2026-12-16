'use client';

import { useState, useTransition } from 'react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import { ArrowRightLeft, RefreshCw } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import type { RateCardChargeMapping } from '../_lib/types';
import { getUniqueExchangeRates, formatExchangeRate } from '../_lib/utils/currency-helpers';
import { recalculateRateCardExchangeRates } from '../_lib/server/rate-card-actions';

interface RateCardExchangeRateInfoProps {
  charges: RateCardChargeMapping[];
  baseCurrency: string;
  rateCardId?: string;
}

/**
 * Displays a summary card of all exchange rates used in a rate card.
 * Shows currency pairs, rates, and example conversion formulas.
 * When multi-currency charges exist but rates are missing, shows a
 * "recalculate" button so the user can backfill exchange rate data.
 */
export function RateCardExchangeRateInfo({
  charges,
  baseCurrency,
  rateCardId,
}: RateCardExchangeRateInfoProps) {
  const exchangeRates = getUniqueExchangeRates(charges, baseCurrency);
  const [isPending, startTransition] = useTransition();
  const [recalculated, setRecalculated] = useState(false);

  // Detect if any cross-currency charges are missing base_currency_amount
  const hasMissingConversions = charges.some(
    (c) =>
      (c.charge_currency || 'USD') !== baseCurrency &&
      c.base_currency_amount == null,
  );

  // If there are no exchange rates AND no missing conversions, nothing to show
  if (exchangeRates.size === 0 && !hasMissingConversions) {
    return null;
  }

  const handleRecalculate = () => {
    if (!rateCardId) return;
    startTransition(async () => {
      const result = await recalculateRateCardExchangeRates(rateCardId);
      if (result.error) {
        toast.error(`Failed to recalculate: ${result.error}`);
      } else {
        toast.success(
          `Updated ${result.updated} charges${result.skipped > 0 ? ` (${result.skipped} skipped)` : ''}. Refresh the page to see changes.`,
        );
        setRecalculated(true);
      }
    });
  };

  return (
    <Card data-test="exchange-rate-info-card">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-blue-600" />
            <CardTitle>Exchange Rates</CardTitle>
          </div>
          {rateCardId && hasMissingConversions && !recalculated && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleRecalculate}
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Recalculating...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Recalculate Rates
                </>
              )}
            </Button>
          )}
        </div>
        <CardDescription>
          Currency conversion rates applied to this rate card
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {hasMissingConversions && exchangeRates.size === 0 && !recalculated && (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-900">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                This rate card has multi-currency charges but exchange rate conversions
                are missing. Click &quot;Recalculate Rates&quot; above to populate converted amounts.
              </p>
            </div>
          )}

          {recalculated && (
            <div className="p-4 bg-green-50 dark:bg-green-950/20 rounded-lg border border-green-200 dark:border-green-900">
              <p className="text-sm text-green-800 dark:text-green-200">
                Exchange rates recalculated successfully. Refresh the page to see updated amounts.
              </p>
            </div>
          )}

          {Array.from(exchangeRates.entries()).map(([key, rateInfo]) => {
            // Find an example charge for this currency pair to build the formula
            const exampleCharge = charges.find(
              (c) =>
                (c.charge_currency || 'USD') === rateInfo.fromCurrency &&
                c.base_currency_amount != null &&
                c.exchange_rate_to_base != null,
            );

            const formula = exampleCharge
              ? formatExchangeRate(
                  exampleCharge.charge_amount,
                  exampleCharge.exchange_rate_to_base!,
                  exampleCharge.base_currency_amount!,
                  rateInfo.fromCurrency,
                  rateInfo.toCurrency,
                )
              : null;

            return (
              <div
                key={key}
                className="flex flex-col gap-2 p-4 bg-muted/50 rounded-lg border"
              >
                {/* Currency Pair */}
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">
                    {rateInfo.fromCurrency}
                  </Badge>
                  <ArrowRightLeft className="h-4 w-4 text-muted-foreground" />
                  <Badge variant="default">
                    {rateInfo.toCurrency}
                  </Badge>
                </div>

                {/* Exchange Rate Value */}
                <div className="flex items-baseline gap-2">
                  <span className="text-sm text-muted-foreground">Rate:</span>
                  <span className="text-lg font-bold font-mono">
                    {rateInfo.rate.toFixed(8)}
                  </span>
                </div>

                {/* Conversion Formula Example */}
                {formula && (
                  <div className="mt-1 p-3 bg-background rounded border">
                    <p className="text-xs text-muted-foreground mb-1">
                      Example Conversion:
                    </p>
                    <p className="text-sm font-mono">
                      {formula}
                    </p>
                  </div>
                )}
              </div>
            );
          })}

          <div className="mt-4 pt-3 border-t">
            <p className="text-xs text-muted-foreground">
              Exchange rates shown were captured at time of rate card upload. All amounts have been converted to {baseCurrency} using these rates.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
