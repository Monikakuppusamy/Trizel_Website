import { describe, expect, it } from 'vitest';

import {
  EDITABLE_STATUSES,
  TERMINAL_STATUSES,
  isStatusEditable,
} from '../check-invoice-editable';

describe('isStatusEditable (2026-05-25 policy)', () => {
  it.each([
    'received',
    'processing',
    'extracted',
    'pending_rate_card',
    'validated',
    'discrepancy_found',
  ])('returns true for editable status %s', (s) => {
    expect(isStatusEditable(s)).toBe(true);
  });

  it.each(['approved', 'paid', 'disputed'])(
    'returns false for terminal status %s',
    (s) => {
      expect(isStatusEditable(s)).toBe(false);
    },
  );

  it('returns false for null/undefined/unknown', () => {
    expect(isStatusEditable(null)).toBe(false);
    expect(isStatusEditable(undefined)).toBe(false);
    expect(isStatusEditable('unknown-status')).toBe(false);
  });
});

describe('EDITABLE_STATUSES constant (2026-05-25 policy)', () => {
  it('contains received, processing, extracted, pending_rate_card, validated, discrepancy_found', () => {
    expect([...EDITABLE_STATUSES].sort()).toEqual([
      'discrepancy_found',
      'extracted',
      'pending_rate_card',
      'processing',
      'received',
      'validated',
    ]);
  });
});

describe('TERMINAL_STATUSES constant (2026-05-25 policy)', () => {
  it('contains only approved, paid, disputed', () => {
    expect([...TERMINAL_STATUSES].sort()).toEqual([
      'approved',
      'disputed',
      'paid',
    ]);
  });
});
