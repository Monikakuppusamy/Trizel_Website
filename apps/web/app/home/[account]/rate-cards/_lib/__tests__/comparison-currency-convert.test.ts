import { describe, expect, it } from 'vitest';

import {
  type ChargeLike,
  type ConvertOptions,
  convertCharge,
  crossRate,
  formatAmount,
  isPctCharge,
  storedBaseAmount,
  sumCharges,
} from '../comparison-currency-convert';

// USD-pivot rates ("1 USD = N units"): 1 USD = 1.58 AUD = 7.25 CNY = 0.79 GBP.
const usdRates: Record<string, number> = {
  USD: 1,
  AUD: 1.58,
  CNY: 7.25,
  GBP: 0.79,
  EUR: 0.92,
};

const opts = (over: Partial<ConvertOptions> = {}): ConvertOptions => ({
  comparisonCurrency: 'AUD',
  rateMode: 'stored',
  usdRates,
  ...over,
});

describe('comparison-currency-convert', () => {
  describe('storedBaseAmount', () => {
    it('uses base_currency_amount when present', () => {
      expect(storedBaseAmount({ base_currency_amount: 392.4 })).toBe(392.4);
    });

    it('falls back to charge_amount × exchange_rate_to_base', () => {
      expect(
        storedBaseAmount({ charge_amount: 1800, exchange_rate_to_base: 0.2 }),
      ).toBeCloseTo(360, 5);
    });

    it('treats a missing rate as 1 and a missing amount as 0', () => {
      expect(storedBaseAmount({ charge_amount: 100 })).toBe(100);
      expect(storedBaseAmount({})).toBe(0);
    });
  });

  describe('isPctCharge', () => {
    it('detects PCT (case-insensitive)', () => {
      expect(isPctCharge({ uom: 'PCT' })).toBe(true);
      expect(isPctCharge({ uom: 'pct' })).toBe(true);
      expect(isPctCharge({ uom: 'CNTR' })).toBe(false);
      expect(isPctCharge({})).toBe(false);
    });
  });

  describe('crossRate', () => {
    it('returns 1 for identical currencies', () => {
      expect(crossRate(usdRates, 'AUD', 'AUD')).toBe(1);
    });

    it('computes to/from via the USD pivot', () => {
      // CNY -> AUD = usd[AUD] / usd[CNY] = 1.58 / 7.25
      expect(crossRate(usdRates, 'CNY', 'AUD')).toBeCloseTo(1.58 / 7.25, 6);
      // USD -> AUD = 1.58
      expect(crossRate(usdRates, 'USD', 'AUD')).toBeCloseTo(1.58, 6);
    });

    it('returns null when a currency has no rate (no fabricated 1:1)', () => {
      expect(crossRate(usdRates, 'CNY', 'XXX')).toBeNull();
      expect(crossRate(usdRates, 'XXX', 'AUD')).toBeNull();
      expect(crossRate({ USD: 1, AUD: 0 }, 'AUD', 'USD')).toBeNull();
    });
  });

  describe('convertCharge — stored mode', () => {
    const cnyCharge: ChargeLike = {
      charge_currency: 'CNY',
      charge_amount: 1800,
      base_currency_amount: 392.4, // locked AUD value at upload
      exchange_rate_to_base: 0.218,
      uom: 'CNTR',
    };

    it('returns the locked base amount when comparison currency === card base', () => {
      const r = convertCharge(cnyCharge, 'AUD', opts({ comparisonCurrency: 'AUD' }));
      expect(r).toEqual({ amount: 392.4, converted: true });
    });

    it('scales the locked base amount by card-base → comparison rate', () => {
      const r = convertCharge(cnyCharge, 'AUD', opts({ comparisonCurrency: 'USD' }));
      // 392.4 AUD × (USD/AUD) = 392.4 / 1.58
      expect(r.converted).toBe(true);
      expect(r.amount).toBeCloseTo(392.4 / 1.58, 4);
    });

    it('falls back to the base amount (flagged) when no rate to comparison currency', () => {
      const r = convertCharge(cnyCharge, 'AUD', opts({ comparisonCurrency: 'XXX' }));
      expect(r).toEqual({ amount: 392.4, converted: false });
    });
  });

  describe('convertCharge — live mode', () => {
    const cnyCharge: ChargeLike = {
      charge_currency: 'CNY',
      charge_amount: 1800,
      base_currency_amount: 392.4,
      exchange_rate_to_base: 0.218,
      uom: 'CNTR',
    };

    it('re-values the original amount at the current charge-currency → comparison rate', () => {
      const r = convertCharge(cnyCharge, 'AUD', opts({ comparisonCurrency: 'AUD', rateMode: 'live' }));
      // 1800 CNY × (AUD/CNY) = 1800 × 1.58/7.25
      expect(r.converted).toBe(true);
      expect(r.amount).toBeCloseTo(1800 * (1.58 / 7.25), 4);
    });

    it('returns the raw amount when charge currency === comparison currency', () => {
      const audCharge: ChargeLike = { charge_currency: 'AUD', charge_amount: 460, uom: 'CNTR' };
      const r = convertCharge(audCharge, 'AUD', opts({ comparisonCurrency: 'AUD', rateMode: 'live' }));
      expect(r).toEqual({ amount: 460, converted: true });
    });

    it('falls back to the stored path when the live rate is missing', () => {
      const noRate: ChargeLike = {
        charge_currency: 'ZZZ',
        charge_amount: 100,
        base_currency_amount: 158,
        uom: 'CNTR',
      };
      // live ZZZ->AUD missing → stored path: rcBase AUD === C AUD → 158
      const r = convertCharge(noRate, 'AUD', opts({ comparisonCurrency: 'AUD', rateMode: 'live' }));
      expect(r).toEqual({ amount: 158, converted: true });
    });
  });

  describe('convertCharge — PCT charges', () => {
    const pct: ChargeLike = {
      charge_currency: 'AUD',
      charge_amount: 5,
      base_currency_amount: 50, // derived AUD value
      uom: 'PCT',
    };

    it('keeps the stored base amount and only scales card base → comparison (both modes)', () => {
      const stored = convertCharge(pct, 'AUD', opts({ comparisonCurrency: 'USD', rateMode: 'stored' }));
      const live = convertCharge(pct, 'AUD', opts({ comparisonCurrency: 'USD', rateMode: 'live' }));
      expect(stored.amount).toBeCloseTo(50 / 1.58, 4);
      expect(live.amount).toBeCloseTo(50 / 1.58, 4);
      expect(stored.amount).toBeCloseTo(live.amount, 6);
    });
  });

  describe('sumCharges — multi-currency card into one comparison currency', () => {
    // A single rate card (base AUD) with charges in CNY, USD and AUD.
    const charges: ChargeLike[] = [
      { charge_currency: 'CNY', charge_amount: 1800, base_currency_amount: 392.4, uom: 'CNTR' },
      { charge_currency: 'USD', charge_amount: 100, base_currency_amount: 158, uom: 'CNTR' },
      { charge_currency: 'AUD', charge_amount: 460, base_currency_amount: 460, uom: 'CNTR' },
    ];

    it('sums locked base amounts when comparing in the card base (stored)', () => {
      const total = sumCharges(charges, 'AUD', opts({ comparisonCurrency: 'AUD' }));
      expect(total).toBeCloseTo(392.4 + 158 + 460, 4);
    });

    it('converts every charge into USD (stored)', () => {
      const total = sumCharges(charges, 'AUD', opts({ comparisonCurrency: 'USD' }));
      expect(total).toBeCloseTo((392.4 + 158 + 460) / 1.58, 4);
    });

    it('lets two cards with different bases be compared in one currency', () => {
      // Card A base AUD, Card B base CNY — same lane, compared in AUD.
      const cardA: ChargeLike[] = [
        { charge_currency: 'AUD', charge_amount: 1000, base_currency_amount: 1000, uom: 'CNTR' },
      ];
      const cardB: ChargeLike[] = [
        { charge_currency: 'CNY', charge_amount: 5000, base_currency_amount: 1090, uom: 'CNTR' },
      ];
      const a = sumCharges(cardA, 'AUD', opts({ comparisonCurrency: 'AUD' }));
      const b = sumCharges(cardB, 'CNY', opts({ comparisonCurrency: 'AUD' }));
      // Card B: 1090 CNY base × (AUD/CNY) = 1090 × 1.58/7.25 ≈ 237.5
      expect(a).toBe(1000);
      expect(b).toBeCloseTo(1090 * (1.58 / 7.25), 4);
      expect(a).toBeGreaterThan(b);
    });
  });

  describe('formatAmount', () => {
    it('prefixes the currency code and rounds', () => {
      expect(formatAmount('AUD', 12839.6)).toBe('AUD 12,840');
      expect(formatAmount('USD', 248.27)).toBe('USD 248');
    });

    it('guards non-finite values', () => {
      expect(formatAmount('AUD', Number.NaN)).toBe('AUD 0');
      expect(formatAmount('AUD', Infinity)).toBe('AUD 0');
    });
  });
});
