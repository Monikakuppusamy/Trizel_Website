'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

import { DEFAULT_BASE_CURRENCY } from '~/lib/base-currency';

// ----------------------------------------------------------------
// Display-currency + rate-mode context
// ----------------------------------------------------------------
//
// Two reconciled controls for the rate-card detail page:
//   1. Display currency — show all amounts in a chosen currency.
//   2. Rate mode — value the foreign charges at the rate locked AT UPLOAD
//      ("upload time") or at the CURRENT rate ("current").
//
// All amounts derive from the base currency. For a charge:
//   baseAmount = upload-time : charge.base_currency_amount
//              = current     : charge_amount / (current base->charge rate)
//   displayAmount = baseAmount * (base->displayCurrency rate)
//
// So both controls compose: rate mode picks the base amount, the display
// currency scales it. `ratesFromBase` holds the CURRENT base->X rates (fetched
// server-side at page load) and powers both the display conversion and the
// "current" rate mode.

export type RateMode = 'stored' | 'live';

export interface CurrencyOption {
  code: string;
  description: string;
  hasRate: boolean;
}

interface ChargeLike {
  charge_currency?: string | null;
  charge_amount?: number | null;
  base_currency_amount?: number | null;
  exchange_rate_to_base?: number | null;
  uom?: string | null;
  /**
   * Set by fillMissingBaseCurrencyAmounts when `base_currency_amount` was filled
   * at today's rate for display, rather than stored on the card.
   */
  base_currency_amount_is_today_rate?: boolean | null;
}

interface DisplayCurrencyContextValue {
  baseCurrency: string;
  displayCurrency: string;
  setDisplayCurrency: (code: string) => void;
  /** base -> displayCurrency multiplier (1 when display === base). */
  rate: number;
  /** false when the selected currency has no rate — callers show the base amount. */
  hasRate: boolean;
  rateMode: RateMode;
  setRateMode: (mode: RateMode) => void;
  /** Base-currency amount for a charge under the active rate mode. */
  chargeBaseAmount: (charge: ChargeLike) => number;
  /**
   * The same, but null when the charge cannot be put into the base currency
   * (a foreign charge with no stored base amount and no current rate) instead
   * of chargeBaseAmount's amount * (rate or 1). Totals use this, so a charge
   * that was never converted is left out and counted rather than added at 1:1.
   */
  convertedBaseAmount: (charge: ChargeLike) => number | null;
}

const DisplayCurrencyContext = createContext<DisplayCurrencyContextValue | null>(
  null,
);

function storedBaseAmount(charge: ChargeLike): number {
  const stored = charge.base_currency_amount;
  if (stored != null) return stored;
  return (charge.charge_amount ?? 0) * (charge.exchange_rate_to_base ?? 1);
}

/**
 * A charge's base amount as the card stores it, for totals in the upload-time
 * mode. A base amount the page filled in at today's rate does not count: the
 * charge is unconverted on the card, rate_card_summaries counts it as such, and
 * the page's total has to agree (TRZ-338 review of #696). The live mode, which
 * converts every charge at today's rate on purpose, is unaffected.
 */
export function storedConvertedBaseAmount(
  charge: ChargeLike,
  baseCurrency: string,
): number | null {
  if (
    charge.base_currency_amount != null &&
    !charge.base_currency_amount_is_today_rate
  ) {
    return charge.base_currency_amount;
  }
  if ((charge.charge_currency || baseCurrency) === baseCurrency) {
    return charge.charge_amount ?? null;
  }
  return null;
}

/**
 * Read the active display currency + rate mode. Falls back to a no-op
 * (base currency, rate 1, upload-time amounts) when used outside a provider.
 */
export function useDisplayCurrency(
  fallbackBaseCurrency = DEFAULT_BASE_CURRENCY,
): DisplayCurrencyContextValue {
  const ctx = useContext(DisplayCurrencyContext);
  if (!ctx) {
    return {
      baseCurrency: fallbackBaseCurrency,
      displayCurrency: fallbackBaseCurrency,
      setDisplayCurrency: () => {},
      rate: 1,
      hasRate: true,
      rateMode: 'stored',
      setRateMode: () => {},
      chargeBaseAmount: storedBaseAmount,
      convertedBaseAmount: (charge) =>
        storedConvertedBaseAmount(charge, fallbackBaseCurrency),
    };
  }
  return ctx;
}

export function DisplayCurrencyProvider({
  baseCurrency,
  initialDisplayCurrency,
  ratesFromBase,
  children,
}: {
  baseCurrency: string;
  /**
   * The viewer's resolved base currency (personal override, else their
   * organisation's, else the app default). It takes precedence over the
   * record's own base currency so a user sees amounts in their currency first,
   * which is the whole point of the setting. They can still switch manually.
   */
  initialDisplayCurrency?: string | null;
  /** Map of currencyCode -> CURRENT (base->code) rate. Excludes the base currency. */
  ratesFromBase: Record<string, number>;
  children: React.ReactNode;
}) {
  const [displayCurrency, setDisplayCurrency] = useState(() => {
    if (!initialDisplayCurrency || initialDisplayCurrency === baseCurrency) {
      return baseCurrency;
    }

    // Only honour the preference when the conversion actually exists —
    // otherwise the page would open on the "no rate, showing base amounts"
    // notice, which reads as the setting being broken. 1 is getRates()'
    // no-rate sentinel, so it is rejected alongside missing/zero.
    const rate = ratesFromBase[initialDisplayCurrency];
    return typeof rate === 'number' && rate > 0 && rate !== 1
      ? initialDisplayCurrency
      : baseCurrency;
  });
  const [rateMode, setRateMode] = useState<RateMode>('stored');

  const chargeBaseAmount = useCallback(
    (charge: ChargeLike): number => {
      // Percentage charges keep their stored base amount in both modes — their
      // value is derived from sibling charges, not a direct currency conversion.
      if (charge.uom === 'PCT') return storedBaseAmount(charge);

      if (rateMode === 'live') {
        const cur = charge.charge_currency || baseCurrency;
        if (cur === baseCurrency) return charge.charge_amount ?? 0;
        const baseToCharge = ratesFromBase[cur];
        // current charge->base = amount / (current base->charge). Skip the
        // no-rate sentinel (1) so we don't fabricate a 1:1 conversion.
        if (baseToCharge && baseToCharge > 0 && baseToCharge !== 1) {
          return (charge.charge_amount ?? 0) / baseToCharge;
        }
        // no current rate — fall back to the upload-time amount
      }
      return storedBaseAmount(charge);
    },
    [rateMode, ratesFromBase, baseCurrency],
  );

  const convertedBaseAmount = useCallback(
    (charge: ChargeLike): number | null => {
      if (charge.uom !== 'PCT' && rateMode === 'live') {
        const cur = charge.charge_currency || baseCurrency;
        if (cur === baseCurrency) return charge.charge_amount ?? null;
        const baseToCharge = ratesFromBase[cur];
        if (
          charge.charge_amount != null &&
          baseToCharge &&
          baseToCharge > 0 &&
          baseToCharge !== 1
        ) {
          return charge.charge_amount / baseToCharge;
        }
      }
      return storedConvertedBaseAmount(charge, baseCurrency);
    },
    [rateMode, ratesFromBase, baseCurrency],
  );

  const value = useMemo<DisplayCurrencyContextValue>(() => {
    const isBase = displayCurrency === baseCurrency;
    const r = isBase ? 1 : ratesFromBase[displayCurrency];
    const hasRate = isBase || (typeof r === 'number' && r > 0 && r !== 1);

    return {
      baseCurrency,
      displayCurrency,
      setDisplayCurrency,
      rate: hasRate && typeof r === 'number' ? r : 1,
      hasRate,
      rateMode,
      setRateMode,
      chargeBaseAmount,
      convertedBaseAmount,
    };
  }, [
    displayCurrency,
    baseCurrency,
    ratesFromBase,
    rateMode,
    chargeBaseAmount,
    convertedBaseAmount,
  ]);

  return (
    <DisplayCurrencyContext.Provider value={value}>
      {children}
    </DisplayCurrencyContext.Provider>
  );
}

/**
 * The display-currency dropdown. Lists every currency from the master;
 * currencies without a rate are flagged and fall back to base amounts.
 * (The upload-time / current rate toggle keeps its own component —
 * DynamicRatesToggle — and drives the same context.)
 */
export function DisplayCurrencySelect({
  currencies,
}: {
  currencies: CurrencyOption[];
}) {
  const { displayCurrency, setDisplayCurrency, baseCurrency, hasRate } =
    useDisplayCurrency();

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted/50 px-4 py-3">
      <span className="text-muted-foreground text-sm">Display currency</span>

      <Select value={displayCurrency} onValueChange={setDisplayCurrency}>
        <SelectTrigger
          className="w-[280px]"
          data-test="rate-card-display-currency-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {currencies.map((c) => (
            <SelectItem key={c.code} value={c.code}>
              {c.code} — {c.description}
              {c.code === baseCurrency ? ' (base)' : ''}
              {c.code !== baseCurrency && !c.hasRate ? ' · no rate' : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {displayCurrency !== baseCurrency && !hasRate ? (
        <span className="text-muted-foreground text-xs">
          No rate available — showing base amounts ({baseCurrency}).
        </span>
      ) : null}
    </div>
  );
}
