import 'server-only';

/**
 * TRZ-359 · read every row of a query, not the first 1,000.
 *
 * PostgREST caps every response at `max_rows` (1,000 here, apps/web/supabase/config.toml) and says nothing when it
 * does: a list query with no paging stops at row 1,000, a total summed from it is wrong, and an export is short. These
 * helpers page a query to the end and report when they stopped early, so a screen can say the list is cut.
 *
 * KEYSET, NOT OFFSET. Each page is `id > last id order by id limit 1000`, the pattern the rate comparison already uses
 * (rate-cards/_lib/server/comparison-fetch.ts, which explains the statement timeouts OFFSET paging caused under RLS).
 * The helper adds the cursor, the order and the limit itself, so `buildQuery` must:
 *   - return a NEW query every call (a Supabase query builder can be awaited once), with every filter applied, and
 *   - select the `id` column, and NOT order the query: rows come back in `id` order, and a caller that needs another
 *     order sorts the complete result (see `compareNullable`).
 * Embedded resources (`invoice_comments!inner(...)`) are fine: the cap and the cursor apply to the top-level rows.
 *
 * THE CEILING. `maxRows` bounds how much one call reads (default {@link DEFAULT_MAX_ROWS}). Reaching it is not an
 * error: the rows read so far come back with `truncated: true`, and the caller says so on the screen, in the export
 * or in the log. A total computed from a truncated result is a lower bound and must be shown as one.
 */

/** Must stay at or below PostgREST's max_rows (1,000), or a full page would look like a short one. */
export const PAGE_SIZE = 1000;

/** The default ceiling for one call: far beyond any list the product shows, low enough to bound memory. */
export const DEFAULT_MAX_ROWS = 100_000;

/** Ids per `.in(...)` statement, so the request URL stays short (comparison-fetch.ts uses the same). */
export const ID_CHUNK_SIZE = 150;

export interface FetchAllResult<Row> {
  rows: Row[];
  /** True when `maxRows` was reached before the query ran out: there are more rows than `rows` holds. */
  truncated: boolean;
}

/** The part of a Supabase query builder this helper uses. */
export interface KeysetQuery<Row> extends PromiseLike<{
  data: Row[] | null;
  error: unknown;
}> {
  gt(column: 'id', value: string): KeysetQuery<Row>;
  order(column: 'id', options: { ascending: boolean }): KeysetQuery<Row>;
  limit(count: number): KeysetQuery<Row>;
}

export interface FetchAllOptions {
  /** Names the query in the error, so a failure in the log says which read failed. */
  label: string;
  maxRows?: number;
  pageSize?: number;
}

export class FetchAllRowsError extends Error {
  constructor(
    readonly label: string,
    readonly cursor: string | null,
    override readonly cause: unknown,
  ) {
    const detail =
      cause && typeof cause === 'object' && 'message' in cause
        ? String((cause as { message: unknown }).message)
        : String(cause);
    super(
      `[fetch-all-rows:${label}] page failed after ${cursor ?? 'the start'}: ${detail}`,
    );
    this.name = 'FetchAllRowsError';
  }
}

/**
 * Read every row `buildQuery` matches, a page at a time, up to `maxRows`. Throws {@link FetchAllRowsError} when a
 * page fails: a partial result is never returned as if it were whole.
 */
export async function fetchAllRows<Row extends { id: string }>(
  buildQuery: () => KeysetQuery<Row>,
  options: FetchAllOptions,
): Promise<FetchAllResult<Row>> {
  const pageSize = Math.min(options.pageSize ?? PAGE_SIZE, PAGE_SIZE);
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const rows: Row[] = [];
  let cursor: string | null = null;

  while (rows.length < maxRows) {
    const limit = Math.min(pageSize, maxRows - rows.length);
    let query = buildQuery();
    if (cursor !== null) query = query.gt('id', cursor);
    const { data, error } = await query
      .order('id', { ascending: true })
      .limit(limit);
    if (error) throw new FetchAllRowsError(options.label, cursor, error);

    const page = data ?? [];
    rows.push(...page);
    if (page.length < limit) return { rows, truncated: false };

    const last = page[page.length - 1]!.id;
    if (!last || last === cursor) {
      // A page that does not move the cursor forward would loop for ever: the query is not ordered by id.
      throw new FetchAllRowsError(
        options.label,
        cursor,
        new Error(
          'the cursor did not advance; is the query ordered by something other than id?',
        ),
      );
    }
    cursor = last;
  }

  // Exactly maxRows read: ask for one more row to tell "exactly maxRows" from "more than maxRows".
  const probe = buildQuery();
  const { data, error } = await (
    cursor === null ? probe : probe.gt('id', cursor)
  )
    .order('id', { ascending: true })
    .limit(1);
  if (error) throw new FetchAllRowsError(options.label, cursor, error);
  return { rows, truncated: (data ?? []).length > 0 };
}

/**
 * {@link fetchAllRows} for a filter on a list of ids (`.in(column, ids)`): the ids are split into chunks of
 * {@link ID_CHUNK_SIZE} so the URL stays short, and each chunk is read to the end. Duplicate ids are dropped first.
 * `maxRows` bounds the whole call, not each chunk.
 */
export async function fetchAllRowsByIds<Row extends { id: string }>(
  ids: readonly string[],
  buildQuery: (idChunk: string[]) => KeysetQuery<Row>,
  options: FetchAllOptions & { idChunkSize?: number },
): Promise<FetchAllResult<Row>> {
  const unique = [...new Set(ids)];
  const chunkSize = options.idChunkSize ?? ID_CHUNK_SIZE;
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const rows: Row[] = [];

  for (let i = 0; i < unique.length; i += chunkSize) {
    const idChunk = unique.slice(i, i + chunkSize);
    const result = await fetchAllRows(() => buildQuery(idChunk), {
      ...options,
      maxRows: maxRows - rows.length,
    });
    rows.push(...result.rows);
    if (
      result.truncated ||
      (rows.length >= maxRows && i + chunkSize < unique.length)
    ) {
      return { rows, truncated: true };
    }
  }
  return { rows, truncated: false };
}

/**
 * Compare two nullable values the way Postgres orders them by default: nulls last ascending, nulls first descending.
 * For callers that re-sort a keyset result into the order the query used to ask the database for.
 */
export function compareNullable<T extends string | number>(
  a: T | null | undefined,
  b: T | null | undefined,
  ascending: boolean,
): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull || bNull) {
    if (aNull && bNull) return 0;
    // Postgres: NULLS LAST is the default for ASC, NULLS FIRST for DESC.
    return aNull ? (ascending ? 1 : -1) : ascending ? -1 : 1;
  }
  const order = a < b ? -1 : a > b ? 1 : 0;
  return ascending ? order : -order;
}
