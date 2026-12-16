/**
 * TRZ-201 · the demo API's command handlers count the rows a gated write changes.
 *
 * A restrictive write gate (dom122 to dom126: one policy per command, keyed on public.trz_may_see) refuses an INSERT
 * with 42501 and refuses an UPDATE or a DELETE by HIDING the row: the statement matches nothing, returns success and
 * changes no row. The command handlers admit a seat by its PERSONA (server.ts ALLOWED, routes/ops.ts OPS_ALLOWED), which
 * the database never looks at, so a seat whose platform role no longer matches its persona (dom062 calls that drift)
 * passes the route and is hidden from the row. A handler that carries on after such a statement reports the command as
 * done: it emits the event and the ledger records the operation, although nothing changed.
 *
 * requireOneRow takes the result of the statement itself and throws unless it changed exactly the one row it names. The
 * throw happens inside asUser's transaction, so everything the command wrote before it is rolled back, nothing reaches
 * processed_operations or domain_events, and the server answers HTTP 500 with the message. That is the answer a refused
 * first photo chunk gets (dom126) and the one a tenant with no divisor configured gets: the fault is in how the seat or the
 * tenant is set up and not in the command, so nothing is recorded and the same operation_id works once it is repaired.
 * packages/domain/src/lrStatusWriter.ts counts the row its status write returns for the same reason.
 */
export class WriteChangedNoRowError extends Error {
  constructor(
    public readonly table: string,
    public readonly what: string,
    public readonly changed: number,
  ) {
    super(
      `${table}: the ${what} changed ${changed} rows, not 1: the database did not let this seat write that row ` +
      `(a write gate hides it from the seat) or the row is gone, so the command is refused and nothing is recorded`,
    );
    this.name = 'WriteChangedNoRowError';
  }
}

/** Call with the result of an UPDATE or DELETE that names one row by its key: `requireOneRow(await q(...), 'house_records', 'status update')`. */
export function requireOneRow(result: { rowCount: number | null }, table: string, what: string): void {
  if (result.rowCount !== 1) throw new WriteChangedNoRowError(table, what, result.rowCount ?? 0);
}
