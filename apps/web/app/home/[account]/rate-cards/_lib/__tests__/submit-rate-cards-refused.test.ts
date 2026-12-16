/**
 * TRZ-562 · row security refuses an update by matching no row, not by an error. The submit after an upload must read
 * back what it changed: a card the update did not change is a refusal, and the screen must not say "submitted".
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../charge-templates/_lib/server/template-matching.service', () => ({ createTemplateMatchingService: vi.fn() }));
vi.mock('@kit/shared/logger', () => ({ getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));

import { submitRateCardsForApproval } from '../rate-card-upload';

/** A client whose `update(...).eq(...).select(...)` answers with the rows given. */
function client(rows: { id: string }[] | null, error: { message: string } | null = null) {
  const select = vi.fn(async () => ({ data: rows, error }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  return { client: { from } as never, update, select };
}

describe('submitRateCardsForApproval', () => {
  it('reports a card the update changed as submitted', async () => {
    const { client: c, select } = client([{ id: 'card-1' }]);
    const [result] = await submitRateCardsForApproval(c, ['card-1'], 'acct');
    expect(select).toHaveBeenCalledWith('id');
    expect(result).toMatchObject({ success: true, rateCardId: 'card-1' });
  });

  it('reports a card the update did not change (a refused seat) as not submitted', async () => {
    const { client: c } = client([]);
    const [result] = await submitRateCardsForApproval(c, ['card-1'], 'acct');
    expect(result).toMatchObject({ success: false, rateCardId: 'card-1' });
    expect(result?.error).toMatch(/permission/);
  });

  it('reports a database error as not submitted', async () => {
    const { client: c } = client(null, { message: 'boom' });
    const [result] = await submitRateCardsForApproval(c, ['card-1'], 'acct');
    expect(result).toMatchObject({ success: false, rateCardId: 'card-1' });
  });
});
