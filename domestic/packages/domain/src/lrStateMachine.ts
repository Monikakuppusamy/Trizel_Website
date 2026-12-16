/**
 * AT-OPS-017 (OPS-03 prep) — LR (house_record) status state machine.
 *
 * Fixed 12-value enum per docs/05-domain-and-data-architecture.md §6.2
 * migration 1 (`public.lr_status`) and docs/01-requirement-baseline.md §6.1
 * ("Lifecycle — twelve states"):
 *
 *   draft -> assigned -> picked_up -> in_transit_airport -> at_airport
 *         -> departed -> arrived -> out_for_delivery -> delivered
 *         -> pod_received -> invoiced -> closed
 *
 * docs/01 §6.1 gives this as a single strict chain with no branches,
 * skips, or cancellation states — the enum itself carries no such state,
 * so none is invented here. "Every transition must record timestamp, actor
 * and note" (docs/01 §6.1); this module makes `note` a mandatory field on
 * `LrTransitionRecord` and additionally rejects a blank note at the guard.
 *
 * BOUNDARY — Q-04 (house_records grain) and Q-05 (LR <-> master-shipment
 * cardinality) are NOT encoded here. This is a pure state machine over the
 * fixed `lr_status` enum only — no DB, no `house_records` dependency, no
 * assumption about how many LRs exist per booking or master shipment.
 *
 * TRZ-178 · THE BILLING PATH. Everything above describes the chain, and the chain is all a field
 * command or an ops desktop command may do: guardLrTransition() without `input.billing` accepts the
 * 11 edges of LR_ALLOWED_TRANSITIONS and nothing else. The finance services move an LR on two
 * occasions the chain does not contain, and until TRZ-178 they did it with a bare
 * `update house_records set status` that this module never saw:
 *
 *   invoice issue      pod_received -> invoiced   an edge of the chain, taken by billing
 *                      delivered    -> invoiced   skips pod_received; legal only for a tenant whose
 *                                                 invoice.trigger (ASM-06) is "delivered"
 *   full credit note   invoiced -> pod_received | delivered
 *                                                 a step BACK, to where the LR was when it was billed
 *
 * They are the second table below, LR_BILLING_TRANSITIONS, keyed by one reason code per direction,
 * and reachable only by naming that reason in `input.billing`. A reason unlocks exactly its own
 * edges: `invoice_issued` cannot step back, `credit_note_reversal` cannot move forward, and neither
 * can take any other edge. No state is added or renamed. The twelve values are unchanged because
 * their vocabulary is an open client decision (OQ-015). LR_ALLOWED_TRANSITIONS and
 * reachableStatuses() still describe the chain only, so nothing that lists what an LR may do next
 * starts offering a billing move to a person.
 *
 * Pure, zero I/O, no DB, no imports outside this file.
 */

/** `public.lr_status` enum, docs/05 §6.2 migration 1. */
export type LrStatus =
  | 'draft'
  | 'assigned'
  | 'picked_up'
  | 'in_transit_airport'
  | 'at_airport'
  | 'departed'
  | 'arrived'
  | 'out_for_delivery'
  | 'delivered'
  | 'pod_received'
  | 'invoiced'
  | 'closed';

/** The full enum, in lifecycle order, docs/01 §6.1. */
export const LR_STATUS_SEQUENCE: readonly LrStatus[] = [
  'draft',
  'assigned',
  'picked_up',
  'in_transit_airport',
  'at_airport',
  'departed',
  'arrived',
  'out_for_delivery',
  'delivered',
  'pod_received',
  'invoiced',
  'closed',
];

/**
 * Explicit allowed-transition table. Each state advances to exactly the
 * next state in the docs/01 §6.1 chain; `closed` is terminal (no outgoing
 * transitions). This is the single source of truth for legality — nothing
 * elsewhere in this module re-derives or overrides it.
 */
export const LR_ALLOWED_TRANSITIONS: Readonly<Record<LrStatus, readonly LrStatus[]>> = {
  draft: ['assigned'],
  assigned: ['picked_up'],
  picked_up: ['in_transit_airport'],
  in_transit_airport: ['at_airport'],
  at_airport: ['departed'],
  departed: ['arrived'],
  arrived: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
  delivered: ['pod_received'],
  pod_received: ['invoiced'],
  invoiced: ['closed'],
  closed: [],
};

/**
 * Why the finance services are moving an LR: one code per direction. These are audit codes, not
 * statuses and not client-facing vocabulary; they appear in the transition record and in the
 * LR_INVOICED / LR_BILLING_REVERSED events.
 */
export type LrBillingReason = 'invoice_issued' | 'credit_note_reversal';

export const LR_BILLING_REASONS: readonly LrBillingReason[] = ['invoice_issued', 'credit_note_reversal'];

/** A tenant's `invoice.trigger` (ASM-06): the LR state at which an invoice may be raised. */
export type LrInvoiceTrigger = 'delivered' | 'pod_received';

export const LR_INVOICE_TRIGGERS: readonly LrInvoiceTrigger[] = ['delivered', 'pod_received'];

export function isLrInvoiceTrigger(value: unknown): value is LrInvoiceTrigger {
  return typeof value === 'string' && (LR_INVOICE_TRIGGERS as readonly string[]).includes(value);
}

export interface LrBillingEdge {
  readonly from: LrStatus;
  readonly to: LrStatus;
  /** When present, the edge is legal only for a tenant whose invoice.trigger is exactly this. */
  readonly onlyWhenInvoiceTrigger?: LrInvoiceTrigger;
}

/**
 * The billing path: every edge the finance services may take that LR_ALLOWED_TRANSITIONS does not
 * contain, plus the one chain edge billing shares with it (pod_received -> invoiced), so that a
 * single reason code covers everything an invoice issue does. Reachable only through
 * `input.billing` on guardLrTransition(); the ordinary path never reads this table.
 */
export const LR_BILLING_TRANSITIONS: Readonly<Record<LrBillingReason, readonly LrBillingEdge[]>> = {
  invoice_issued: [
    { from: 'pod_received', to: 'invoiced' },
    { from: 'delivered', to: 'invoiced', onlyWhenInvoiceTrigger: 'delivered' },
  ],
  credit_note_reversal: [
    { from: 'invoiced', to: 'pod_received' },
    { from: 'invoiced', to: 'delivered' },
  ],
};

/**
 * The billing path a transition is made on. Absent from `LrTransitionInput` means the ordinary
 * chain. An invoice issue states the tenant's trigger, because one of its edges depends on it.
 */
export type LrBilling =
  | { readonly reason: 'invoice_issued'; readonly invoiceTrigger: LrInvoiceTrigger }
  | { readonly reason: 'credit_note_reversal' };

/**
 * One recorded transition. `note` is required (not optional) on every
 * transition, per docs/01 §6.1 and the task convention strengthening the
 * doc's "optional note" language to mandatory for audit-spine integrity.
 */
export interface LrTransitionRecord {
  readonly fromStatus: LrStatus;
  readonly toStatus: LrStatus;
  /** ISO-8601 timestamp. Caller supplies it — this module performs no I/O and never reads the clock. */
  readonly occurredAt: string;
  readonly actor: string;
  readonly note: string;
  /** Present only when the transition was made on the billing path; absent on the ordinary chain. */
  readonly billing?: LrBilling;
}

export interface LrTransitionInput {
  readonly occurredAt: string;
  readonly actor: string;
  readonly note: string;
  /** Present only for the finance services' two moves. Absent means the ordinary chain. */
  readonly billing?: LrBilling;
}

export type LrTransitionResult =
  | { readonly ok: true; readonly record: LrTransitionRecord }
  | { readonly ok: false; readonly reason: string };

/**
 * Why a billing-path transition is refused, or null when it is legal. Reads a reason code and an
 * invoice trigger that arrive at run time, so it does not trust the types: an unknown reason, or an
 * invoice trigger that is not one of the two supported values, is a refusal and not a TypeError.
 */
function billingRefusal(fromStatus: LrStatus, toStatus: LrStatus, billing: LrBilling): string | null {
  const reason: string = billing.reason;
  if (!Object.prototype.hasOwnProperty.call(LR_BILLING_TRANSITIONS, reason)) {
    return `unknown billing reason "${reason}" (expected one of: ${LR_BILLING_REASONS.join(', ')})`;
  }
  const edge = LR_BILLING_TRANSITIONS[reason as LrBillingReason].find(
    (e) => e.from === fromStatus && e.to === toStatus,
  );
  if (edge === undefined) {
    return `illegal transition: "${fromStatus}" -> "${toStatus}" is not allowed for billing reason "${reason}"`;
  }
  if (billing.reason === 'invoice_issued') {
    if (!isLrInvoiceTrigger(billing.invoiceTrigger)) {
      return `invoice.trigger must be one of: ${LR_INVOICE_TRIGGERS.join(', ')} (got "${String(billing.invoiceTrigger)}")`;
    }
    if (edge.onlyWhenInvoiceTrigger !== undefined && billing.invoiceTrigger !== edge.onlyWhenInvoiceTrigger) {
      return `illegal transition: "${fromStatus}" -> "${toStatus}" is allowed only when invoice.trigger is "${edge.onlyWhenInvoiceTrigger}" (this tenant: "${billing.invoiceTrigger}")`;
    }
  }
  return null;
}

/**
 * Guard a proposed transition. Without `input.billing` it rejects any
 * `(fromStatus, toStatus)` pair not present in `LR_ALLOWED_TRANSITIONS`;
 * with it, only the edges of that billing reason in `LR_BILLING_TRANSITIONS`
 * pass (see the TRZ-178 note at the top of this file). A blank/whitespace
 * note is rejected regardless of transition legality. Returns the transition
 * record on success; never throws.
 */
export function guardLrTransition(
  fromStatus: LrStatus,
  toStatus: LrStatus,
  input: LrTransitionInput,
): LrTransitionResult {
  const { billing } = input;
  if (billing === undefined) {
    const allowed = LR_ALLOWED_TRANSITIONS[fromStatus];
    if (!allowed.includes(toStatus)) {
      return {
        ok: false,
        reason: `illegal transition: "${fromStatus}" -> "${toStatus}" is not allowed`,
      };
    }
  } else {
    const refusal = billingRefusal(fromStatus, toStatus, billing);
    if (refusal !== null) {
      return { ok: false, reason: refusal };
    }
  }
  if (input.note.trim().length === 0) {
    return { ok: false, reason: 'note is required on every transition' };
  }
  return {
    ok: true,
    record: {
      fromStatus,
      toStatus,
      occurredAt: input.occurredAt,
      actor: input.actor,
      note: input.note,
      ...(billing === undefined ? {} : { billing }),
    },
  };
}

/**
 * BFS over `LR_ALLOWED_TRANSITIONS` from `from`. Used to prove every one of
 * the 12 `lr_status` values is reachable from `draft`.
 */
export function reachableStatuses(from: LrStatus): ReadonlySet<LrStatus> {
  const visited = new Set<LrStatus>();
  const queue: LrStatus[] = [from];
  for (;;) {
    const current = queue.shift();
    if (current === undefined) {
      break;
    }
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);
    for (const next of LR_ALLOWED_TRANSITIONS[current]) {
      queue.push(next);
    }
  }
  return visited;
}
