import { afterEach, describe, expect, it, vi } from 'vitest';

import { isEffectiveToExpired } from '../date-format';

describe('isEffectiveToExpired', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not treat a rate card as expired at any point during its effective_to day', () => {
    // effective_to = 2026-07-31. The card must stay valid for the entire
    // calendar day, not just until 00:00.
    vi.useFakeTimers();

    vi.setSystemTime(new Date(2026, 6, 31, 0, 0, 1)); // 00:00:01
    expect(isEffectiveToExpired('2026-07-31')).toBe(false);

    vi.setSystemTime(new Date(2026, 6, 31, 12, 0, 0)); // noon
    expect(isEffectiveToExpired('2026-07-31')).toBe(false);

    vi.setSystemTime(new Date(2026, 6, 31, 23, 59, 0)); // 23:59
    expect(isEffectiveToExpired('2026-07-31')).toBe(false);
  });

  it('treats a rate card as expired only once its effective_to day has fully elapsed', () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date(2026, 6, 31, 23, 59, 59, 999)); // last ms of the 31st
    expect(isEffectiveToExpired('2026-07-31')).toBe(false);

    vi.setSystemTime(new Date(2026, 7, 1, 0, 0, 0, 0)); // 00:00:00 on Aug 1
    expect(isEffectiveToExpired('2026-07-31')).toBe(true);
  });

  it('returns false for null/undefined effective_to (open-ended validity)', () => {
    expect(isEffectiveToExpired(null)).toBe(false);
    expect(isEffectiveToExpired(undefined)).toBe(false);
  });
});
