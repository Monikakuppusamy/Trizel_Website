import { describe, expect, it } from 'vitest';

import {
  isUsableRate,
  needsRateLookup,
  resolveChargeConversion,
  summariseLaneInBase,
} from '../charge-currency-conversion';

// Production rates for 2026-09-04, the day rate card RC-1788522800752-qygww was
// written (USD-based, from the exchange_rates table): 1 USD = 1.388715 AUD
// = 6.7125 CNY = 0.860378 EUR.
const USD_TO_AUD = 1.388715;
const EUR_TO_AUD = 1.614075; // 1.388715 / 0.860378
const USD_TO_EUR = 0.860378; // the rate that was wrongly stored on USD charges

describe('isUsableRate', () => {
  it('accepts a real cross-rate', () => {
    expect(isUsableRate(USD_TO_AUD)).toBe(true);
    expect(isUsableRate(0.128175)).toBe(true);
  });

  it('rejects exactly 1, which getRate returns when it has no rates at all', () => {
    expect(isUsableRate(1)).toBe(false);
    expect(isUsableRate(1.0)).toBe(false);
  });

  it('rejects missing, zero, negative and non-finite rates', () => {
    expect(isUsableRate(null)).toBe(false);
    expect(isUsableRate(undefined)).toBe(false);
    expect(isUsableRate(0)).toBe(false);
    expect(isUsableRate(-1.4)).toBe(false);
    expect(isUsableRate(Number.NaN)).toBe(false);
    expect(isUsableRate(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('resolveChargeConversion', () => {
  // The regression. This is rate card RC-1788522800752-qygww's ocean freight,
  // reproduced field for field: an AUD card, a USD charge, and an inbound rate
  // that is really USD->EUR. Both insert paths saw a rate already present,
  // skipped conversion, and inserted base_currency_amount = null.
  it('converts a charge that arrives with a rate but no base amount', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'USD',
      baseCurrency: 'AUD',
      chargeAmount: 2800,
      incomingRate: USD_TO_EUR,
      incomingBaseAmount: null,
      resolvedRate: USD_TO_AUD,
    });

    // Was null in production; the whole lane read 72.63 AUD because of it.
    expect(fields.base_currency_amount).toBe(3888.4);
    expect(fields.exchange_rate_to_base).toBe(USD_TO_AUD);
  });

  it('prefers the rate it resolved over the one on the payload', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'USD',
      baseCurrency: 'AUD',
      chargeAmount: 100,
      incomingRate: USD_TO_EUR, // EUR-based, wrong for an AUD card
      incomingBaseAmount: null,
      resolvedRate: USD_TO_AUD,
    });

    expect(fields.exchange_rate_to_base).toBe(USD_TO_AUD);
    expect(fields.base_currency_amount).toBe(138.87);
  });

  // The invariant, stated as a test: a priced charge never carries a rate alone.
  it('never emits a usable rate without a base amount for a charge that has an amount', () => {
    const cases = [
      {
        incomingRate: USD_TO_EUR,
        incomingBaseAmount: null,
        resolvedRate: null,
      },
      {
        incomingRate: null,
        incomingBaseAmount: null,
        resolvedRate: USD_TO_AUD,
      },
      { incomingRate: 1, incomingBaseAmount: null, resolvedRate: null },
      { incomingRate: null, incomingBaseAmount: null, resolvedRate: 1 },
    ];

    for (const c of cases) {
      const fields = resolveChargeConversion({
        chargeCurrency: 'USD',
        baseCurrency: 'AUD',
        chargeAmount: 2800,
        ...c,
      });

      if (isUsableRate(fields.exchange_rate_to_base)) {
        expect(fields.base_currency_amount).not.toBeNull();
      }
    }
  });

  it('refuses to convert at the 1.0 sentinel rather than fabricating 1:1', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'USD',
      baseCurrency: 'AUD',
      chargeAmount: 2800,
      incomingRate: null,
      incomingBaseAmount: null,
      resolvedRate: 1, // "no rates available"
    });

    // 2,800 USD must not land in an AUD total as 2,800.
    expect(fields.base_currency_amount).toBeNull();
    expect(fields.exchange_rate_to_base).toBe(1);
  });

  it('leaves an already-converted charge alone, so edits do not reprice history', () => {
    // A charge converted in April, re-saved today. Re-resolving would drag it
    // to today's FX and silently move a historical price.
    const aprilRate = 1.4179;
    const fields = resolveChargeConversion({
      chargeCurrency: 'USD',
      baseCurrency: 'AUD',
      chargeAmount: 2800,
      incomingRate: aprilRate,
      incomingBaseAmount: 3970.12,
      resolvedRate: USD_TO_AUD,
    });

    expect(fields.exchange_rate_to_base).toBe(aprilRate);
    expect(fields.base_currency_amount).toBe(3970.12);
  });

  it('falls back to the payload rate when it could not resolve one', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'EUR',
      baseCurrency: 'AUD',
      chargeAmount: 45,
      incomingRate: EUR_TO_AUD,
      incomingBaseAmount: null,
      resolvedRate: null,
    });

    expect(fields.exchange_rate_to_base).toBe(EUR_TO_AUD);
    expect(fields.base_currency_amount).toBe(72.63);
  });

  it('passes a same-currency charge through at parity', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'AUD',
      baseCurrency: 'AUD',
      chargeAmount: 5419.19,
      incomingRate: null,
      incomingBaseAmount: null,
      resolvedRate: null,
    });

    expect(fields.exchange_rate_to_base).toBe(1);
    expect(fields.base_currency_amount).toBe(5419.19);
  });

  it('reports no amount when the charge has none, keeping the rate it knows', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'USD',
      baseCurrency: 'AUD',
      chargeAmount: null,
      incomingRate: null,
      incomingBaseAmount: null,
      resolvedRate: USD_TO_AUD,
    });

    expect(fields.base_currency_amount).toBeNull();
    expect(fields.exchange_rate_to_base).toBe(USD_TO_AUD);
  });

  it('rounds to the two decimals the column stores', () => {
    const fields = resolveChargeConversion({
      chargeCurrency: 'EUR',
      baseCurrency: 'AUD',
      chargeAmount: 230,
      incomingRate: null,
      incomingBaseAmount: null,
      resolvedRate: EUR_TO_AUD,
    });

    // 230 * 1.614075 = 371.23725
    expect(fields.base_currency_amount).toBe(371.24);
  });

  it('reproduces the whole port-to-port segment of the broken lane', () => {
    // The three PTP charges on RC-1788522800752-qygww / 20GP. Production summed
    // these to 72.63 because two of the three were null.
    const charges = [
      { ccy: 'USD', amount: 2800, resolved: USD_TO_AUD }, // Ocean Freight
      { ccy: 'USD', amount: 75, resolved: USD_TO_AUD }, // Ocean - Other
      { ccy: 'EUR', amount: 45, resolved: EUR_TO_AUD }, // Port Security Charge
    ];

    const total = charges.reduce((sum, c) => {
      const fields = resolveChargeConversion({
        chargeCurrency: c.ccy,
        baseCurrency: 'AUD',
        chargeAmount: c.amount,
        incomingRate: c.ccy === 'USD' ? USD_TO_EUR : null,
        incomingBaseAmount: null,
        resolvedRate: c.resolved,
      });

      return sum + (fields.base_currency_amount ?? 0);
    }, 0);

    // 3888.40 + 104.15 + 72.63. Comparable to DSV's 5,419 on the same lane,
    // rather than the 73 the chart drew.
    expect(Number(total.toFixed(2))).toBe(4065.18);
  });
});

describe('needsRateLookup', () => {
  // The question both call sites asked about the rate when it is really about
  // the amount — the direct cause of the null rows.
  it('asks for a rate when a charge has one but no amount', () => {
    expect(
      needsRateLookup({
        chargeCurrency: 'USD',
        baseCurrency: 'AUD',
        incomingRate: USD_TO_EUR,
        incomingBaseAmount: null,
      }),
    ).toBe(true);
  });

  it('does not ask again for an already-converted charge', () => {
    expect(
      needsRateLookup({
        chargeCurrency: 'USD',
        baseCurrency: 'AUD',
        incomingRate: USD_TO_AUD,
        incomingBaseAmount: 3888.4,
      }),
    ).toBe(false);
  });

  it('asks when the charge arrives with nothing', () => {
    expect(
      needsRateLookup({
        chargeCurrency: 'CNY',
        baseCurrency: 'AUD',
        incomingRate: null,
        incomingBaseAmount: null,
      }),
    ).toBe(true);
  });

  it('treats an amount carried with the 1.0 sentinel as unconverted', () => {
    expect(
      needsRateLookup({
        chargeCurrency: 'CNY',
        baseCurrency: 'AUD',
        incomingRate: 1,
        incomingBaseAmount: 1900,
      }),
    ).toBe(true);
  });

  it('never asks for a same-currency charge', () => {
    expect(
      needsRateLookup({
        chargeCurrency: 'AUD',
        baseCurrency: 'AUD',
        incomingRate: null,
        incomingBaseAmount: null,
      }),
    ).toBe(false);
  });
});

describe('summariseLaneInBase', () => {
  it('sums converted and same-currency charges by segment', () => {
    const result = summariseLaneInBase(
      [
        { charge_segment: 'ORG', charge_amount: 100, charge_currency: 'AUD' },
        {
          charge_segment: 'PTP',
          charge_amount: 2800,
          charge_currency: 'USD',
          base_currency_amount: 3888.4,
        },
        {
          charge_segment: 'DEST',
          charge_amount: 72.63,
          charge_currency: 'aud ',
        },
      ],
      'AUD',
    );

    expect(result.bySegment).toEqual({
      ORG: 100,
      PTP: 3888.4,
      DEST: 72.63,
      MGMT: 0,
    });
    expect(result.total).toBeCloseTo(4061.03, 2);
    expect(result.unconvertedCount).toBe(0);
  });

  it('leaves out and counts a priced charge it cannot convert, instead of multiplying by 1', () => {
    const result = summariseLaneInBase(
      [
        { charge_segment: 'PTP', charge_amount: 72.63, charge_currency: 'AUD' },
        // The broken row: an amount, the 1.0 sentinel, no base amount.
        {
          charge_segment: 'PTP',
          charge_amount: 2800,
          charge_currency: 'USD',
          base_currency_amount: null,
        },
      ],
      'AUD',
    );

    expect(result.total).toBeCloseTo(72.63, 2);
    expect(result.unconvertedCount).toBe(1);
  });

  it('does not count a charge with no amount, which has nothing to convert', () => {
    const result = summariseLaneInBase(
      [
        { charge_segment: 'DEST', charge_amount: null, charge_currency: 'USD' },
        {
          charge_segment: 'DEST',
          charge_amount: undefined,
          charge_currency: 'USD',
        },
        { charge_segment: 'DEST', charge_amount: 50, charge_currency: 'AUD' },
      ],
      'AUD',
    );

    expect(result.total).toBe(50);
    expect(result.unconvertedCount).toBe(0);
  });

  it('treats a missing charge currency as the base currency, as the insert paths do', () => {
    const result = summariseLaneInBase(
      [{ charge_segment: 'MGMT', charge_amount: 25, charge_currency: null }],
      'AUD',
    );

    expect(result.bySegment.MGMT).toBe(25);
    expect(result.unconvertedCount).toBe(0);
  });

  it('keeps a charge outside the four segments out of the total, as the database does', () => {
    const result = summariseLaneInBase(
      [
        { charge_segment: 'OTHER', charge_amount: 999, charge_currency: 'AUD' },
        { charge_segment: 'ORG', charge_amount: 1, charge_currency: 'AUD' },
      ],
      'AUD',
    );

    expect(result.total).toBe(1);
  });
});
