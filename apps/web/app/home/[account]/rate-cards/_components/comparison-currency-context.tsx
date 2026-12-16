'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

import { Clock, RefreshCw, TrendingUp } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

import {
  type ChargeLike as ConvertChargeLike,
  type ComparisonRateMode as ConvertRateMode,
  convertCharge,
  crossRate as crossRatePure,
  formatAmount,
  storedBaseAmount,
  sumCharges,
} from '../_lib/comparison-currency-convert';

// ----------------------------------------------------------------
// Comparison-currency + rate-mode context (rate comparison surfaces)
// ----------------------------------------------------------------
//
// The rate comparison spans MANY rate cards with different base currencies, and
// individual charges can be in different currencies again. To compare like for
// like we convert EVERYTHING into one user-chosen comparison currency.
//
// Two controls compose:
//   1. Comparison currency — the single currency every amount is shown in.
//   2. Rate mode — value foreign charges at the rate locked AT UPLOAD ("stored")
//      or at the CURRENT rate ("live").
//
// Because there is no single base currency across cards, we use a USD-pivot rate
// map (`usdRates`: "1 USD = usdRates[code]") and derive any cross-rate as
// usdRates[to] / usdRates[from]. For a charge with rate-card base `rcBase`:
//   stored : storedBase(charge)  (in rcBase)            -> × crossRate(rcBase, C)
//   live   : charge_amount       (in charge_currency)   -> × crossRate(cur,    C)
//   PCT    : storedBase(charge)  (derived, both modes)  -> × crossRate(rcBase, C)
// Missing cross-rate -> fall back to the stored base amount, flagged not-converted.

export type ComparisonRateMode = ConvertRateMode;

export interface ComparisonCurrencyOption {
  code: string;
  description: string;
  hasRate: boolean;
}

export type ChargeLike = ConvertChargeLike;

interface ComparisonCurrencyContextValue {
  comparisonCurrency: string;
  setComparisonCurrency: (code: string) => void;
  rateMode: ComparisonRateMode;
  setRateMode: (mode: ComparisonRateMode) => void;
  /** true when the selected comparison currency has a usable rate. */
  hasRate: boolean;
  /** from -> to multiplier; null when either side has no rate (and from !== to). */
  crossRate: (from: string, to: string) => number | null;
  /** Convert one charge into the comparison currency under the active mode. */
  convert: (charge: ChargeLike, rcBase: string) => {
    amount: number;
    converted: boolean;
  };
  /** Sum a card's charges in the comparison currency (active rate mode). */
  totalFor: (charges: ChargeLike[], rcBase: string) => number;
  /** Sum a card's charges in the comparison currency under an explicit rate mode. */
  sumForMode: (
    charges: ChargeLike[],
    rcBase: string,
    mode: ComparisonRateMode,
  ) => number;
  /** Format an amount as "<CODE> <rounded amount>" (e.g. "AUD 12,840"). */
  format: (amount: number) => string;
}

const ComparisonCurrencyContext =
  createContext<ComparisonCurrencyContextValue | null>(null);

/**
 * Read the active comparison currency + rate mode. Falls back to a no-op
 * (AUD, rate 1, stored amounts) when used outside a provider.
 */
export function useComparisonCurrency(
  fallbackCurrency = 'AUD',
): ComparisonCurrencyContextValue {
  const ctx = useContext(ComparisonCurrencyContext);
  if (!ctx) {
    return {
      comparisonCurrency: fallbackCurrency,
      setComparisonCurrency: () => {},
      rateMode: 'stored',
      setRateMode: () => {},
      hasRate: true,
      crossRate: (from, to) => (from === to ? 1 : null),
      convert: (charge) => ({ amount: storedBaseAmount(charge), converted: true }),
      totalFor: (charges) =>
        charges.reduce((sum, c) => sum + storedBaseAmount(c), 0),
      sumForMode: (charges) =>
        charges.reduce((sum, c) => sum + storedBaseAmount(c), 0),
      format: (amount) => formatAmount(fallbackCurrency, amount),
    };
  }
  return ctx;
}

export function ComparisonCurrencyProvider({
  defaultCurrency,
  usdRates,
  children,
}: {
  defaultCurrency: string;
  /** USD-pivot rate map: "1 USD = usdRates[code]" (includes USD: 1). */
  usdRates: Record<string, number>;
  children: React.ReactNode;
}) {
  const [comparisonCurrency, setComparisonCurrency] = useState(defaultCurrency);
  const [rateMode, setRateMode] = useState<ComparisonRateMode>('stored');

  const crossRate = useCallback(
    (from: string, to: string) => crossRatePure(usdRates, from, to),
    [usdRates],
  );

  const convert = useCallback(
    (charge: ChargeLike, rcBase: string) =>
      convertCharge(charge, rcBase, { comparisonCurrency, rateMode, usdRates }),
    [comparisonCurrency, rateMode, usdRates],
  );

  const totalFor = useCallback(
    (charges: ChargeLike[], rcBase: string): number =>
      sumCharges(charges, rcBase, { comparisonCurrency, rateMode, usdRates }),
    [comparisonCurrency, rateMode, usdRates],
  );

  const sumForMode = useCallback(
    (charges: ChargeLike[], rcBase: string, mode: ComparisonRateMode): number =>
      sumCharges(charges, rcBase, { comparisonCurrency, rateMode: mode, usdRates }),
    [comparisonCurrency, usdRates],
  );

  const format = useCallback(
    (amount: number): string => formatAmount(comparisonCurrency, amount),
    [comparisonCurrency],
  );

  const value = useMemo<ComparisonCurrencyContextValue>(() => {
    const r = usdRates[comparisonCurrency];
    const hasRate =
      comparisonCurrency === 'USD' || (typeof r === 'number' && r > 0 && r !== 1);
    return {
      comparisonCurrency,
      setComparisonCurrency,
      rateMode,
      setRateMode,
      hasRate,
      crossRate,
      convert,
      totalFor,
      sumForMode,
      format,
    };
  }, [
    comparisonCurrency,
    rateMode,
    usdRates,
    crossRate,
    convert,
    totalFor,
    sumForMode,
    format,
  ]);

  return (
    <ComparisonCurrencyContext.Provider value={value}>
      {children}
    </ComparisonCurrencyContext.Provider>
  );
}

/**
 * The control strip shown above each comparison surface: comparison-currency
 * selector + upload-time/current rate-mode toggle. When the selection spans more
 * than one currency, a non-blocking hint lists them.
 *
 * The rate-mode toggle mirrors the rate-card module's DynamicRatesToggle —
 * "Upload Time Rates" / "Current Rates" segmented control with a status line and
 * a "Total change" readout (here aggregated across all compared cards, in the
 * selected comparison currency).
 */
export function ComparisonCurrencyControls({
  currencies,
  involvedCurrencies,
  rateCards = [],
}: {
  currencies: ComparisonCurrencyOption[];
  involvedCurrencies: string[];
  /** Every compared card's charges + its base currency, for the "Total change" readout. */
  rateCards?: Array<{ charges: ChargeLike[]; rcBase: string }>;
}) {
  const {
    comparisonCurrency,
    setComparisonCurrency,
    rateMode,
    setRateMode,
    hasRate,
    sumForMode,
    format,
  } = useComparisonCurrency();

  const isMixed = involvedCurrencies.length > 1;

  // Total change between upload-time and current rates, across all compared
  // cards, expressed in the selected comparison currency.
  const storedTotal = rateCards.reduce(
    (sum, rc) => sum + sumForMode(rc.charges, rc.rcBase, 'stored'),
    0,
  );
  const liveTotal = rateCards.reduce(
    (sum, rc) => sum + sumForMode(rc.charges, rc.rcBase, 'live'),
    0,
  );
  const diff = liveTotal - storedTotal;
  const diffPercent = storedTotal > 0 ? (diff / storedTotal) * 100 : 0;
  const showTotalChange =
    rateMode === 'live' && rateCards.length > 0 && Math.abs(diff) > 0.005;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-muted/50 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-sm">Compare in</span>
        <Select value={comparisonCurrency} onValueChange={setComparisonCurrency}>
          <SelectTrigger className="w-[240px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {currencies.map((c) => (
              <SelectItem key={c.code} value={c.code}>
                {c.code} — {c.description}
                {c.code !== comparisonCurrency && !c.hasRate ? ' · no rate' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Rate-mode toggle — same look as the rate-card DynamicRatesToggle */}
      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-lg border bg-background p-0.5">
          <Button
            variant={rateMode === 'stored' ? 'default' : 'ghost'}
            size="sm"
            className={cn(
              'h-7 gap-1.5 rounded-md text-xs',
              rateMode === 'stored' && 'shadow-sm',
            )}
            aria-pressed={rateMode === 'stored'}
            onClick={() => setRateMode('stored')}
          >
            <Clock className="h-3 w-3" />
            Upload Time Rates
          </Button>
          <Button
            variant={rateMode === 'live' ? 'default' : 'ghost'}
            size="sm"
            className={cn(
              'h-7 gap-1.5 rounded-md text-xs',
              rateMode === 'live' && 'shadow-sm',
            )}
            aria-pressed={rateMode === 'live'}
            onClick={() => setRateMode('live')}
          >
            <TrendingUp className="h-3 w-3" />
            Current Rates
          </Button>
        </div>

        {rateMode === 'live' ? (
          <Badge variant="secondary" className="gap-1 text-xs">
            <RefreshCw className="h-3 w-3" />
            Current market rates
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">
            Showing rates locked at upload time
          </span>
        )}

        {showTotalChange ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Total change:</span>
            <span
              className={cn(
                'font-medium',
                diff > 0 && 'text-red-600',
                diff < 0 && 'text-green-600',
                diff === 0 && 'text-muted-foreground',
              )}
            >
              {diff >= 0 ? '+' : ''}
              {format(diff)} ({diffPercent >= 0 ? '+' : ''}
              {diffPercent.toFixed(2)}%)
            </span>
          </div>
        ) : null}
      </div>

      {isMixed ? (
        <span className="text-muted-foreground basis-full text-xs">
          Multiple currencies in selection ({involvedCurrencies.join(', ')}) —
          showing all amounts in {comparisonCurrency}.
        </span>
      ) : null}

      {!hasRate ? (
        <span className="text-muted-foreground basis-full text-xs">
          No current rate for {comparisonCurrency} — showing base amounts.
        </span>
      ) : null}
    </div>
  );
}
