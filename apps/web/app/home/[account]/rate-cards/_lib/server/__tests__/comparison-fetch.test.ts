import { describe, expect, it } from 'vitest';

import {
  CHARGES_ID_CHUNK_SIZE,
  ComparisonFetchError,
  chunk,
  fetchByIdsChunkedPaged,
} from '../comparison-fetch';

/**
 * These tests cover the paged fetch that backs every rate-comparison engine.
 * The 4-card prod timeout was caused by large single-statement scans; the fix
 * relies on (a) chunking ids small, (b) keyset-paging each chunk, and (c)
 * fetching chunks with bounded concurrency. The invariants that MUST hold:
 *   - every row is returned exactly once (no truncation at the 1000-row cap,
 *     no duplicates from paging or concurrency), and
 *   - a page error propagates as a ComparisonFetchError (fail-closed).
 */

interface Row {
  id: string;
  owner: string; // stands in for lane_pair_id / rate_card_id
}

/** Zero-padded id so plain string comparison matches keyset `id > cursor`. */
const rowId = (n: number) => `row-${String(n).padStart(6, '0')}`;

/**
 * Build a fake PostgREST query builder over a fixed row set. Supports the subset
 * the helper uses: `.limit(n)`, `.gt('id', cursor)`, and awaiting → { data, error }.
 * It emulates PostgREST: filter by cursor, order by id, cap at the limit.
 */
function makeBuilder(rows: Row[], error: unknown = null) {
  let limit = Infinity;
  let gt: string | null = null;

  const builder = {
    limit(n: number) {
      limit = n;
      return builder;
    },
    gt(_col: string, value: string) {
      gt = value;
      return builder;
    },
    order() {
      return builder;
    },
    then(
      resolve: (v: { data: Row[] | null; error: unknown }) => void,
      reject: (e: unknown) => void,
    ) {
      try {
        if (error) {
          resolve({ data: null, error });
          return;
        }
        let data = [...rows].sort((a, b) => a.id.localeCompare(b.id));
        if (gt !== null) data = data.filter((r) => r.id > gt!);
        data = data.slice(0, limit);
        resolve({ data, error: null });
      } catch (e) {
        reject(e);
      }
    },
  };

  return builder;
}

/** A dataset with `owners` owners, each having `perOwner` rows. */
function makeDataset(owners: number, perOwner: number) {
  const rows: Row[] = [];
  let n = 0;
  const ids: string[] = [];
  for (let o = 0; o < owners; o++) {
    const owner = `owner-${o}`;
    ids.push(owner);
    for (let r = 0; r < perOwner; r++) {
      rows.push({ id: rowId(n++), owner });
    }
  }
  return { rows, ids };
}

describe('chunk', () => {
  it('splits into chunks of at most size', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('returns [] for an empty input', () => {
    expect(chunk([], 10)).toEqual([]);
  });
});

describe('fetchByIdsChunkedPaged', () => {
  it('returns every row exactly once across many chunks', async () => {
    const { rows, ids } = makeDataset(100, 5); // 500 rows, 100 owners
    const byOwner = (idChunk: string[]) =>
      rows.filter((r) => idChunk.includes(r.owner));

    const result = await fetchByIdsChunkedPaged<Row>(
      ids,
      (idChunk) => makeBuilder(byOwner(idChunk)),
      { idChunkSize: CHARGES_ID_CHUNK_SIZE },
    );

    expect(result).toHaveLength(rows.length);
    // order is not guaranteed across chunks — compare as sets
    expect(new Set(result.map((r) => r.id))).toEqual(
      new Set(rows.map((r) => r.id)),
    );
  });

  it('keyset-pages a chunk that exceeds the 1000-row cap (no truncation)', async () => {
    // One owner with 2,300 rows forces 3 pages (1000 + 1000 + 300).
    const rows: Row[] = Array.from({ length: 2300 }, (_, i) => ({
      id: rowId(i),
      owner: 'big',
    }));

    const result = await fetchByIdsChunkedPaged<Row>(
      ['big'],
      () => makeBuilder(rows),
      { idChunkSize: 1 },
    );

    expect(result).toHaveLength(2300);
    // no duplicates introduced by paging
    expect(new Set(result.map((r) => r.id)).size).toBe(2300);
  });

  it('respects a small id-chunk size', async () => {
    const { ids } = makeDataset(90, 1);
    const seenChunkSizes: number[] = [];

    await fetchByIdsChunkedPaged<Row>(
      ids,
      (idChunk) => {
        seenChunkSizes.push(idChunk.length);
        return makeBuilder([]);
      },
      { idChunkSize: CHARGES_ID_CHUNK_SIZE },
    );

    // 90 ids at chunk size 40 -> 40, 40, 10
    expect(Math.max(...seenChunkSizes)).toBeLessThanOrEqual(CHARGES_ID_CHUNK_SIZE);
    expect(seenChunkSizes).toEqual([40, 40, 10]);
  });

  it('propagates a page error as ComparisonFetchError (fail-closed)', async () => {
    const pgError = { code: '57014', message: 'canceling statement due to statement timeout' };

    await expect(
      fetchByIdsChunkedPaged<Row>(
        ['a', 'b'],
        () => makeBuilder([], pgError),
        { label: 'filtered-charges', idChunkSize: 1 },
      ),
    ).rejects.toBeInstanceOf(ComparisonFetchError);
  });

  it('carries the label and pg code on the thrown error', async () => {
    const pgError = { code: '57014', message: 'statement timeout' };

    await expect(
      fetchByIdsChunkedPaged<Row>(['a'], () => makeBuilder([], pgError), {
        label: 'filtered-charges',
        idChunkSize: 1,
      }),
    ).rejects.toMatchObject({
      label: 'filtered-charges',
      pgError: { code: '57014' },
    });
  });
});
