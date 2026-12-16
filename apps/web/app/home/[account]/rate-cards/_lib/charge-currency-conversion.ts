/**
 * What `exchange_rate_to_base` and `base_currency_amount` should be for one
 * charge — decided once, here, instead of at each insert site.
 *
 * WHY THIS EXISTS. Production carried 3,036 charges across 19 rate cards
 * (2026-04-15 to 2026-09-04) with a real-looking rate and a NULL base amount.
 * `calculate_lane_pair_summary()` sums `base_currency_amount`, so each of those
 * counted as zero: a Shanghai -> Felixstowe lane whose port-to-port total is
 * ~4,065 AUD reported 72.63 AUD, that being its one convertible charge. The
 * ocean freight -- 2,800 USD -- contributed nothing.
 *
 * Two insert paths produced it independently, both by writing the rate outside
 * the branch that writes the amount. Hence one helper rather than two fixes.
 *
 * THE INVARIANT, and the reason for the whole module:
 *
 *   A charge with an amount never carries a rate without the matching base amount.
 *
 * Either a priced charge is converted (rate and amount together, consistent
 * with each other) or it is visibly unconverted (rate 1.0, amount null). The
 * half-state is what hid for five months, because a row carrying `0.860378`
 * looks converted to anyone reading it.
 *
 * A charge with NO amount is the one exception: there is nothing to convert,
 * so it keeps the rate it knows and a null base amount. rate_card_charges
 * refuses one today (charge_amount is NOT NULL), so this only reaches callers
 * that validate before inserting. It is not "unconverted": summariseLaneInBase
 * below and rate_card_summaries.unconverted_charges_count (20261126200102)
 * leave it out of the count.
 *
 * A RATE OF EXACTLY 1 MEANS "UNKNOWN", NOT "PARITY". ExchangeRateService.getRate
 * returns 1.0 when it has no rates at all, and callers cannot distinguish that
 * from a real answer. A genuine cross-rate between two different freight
 * currencies is never exactly 1, so 1 is treated as a miss. Converting at it
 * would put 2,800 USD into an AUD total as 2,800 -- an error of ~40% that reads
 * as a perfectly ordinary number. Refusing is the only safe reading.
 */

/**
 * A rate we are willing to convert at.
 *
 * Rejects exactly 1 for the reason above, and rejects zero/negative/non-finite
 * values so a bad payload cannot zero out a charge.
 */
export function isUsableRate(rate: number | null | undefined): rate is number {
  return (
    typeof rate === 'number' && Number.isFinite(rate) && rate > 0 && rate !== 1
  );
}

export interface ChargeConversionInput {
  /** Currency the charge is quoted in. Falls back to the base at the call site. */
  chargeCurrency: string;
  /** The rate card's base currency — what totals are expressed in. */
  baseCurrency: string;
  chargeAmount: number | null | undefined;
  /**
   * Rate already on the incoming payload. Used only when we could not resolve
   * one ourselves: production's bad rows carried EUR-based rates on an
   * AUD-based card, so an inbound rate is a hint, not an authority.
   */
  incomingRate?: number | null;
  /** Base amount already on the incoming payload, if any. */
  incomingBaseAmount?: number | null;
  /** Rate freshly resolved for chargeCurrency -> baseCurrency, if one was obtained. */
  resolvedRate?: number | null;
}

export interface ChargeConversionFields {
  exchange_rate_to_base: number;
  base_currency_amount: number | null;
}

/** Currency amounts are DECIMAL(12,2); round at the boundary, not on read. */
function toMoney(amount: number, rate: number): number {
  return Math.round(amount * rate * 100) / 100;
}

/**
 * Decide both fields together.
 *
 * Order matters. A COMPLETE incoming pair wins over a freshly resolved rate,
 * because re-resolving would silently reprice history: editing one lane on a
 * card written in April would drag every other charge to today's FX. Only an
 * incomplete or unusable pair is recomputed.
 */
export function resolveChargeConversion(
  input: ChargeConversionInput,
): ChargeConversionFields {
  const {
    chargeCurrency,
    baseCurrency,
    chargeAmount,
    incomingRate,
    incomingBaseAmount,
    resolvedRate,
  } = input;

  const amount =
    typeof chargeAmount === 'number' && Number.isFinite(chargeAmount)
      ? chargeAmount
      : null;

  // Same currency: no conversion to get wrong.
  if (chargeCurrency === baseCurrency) {
    return { exchange_rate_to_base: 1, base_currency_amount: amount };
  }

  // Nothing to convert. Record the rate we would have used so the row still
  // says what it knows, but there is no amount to compute.
  if (amount === null) {
    const known = isUsableRate(resolvedRate)
      ? resolvedRate
      : isUsableRate(incomingRate)
        ? incomingRate
        : 1;

    return { exchange_rate_to_base: known, base_currency_amount: null };
  }

  // An already-converted charge is left exactly as it arrived — this is what
  // preserves upload-time FX across later edits.
  if (isUsableRate(incomingRate) && incomingBaseAmount != null) {
    return {
      exchange_rate_to_base: incomingRate,
      base_currency_amount: incomingBaseAmount,
    };
  }

  // Our own rate first, the payload's only as a fallback.
  const rate = isUsableRate(resolvedRate)
    ? resolvedRate
    : isUsableRate(incomingRate)
      ? incomingRate
      : null;

  if (rate === null) {
    // Honestly unconverted. Downstream reads this as "no rate was available"
    // rather than "converts at parity".
    return { exchange_rate_to_base: 1, base_currency_amount: null };
  }

  return {
    exchange_rate_to_base: rate,
    base_currency_amount: toMoney(amount, rate),
  };
}

/**
 * Whether a rate needs fetching for this charge.
 *
 * The bug in both insert paths was asking this question about the RATE ("is one
 * already present?") when it is really about the AMOUNT. A charge carrying a
 * rate but no amount still needs one; skipping it is exactly how the null rows
 * were written.
 */
export function needsRateLookup(input: {
  chargeCurrency: string;
  baseCurrency: string;
  incomingRate?: number | null;
  incomingBaseAmount?: number | null;
}): boolean {
  if (input.chargeCurrency === input.baseCurrency) {
    return false;
  }

  return !(
    isUsableRate(input.incomingRate) && input.incomingBaseAmount != null
  );
}

export type LaneSegment = 'ORG' | 'PTP' | 'DEST' | 'MGMT';

export interface LaneTotalCharge {
  charge_segment: string;
  charge_amount: number | null | undefined;
  /** Falls back to the card's base currency when missing. */
  charge_currency?: string | null;
  base_currency_amount?: number | null;
}

export interface LaneTotalInBase {
  bySegment: Record<LaneSegment, number>;
  /** The sum of the four segments, as calculate_lane_pair_summary() computes it. */
  total: number;
  /**
   * Priced charges left out of the totals because they have no base-currency
   * amount. 0 means the totals are complete; more means they are a floor.
   */
  unconvertedCount: number;
}

const LANE_SEGMENTS: readonly LaneSegment[] = ['ORG', 'PTP', 'DEST', 'MGMT'];

/**
 * A lane's totals in the card's base currency, and how many priced charges
 * they leave out. The same rule as calculate_lane_pair_summary() and its
 * unconverted_charges_count (20261126200102), so the screen and the cached
 * summary agree:
 *
 *   - a charge with no amount adds nothing and is not counted;
 *   - a charge with a base amount adds it;
 *   - a charge already in the base currency adds its own amount;
 *   - any other charge is left out and counted.
 *
 * It never falls back to charge_amount * exchange_rate_to_base: on the rows
 * this module exists for, that rate is either wrong or the 1.0 sentinel, and
 * the fallback would put 2,800 USD into an AUD total as 2,800.
 */
export function summariseLaneInBase(
  charges: readonly LaneTotalCharge[],
  baseCurrency: string,
): LaneTotalInBase {
  const bySegment: Record<LaneSegment, number> = {
    ORG: 0,
    PTP: 0,
    DEST: 0,
    MGMT: 0,
  };
  let unconvertedCount = 0;
  const base = baseCurrency.trim().toUpperCase();

  for (const charge of charges) {
    const amount =
      typeof charge.charge_amount === 'number' &&
      Number.isFinite(charge.charge_amount)
        ? charge.charge_amount
        : null;

    if (amount === null) {
      continue;
    }

    const currency = (charge.charge_currency || base).trim().toUpperCase();
    const baseAmount =
      typeof charge.base_currency_amount === 'number' &&
      Number.isFinite(charge.base_currency_amount)
        ? charge.base_currency_amount
        : currency === base
          ? amount
          : null;

    if (baseAmount === null) {
      unconvertedCount += 1;
      continue;
    }

    const segment = charge.charge_segment as LaneSegment;

    if (LANE_SEGMENTS.includes(segment)) {
      bySegment[segment] += baseAmount;
    }
  }

  const total = LANE_SEGMENTS.reduce(
    (sum, segment) => sum + bySegment[segment],
    0,
  );

  return { bySegment, total, unconvertedCount };
}
