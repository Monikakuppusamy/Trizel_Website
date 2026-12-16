/**
 * TRZ-359 · an in-memory stand-in for the Supabase client that caps every response the way PostgREST does.
 *
 * PostgREST returns at most `max_rows` (1,000 in apps/web/supabase/config.toml) rows per request, whatever the query
 * asks for, and says nothing. This fake does the same, so a query that does not page is cut at 1,000 here exactly as
 * it is in production, and a test with more than 1,000 rows tells the two apart.
 *
 * It answers the query shapes the paged readers use: select (with `count: 'exact'` and `head: true`), eq, neq, in,
 * gt, gte, lt, lte, like, ilike, `not(col, 'is', null)`, `not(col, 'in', '("a","b")')`, `or('a.eq.x,b.eq.y')`
 * (equality terms only), order, limit, range, single, maybeSingle, and insert / update (recorded, not applied).
 * A filter on an embedded resource (`eq('invoice.account_id', x)`) reads that key of the row, so a test puts the
 * embedded object on the row it returns. Every request is counted, so a test can show it paged.
 */
export const MAX_ROWS = 1000;

type Row = Record<string, unknown>;
type Predicate = (row: Row) => boolean;

/** Every value at `column` (a dotted path); an embedded array contributes one value per element. */
function values(row: Row, column: string): unknown[] {
  let current: unknown[] = [row];
  for (const key of column.split('.')) {
    current = current.flatMap((value) => {
      if (Array.isArray(value))
        return value.map((v) =>
          v && typeof v === 'object' ? (v as Row)[key] : undefined,
        );
      return [
        value && typeof value === 'object' ? (value as Row)[key] : undefined,
      ];
    });
  }
  return current.flatMap((value) => (Array.isArray(value) ? value : [value]));
}

function read(row: Row, column: string): unknown {
  return values(row, column)[0];
}

/** A filter on a path holds when any value at it holds (PostgREST filters embedded rows; a test row carries the ones that match). */
const where =
  (column: string, test: (value: unknown) => boolean): Predicate =>
  (row) =>
    values(row, column).some(test);

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return (a as string | number) < (b as string | number) ? -1 : 1;
}

export interface CappedSupabase {
  client: {
    from(table: string): unknown;
    rpc(): unknown;
    auth: { getUser(): Promise<{ data: { user: { id: string } | null } }> };
  };
  /** Requests that read rows, per table. */
  requests: Record<string, number>;
  writes: Array<{ table: string; op: 'insert' | 'update'; values: unknown }>;
}

export function cappedSupabase(
  tables: Record<string, Row[]>,
  userId: string | null = null,
): CappedSupabase {
  const requests: Record<string, number> = {};
  const writes: CappedSupabase['writes'] = [];

  function from(table: string) {
    const filters: Predicate[] = [];
    const orders: Array<{ column: string; ascending: boolean }> = [];
    let limit: number | null = null;
    let offset = 0;
    let head = false;
    let count = false;
    let single: 'single' | 'maybe' | null = null;
    let write: { op: 'insert' | 'update'; values: unknown } | null = null;

    const run = () => {
      if (write) {
        writes.push({ table, ...write });
        return { data: null, error: null, count: null };
      }
      requests[table] = (requests[table] ?? 0) + 1;
      let rows = (tables[table] ?? []).filter((row) =>
        filters.every((f) => f(row)),
      );
      const total = rows.length;
      if (orders.length) {
        rows = [...rows].sort((a, b) => {
          for (const { column, ascending } of orders) {
            const c = compare(read(a, column), read(b, column));
            if (c !== 0) return ascending ? c : -c;
          }
          return 0;
        });
      }
      if (head) return { data: null, error: null, count: total };
      // PostgREST: the request's limit, but never more than max_rows.
      const take = Math.min(limit ?? MAX_ROWS, MAX_ROWS);
      const page = rows.slice(offset, offset + take).map((row) => ({ ...row }));
      if (single) {
        if (page.length === 0 && single === 'maybe')
          return { data: null, error: null, count: null };
        return page.length === 1
          ? { data: page[0], error: null, count: null }
          : { data: null, error: { message: 'not one row' }, count: null };
      }
      return { data: page, error: null, count: count ? total : null };
    };

    const builder = {
      select(_columns?: string, options?: { count?: string; head?: boolean }) {
        head = options?.head === true;
        count = options?.count === 'exact';
        return builder;
      },
      insert(values: unknown) {
        write = { op: 'insert', values };
        return builder;
      },
      update(values: unknown) {
        write = { op: 'update', values };
        return builder;
      },
      eq: (c: string, v: unknown) => (
        filters.push(where(c, (x) => x === v)),
        builder
      ),
      neq: (c: string, v: unknown) => (
        filters.push((r) => !values(r, c).includes(v)),
        builder
      ),
      in: (c: string, vs: unknown[]) => (
        filters.push(where(c, (x) => vs.includes(x))),
        builder
      ),
      gt: (c: string, v: unknown) => (
        filters.push(where(c, (x) => x != null && compare(x, v) > 0)),
        builder
      ),
      gte: (c: string, v: unknown) => (
        filters.push(where(c, (x) => x != null && compare(x, v) >= 0)),
        builder
      ),
      lt: (c: string, v: unknown) => (
        filters.push(where(c, (x) => x != null && compare(x, v) < 0)),
        builder
      ),
      lte: (c: string, v: unknown) => (
        filters.push(where(c, (x) => x != null && compare(x, v) <= 0)),
        builder
      ),
      like: (c: string, p: string) => (
        filters.push(
          where(c, (x) =>
            new RegExp(`^${p.replace(/%/g, '.*')}$`).test(String(x)),
          ),
        ),
        builder
      ),
      ilike: (c: string, p: string) => (
        filters.push(
          where(c, (x) =>
            new RegExp(`^${p.replace(/%/g, '.*')}$`, 'i').test(String(x)),
          ),
        ),
        builder
      ),
      not(c: string, op: string, v: unknown) {
        if (op === 'is' && v === null) filters.push(where(c, (x) => x != null));
        else if (op === 'in') {
          const excluded = String(v).replace(/[()"]/g, '').split(',');
          filters.push(
            (r) => !values(r, c).some((x) => excluded.includes(String(x))),
          );
        } else
          throw new Error(`capped-supabase: not(${c}, ${op}) is not modelled`);
        return builder;
      },
      // `referencedTable` (TRZ-523): the terms name columns of that embedded table, so they read `<table>.<column>`.
      or(expression: string, options?: { referencedTable?: string }) {
        const prefix = options?.referencedTable ? `${options.referencedTable}.` : '';
        const terms = expression.split(',').map((term) => {
          const match = term.match(/^(.+?)\.eq\.(.*)$/);
          if (!match)
            throw new Error(`capped-supabase: or(${term}) is not modelled`);
          // PostgREST refuses an embedded column inside a top-level `or` ("failed to parse logic tree"); so does this.
          if (!prefix && match[1]!.includes('.'))
            throw new Error(
              `capped-supabase: or(${term}) names an embedded column, which PostgREST refuses; pass { referencedTable }`,
            );
          return { column: prefix + match[1]!, value: match[2]! };
        });
        filters.push((r) =>
          terms.some((t) =>
            values(r, t.column).some((x) => String(x) === t.value),
          ),
        );
        return builder;
      },
      order: (column: string, options?: { ascending?: boolean }) => (
        orders.push({ column, ascending: options?.ascending ?? true }),
        builder
      ),
      limit: (n: number) => ((limit = n), builder),
      range: (from: number, to: number) => (
        (offset = from),
        (limit = to - from + 1),
        builder
      ),
      single: () => ((single = 'single'), builder),
      maybeSingle: () => ((single = 'maybe'), builder),
      then: (
        resolve: (value: ReturnType<typeof run>) => unknown,
        reject?: (e: unknown) => unknown,
      ) => {
        try {
          return Promise.resolve(resolve(run()));
        } catch (error) {
          return reject
            ? Promise.resolve(reject(error))
            : Promise.reject(error);
        }
      },
    };
    return builder;
  }

  return {
    client: {
      from,
      rpc: () =>
        Promise.resolve({
          data: null,
          error: { message: 'rpc is not modelled' },
        }),
      auth: {
        getUser: async () => ({
          data: { user: userId ? { id: userId } : null },
        }),
      },
    },
    requests,
    writes,
  };
}

/** `n` ids that sort in creation order, so a keyset read and a test agree on what "the first 1,000" are. */
export function ids(prefix: string, n: number): string[] {
  return Array.from(
    { length: n },
    (_, i) => `${prefix}-${String(i).padStart(6, '0')}`,
  );
}
