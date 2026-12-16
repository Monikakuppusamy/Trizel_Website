'use client';

import { useState, useTransition } from 'react';
import { RefreshCw, Clock, TrendingUp } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';
import { getUniqueCurrencies, formatCurrencyWithCode } from '../_lib/utils/currency-helpers';
import { useDisplayCurrency } from './display-currency-context';

interface DynamicRatesToggleProps {
  baseCurrency: string;
  charges: Array<{
    id?: string;
    charge_currency?: string;
    charge_amount: number;
    exchange_rate_to_base?: number | null;
    base_currency_amount?: number | null;
  }>;
  // Account whose custom rates (Tier 1) should be applied to the live lookup.
  accountId?: string | null;
}

type RateMode = 'stored' | 'live';

interface LiveRateData {
  rates: Record<string, number>;
  rateDate: string;
}

/**
 * Toggle component for switching between upload-time (stored) rates
 * and current (live) rates from the exchange rate API.
 *
 * When toggled to "Current Rates", fetches live rates from /api/exchange-rates
 * and recalculates all base_currency_amount values client-side.
 * Defaults to "Upload Time Rates" which uses the stored exchange_rate_to_base values.
 */
export function DynamicRatesToggle({
  baseCurrency,
  charges,
  accountId,
}: DynamicRatesToggleProps) {
  const [mode, setMode] = useState<RateMode>('stored');
  const [isPending, startTransition] = useTransition();
  const [liveRateData, setLiveRateData] = useState<LiveRateData | null>(null);
  // Drive the shared display context so the Summary + Lane Pairs amounts
  // re-render at the chosen rate mode (UI/appearance below is unchanged).
  const {
    setRateMode,
    rate: displayRate,
    displayCurrency,
    hasRate,
  } = useDisplayCurrency(baseCurrency);
  // Show the "Total change" in the selected display currency (falls back to base).
  const displayCode = hasRate ? displayCurrency : baseCurrency;

  // Get unique non-base currencies from charges
  const foreignCurrencies = getUniqueCurrencies(charges).filter(
    (c) => c !== baseCurrency,
  );

  // If no foreign currencies, nothing to toggle
  if (foreignCurrencies.length === 0) {
    return null;
  }

  const handleToggle = (newMode: RateMode) => {
    if (newMode === mode) return;

    if (newMode === 'live') {
      startTransition(async () => {
        try {
          const currenciesParam = foreignCurrencies.join(',');
          const accountParam = accountId ? `&accountId=${accountId}` : '';
          const response = await fetch(
            `/api/exchange-rates?base=${baseCurrency}&currencies=${currenciesParam}${accountParam}`,
          );

          if (!response.ok) {
            throw new Error(`Failed to fetch rates: ${response.status}`);
          }

          const data = await response.json();
          setLiveRateData({
            rates: data.rates,
            rateDate: data.rate_date,
          });
          setMode('live');
          setRateMode('live');
        } catch (error) {
          toast.error('Failed to fetch current exchange rates. Showing upload-time rates.');
          setMode('stored');
          setRateMode('stored');
          setLiveRateData(null);
        }
      });
    } else {
      setMode('stored');
      setRateMode('stored');
      setLiveRateData(null);
    }
  };

  // Calculate live totals for the summary display
  const liveTotalDiff = (() => {
    if (!liveRateData || mode !== 'live') return null;

    let storedTotal = 0;
    let liveTotal = 0;

    charges.forEach((charge) => {
      const chargeCurrency = charge.charge_currency || 'USD';
      const storedBase = charge.base_currency_amount ?? (charge.charge_amount * (charge.exchange_rate_to_base || 1));
      storedTotal += storedBase;

      if (chargeCurrency === baseCurrency) {
        liveTotal += charge.charge_amount;
      } else {
        // Recalculate using live rate
        // The API returns rates FROM base TO target, but we need FROM charge TO base
        // So: liveRate = 1 / rateFromBaseToCharge if rate is base->target
        // Actually, the API returns FROM->TO where FROM is base. So rate is base->charge.
        // We need charge->base which is 1/rate.
        // Wait -- the API route uses the ExchangeRateService.getRates(base, targets).
        // getRates returns rates such that 1 unit of base = rate units of target.
        // So for charge->base we need: charge_amount / rate_from_base_to_charge
        // Actually, let me re-check: ExchangeRateService.getRate(from, to) returns the factor
        // such that 1 unit FROM = rate units TO. So getRate(CNY, AUD) = X means 1 CNY = X AUD.
        // But our API calls getRates(base, currencies) where base=AUD, currencies=[CNY,USD].
        // So getRates(AUD, [CNY, USD]) returns { CNY: <1 AUD = X CNY>, USD: <1 AUD = Y USD> }
        // To convert CNY to AUD: amount_cny / rate_cny_per_aud = amount_cny * (1/rate)
        // OR more precisely: if rates[CNY] = rate meaning 1 AUD = rate CNY, then
        // amount in AUD = amount_cny / rate
        const liveRate = liveRateData.rates[chargeCurrency];
        if (liveRate && liveRate > 0) {
          liveTotal += charge.charge_amount / liveRate;
        } else {
          liveTotal += storedBase;
        }
      }
    });

    const diff = liveTotal - storedTotal;
    const diffPercent = storedTotal > 0 ? (diff / storedTotal) * 100 : 0;

    return { storedTotal, liveTotal, diff, diffPercent };
  })();

  return (
    <Card data-test="dynamic-rates-toggle">
      <CardContent className="py-3 px-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Toggle buttons */}
            <div className="flex items-center rounded-lg border bg-muted/50 p-0.5">
              <Button
                variant={mode === 'stored' ? 'default' : 'ghost'}
                size="sm"
                className={cn(
                  'h-7 text-xs gap-1.5 rounded-md',
                  mode === 'stored' && 'shadow-sm',
                )}
                onClick={() => handleToggle('stored')}
                disabled={isPending}
              >
                <Clock className="h-3 w-3" />
                Upload Time Rates
              </Button>
              <Button
                variant={mode === 'live' ? 'default' : 'ghost'}
                size="sm"
                className={cn(
                  'h-7 text-xs gap-1.5 rounded-md',
                  mode === 'live' && 'shadow-sm',
                )}
                onClick={() => handleToggle('live')}
                disabled={isPending}
              >
                {isPending ? (
                  <Spinner className="h-3 w-3" />
                ) : (
                  <TrendingUp className="h-3 w-3" />
                )}
                Current Rates
              </Button>
            </div>

            {/* Status indicator */}
            {mode === 'live' && liveRateData && (
              <Badge variant="secondary" className="text-xs gap-1">
                <RefreshCw className="h-3 w-3" />
                Rates as of {liveRateData.rateDate}
              </Badge>
            )}
            {mode === 'stored' && (
              <span className="text-xs text-muted-foreground">
                Showing rates locked at upload time
              </span>
            )}
          </div>

          {/* Live rate comparison summary */}
          {mode === 'live' && liveTotalDiff && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">
                Total change:
              </span>
              <span
                className={cn(
                  'font-medium',
                  liveTotalDiff.diff > 0 && 'text-red-600',
                  liveTotalDiff.diff < 0 && 'text-green-600',
                  liveTotalDiff.diff === 0 && 'text-muted-foreground',
                )}
              >
                {liveTotalDiff.diff >= 0 ? '+' : ''}
                {formatCurrencyWithCode(liveTotalDiff.diff * displayRate, displayCode)}
                {' '}
                ({liveTotalDiff.diffPercent >= 0 ? '+' : ''}
                {liveTotalDiff.diffPercent.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
