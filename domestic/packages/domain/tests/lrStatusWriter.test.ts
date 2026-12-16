/**
 * TRZ-178 · transitionLrStatus() against a scripted query runner. No database, so this always runs.
 *
 * What it pins is the ORDER and the SHAPE of the three things a status write has to do together:
 * read the row under a lock, ask the guard, write conditionally on what the guard judged. The
 * integration suite (lrBillingPath.integration.test.ts) proves the same behaviour end to end
 * against Postgres through the two finance services; this file is the part that cannot be skipped
 * for want of TRIZEL_TEST_DB.
 */
import { describe, expect, it } from 'vitest';
import type { QueryRunner } from '../src/spendAuthService';
import type { LrBilling, LrStatus } from '../src/lrStateMachine';
import { LrStatusNotFoundError, LrTransitionRefusedError, transitionLrStatus } from '../src/lrStatusWriter';

interface LrRow { lr_number: string; status: string; actor: string | null }

const IDS = { accountId: '11111111-1111-4111-8111-111111111111', lrId: '22222222-2222-4222-8222-222222222222' };
const ACTOR = '33333333-3333-4333-8333-333333333333';
const LR_NUMBER = 'BLIS/MAA/26/000001';
const NOTE = 'Invoice BLI/26-27/000001 issued.';

/** A runner that answers the writer's SELECT with `row` and its UPDATE with `updatedRows` rows, and records every statement. */
function scripted(row: LrRow | null, updatedRows = 1) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const run: QueryRunner = async (sql, params) => {
    calls.push({ sql, params });
    if (/^\s*select\b/i.test(sql)) return { rows: row ? [row] : [] };
    if (/^\s*update\b/i.test(sql)) return { rows: Array.from({ length: updatedRows }, () => ({ id: IDS.lrId })) };
    throw new Error(`unexpected SQL: ${sql}`);
  };
  const updates = () => calls.filter((c) => /^\s*update\b/i.test(c.sql));
  return { run, calls, updates };
}

const lrAt = (status: string, actor: string | null = ACTOR): LrRow => ({ lr_number: LR_NUMBER, status, actor });
const issueOn = (invoiceTrigger: 'delivered' | 'pod_received'): LrBilling => ({ reason: 'invoice_issued', invoiceTrigger });
const reversal: LrBilling = { reason: 'credit_note_reversal' };

describe('TRZ-178 · transitionLrStatus: a legal move', () => {
  it('reads the row under a lock first, then writes once, conditional on the status it judged', async () => {
    const s = scripted(lrAt('delivered'));
    const out = await transitionLrStatus(s.run, { ...IDS, to: 'invoiced', note: NOTE, billing: issueOn('delivered') });

    expect(s.calls).toHaveLength(2);
    expect(s.calls[0]!.sql).toMatch(/\bfor update\b/i);
    expect(s.calls[0]!.params).toEqual([IDS.lrId, IDS.accountId]);
    expect(s.calls[1]!.sql).toMatch(/set status = \$3::public\.lr_status/);
    expect(s.calls[1]!.sql).toMatch(/and status = \$4::public\.lr_status/);
    expect(s.calls[1]!.params).toEqual([IDS.lrId, IDS.accountId, 'invoiced', 'delivered']);

    expect(out).toMatchObject({
      lrNumber: LR_NUMBER, fromStatus: 'delivered', toStatus: 'invoiced', actor: ACTOR, note: NOTE,
      billing: { reason: 'invoice_issued', invoiceTrigger: 'delivered' },
    });
    expect(Number.isNaN(Date.parse(out.occurredAt))).toBe(false);
  });

  it('a reversal moves invoiced back to pod_received', async () => {
    const s = scripted(lrAt('invoiced'));
    const out = await transitionLrStatus(s.run, { ...IDS, to: 'pod_received', note: 'Reversed.', billing: reversal });
    expect(s.updates()).toHaveLength(1);
    expect(s.updates()[0]!.params).toEqual([IDS.lrId, IDS.accountId, 'pod_received', 'invoiced']);
    expect(out.billing).toEqual({ reason: 'credit_note_reversal' });
  });

  it('with no billing path it moves one ordinary chain step and records no billing key', async () => {
    const s = scripted(lrAt('delivered'));
    const out = await transitionLrStatus(s.run, { ...IDS, to: 'pod_received', note: 'POD received.' });
    expect(s.updates()).toHaveLength(1);
    expect('billing' in out).toBe(false);
  });
});

describe('TRZ-178 · transitionLrStatus: a refused move never reaches the table', () => {
  interface Refusal { name: string; status: string; to: LrStatus; billing: LrBilling | undefined; reason: RegExp }
  const REFUSALS: Refusal[] = [
    { name: 'an invoice issue on an LR that is not at the trigger state', status: 'arrived', to: 'invoiced', billing: issueOn('delivered'), reason: /illegal transition/ },
    { name: 'a delivered LR for a tenant that bills on POD', status: 'delivered', to: 'invoiced', billing: issueOn('pod_received'), reason: /invoice\.trigger is "delivered"/ },
    { name: 'a step back on the invoice path', status: 'invoiced', to: 'delivered', billing: issueOn('delivered'), reason: /illegal transition/ },
    { name: 'a forward move on the reversal path', status: 'delivered', to: 'invoiced', billing: reversal, reason: /illegal transition/ },
    { name: 'reopening a closed LR', status: 'closed', to: 'delivered', billing: reversal, reason: /illegal transition/ },
    { name: 'delivered -> invoiced with no billing path at all', status: 'delivered', to: 'invoiced', billing: undefined, reason: /illegal transition/ },
    { name: 'invoiced -> delivered with no billing path at all', status: 'invoiced', to: 'delivered', billing: undefined, reason: /illegal transition/ },
  ];

  it.each(REFUSALS)('refuses $name', async ({ status, to, billing, reason }) => {
    const s = scripted(lrAt(status));
    const attempt = transitionLrStatus(s.run, { ...IDS, to, note: NOTE, ...(billing ? { billing } : {}) });
    await expect(attempt).rejects.toBeInstanceOf(LrTransitionRefusedError);
    await expect(attempt).rejects.toThrow(reason);
    await expect(attempt).rejects.toThrow(new RegExp(`LR ${LR_NUMBER} is ${status}; it cannot become ${to}`));
    expect(s.updates()).toHaveLength(0);
  });

  it('refuses a blank note, and writes nothing', async () => {
    const s = scripted(lrAt('invoiced'));
    await expect(transitionLrStatus(s.run, { ...IDS, to: 'delivered', note: '   ', billing: reversal })).rejects.toThrow(/note is required/);
    expect(s.updates()).toHaveLength(0);
  });

  it('refuses when the session has no authenticated actor, because every transition records who made it', async () => {
    const s = scripted(lrAt('invoiced', null));
    await expect(transitionLrStatus(s.run, { ...IDS, to: 'delivered', note: NOTE, billing: reversal })).rejects.toThrow(/no authenticated actor/);
    expect(s.updates()).toHaveLength(0);
  });

  it('refuses a status it does not know instead of failing inside the table lookup', async () => {
    const s = scripted(lrAt('cancelled'));
    const attempt = transitionLrStatus(s.run, { ...IDS, to: 'invoiced', note: NOTE, billing: issueOn('delivered') });
    await expect(attempt).rejects.toBeInstanceOf(LrTransitionRefusedError);
    await expect(attempt).rejects.toThrow(/not one of the twelve lifecycle states/);
    expect(s.updates()).toHaveLength(0);
  });

  it('an LR the session cannot see is not found, and nothing is written', async () => {
    const s = scripted(null);
    await expect(transitionLrStatus(s.run, { ...IDS, to: 'invoiced', note: NOTE, billing: issueOn('delivered') })).rejects.toBeInstanceOf(LrStatusNotFoundError);
    expect(s.updates()).toHaveLength(0);
  });

  it('a write that changes no row is an error, not a silent success', async () => {
    const s = scripted(lrAt('delivered'), 0);
    const attempt = transitionLrStatus(s.run, { ...IDS, to: 'invoiced', note: NOTE, billing: issueOn('delivered') });
    await expect(attempt).rejects.toBeInstanceOf(LrTransitionRefusedError);
    await expect(attempt).rejects.toThrow(/changed no row/);
  });
});
