import 'server-only';

/**
 * Supabase/PostgREST caps every response at `max_rows` (1000 by default) and
 * truncates SILENTLY — no error. The rate-comparison engines used to fetch all
 * lane pairs / charges in single `.in(...)` queries, so any account with more
 * than 1000 matching rows lost data (missing/empty lanes) with no warning.
 *
 * These helpers make the fetches safe:
 *  - the id list is split into URL-safe chunks (a huge `.in(...)` overflows the
 *    request URL — "URI too long"), and
 *  - each chunk is paged with KEYSET pagination (`order by id` + `id > lastId`
 *    + `limit`) until exhausted.
 *
 * Keyset — not OFFSET/`.range()` — is used deliberately. OFFSET pagination
 * (`.range(1000, 1999)`) makes Postgres scan and discard every skipped row on
 * each page; under RLS on a large charge set that second page tripped prod's
 * statement_timeout and the whole comparison silently returned []. Keyset pages
 * are indexed range scans on the primary key, so every page is cheap regardless
 * of depth, and it uses plain query params instead of a `Range` header (immune
 * to gateway/`max-rows` range quirks).
 *
 * REQUIREMENTS for `buildQuery`: the query it returns MUST
 *  - `select` the `id` column (the keyset cursor), and
 *  - `order('id', { ascending: true })`.
 * The helper appends `.gt('id', cursor)` and `.limit(pageSize)` itself.
 */

const ROW_PAGE_SIZE = 1000; // must stay <= Supabase max_rows
const DEFAULT_ID_CHUNK_SIZE = 150; // keeps the `.in(...)` URL well under limits
const PAGE_GUARD = 100_000; // backstop against an accidental infinite loop

/**
 * Small id-chunk size for the heavy charge fetches (keyed by lane_pair_id).
 *
 * `rate_card_charges.id` is a RANDOM uuid, so ordering the keyset by `id` while
 * filtering on `lane_pair_id` can never become an indexed ordered scan —
 * Postgres bitmap-scans EVERY matching charge row and re-sorts on EACH page,
 * re-running the expensive per-row RLS policy over the whole set every time. On
 * a large card that is quadratic; it blew past the statement_timeout (57014) and
 * the comparison silently returned []. Keeping ~40 lane_pairs per statement
 * (≈ a few hundred charges at ~16 charges/lane) keeps every charge fetch a
 * single sub-1000-row page: no re-scan, RLS bounded, no timeout.
 *
 * NB: a composite (lane_pair_id, id) index does NOT fix this — the planner won't
 * use it for the multi-value `IN(...) ORDER BY id` shape (verified via EXPLAIN).
 */
export const CHARGES_ID_CHUNK_SIZE = 40;

// How many id-chunks to fetch concurrently. Smaller chunks mean more round
// trips; bounded concurrency keeps wall-clock low without flooding the pool.
const CHUNK_CONCURRENCY = 5;

/** Split an array into chunks of at most `size`. */
export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

export interface DescribedError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
  name?: string;
}

/**
 * Flatten an unknown error (JS Error or a PostgREST error object) into a plain,
 * loggable shape. Supabase/PostgREST errors carry `code`/`details`/`hint` that a
 * bare `console.error(err)` often drops in prod — capturing them makes the log
 * unambiguous (e.g. code 57014 = statement timeout, PGRST103 = range error).
 */
export function describeError(error: unknown): DescribedError {
  if (error && typeof error === 'object') {
    const e = error as Record<string, unknown>;
    return {
      message: typeof e.message === 'string' ? e.message : String(error),
      code: typeof e.code === 'string' ? e.code : undefined,
      details: typeof e.details === 'string' ? e.details : undefined,
      hint: typeof e.hint === 'string' ? e.hint : undefined,
      name: typeof e.name === 'string' ? e.name : undefined,
    };
  }
  return { message: String(error) };
}

/** Error thrown by the paged fetch, carrying which fetch failed + the PG error. */
export class ComparisonFetchError extends Error {
  readonly pgError: DescribedError;
  readonly label: string;
  constructor(label: string, cursor: string | null, error: unknown) {
    const pg = describeError(error);
    super(
      `[comparison-fetch:${label}] page failed (cursor=${cursor ?? 'start'}, code=${pg.code ?? 'n/a'}): ${pg.message}`,
    );
    this.name = 'ComparisonFetchError';
    this.pgError = pg;
    this.label = label;
    (this as Error & { cause?: unknown }).cause = error;
  }
}

/**
 * Fetch every row for a set of ids, chunking the ids and keyset-paging each
 * chunk so nothing is silently truncated at the 1000-row cap. Chunks are fetched
 * with bounded concurrency (see {@link CHUNK_CONCURRENCY}).
 *
 * @param ids         the id values to filter on (e.g. rate_card_ids or lane_pair_ids)
 * @param buildQuery  builds a query for one id chunk. Must `select('id, ...')`
 *                    and `order('id', { ascending: true })`; the helper adds the
 *                    keyset cursor + limit.
 * @param opts.idChunkSize  ids per statement. Use {@link CHARGES_ID_CHUNK_SIZE}
 *                    for charge fetches so each stays a single sub-1000-row page.
 * @param opts.concurrency  how many chunks to fetch at once (default {@link CHUNK_CONCURRENCY}).
 */
export async function fetchByIdsChunkedPaged<T extends { id?: string | null }>(
  ids: string[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  buildQuery: (idChunk: string[]) => any,
  opts?: { idChunkSize?: number; label?: string; concurrency?: number },
): Promise<T[]> {
  const idChunkSize = opts?.idChunkSize ?? DEFAULT_ID_CHUNK_SIZE;
  const label = opts?.label ?? 'comparison-fetch';
  const concurrency = Math.max(1, opts?.concurrency ?? CHUNK_CONCURRENCY);
  const idChunks = chunk(ids, idChunkSize);

  // Fetch one id-chunk fully, keyset-paging until exhausted. Small chunks keep
  // this to a single page in practice; the loop remains as a safety net.
  const fetchChunk = async (idChunk: string[]): Promise<T[]> => {
    const rows: T[] = [];
    let cursor: string | null = null;

    for (let guard = 0; guard < PAGE_GUARD; guard++) {
      let query = buildQuery(idChunk).limit(ROW_PAGE_SIZE);
      if (cursor !== null) {
        query = query.gt('id', cursor);
      }

      const { data, error } = (await query) as {
        data: T[] | null;
        error: unknown;
      };

      if (error) {
        // Surface which fetch failed + the real PostgREST code/message so a
        // caught failure isn't an opaque empty comparison in prod.
        throw new ComparisonFetchError(label, cursor, error);
      }

      const page = data ?? [];
      rows.push(...page);

      // A short page means this id chunk is exhausted.
      if (page.length < ROW_PAGE_SIZE) {
        break;
      }

      const nextCursor = page[page.length - 1]?.id ?? null;
      // Without an id we can't advance the keyset — stop rather than loop.
      if (!nextCursor) {
        break;
      }
      cursor = nextCursor;
    }

    return rows;
  };

  // Run chunks in bounded-concurrency batches. Any chunk error rejects the batch
  // and propagates — the caller's try/catch turns it into an empty result, the
  // same fail-closed behaviour as before. Order is not preserved across chunks;
  // every caller groups/sorts afterwards, so that is safe.
  const out: T[] = [];
  for (let i = 0; i < idChunks.length; i += concurrency) {
    const batch = idChunks.slice(i, i + concurrency);
    const results = await Promise.all(batch.map(fetchChunk));
    for (const rows of results) {
      out.push(...rows);
    }
  }

  return out;
}
