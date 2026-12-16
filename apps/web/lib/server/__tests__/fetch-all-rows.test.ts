/**
 * TRZ-359 · fetchAllRows reads past PostgREST's 1,000-row cap, stops at its ceiling and says so, and never hands back
 * a partial read as if it were whole. The client is capped-supabase.ts, which cuts every response at 1,000 rows as
 * PostgREST does.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  FetchAllRowsError,
  compareNullable,
  fetchAllRows,
  fetchAllRowsByIds,
} from '../fetch-all-rows';
import { MAX_ROWS, cappedSupabase, ids } from './capped-supabase';

vi.mock('server-only', () => ({}));

type Item = { id: string; account_id: string; n: number };

function items(count: number, accountId = 'acc-1'): Item[] {
  return ids('item', count).map((id, n) => ({ id, account_id: accountId, n }));
}

// The fake's builder is untyped; the helper only needs the KeysetQuery shape.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
const query = (db: ReturnType<typeof cappedSupabase>, table: string) =>
  db.client.from(table) as any;

describe('the cap the fake models', () => {
  it('a plain select of 2,500 rows returns 1,000, with no error: the defect fetchAllRows exists for', async () => {
    const db = cappedSupabase({ items: items(2500) });
    const { data, error } = await query(db, 'items')
      .select('id')
      .eq('account_id', 'acc-1');
    expect(error).toBeNull();
    expect(data).toHaveLength(MAX_ROWS);
  });
});

describe('fetchAllRows', () => {
  it('reads all 2,500 rows, in id order, a page at a time', async () => {
    const db = cappedSupabase({ items: items(2500) });
    const result = await fetchAllRows<Item>(
      () => query(db, 'items').select('id, n').eq('account_id', 'acc-1'),
      { label: 't' },
    );

    expect(result.truncated).toBe(false);
    expect(result.rows).toHaveLength(2500);
    expect(new Set(result.rows.map((r) => r.id)).size).toBe(2500);
    expect(result.rows.map((r) => r.n)).toEqual([...Array(2500).keys()]);
    expect(db.requests.items).toBe(3);
  });

  it('keeps the query filters on every page', async () => {
    const db = cappedSupabase({
      items: [
        ...items(1500, 'acc-1'),
        ...items(1500, 'acc-2').map((r) => ({ ...r, id: `z${r.id}` })),
      ],
    });
    const result = await fetchAllRows<Item>(
      () => query(db, 'items').select('id').eq('account_id', 'acc-2'),
      { label: 't' },
    );
    expect(result.rows).toHaveLength(1500);
    expect(result.rows.every((r) => r.account_id === 'acc-2')).toBe(true);
  });

  it('stops at maxRows and says the result is cut', async () => {
    const db = cappedSupabase({ items: items(2500) });
    const result = await fetchAllRows<Item>(
      () => query(db, 'items').select('id'),
      { label: 't', maxRows: 1200 },
    );
    expect(result.rows).toHaveLength(1200);
    expect(result.truncated).toBe(true);
  });

  it('exactly maxRows rows is complete, not cut', async () => {
    const db = cappedSupabase({ items: items(2000) });
    const result = await fetchAllRows<Item>(
      () => query(db, 'items').select('id'),
      { label: 't', maxRows: 2000 },
    );
    expect(result.rows).toHaveLength(2000);
    expect(result.truncated).toBe(false);
  });

  it('an empty result is complete', async () => {
    const db = cappedSupabase({ items: [] });
    expect(
      await fetchAllRows<Item>(() => query(db, 'items').select('id'), {
        label: 't',
      }),
    ).toEqual({ rows: [], truncated: false });
  });

  it('a page that fails throws, naming the read; it never returns the pages before it as the whole', async () => {
    let calls = 0;
    const failing = () => {
      const builder = {
        gt: () => builder,
        order: () => builder,
        limit: () => builder,
        then: (resolve: (v: unknown) => unknown) => {
          calls++;
          return Promise.resolve(
            resolve(
              calls === 1
                ? { data: items(1000), error: null }
                : {
                    data: null,
                    error: {
                      message: 'canceling statement due to statement timeout',
                      code: '57014',
                    },
                  },
            ),
          );
        },
      };
      return builder;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
    await expect(
      fetchAllRows(failing as any, { label: 'the-read' }),
    ).rejects.toThrow(FetchAllRowsError);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
    await expect(
      fetchAllRows(failing as any, { label: 'the-read' }),
    ).rejects.toThrow(/the-read.*statement timeout/);
  });
});

describe('fetchAllRowsByIds', () => {
  it('reads every row for 400 ids, in URL-sized chunks, past the cap within a chunk', async () => {
    const parents = ids('p', 400);
    // 5 rows per parent: 2,000 rows, and a 150-id chunk holds 750.
    const children = parents.flatMap((p, i) =>
      [0, 1, 2, 3, 4].map((k) => ({
        id: `c-${String(i * 5 + k).padStart(6, '0')}`,
        parent_id: p,
      })),
    );
    const db = cappedSupabase({ children });
    const result = await fetchAllRowsByIds<{ id: string; parent_id: string }>(
      [...parents, ...parents.slice(0, 50)], // duplicates are dropped
      (chunk) =>
        query(db, 'children').select('id, parent_id').in('parent_id', chunk),
      { label: 't' },
    );
    expect(result.truncated).toBe(false);
    expect(result.rows).toHaveLength(2000);
    expect(db.requests.children).toBe(3);
  });

  it('a chunk larger than the cap is still read whole', async () => {
    const children = ids('c', 1800).map((id) => ({ id, parent_id: 'p-1' }));
    const db = cappedSupabase({ children });
    const result = await fetchAllRowsByIds<{ id: string; parent_id: string }>(
      ['p-1'],
      (chunk) => query(db, 'children').select('id').in('parent_id', chunk),
      {
        label: 't',
      },
    );
    expect(result.rows).toHaveLength(1800);
  });

  it('stops at maxRows across chunks and says the result is cut', async () => {
    const parents = ids('p', 300);
    const children = parents.map((p, i) => ({
      id: `c-${String(i).padStart(6, '0')}`,
      parent_id: p,
    }));
    const db = cappedSupabase({ children });
    const result = await fetchAllRowsByIds<{ id: string; parent_id: string }>(
      parents,
      (chunk) => query(db, 'children').select('id').in('parent_id', chunk),
      {
        label: 't',
        maxRows: 200,
      },
    );
    expect(result.rows).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });
});

describe('compareNullable', () => {
  it('orders as Postgres does: nulls last ascending, nulls first descending', () => {
    const values = ['b', null, 'a', 'c'];
    expect([...values].sort((x, y) => compareNullable(x, y, true))).toEqual([
      'a',
      'b',
      'c',
      null,
    ]);
    expect([...values].sort((x, y) => compareNullable(x, y, false))).toEqual([
      null,
      'c',
      'b',
      'a',
    ]);
  });
});
