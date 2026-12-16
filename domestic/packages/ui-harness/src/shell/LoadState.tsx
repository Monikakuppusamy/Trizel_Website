/**
 * What a screen shows while it has nothing yet: loading, or why it could not get anything, with a
 * Retry. This replaces the two failure shapes the audit found: an infinite "Loading…" after a failed
 * read (the error was swallowed) and a bare red line with no way forward.
 *
 *   <LoadState error={error} onRetry={load} what="the board" />        while data is null
 *   <LoadState empty={rows.length === 0} emptyText="Nothing here yet." />   when data is loaded but empty
 *
 * Use it as the early return of a screen: `if (!data) return <LoadState .../>`.
 */
/** A browser's own "Failed to fetch" means the server could not be reached; say that, in words a person can act on. */
const friendly = (e: string) =>
  /failed to fetch|networkerror|load failed|network request failed/i.test(e)
    ? 'The server could not be reached. Check the connection and try again.'
    : e;

export function LoadState({ error, onRetry, what = 'this page', emptyText, empty, busy }: {
  /** The reason the read failed, in the server's own sentence. Absent means still loading. */
  error?: string | null | undefined;
  onRetry?: (() => void) | undefined;
  /** "the board" gives "Loading the board…" and "We could not load the board." */
  what?: string | undefined;
  /** Shown when `empty` is true. */
  emptyText?: string | undefined;
  empty?: boolean | undefined;
  /** A retry is in flight. */
  busy?: boolean | undefined;
}) {
  if (error) {
    return (
      <div className="loadstate error" role="alert" data-testid="load-error">
        <p className="loadstate-title">We could not load {what}.</p>
        <p className="loadstate-detail">{friendly(error)}</p>
        {onRetry && <button type="button" className="secondary" onClick={onRetry} disabled={busy} data-testid="load-retry">{busy ? 'Trying again…' : 'Try again'}</button>}
      </div>
    );
  }
  if (empty) return <div className="loadstate empty" data-testid="load-empty">{emptyText ?? 'Nothing to show yet.'}</div>;
  return <div className="loadstate" role="status" aria-live="polite" data-testid="loading">Loading {what}…</div>;
}
