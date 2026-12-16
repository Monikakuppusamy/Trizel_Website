import { describe, expect, it } from 'vitest';
import {
  guardLrTransition,
  isLrInvoiceTrigger,
  LR_ALLOWED_TRANSITIONS,
  LR_BILLING_REASONS,
  LR_BILLING_TRANSITIONS,
  LR_INVOICE_TRIGGERS,
  LR_STATUS_SEQUENCE,
  reachableStatuses,
  type LrBilling,
  type LrInvoiceTrigger,
  type LrStatus,
} from '../src/lrStateMachine';

const NOTE = { occurredAt: '2026-08-22T10:00:00.000Z', actor: 'ops-user-1', note: 'checked' };

describe('LR_STATUS_SEQUENCE — the fixed 12-value enum', () => {
  it('has exactly 12 states, matching public.lr_status (docs/05 §6.2 migration 1)', () => {
    expect(LR_STATUS_SEQUENCE).toHaveLength(12);
    expect(LR_STATUS_SEQUENCE).toEqual([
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
    ]);
  });
});

describe('reachability from draft — every one of the 12 states', () => {
  const reachable = reachableStatuses('draft');

  it.each(LR_STATUS_SEQUENCE)('%s is reachable from draft', (status) => {
    expect(reachable.has(status)).toBe(true);
  });

  it('reaches all 12 states and no phantom state', () => {
    expect(reachable.size).toBe(12);
  });
});

describe('guardLrTransition — every legal transition succeeds', () => {
  for (let i = 0; i < LR_STATUS_SEQUENCE.length - 1; i += 1) {
    const from = LR_STATUS_SEQUENCE[i] as LrStatus;
    const to = LR_STATUS_SEQUENCE[i + 1] as LrStatus;

    it(`allows ${from} -> ${to}`, () => {
      const result = guardLrTransition(from, to, NOTE);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.record).toEqual({
          fromStatus: from,
          toStatus: to,
          occurredAt: NOTE.occurredAt,
          actor: NOTE.actor,
          note: NOTE.note,
        });
      }
    });
  }

  it('closed is terminal — no outgoing transitions', () => {
    expect(LR_ALLOWED_TRANSITIONS.closed).toEqual([]);
  });
});

describe('guardLrTransition — every illegal transition is rejected', () => {
  const illegalCases: Array<[LrStatus, LrStatus]> = [];
  for (const from of LR_STATUS_SEQUENCE) {
    for (const to of LR_STATUS_SEQUENCE) {
      const allowed = LR_ALLOWED_TRANSITIONS[from].includes(to);
      if (!allowed) {
        illegalCases.push([from, to]);
      }
    }
  }

  // Sanity: 12 states x 12 states = 144 pairs, 11 legal (the chain) -> 133 illegal.
  it('enumerates the full illegal set (133 of 144 ordered pairs)', () => {
    expect(illegalCases).toHaveLength(133);
  });

  it.each(illegalCases)('rejects %s -> %s', (from, to) => {
    const result = guardLrTransition(from, to, NOTE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/illegal transition/);
    }
  });

  it('rejects self-transitions (every state x itself)', () => {
    for (const status of LR_STATUS_SEQUENCE) {
      const result = guardLrTransition(status, status, NOTE);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects skipping a state (draft -> picked_up)', () => {
    const result = guardLrTransition('draft', 'picked_up', NOTE);
    expect(result.ok).toBe(false);
  });

  it('rejects moving backward (assigned -> draft)', () => {
    const result = guardLrTransition('assigned', 'draft', NOTE);
    expect(result.ok).toBe(false);
  });
});

describe('guardLrTransition — note is required on every transition', () => {
  it('rejects an empty note even on an otherwise legal transition', () => {
    const result = guardLrTransition('draft', 'assigned', { ...NOTE, note: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/note is required/);
    }
  });

  it('rejects a whitespace-only note', () => {
    const result = guardLrTransition('draft', 'assigned', { ...NOTE, note: '   ' });
    expect(result.ok).toBe(false);
  });

  it('an illegal transition is rejected for illegality even when the note is also blank', () => {
    const result = guardLrTransition('draft', 'closed', { ...NOTE, note: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/illegal transition/);
    }
  });
});

/* ──────────────────────────────────────────────────────────────────────────────────────────────
 * TRZ-178 · the billing path. Everything above is the ordinary chain and is untouched: the tests
 * before this line pass exactly as they did, which is the proof that adding the billing path moved
 * nothing for a field or desktop command. What follows pins the new, narrow thing.
 * ────────────────────────────────────────────────────────────────────────────────────────────── */

const invoiceIssued = (invoiceTrigger: LrInvoiceTrigger): LrBilling => ({ reason: 'invoice_issued', invoiceTrigger });
const creditNoteReversal: LrBilling = { reason: 'credit_note_reversal' };

describe('TRZ-178 · the billing edges are closed to the ordinary path', () => {
  it('delivered -> invoiced is refused without a billing reason (a command cannot skip pod_received)', () => {
    const result = guardLrTransition('delivered', 'invoiced', NOTE);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/illegal transition/);
  });

  it.each(['delivered', 'pod_received'] as const)('invoiced -> %s is refused without a billing reason (no command can step back)', (to) => {
    const result = guardLrTransition('invoiced', to, NOTE);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/illegal transition/);
  });

  it('the chain table is exactly what it was: delivered -> pod_received only, invoiced -> closed only', () => {
    expect(LR_ALLOWED_TRANSITIONS.delivered).toEqual(['pod_received']);
    expect(LR_ALLOWED_TRANSITIONS.pod_received).toEqual(['invoiced']);
    expect(LR_ALLOWED_TRANSITIONS.invoiced).toEqual(['closed']);
  });

  it('reachability still follows the chain only: nothing is reachable BACKWARD from invoiced', () => {
    expect([...reachableStatuses('invoiced')].sort()).toEqual(['closed', 'invoiced']);
    expect([...reachableStatuses('delivered')].sort()).toEqual(['closed', 'delivered', 'invoiced', 'pod_received']);
  });

  it('adds no state: every billing edge runs between two of the same twelve values', () => {
    expect(LR_STATUS_SEQUENCE).toHaveLength(12);
    for (const edges of Object.values(LR_BILLING_TRANSITIONS)) {
      for (const e of edges) {
        expect(LR_STATUS_SEQUENCE).toContain(e.from);
        expect(LR_STATUS_SEQUENCE).toContain(e.to);
      }
    }
  });
});

describe('TRZ-178 · invoice_issued', () => {
  it.each(LR_INVOICE_TRIGGERS)('pod_received -> invoiced is legal under invoice.trigger %s, and the record says how', (invoiceTrigger) => {
    const result = guardLrTransition('pod_received', 'invoiced', { ...NOTE, billing: invoiceIssued(invoiceTrigger) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.record.billing).toEqual({ reason: 'invoice_issued', invoiceTrigger });
      expect(result.record).toMatchObject({ fromStatus: 'pod_received', toStatus: 'invoiced', actor: NOTE.actor, note: NOTE.note });
    }
  });

  it('delivered -> invoiced is legal when the tenant bills on delivery', () => {
    const result = guardLrTransition('delivered', 'invoiced', { ...NOTE, billing: invoiceIssued('delivered') });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.record).toMatchObject({ fromStatus: 'delivered', toStatus: 'invoiced' });
  });

  it('delivered -> invoiced is refused for a tenant that bills on POD, and the reason names the trigger', () => {
    const result = guardLrTransition('delivered', 'invoiced', { ...NOTE, billing: invoiceIssued('pod_received') });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/illegal transition/);
      expect(result.reason).toMatch(/invoice\.trigger is "delivered"/);
      expect(result.reason).toMatch(/this tenant: "pod_received"/);
    }
  });

  it('cannot step back: invoiced -> delivered and invoiced -> pod_received are refused under this reason', () => {
    for (const trigger of LR_INVOICE_TRIGGERS) {
      for (const to of ['delivered', 'pod_received'] as const) {
        expect(guardLrTransition('invoiced', to, { ...NOTE, billing: invoiceIssued(trigger) }).ok, `${trigger}: invoiced -> ${to}`).toBe(false);
      }
    }
  });

  it('does not move an LR that is not at the trigger state: no other source reaches invoiced', () => {
    for (const from of LR_STATUS_SEQUENCE) {
      if (from === 'delivered' || from === 'pod_received') continue;
      for (const trigger of LR_INVOICE_TRIGGERS) {
        expect(guardLrTransition(from, 'invoiced', { ...NOTE, billing: invoiceIssued(trigger) }).ok, `${from} -> invoiced`).toBe(false);
      }
    }
  });

  it('does not unlock any other chain edge either (draft -> assigned is not an invoice)', () => {
    expect(guardLrTransition('draft', 'assigned', { ...NOTE, billing: invoiceIssued('delivered') }).ok).toBe(false);
  });
});

describe('TRZ-178 · credit_note_reversal', () => {
  it.each(['delivered', 'pod_received'] as const)('invoiced -> %s is legal, and the record says how', (to) => {
    const result = guardLrTransition('invoiced', to, { ...NOTE, billing: creditNoteReversal });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.record.billing).toEqual({ reason: 'credit_note_reversal' });
  });

  it('cannot move forward: delivered -> invoiced and pod_received -> invoiced are refused under this reason', () => {
    expect(guardLrTransition('delivered', 'invoiced', { ...NOTE, billing: creditNoteReversal }).ok).toBe(false);
    expect(guardLrTransition('pod_received', 'invoiced', { ...NOTE, billing: creditNoteReversal }).ok).toBe(false);
  });

  it('does not unlock invoiced -> closed (a reversal is not a close)', () => {
    expect(guardLrTransition('invoiced', 'closed', { ...NOTE, billing: creditNoteReversal }).ok).toBe(false);
  });

  it('does not reopen a closed LR', () => {
    for (const to of LR_STATUS_SEQUENCE) {
      expect(guardLrTransition('closed', to, { ...NOTE, billing: creditNoteReversal }).ok, `closed -> ${to}`).toBe(false);
    }
  });
});

describe('TRZ-178 · exactly five billing combinations are legal', () => {
  interface Combo { readonly billing: LrBilling; readonly from: LrStatus; readonly to: LrStatus }
  const combos: Combo[] = [];
  for (const from of LR_STATUS_SEQUENCE) {
    for (const to of LR_STATUS_SEQUENCE) {
      for (const trigger of LR_INVOICE_TRIGGERS) combos.push({ billing: invoiceIssued(trigger), from, to });
      combos.push({ billing: creditNoteReversal, from, to });
    }
  }
  const label = (c: Combo): string =>
    `${c.billing.reason}${c.billing.reason === 'invoice_issued' ? `[${c.billing.invoiceTrigger}]` : ''}: ${c.from} -> ${c.to}`;
  const verdicts = combos.map((c) => ({ c, r: guardLrTransition(c.from, c.to, { ...NOTE, billing: c.billing }) }));

  it('enumerates 432 combinations: 12 x 12 x (2 invoice triggers + 1 reversal)', () => {
    expect(combos).toHaveLength(432);
  });

  it('accepts exactly these five, written out here by hand and not derived from the table under test', () => {
    expect(verdicts.filter((v) => v.r.ok).map((v) => label(v.c)).sort()).toEqual([
      'credit_note_reversal: invoiced -> delivered',
      'credit_note_reversal: invoiced -> pod_received',
      'invoice_issued[delivered]: delivered -> invoiced',
      'invoice_issued[delivered]: pod_received -> invoiced',
      'invoice_issued[pod_received]: pod_received -> invoiced',
    ]);
  });

  it('refuses the other 427, each with an "illegal transition" reason', () => {
    const refused = verdicts.filter((v) => !v.r.ok);
    expect(refused).toHaveLength(427);
    for (const v of refused) {
      expect(v.r.ok ? '' : v.r.reason, label(v.c)).toMatch(/^illegal transition/);
    }
  });
});

describe('TRZ-178 · the billing path at run time, where the types are only a promise', () => {
  const cast = (billing: unknown): LrBilling => billing as LrBilling;

  it('there are exactly two reason codes, one per direction, and they are distinct', () => {
    expect([...LR_BILLING_REASONS]).toEqual(['invoice_issued', 'credit_note_reversal']);
    expect(Object.keys(LR_BILLING_TRANSITIONS).sort()).toEqual([...LR_BILLING_REASONS].sort());
  });

  it.each(['rate_error', '', 'constructor', 'toString', '__proto__', 'hasOwnProperty'])('an unknown reason %j is refused, not thrown', (reason) => {
    const result = guardLrTransition('invoiced', 'delivered', { ...NOTE, billing: cast({ reason }) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/unknown billing reason/);
  });

  it.each([undefined, null, 'closed', 7])('an invoice trigger of %j is refused for an invoice issue', (invoiceTrigger) => {
    const result = guardLrTransition('pod_received', 'invoiced', { ...NOTE, billing: cast({ reason: 'invoice_issued', invoiceTrigger }) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/invoice\.trigger must be one of/);
  });

  it('isLrInvoiceTrigger accepts the two supported values and nothing else', () => {
    expect(isLrInvoiceTrigger('delivered')).toBe(true);
    expect(isLrInvoiceTrigger('pod_received')).toBe(true);
    for (const v of ['invoiced', 'Delivered', '', null, undefined, 3, {}]) expect(isLrInvoiceTrigger(v)).toBe(false);
  });

  it('a note is still required on the billing path, and an illegal move is refused for illegality first', () => {
    const blank = guardLrTransition('invoiced', 'delivered', { ...NOTE, note: '  ', billing: creditNoteReversal });
    expect(blank.ok).toBe(false);
    if (!blank.ok) expect(blank.reason).toMatch(/note is required/);
    const both = guardLrTransition('draft', 'closed', { ...NOTE, note: '', billing: creditNoteReversal });
    expect(both.ok).toBe(false);
    if (!both.ok) expect(both.reason).toMatch(/illegal transition/);
  });

  it('the ordinary path records no billing key at all; the billing path records exactly one', () => {
    const ordinary = guardLrTransition('delivered', 'pod_received', NOTE);
    expect(ordinary.ok && 'billing' in ordinary.record).toBe(false);
    const billed = guardLrTransition('invoiced', 'pod_received', { ...NOTE, billing: creditNoteReversal });
    expect(billed.ok && 'billing' in billed.record).toBe(true);
  });
});
