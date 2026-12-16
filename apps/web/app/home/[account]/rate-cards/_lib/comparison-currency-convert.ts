/**
 * Pure currency-conversion helpers for the rate-comparison surfaces.
 *
 * Kept free of React so the math can be unit-tested in isolation (see
 * `__tests__/comparison-currency-convert.test.ts`). The client context
 * (`_components/comparison-currency-context.tsx`) is a thin wrapper around these.
 *
 * Rates use a USD pivot: `usdRates[code]` means "1 USD = usdRates[code] units of
 * code" (always includes USD: 1). Any cross-rate is derived as
 * usdRates[to] / usdRates[from]. For a charge with rate-card base `rcBase` and
 * chosen comparison currency `C`:
 *   stored : storedBase(charge) (in rcBase)          -> × crossRate(rcBase, C)
 *   live   : charge_amount      (in charge_currency)  -> × crossRate(cur,    C)
 *   PCT    : storedBase(charge) (derived, both modes) -> × crossRate(rcBase, C)
 * A missing/zero cross-rate falls back to the stored base amount (flagged
 * `converted: false`) — never a fabricated 1:1 conversion.
 */

export type ComparisonRateMode = 'stored' | 'live';

export interface ChargeLike {
  charge_currency?: string | null;
  charge_amount?: number | null;
  base_currency_amount?: number | null;
  exchange_rate_to_base?: number | null;
  uom?: string | null;
}

export interface ConvertOptions {
  comparisonCurrency: string;
  rateMode: ComparisonRateMode;
  /** USD-pivot rate map ("1 USD = usdRates[code]"); should include USD: 1. */
  usdRates: Record<string, number>;
}

export interface ConvertResult {
  /** Amount in the comparison currency (unrounded). */
  amount: number;
  /** false when no usable rate existed and the stored base amount was used. */
  converted: boolean;
}

/** Charge amount in the rate card's own base currency (locked at upload). */
export function storedBaseAmount(charge: ChargeLike): number {
  const stored = charge.base_currency_amount;
  if (stored != null) return stored;
  return (charge.charge_amount ?? 0) * (charge.exchange_rate_to_base ?? 1);
}

export function isPctCharge(charge: ChargeLike): boolean {
  return (charge.uom ?? '').toUpperCase() === 'PCT';
}

/**
 * Cross-rate `from -> to`. Returns null when either side has no usable rate
 * (and the two currencies differ), so callers can fall back instead of
 * fabricating a 1:1 conversion.
 */
export function crossRate(
  usdRates: Record<string, number>,
  from: string,
  to: string,
): number | null {
  if (from === to) return 1;
  const f = usdRates[from];
  const t = usdRates[to];
  if (!f || !t || f <= 0 || t <= 0) return null;
  return t / f;
}

/** Convert one charge into the comparison currency under the active rate mode. */
export function convertCharge(
  charge: ChargeLike,
  rcBase: string,
  { comparisonCurrency: C, rateMode, usdRates }: ConvertOptions,
): ConvertResult {
  // PCT charges are derived from sibling charges, not a direct currency
  // conversion — keep their stored base amount, only scale rcBase -> C.
  if (isPctCharge(charge)) {
    const base = storedBaseAmount(charge);
    if (rcBase === C) return { amount: base, converted: true };
    const r = crossRate(usdRates, rcBase, C);
    return r != null
      ? { amount: base * r, converted: true }
      : { amount: base, converted: false };
  }

  if (rateMode === 'live') {
    const cur = charge.charge_currency || rcBase;
    if (cur === C) return { amount: charge.charge_amount ?? 0, converted: true };
    const r = crossRate(usdRates, cur, C);
    if (r != null) {
      return { amount: (charge.charge_amount ?? 0) * r, converted: true };
    }
    // No live rate for this currency — fall back to the stored path below.
  }

  const base = storedBaseAmount(charge);
  if (rcBase === C) return { amount: base, converted: true };
  const r = crossRate(usdRates, rcBase, C);
  return r != null
    ? { amount: base * r, converted: true }
    : { amount: base, converted: false };
}

/** Sum a card's charges in the comparison currency. */
export function sumCharges(
  charges: ChargeLike[],
  rcBase: string,
  options: ConvertOptions,
): number {
  return charges.reduce(
    (total, charge) => total + convertCharge(charge, rcBase, options).amount,
    0,
  );
}

/** Format an amount as "<CODE> <rounded amount>" (e.g. "AUD 12,840"). */
export function formatAmount(currency: string, amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${Math.round(safe).toLocaleString()}`;
}
