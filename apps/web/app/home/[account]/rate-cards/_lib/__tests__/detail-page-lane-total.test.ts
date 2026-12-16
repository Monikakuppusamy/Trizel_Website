import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(),
}));
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(),
}));

const { ExchangeRateService, fillMissingBaseCurrencyAmounts } =
  await import('../server/exchange-rate-service');
const { storedConvertedBaseAmount } =
  await import('../../_components/display-currency-context');
const { summariseLaneInBase } = await import('../charge-currency-conversion');

/**
 * The rate-card detail page and rate_card_summaries must agree on a lane's total (TRZ-338 review of #696).
 *
 * The page fills a missing base amount at TODAY's rate so the row can show a conversion. Before this fix the
 * upload-time total then counted that charge as converted, so a lane the summary counts as a floor
 * (unconverted_charges_count = 1) showed a complete total on the page. The case from the review: an AUD card with
 * AUD 100, USD 50 stored at AUD 75, and USD 2,800 with no stored base amount, while a USD rate exists today.
 */
const LANE = [
  {
    charge_segment: 'PTP',
    charge_amount: 100,
    charge_currency: 'AUD',
    base_currency_amount: 100,
  },
  {
    charge_segment: 'PTP',
    charge_amount: 50,
    charge_currency: 'USD',
    base_currency_amount: 75,
  },
  {
    charge_segment: 'PTP',
    charge_amount: 2800,
    charge_currency: 'USD',
    base_currency_amount: null,
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

async function pageCharges() {
  vi.spyOn(ExchangeRateService.prototype, 'getRate').mockResolvedValue(1.5);

  return fillMissingBaseCurrencyAmounts(LANE, 'AUD', 'acct-1');
}

describe('the detail page lane total', () => {
  it('DLT-01: the fill marks what it converted at today’s rate, and only that', async () => {
    const filled = await pageCharges();

    expect(filled[2]).toMatchObject({
      base_currency_amount: 4200,
      base_currency_amount_is_today_rate: true,
    });
    expect(filled[0]!.base_currency_amount_is_today_rate).toBeUndefined();
    expect(filled[1]!.base_currency_amount_is_today_rate).toBeUndefined();
  });

  it('DLT-02: in the upload-time mode a today’s-rate fill does not count as converted', async () => {
    const filled = await pageCharges();

    expect(storedConvertedBaseAmount(filled[2]!, 'AUD')).toBeNull();
    expect(storedConvertedBaseAmount(filled[1]!, 'AUD')).toBe(75);
    expect(storedConvertedBaseAmount(filled[0]!, 'AUD')).toBe(100);
  });

  it('DLT-03: so the page totals 175 and leaves one charge out, as the cached summary does', async () => {
    const filled = await pageCharges();

    const summary = summariseLaneInBase(
      filled.map((charge) => ({
        ...charge,
        base_currency_amount: storedConvertedBaseAmount(charge, 'AUD'),
      })),
      'AUD',
    );

    expect(summary.total).toBe(175);
    expect(summary.unconvertedCount).toBe(1);
  });
});
