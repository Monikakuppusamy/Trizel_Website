import { describe, expect, it } from 'vitest';
import { calculateGrossProfit, type ChargeLine, type CostLine } from '../src/grossProfit';

describe('calculateGrossProfit', () => {
  it('computes revenue, cost, GP and GP% for a typical LR', () => {
    const chargeLines: ChargeLine[] = [
      { amount: 10000, isDisbursement: false }, // FREIGHT
      { amount: 500, isDisbursement: false }, // PICKUP
    ];
    const costLines: CostLine[] = [{ amount: 6000 }, { amount: 1500 }];

    const result = calculateGrossProfit(chargeLines, costLines);

    expect(result.revenue).toBe(10500);
    expect(result.cost).toBe(7500);
    expect(result.grossProfit).toBe(3000);
    expect(result.grossProfitPct).toBeCloseTo((3000 / 10500) * 100, 10);
  });

  it('excludes disbursement lines (e.g. Mathadi) from revenue entirely', () => {
    const chargeLines: ChargeLine[] = [
      { amount: 10000, isDisbursement: false },
      { amount: 2000, isDisbursement: true }, // MATHADI, pass-through
    ];
    const costLines: CostLine[] = [{ amount: 4000 }];

    const result = calculateGrossProfit(chargeLines, costLines);

    // Revenue must be 10000, NOT 12000 - the disbursement is not revenue.
    expect(result.revenue).toBe(10000);
    expect(result.cost).toBe(4000);
    expect(result.grossProfit).toBe(6000);
    expect(result.grossProfitPct).toBeCloseTo(60, 10);
  });

  it('a fully disbursed charge set yields zero revenue and a null GP%', () => {
    const chargeLines: ChargeLine[] = [{ amount: 2000, isDisbursement: true }];
    const costLines: CostLine[] = [{ amount: 500 }];

    const result = calculateGrossProfit(chargeLines, costLines);

    expect(result.revenue).toBe(0);
    expect(result.cost).toBe(500);
    expect(result.grossProfit).toBe(-500);
    expect(result.grossProfitPct).toBeNull();
  });

  it('handles an empty cost-line set safely (cost = 0)', () => {
    const chargeLines: ChargeLine[] = [{ amount: 5000, isDisbursement: false }];
    const costLines: CostLine[] = [];

    const result = calculateGrossProfit(chargeLines, costLines);

    expect(result.revenue).toBe(5000);
    expect(result.cost).toBe(0);
    expect(result.grossProfit).toBe(5000);
    expect(result.grossProfitPct).toBe(100);
  });

  it('handles both sets empty without throwing or dividing by zero', () => {
    const result = calculateGrossProfit([], []);

    expect(result.revenue).toBe(0);
    expect(result.cost).toBe(0);
    expect(result.grossProfit).toBe(0);
    expect(result.grossProfitPct).toBeNull();
  });

  it('allows negative GP when cost exceeds revenue', () => {
    const chargeLines: ChargeLine[] = [{ amount: 1000, isDisbursement: false }];
    const costLines: CostLine[] = [{ amount: 1500 }];

    const result = calculateGrossProfit(chargeLines, costLines);

    expect(result.grossProfit).toBe(-500);
    expect(result.grossProfitPct).toBeCloseTo(-50, 10);
  });
});
