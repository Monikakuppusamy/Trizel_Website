import { describe, expect, it } from 'vitest';

import { PARTNER_INVITATION_LIFETIME_DAYS, partnerInvitationExpiresAt } from '../invitation-lifetime';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('partner invitation lifetime (dom177 caps it at 7 days in the database)', () => {
  it('is 7 days, the cap the database holds', () => {
    expect(PARTNER_INVITATION_LIFETIME_DAYS).toBe(7);
  });

  it('expires exactly 7 x 24 hours after the moment it is created or renewed', () => {
    const from = new Date('2026-11-15T06:30:00.000Z');

    expect(partnerInvitationExpiresAt(from).getTime() - from.getTime()).toBe(7 * DAY_MS);
  });

  it('is measured in milliseconds, so a week that crosses a daylight saving change is still exactly 7 x 24 hours', () => {
    // 1 Nov 2026 is the end of daylight saving in the United States; calendar-day arithmetic in that zone gives 169 hours.
    const from = new Date('2026-10-29T12:00:00.000Z');

    expect(partnerInvitationExpiresAt(from).getTime() - from.getTime()).toBe(7 * DAY_MS);
  });

  it('defaults to now', () => {
    const before = Date.now();
    const expires = partnerInvitationExpiresAt().getTime();
    const after = Date.now();

    expect(expires).toBeGreaterThanOrEqual(before + 7 * DAY_MS);
    expect(expires).toBeLessThanOrEqual(after + 7 * DAY_MS);
  });
});
