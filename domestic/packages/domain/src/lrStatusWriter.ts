/**
 * TRZ-178 · the ONE place in packages/domain/src that writes `house_records.status`.
 *
 * Why it exists. invoiceService.issue() and creditNoteService.issue() each moved LRs with a bare
 * `update public.house_records set status = ...`, outside lrStateMachine.ts. An invoice raised on
 * delivery went delivered -> invoiced, and a full credit note went invoiced -> delivered or
 * pod_received: two moves the chain does not contain, which the guard never saw because nothing
 * asked it, and the status census (packages/demo-api/statusGuardCensus.test.ts) only read the demo
 * API. Both now call transitionLrStatus(), which does the three things a status write has to do
 * together:
 *
 *   1. read the LR's CURRENT status under a row lock (`for update`), so the decision is made on the
 *      state the write will land on and not on a copy read earlier in the transaction;
 *   2. ask guardLrTransition whether that move is legal on the path the caller names (`billing`),
 *      and refuse with the guard's own words if it is not, writing nothing;
 *   3. write, conditional on the status it just judged, and fail loudly if no row changed. An
 *      UPDATE that row-level security filters to zero rows is not an error to Postgres, and the
 *      bare statements this replaces passed in silence.
 *
 * The census holds this file to being the only module in packages/domain/src with such a write, so
 * the next service that needs to move an LR has to come through here.
 *
 * Contract as the services that call it: the injected query runner, the caller's authenticated
 * session, RLS in force, never service-role. The transaction is the caller's and nothing here
 * commits. Publishing the domain event stays with the caller, because its payload is the caller's.
 */
import type { QueryRunner } from './spendAuthService';
import {
  guardLrTransition,
  LR_STATUS_SEQUENCE,
  type LrBilling,
  type LrStatus,
  type LrTransitionRecord,
} from './lrStateMachine';

/* ------------------------------------------------------------------ errors */
export class LrStatusNotFoundError extends Error {
  constructor() {
    super('LR not found or not visible to your account.');
    this.name = 'LrStatusNotFoundError';
  }
}

/** The guard (or the write that followed it) refused. The message has the shape the ops and field paths use. */
export class LrTransitionRefusedError extends Error {
  constructor(
    public readonly lrNumber: string,
    public readonly fromStatus: string,
    public readonly toStatus: string,
    public readonly detail: string,
  ) {
    super(`LR ${lrNumber} is ${fromStatus}; it cannot become ${toStatus}. (${detail})`);
    this.name = 'LrTransitionRefusedError';
  }
}

/* ------------------------------------------------------------------- types */
export interface LrStatusMove {
  readonly accountId: string;
  readonly lrId: string;
  readonly to: LrStatus;
  /** Required and non-blank, as on every transition (docs/01 §6.1). */
  readonly note: string;
  /** The finance services name their path here. Absent means the ordinary chain. */
  readonly billing?: LrBilling;
}

/** What the guard recorded, plus the LR's number for the caller's event. */
export type LrStatusTransition = LrTransitionRecord & { readonly lrNumber: string };

const isLrStatus = (value: string): value is LrStatus => (LR_STATUS_SEQUENCE as readonly string[]).includes(value);

/* ------------------------------------------------------------------ writer */
export async function transitionLrStatus(run: QueryRunner, move: LrStatusMove): Promise<LrStatusTransition> {
  const found = await run(
    `select hr.lr_number, hr.status::text as status, (select auth.uid())::text as actor
       from public.house_records hr
      where hr.id = $1 and hr.account_id = $2
        for update`,
    [move.lrId, move.accountId],
  );
  const current = found.rows[0];
  if (!current) throw new LrStatusNotFoundError();

  const lrNumber = String(current.lr_number);
  const from = String(current.status);
  if (!isLrStatus(from)) {
    throw new LrTransitionRefusedError(lrNumber, from, move.to, 'that is not one of the twelve lifecycle states this module knows');
  }
  if (!current.actor) {
    throw new LrTransitionRefusedError(lrNumber, from, move.to, 'no authenticated actor: every transition records who made it');
  }

  const guard = guardLrTransition(from, move.to, {
    occurredAt: new Date().toISOString(),
    actor: String(current.actor),
    note: move.note,
    ...(move.billing === undefined ? {} : { billing: move.billing }),
  });
  if (!guard.ok) throw new LrTransitionRefusedError(lrNumber, from, move.to, guard.reason);

  const wrote = await run(
    `update public.house_records set status = $3::public.lr_status, last_modified = now()
      where id = $1 and account_id = $2 and status = $4::public.lr_status
      returning id`,
    [move.lrId, move.accountId, move.to, from],
  );
  if (wrote.rows.length !== 1) {
    throw new LrTransitionRefusedError(lrNumber, from, move.to, 'the status write changed no row');
  }

  return { lrNumber, ...guard.record };
}
