/**
 * TRZ-356 · an upload of many cards is fully built or visibly failed, never silently partial, and a run that is cut
 * off is resumed without building any card twice.
 *
 * The database is an in-memory fake of the three tables the run touches (rate_card_uploads, rate_card_upload_items and
 * rate_cards), with the (account_id, rate_card_id) unique key rate_cards carries. The card builder is a fake that
 * writes a rate_cards row, so a half-built card and a duplicate are both visible. "Cut off" is a builder that writes
 * its row and then never returns, the way a request that times out stops: the run is abandoned mid-card.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  type BuildResult,
  MAX_ATTEMPTS_PER_RUN,
  STALE_AFTER_MS,
  UploadAlreadyRunningError,
  UploadContextMismatchError,
  UploadNotWritableError,
  type UploadContext,
  runRateCardUpload,
  uploadCardBusinessId,
} from '../rate-card-upload-run';

vi.mock('server-only', () => ({}));

type Row = Record<string, unknown>;

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const UPLOAD = '22222222-2222-4222-8222-222222222222';
const CONTEXT: UploadContext = { vendorRelationshipId: 'lsp-upload', vendorAccountId: ACCOUNT, partnerRelationshipId: null };

function fakeDatabase(cardCount: number, startedAt: number) {
  const tables: Record<string, Row[]> = {
    rate_card_uploads: [
      { id: UPLOAD, account_id: ACCOUNT, status: 'pending', context: CONTEXT, updated_at: new Date(startedAt).toISOString() },
    ],
    rate_card_upload_items: Array.from({ length: cardCount }, (_, i) => ({
      id: `item-${i}`,
      upload_id: UPLOAD,
      card_index: i,
      card_name: `Card ${i}`,
      payload: { rateCardName: `Card ${i}` },
      status: 'pending',
      attempts: 0,
      last_error: null,
      rate_card_id: null,
    })),
    rate_cards: [],
  };
  /** Row level security's answer to an UPDATE the caller may not do: zero rows matched, no error. */
  const deny = { uploadUpdates: false };

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'update' | 'delete' | 'insert' = 'select';
    let patch: Row = {};
    let order: string | null = null;

    const run = (): { data: unknown; error: unknown } => {
      const rows = tables[table]!;
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'update') {
        const allowed = table === 'rate_card_uploads' && deny.uploadUpdates ? [] : hit;
        for (const r of allowed) Object.assign(r, patch);
        return { data: allowed.map((r) => ({ id: r.id })), error: null };
      }
      if (op === 'delete') {
        tables[table] = rows.filter((r) => !hit.includes(r));
        return { data: null, error: null };
      }
      const sorted = order ? [...hit].sort((a, b) => Number(a[order!]) - Number(b[order!])) : hit;
      return { data: sorted.map((r) => ({ ...r })), error: null };
    };

    const builder = {
      select: () => builder,
      update: (p: Row) => ((op = 'update'), (patch = p), builder),
      delete: () => ((op = 'delete'), builder),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), builder),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), builder),
      order: (c: string) => ((order = c), builder),
      maybeSingle: async () => {
        const { data, error } = run();
        return { data: (data as Row[])[0] ?? null, error };
      },
      then: (resolve: (v: { data: unknown; error: unknown }) => unknown) => Promise.resolve(run()).then(resolve),
    };
    void op;
    return builder;
  }

  /** What the real builder does first: write the rate_cards row, under the unique key. */
  function insertCard(card: Row, accountId: string): string {
    const businessId = card.rateCardBusinessId as string;
    if (tables.rate_cards!.some((r) => r.account_id === accountId && r.rate_card_id === businessId)) {
      throw new Error('duplicate key value violates unique constraint "rate_cards_account_id_rate_card_id_key"');
    }
    const id = `rc-${tables.rate_cards!.length}-${businessId}`;
    tables.rate_cards!.push({ id, account_id: accountId, rate_card_id: businessId, name: card.rateCardName });
    return id;
  }

  return { tables, client: { from } as never, insertCard, deny };
}

function deps(db: ReturnType<typeof fakeDatabase>, buildCard: (card: Row, accountId: string) => Promise<BuildResult>, now = () => Date.now()) {
  return {
    client: db.client,
    resolveContext: async () => CONTEXT,
    buildCard: (card: Row, accountId: string) => buildCard(card, accountId),
    sleep: async () => {},
    now,
  };
}

const item = (db: ReturnType<typeof fakeDatabase>, i: number) => db.tables.rate_card_upload_items![i]!;
const upload = (db: ReturnType<typeof fakeDatabase>) => db.tables.rate_card_uploads![0]!;

describe('runRateCardUpload', () => {
  it('builds every card, awaited, and records each one', async () => {
    const db = fakeDatabase(5, Date.now() - STALE_AFTER_MS);
    const outcome = await runRateCardUpload(UPLOAD, deps(db, async (card, acc) => ({ success: true, rateCardId: db.insertCard(card, acc) })));

    expect(outcome).toMatchObject({ status: 'completed', total: 5, succeeded: 5, failed: 0 });
    expect(upload(db)).toMatchObject({ status: 'completed', total_cards: 5, succeeded_cards: 5, failed_cards: 0 });
    expect(db.tables.rate_cards).toHaveLength(5);
    for (let i = 0; i < 5; i++) {
      expect(item(db, i)).toMatchObject({ status: 'succeeded', attempts: 1, rate_card_id: expect.stringContaining(`item-${i}`) });
      expect(db.tables.rate_cards![i]!.rate_card_id).toBe(uploadCardBusinessId(`item-${i}`));
    }
  });

  it('retries a card that fails, clears what it half-built, and builds it once', async () => {
    const db = fakeDatabase(3, Date.now() - STALE_AFTER_MS);
    let card1Tries = 0;
    const outcome = await runRateCardUpload(
      UPLOAD,
      deps(db, async (card, acc) => {
        if (card.rateCardName === 'Card 1' && ++card1Tries === 1) {
          db.insertCard(card, acc); // the rate_cards row is written, then a lane insert fails
          return { success: false, error: 'lane insert failed' };
        }
        return { success: true, rateCardId: db.insertCard(card, acc) };
      }),
    );

    expect(outcome.status).toBe('completed');
    expect(item(db, 1)).toMatchObject({ status: 'succeeded', attempts: 2, last_error: null });
    expect(db.tables.rate_cards!.filter((r) => r.rate_card_id === uploadCardBusinessId('item-1'))).toHaveLength(1);
    expect(db.tables.rate_cards).toHaveLength(3);
  });

  it('marks a card that keeps failing as failed, with its last error, and the upload as partial: never silently partial', async () => {
    const db = fakeDatabase(3, Date.now() - STALE_AFTER_MS);
    const outcome = await runRateCardUpload(
      UPLOAD,
      deps(db, async (card, acc) =>
        card.rateCardName === 'Card 2'
          ? (db.insertCard(card, acc), { success: false, error: 'unknown port code XYZ' })
          : { success: true, rateCardId: db.insertCard(card, acc) },
      ),
    );

    expect(outcome).toMatchObject({ status: 'partial', succeeded: 2, failed: 1 });
    expect(outcome.items[2]).toMatchObject({ status: 'failed', error: 'unknown port code XYZ' });
    expect(item(db, 2)).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS_PER_RUN, rate_card_id: null });
    expect(upload(db)).toMatchObject({ status: 'partial', failed_cards: 1, last_error: '1 of 3 cards could not be built' });
    expect(db.tables.rate_cards!.some((r) => r.rate_card_id === uploadCardBusinessId('item-2')), 'the half-built card is cleared').toBe(false);
  });

  it('marks the upload failed when no card could be built, and counts a builder that throws as a failed attempt', async () => {
    const db = fakeDatabase(2, Date.now() - STALE_AFTER_MS);
    const outcome = await runRateCardUpload(
      UPLOAD,
      deps(db, async () => {
        throw new Error('connection reset');
      }),
    );

    expect(outcome).toMatchObject({ status: 'failed', succeeded: 0, failed: 2 });
    expect(item(db, 0).last_error).toBe('connection reset');
  });

  it('resumes a run that was cut off mid-card: every card built exactly once', async () => {
    let clock = Date.now() - STALE_AFTER_MS;
    const db = fakeDatabase(4, clock);

    // Run 1 builds card 0, then card 1 writes its rate_cards row and the request is cut off: the builder never returns.
    const cutOff = runRateCardUpload(
      UPLOAD,
      deps(
        db,
        async (card, acc) => {
          if (card.rateCardName === 'Card 1') {
            db.insertCard(card, acc);
            return new Promise<BuildResult>(() => {});
          }
          return { success: true, rateCardId: db.insertCard(card, acc) };
        },
        () => clock,
      ),
    );
    void cutOff;
    await new Promise((r) => setTimeout(r, 20));

    // What the cut-off leaves: card 0 built, card 1 in progress with a half-built card, cards 2 and 3 untouched.
    expect(upload(db).status).toBe('processing');
    expect([item(db, 0).status, item(db, 1).status, item(db, 2).status, item(db, 3).status]).toEqual([
      'succeeded',
      'processing',
      'pending',
      'pending',
    ]);
    expect(db.tables.rate_cards).toHaveLength(2);

    // A resume straight away is refused: the upload looks like it is still running.
    await expect(
      runRateCardUpload(UPLOAD, deps(db, async (card, acc) => ({ success: true, rateCardId: db.insertCard(card, acc) }), () => clock)),
    ).rejects.toBeInstanceOf(UploadAlreadyRunningError);

    // Once it has not moved for STALE_AFTER_MS, a resume takes it over and finishes it.
    clock += STALE_AFTER_MS + 1;
    const built: string[] = [];
    const outcome = await runRateCardUpload(
      UPLOAD,
      deps(
        db,
        async (card, acc) => {
          built.push(card.rateCardName as string);
          return { success: true, rateCardId: db.insertCard(card, acc) };
        },
        () => clock,
      ),
    );

    expect(built, 'the resume builds only what run 1 did not finish').toEqual(['Card 1', 'Card 2', 'Card 3']);
    expect(outcome).toMatchObject({ status: 'completed', total: 4, succeeded: 4, failed: 0 });
    expect(db.tables.rate_cards, 'one card per item: the half-built card 1 was cleared, not duplicated').toHaveLength(4);
    expect(new Set(db.tables.rate_cards!.map((r) => r.rate_card_id)).size).toBe(4);
    expect(item(db, 1).attempts, 'the cut-off attempt is counted').toBe(2);
  });

  it('a resume of a finished upload builds nothing', async () => {
    const db = fakeDatabase(2, Date.now() - STALE_AFTER_MS);
    const builder = async (card: Row, acc: string) => ({ success: true, rateCardId: db.insertCard(card, acc) });
    await runRateCardUpload(UPLOAD, deps(db, builder));
    const spy = vi.fn(builder);

    const outcome = await runRateCardUpload(UPLOAD, deps(db, spy));

    expect(spy).not.toHaveBeenCalled();
    expect(outcome.status).toBe('completed');
    expect(db.tables.rate_cards).toHaveLength(2);
  });
});

describe('runRateCardUpload: the stored context is not trusted for the accounts a build acts on', () => {
  const OTHER_ACCOUNT = '99999999-9999-4999-8999-999999999999';

  it('refuses an upload whose stored ids are not the caller\'s own, before it writes or builds anything', async () => {
    const db = fakeDatabase(2, Date.now() - STALE_AFTER_MS);
    upload(db).context = { vendorRelationshipId: 'lsp-upload', vendorAccountId: OTHER_ACCOUNT, partnerRelationshipId: null };
    const spy = vi.fn(async (card: Row, acc: string) => ({ success: true, rateCardId: db.insertCard(card, acc) }));

    await expect(runRateCardUpload(UPLOAD, deps(db, spy))).rejects.toBeInstanceOf(UploadContextMismatchError);

    expect(spy).not.toHaveBeenCalled();
    expect(db.tables.rate_cards).toHaveLength(0);
    expect(upload(db).status, 'the upload is left as it was').toBe('pending');
    expect(item(db, 0).status).toBe('pending');
  });

  it.each([
    ['another relationship id', { vendorRelationshipId: 'rel-of-someone-else', vendorAccountId: ACCOUNT, partnerRelationshipId: null }],
    ['a partner id the caller does not hold', { vendorRelationshipId: 'lsp-upload', vendorAccountId: ACCOUNT, partnerRelationshipId: 'partner-rel-9' }],
    ['no ids at all', {}],
  ])('refuses %s', async (_name, stored) => {
    const db = fakeDatabase(1, Date.now() - STALE_AFTER_MS);
    upload(db).context = stored;
    const spy = vi.fn(async (card: Row, acc: string) => ({ success: true, rateCardId: db.insertCard(card, acc) }));

    await expect(runRateCardUpload(UPLOAD, deps(db, spy))).rejects.toBeInstanceOf(UploadContextMismatchError);
    expect(spy).not.toHaveBeenCalled();
  });

  it('builds with the ids it worked out itself, and takes only the review flags from the stored context', async () => {
    const db = fakeDatabase(1, Date.now() - STALE_AFTER_MS);
    const flagged = [{ rowIndex: 1, field: 'port', value: 'XYZ', message: 'unknown' }];
    upload(db).context = { ...CONTEXT, needsReview: true, validationWarnings: flagged, injected: 'ignored' };
    const seen: UploadContext[] = [];
    const after: UploadContext[] = [];

    const outcome = await runRateCardUpload(UPLOAD, {
      ...deps(db, async () => ({ success: false })),
      resolveContext: async () => ({ ...CONTEXT }),
      buildCard: async (card, acc, ctx) => {
        seen.push(ctx);
        return { success: true, rateCardId: db.insertCard(card, acc) };
      },
      afterCardBuilt: async (_r, ctx) => {
        after.push(ctx);
      },
    });

    expect(outcome.status).toBe('completed');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual({ ...CONTEXT, needsReview: true, validationWarnings: flagged });
    expect(after[0]).toEqual(seen[0]);
  });

  it('works the ids out for the upload\'s own account, and stops when the caller has no right to upload there', async () => {
    const db = fakeDatabase(1, Date.now() - STALE_AFTER_MS);
    const asked: string[] = [];
    const spy = vi.fn(async (card: Row, acc: string) => ({ success: true, rateCardId: db.insertCard(card, acc) }));

    await runRateCardUpload(UPLOAD, {
      ...deps(db, spy),
      resolveContext: async (accountId) => {
        asked.push(accountId);
        return CONTEXT;
      },
    });
    expect(asked).toEqual([ACCOUNT]);

    const denied = fakeDatabase(1, Date.now() - STALE_AFTER_MS);
    const never = vi.fn(async (card: Row, acc: string) => ({ success: true, rateCardId: denied.insertCard(card, acc) }));
    await expect(
      runRateCardUpload(UPLOAD, {
        ...deps(denied, never),
        resolveContext: async () => {
          throw new Error('No vendor relationship found for this shipper');
        },
      }),
    ).rejects.toThrow('No vendor relationship found');
    expect(never).not.toHaveBeenCalled();
    expect(denied.tables.rate_cards).toHaveLength(0);
  });
});

describe('runRateCardUpload: an update of the upload row that matches no row is an error', () => {
  it('refuses to start, and builds nothing, when the first update of the upload row matches no row', async () => {
    const db = fakeDatabase(2, Date.now() - STALE_AFTER_MS);
    db.deny.uploadUpdates = true;
    const spy = vi.fn(async (card: Row, acc: string) => ({ success: true, rateCardId: db.insertCard(card, acc) }));

    await expect(runRateCardUpload(UPLOAD, deps(db, spy))).rejects.toBeInstanceOf(UploadNotWritableError);

    expect(spy).not.toHaveBeenCalled();
    expect(db.tables.rate_cards).toHaveLength(0);
  });

  it('does not report success when the access ends after the last card: the final outcome write matching no row is an error', async () => {
    const db = fakeDatabase(2, Date.now() - STALE_AFTER_MS);

    await expect(
      runRateCardUpload(
        UPLOAD,
        deps(db, async (card, acc) => {
          const rateCardId = db.insertCard(card, acc);
          if (card.rateCardName === 'Card 1') db.deny.uploadUpdates = true; // the last card is built, then the seat ends
          return { success: true, rateCardId };
        }),
      ),
    ).rejects.toBeInstanceOf(UploadNotWritableError);

    expect(upload(db).status, 'the row was not given an outcome it never recorded').toBe('processing');
    expect(db.tables.rate_cards).toHaveLength(2);
  });

  it('still completes when every update matches its row', async () => {
    const db = fakeDatabase(1, Date.now() - STALE_AFTER_MS);
    const outcome = await runRateCardUpload(UPLOAD, deps(db, async (card, acc) => ({ success: true, rateCardId: db.insertCard(card, acc) })));
    expect(outcome.status).toBe('completed');
    expect(upload(db).status).toBe('completed');
  });
});
