/**
 * A query either succeeded and carries data, or it failed and carries a reason.
 *
 * The point of this type is that a failure is IMPOSSIBLE to hand back as data.
 * Before this existed, `dashboard-queries.ts` caught a Supabase error and
 * returned a hand-written array of plausible invoice activity, so a failing
 * query rendered on an operator's screen as ordinary numbers with no way to
 * tell the difference (AT-CRIT-014). Returning `T[]` made that mistake cheap;
 * returning `QueryResult<T[]>` makes it a type error.
 *
 * Rules for anything that reads the database on behalf of a screen:
 *   1. Return `QueryResult<T>`, never a bare `T` with a swallowed catch.
 *   2. On failure return `queryFailed(...)`. Never substitute sample rows,
 *      an empty array, or a zero.
 *   3. The screen renders `ok: false` as a visible error with a retry, and
 *      `ok: true` with an empty payload as an explicit "nothing here" state.
 *      Those two must never look the same.
 *
 * Safe to import from both server and client components: no `server-only`.
 */

export type QueryOk<T> = { ok: true; data: T };
export type QueryError = { ok: false; error: string };
export type QueryResult<T> = QueryOk<T> | QueryError;

export function queryOk<T>(data: T): QueryOk<T> {
  return { ok: true, data };
}

/**
 * Build a failure result and log the underlying cause server-side.
 *
 * `context` is operator-facing ("recent invoice activity"). The raw driver
 * error is logged, not rendered, so a failure is visible on screen without
 * putting database internals in front of a customer.
 */
export function queryFailed(context: string, cause?: unknown): QueryError {
  if (cause !== undefined) {
    console.error(`[query-failed] ${context}:`, cause);
  }

  return {
    ok: false,
    error: `Could not load ${context}.`,
  };
}

/** Narrowing helper for call sites that read better as a guard. */
export function isQueryError<T>(result: QueryResult<T>): result is QueryError {
  return result.ok === false;
}
