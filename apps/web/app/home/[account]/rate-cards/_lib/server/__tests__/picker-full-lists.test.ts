/**
 * TRZ-524 · the rate-card carrier and location pickers reach every carrier and every location.
 *
 * Before: the carrier picker and the carrier filters read `.limit(50)` carriers A to Z, the picker's typed search
 * returned at most 20, and an unused location reader stopped at 100. The fake client caps every response at 1,000 rows
 * as PostgREST does, so a read that does not page is cut here as it is in production. The carrier tests fail if a fixed
 * cap returns to the carrier reads. The two location tests cover `searchLocations`, which this change does not alter:
 * they pass on the older code too, and guard against a cap being added there later.
 *
 * After the code-owner review the carrier lists also read only the columns the pickers show, the form offers active
 * carriers only (with the card's own carriers read by id whatever their status), and the filters offer active and
 * pending-review carriers.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type CappedSupabase,
  cappedSupabase,
  ids,
} from '~/lib/server/__tests__/capped-supabase';

vi.mock('server-only', () => ({}));

const state: { db: CappedSupabase } = { db: cappedSupabase({}) };

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => state.db.client,
}));
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => state.db.client,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const { getCarriers, getCarriersForFilter } = await import('../rate-card-actions');
const { searchLocations } = await import('../location-search-actions');

/** `count` active carriers, named so A-to-Z order is index order, with the audit columns a real row carries. */
function carriers(count: number, status = 'active', prefix = 'carrier') {
  return ids(prefix, count).map((id, n) => ({
    id,
    carrier_name: `${prefix === 'carrier' ? 'Carrier' : prefix} ${String(n).padStart(4, '0')}`,
    carrier_code: `C${n}`,
    description: null,
    status,
    created_by: 'user-1',
    reviewed_by: null,
    submitted_by_account_id: 'acct-1',
    merged_into_carrier_id: null,
  }));
}

/** The column lists the code under test asked `carriers` for. The shared fake ignores them, so they are recorded here. */
function recordCarrierSelects(db: CappedSupabase): string[] {
  const selects: string[] = [];
  const from = db.client.from.bind(db.client) as (table: string) => { select: (...args: unknown[]) => unknown };
  (db.client as { from: unknown }).from = (table: string) => {
    const builder = from(table);
    const select = builder.select.bind(builder);
    builder.select = (...args: unknown[]) => {
      if (table === 'carriers') selects.push(String(args[0]));
      return select(...args);
    };
    return builder;
  };
  return selects;
}

const PICKER_FIELDS = ['carrier_code', 'carrier_name', 'description', 'id'];

/** `count` active locations in one country. */
function locations(count: number) {
  return ids('loc', count).map((id, n) => ({
    id,
    location_code: `LOC${String(n).padStart(3, '0')}`,
    city_name: `City ${n}`,
    description: null,
    location_type: 'PORT',
    is_active: true,
    country: { id: 'in', country_code: 'IN', country_name: 'India' },
  }));
}

beforeEach(() => {
  state.db = cappedSupabase({});
});

describe('rate-card carrier lists (TRZ-524)', () => {
  it('the carrier filter lists every carrier, not the first 50', async () => {
    state.db = cappedSupabase({ carriers: carriers(60) });

    const list = await getCarriersForFilter();

    expect(list).toHaveLength(60);
    expect(list.at(-1)?.carrier_name).toBe('Carrier 0059');
  });

  it('the carrier filter lists every carrier past the 1,000-row cap, A to Z', async () => {
    state.db = cappedSupabase({ carriers: carriers(1300).reverse() });

    const list = await getCarriersForFilter();

    expect(list).toHaveLength(1300);
    expect(list[0]?.carrier_name).toBe('Carrier 0000');
    expect(list.at(-1)?.carrier_name).toBe('Carrier 1299');
    expect(state.db.requests.carriers).toBeGreaterThan(1);
  });

  it('the rate-card form gets every carrier, with the carriers already on the card among them', async () => {
    state.db = cappedSupabase({ carriers: carriers(120) });

    const list = await getCarriers(['carrier-000117']);

    expect(list).toHaveLength(120);
    expect(list.map((c) => c.id)).toContain('carrier-000117');
  });

  it('reads and returns only the columns the pickers show (review point 1)', async () => {
    state.db = cappedSupabase({ carriers: carriers(30) });
    const selects = recordCarrierSelects(state.db);

    const [form, filter] = [await getCarriers(), await getCarriersForFilter()];

    expect(selects.length).toBeGreaterThan(0);
    for (const columns of selects) {
      expect(columns.split(',').map((c) => c.trim()).sort()).toEqual(PICKER_FIELDS);
    }
    for (const carrier of [...form, ...filter]) {
      expect(Object.keys(carrier).sort()).toEqual(PICKER_FIELDS);
    }
  });

  it('the form offers active carriers only, but keeps the carrier already on the card (review point 2)', async () => {
    state.db = cappedSupabase({
      carriers: [
        ...carriers(3),
        ...carriers(2, 'pending_review', 'pending'),
        ...carriers(2, 'rejected', 'rejected'),
      ],
    });

    const offered = await getCarriers();
    expect(offered.map((c) => c.id)).toEqual(['carrier-000000', 'carrier-000001', 'carrier-000002']);

    const editing = await getCarriers(['rejected-000001']);
    expect(editing.map((c) => c.id)).toContain('rejected-000001');
    expect(editing.map((c) => c.id)).not.toContain('rejected-000000');
    expect(editing.map((c) => c.id)).not.toContain('pending-000000');
  });

  it('the list filters offer active and pending-review carriers, not rejected ones (review point 2)', async () => {
    state.db = cappedSupabase({
      carriers: [
        ...carriers(3),
        ...carriers(2, 'pending_review', 'pending'),
        ...carriers(2, 'rejected', 'rejected'),
      ],
    });

    const ids = (await getCarriersForFilter()).map((c) => c.id);

    expect(ids).toHaveLength(5);
    expect(ids).toEqual(expect.arrayContaining(['pending-000000', 'pending-000001', 'carrier-000002']));
    expect(ids.some((id) => id.startsWith('rejected'))).toBe(false);
  });
});

/**
 * A small stand-in for the location search query only: eq, an `or` of `column.ilike.%term%` terms, order, range and
 * an exact count. (The shared capped fake models `or` with equality terms only.) Like PostgREST, it never returns more
 * than 1,000 rows from one request.
 */
function locationsClient(rows: ReturnType<typeof locations>) {
  return {
    from() {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      let from = 0;
      let to = Number.POSITIVE_INFINITY;
      const builder = {
        select: () => builder,
        eq(column: string, value: unknown) {
          filters.push((row) => row[column] === value);
          return builder;
        },
        or(expression: string) {
          const terms = expression.split(',').filter(Boolean).map((term) => {
            const [, column, raw] = /^(.+?)\.ilike\.(.*)$/.exec(term) ?? [];
            if (!column || raw === undefined) throw new Error(`not modelled: ${term}`);
            // Since TRZ-096 (#690) the value arrives double-quoted by filterContains; PostgREST reads it unquoted.
            const pattern = /^".*"$/.test(raw) ? raw.slice(1, -1).replace(/\\(.)/g, '$1') : raw;
            return { column, re: new RegExp(`^${pattern.replace(/%/g, '.*')}$`, 'i') };
          });
          filters.push((row) => terms.some((t) => t.re.test(String(row[t.column] ?? ''))));
          return builder;
        },
        in: () => builder,
        order: () => builder,
        range(start: number, end: number) {
          from = start;
          to = end;
          return builder;
        },
        then(resolve: (value: unknown) => void) {
          const matching = rows.filter((row) => filters.every((f) => f(row)));
          const page = matching.slice(from, Math.min(to + 1, from + 1000));
          resolve({ data: page, error: null, count: matching.length });
        },
      };
      return builder;
    },
  };
}

describe('rate-card location search (TRZ-524)', () => {
  it('finds a location past the first 100 by its code', async () => {
    state.db = { ...cappedSupabase({}), client: locationsClient(locations(150)) as never };

    const { locations: found, totalCount } = await searchLocations({ search: 'LOC149' });

    expect(found.map((l) => l.location_code)).toEqual(['LOC149']);
    expect(totalCount).toBe(1);
  });

  it('counts every location and reaches the last ones by paging', async () => {
    state.db = { ...cappedSupabase({}), client: locationsClient(locations(150)) as never };

    const { locations: page, totalCount } = await searchLocations({ limit: 50, offset: 100 });

    expect(totalCount).toBe(150);
    expect(page.map((l) => l.location_code)).toEqual(
      Array.from({ length: 50 }, (_, i) => `LOC${100 + i}`),
    );
  });
});
