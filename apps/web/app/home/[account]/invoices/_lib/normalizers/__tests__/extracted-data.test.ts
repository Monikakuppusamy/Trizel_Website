/**
 * Plan 50-16 — normalizeLineItem / normalizeLineItems fixture.
 *
 * Proves the read-boundary normalizer maps legacy seed JSONB aliases
 * (unit_rate, currency) to canonical Phase 50 fields (rate, currency_code)
 * without coercing missing values to 0 / null. The canary case below
 * ("drops a non-numeric unit_rate rather than coercing to 0") is the
 * regression test for the original data-loss bug that motivated this
 * plan — see CONTEXT.md `<followups>` → Plan 50-16.
 */

import { describe, it, expect } from 'vitest';

import {
  normalizeLineItem,
  normalizeLineItems,
} from '../extracted-data';

// Fixtures lifted verbatim from supabase/seeds/validation-test-data.sql
// (INV-VAL-006, lines 730-748). Do not abridge — exact shape is the
// point of the test.
const INV_VAL_006_LINE_1 = {
  description: 'Basic Ocean Freight',
  charge_code: '2001',
  segment: 'PTP',
  quantity: 1,
  unit_rate: 1200.0,
  amount: 1200.0,
  currency: 'USD',
};
const INV_VAL_006_LINE_2 = {
  description: 'Terminal Handling Charge',
  charge_code: '3001',
  segment: 'DEST',
  quantity: 1,
  unit_rate: 350.0,
  amount: 350.0,
  currency: 'AUD',
};
const CANONICAL_LINE = {
  description: 'Freight',
  quantity: 1,
  rate: 99,
  amount: 99,
  currency_code: 'EUR',
};

describe('normalizeLineItem — legacy alias mapping', () => {
  it('maps unit_rate → rate and currency → currency_code (INV-VAL-006 Line 1)', () => {
    const out = normalizeLineItem(INV_VAL_006_LINE_1);
    expect(out.rate).toBe(1200);
    expect(out.currency_code).toBe('USD');
    // Legacy keys must NOT survive into canonical shape:
    expect((out as unknown as Record<string, unknown>).unit_rate).toBeUndefined();
    expect((out as unknown as Record<string, unknown>).currency).toBeUndefined();
  });

  it('is identity-preserving for canonical input', () => {
    const out = normalizeLineItem(CANONICAL_LINE);
    expect(out.rate).toBe(99);
    expect(out.currency_code).toBe('EUR');
  });

  it('prefers canonical fields when both are present', () => {
    const out = normalizeLineItem({
      description: 'D',
      quantity: 1,
      amount: 1,
      unit_rate: 1,
      rate: 99,
      currency: 'X',
      currency_code: 'EUR',
    });
    expect(out.rate).toBe(99);
    expect(out.currency_code).toBe('EUR');
  });

  it('drops a non-numeric unit_rate rather than coercing to 0', () => {
    const out = normalizeLineItem({
      description: 'D',
      quantity: 1,
      amount: 1,
      unit_rate: 'not-a-number',
    });
    expect((out as unknown as Record<string, unknown>).rate).toBeUndefined();
    // Critical assertion — the bug we are fixing is silent coercion to 0:
    expect(out.rate).not.toBe(0);
  });

  it('preserves all original values on round-trip (INV-VAL-006 line items)', () => {
    const normalized = normalizeLineItems([
      INV_VAL_006_LINE_1,
      INV_VAL_006_LINE_2,
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0]!.rate).toBe(1200);
    expect(normalized[0]!.currency_code).toBe('USD');
    expect(normalized[0]!.amount).toBe(1200);
    expect(normalized[1]!.rate).toBe(350);
    expect(normalized[1]!.currency_code).toBe('AUD');
    expect(normalized[1]!.amount).toBe(350);
  });

  it('passes through extra non-canonical fields (charge_code, segment)', () => {
    const out = normalizeLineItem(INV_VAL_006_LINE_1) as unknown as Record<string, unknown>;
    expect(out.charge_code).toBe('2001');
    expect(out.segment).toBe('PTP');
  });
});

describe('normalizeLineItems — array form', () => {
  it('applies per-item normalization across a mixed array', () => {
    const out = normalizeLineItems([INV_VAL_006_LINE_1, CANONICAL_LINE]);
    expect(out[0]!.rate).toBe(1200);
    expect(out[1]!.rate).toBe(99);
  });
});
