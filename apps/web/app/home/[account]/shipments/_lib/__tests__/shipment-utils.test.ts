import { describe, expect, it } from 'vitest';

import {
  computeAtRiskTier,
  computeBufferDays,
  computeEtaGapDays,
  getAtRiskSortScore,
} from '../shipment-utils';

describe('computeBufferDays', () => {
  it('is the mirror image of computeEtaGapDays (target minus ETA)', () => {
    // ETA is 5 days after target -> buffer is -5 (5 days into the red)
    expect(computeBufferDays('2026-03-10', '2026-03-15')).toBe(-5);
    // ETA is 5 days before target -> buffer is +5 (5 days of slack left)
    expect(computeBufferDays('2026-03-10', '2026-03-05')).toBe(5);
  });

  it('returns 0 when ETA equals the target delivery date', () => {
    expect(computeBufferDays('2026-03-10', '2026-03-10')).toBe(0);
  });

  it('returns null when either date is missing', () => {
    expect(computeBufferDays(null, '2026-03-10')).toBeNull();
    expect(computeBufferDays('2026-03-10', null)).toBeNull();
  });
});

describe('computeEtaGapDays', () => {
  it('returns a positive gap when ETA is after the target delivery date (late)', () => {
    expect(computeEtaGapDays('2026-03-15', '2026-03-10')).toBe(5);
  });

  it('returns a negative gap when ETA is before the target delivery date (early)', () => {
    expect(computeEtaGapDays('2026-03-05', '2026-03-10')).toBe(-5);
  });

  it('returns 0 when ETA equals the target delivery date', () => {
    expect(computeEtaGapDays('2026-03-10', '2026-03-10')).toBe(0);
  });

  it('returns null when eta is missing', () => {
    expect(computeEtaGapDays(null, '2026-03-10')).toBeNull();
  });

  it('returns null when target_delivery_date is missing', () => {
    expect(computeEtaGapDays('2026-03-10', null)).toBeNull();
  });
});

describe('computeAtRiskTier', () => {
  const TARGET = '2026-03-10';

  it('classifies delayed when ETA is after the target (bufferDays < 0)', () => {
    expect(computeAtRiskTier('2026-03-15', TARGET, 'in_transit')).toBe('delayed');
  });

  it('classifies at_risk when bufferDays is 0 (ETA equals target)', () => {
    expect(computeAtRiskTier('2026-03-10', TARGET, 'in_transit')).toBe('at_risk');
  });

  it('classifies at_risk when 0 <= bufferDays < thresholdDays', () => {
    // ETA 3 days before target -> bufferDays = 3, default threshold = 7
    expect(computeAtRiskTier('2026-03-07', TARGET, 'in_transit')).toBe('at_risk');
  });

  it('classifies on_time at the threshold boundary (bufferDays === thresholdDays)', () => {
    // ETA 7 days before target -> bufferDays = 7, default threshold = 7
    expect(computeAtRiskTier('2026-03-03', TARGET, 'in_transit')).toBe('on_time');
  });

  it('classifies on_time when bufferDays comfortably exceeds thresholdDays', () => {
    expect(computeAtRiskTier('2026-02-20', TARGET, 'in_transit')).toBe('on_time');
  });

  it('respects a custom thresholdDays', () => {
    // bufferDays = 3 (ETA 2026-03-07 vs target 2026-03-10)
    expect(computeAtRiskTier('2026-03-07', TARGET, 'in_transit', 3)).toBe('on_time');
    expect(computeAtRiskTier('2026-03-07', TARGET, 'in_transit', 5)).toBe('at_risk');
  });

  it('is always on_time for delivered/completed shipments, even when ETA is well past target', () => {
    expect(computeAtRiskTier('2026-04-01', TARGET, 'delivered')).toBe('on_time');
    expect(computeAtRiskTier('2026-04-01', TARGET, 'completed')).toBe('on_time');
  });

  it('returns null when eta or target is missing and the shipment is not delivered/completed', () => {
    expect(computeAtRiskTier(null, TARGET, 'in_transit')).toBeNull();
    expect(computeAtRiskTier('2026-03-10', null, 'in_transit')).toBeNull();
  });
});

describe('getAtRiskSortScore', () => {
  const TARGET = '2026-03-10';

  it('ranks a delayed shipment above an at-risk shipment', () => {
    const delayed = getAtRiskSortScore('2026-03-12', TARGET, 'in_transit'); // bufferDays -2
    const atRisk = getAtRiskSortScore('2026-03-05', TARGET, 'in_transit'); // bufferDays 5

    expect(delayed).toBeGreaterThan(atRisk);
  });

  it('ranks an at-risk shipment above an on-time shipment', () => {
    const atRisk = getAtRiskSortScore('2026-03-05', TARGET, 'in_transit'); // bufferDays 5
    const onTime = getAtRiskSortScore('2026-02-20', TARGET, 'in_transit'); // bufferDays 18

    expect(atRisk).toBeGreaterThan(onTime);
  });

  it('breaks ties within the delayed tier by the more negative buffer sorting first (worse)', () => {
    const veryLate = getAtRiskSortScore('2026-03-25', TARGET, 'in_transit'); // bufferDays -15
    const slightlyLate = getAtRiskSortScore('2026-03-11', TARGET, 'in_transit'); // bufferDays -1

    expect(veryLate).toBeGreaterThan(slightlyLate);
  });

  it('sorts a mixed list into delayed -> at risk -> on time when sorted descending', () => {
    const items = [
      { label: 'on_time', eta: '2026-02-20', target: TARGET, status: 'in_transit' },
      { label: 'delayed', eta: '2026-03-25', target: TARGET, status: 'in_transit' },
      { label: 'at_risk', eta: '2026-03-05', target: TARGET, status: 'in_transit' },
    ];

    const sorted = [...items].sort(
      (a, b) =>
        getAtRiskSortScore(b.eta, b.target, b.status) -
        getAtRiskSortScore(a.eta, a.target, a.status),
    );

    expect(sorted.map((s) => s.label)).toEqual(['delayed', 'at_risk', 'on_time']);
  });

  it('treats delivered shipments as on_time regardless of how late the ETA was', () => {
    const delivered = getAtRiskSortScore('2026-04-01', TARGET, 'delivered');
    const onTime = getAtRiskSortScore('2026-02-20', TARGET, 'in_transit');

    // Both on_time tier; just confirm delivered doesn't rank as delayed/at_risk.
    expect(delivered).toBeLessThan(getAtRiskSortScore('2026-03-05', TARGET, 'in_transit'));
    expect(typeof delivered).toBe('number');
    expect(typeof onTime).toBe('number');
  });
});
