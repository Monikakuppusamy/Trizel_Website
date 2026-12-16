/**
 * TRZ-202 · the send stage hands an adapter only a dispatch its session can record, and reads the result of recording it.
 *
 * THE DEFECT. A restrictive write gate (dom124: notifications.dispatch on notification_dispatches) refuses an UPDATE by HIDING the
 * row: the statement changes no row and raises nothing. The send stage picked its candidates with a plain SELECT, called the
 * channel adapter (the external effect), and only then ran an UPDATE whose result it never read. For a session the gate hides the
 * rows from, the adapter was called, the UPDATE changed nothing, the row stayed queued, and the next pass called the adapter again.
 *
 * WHAT THIS FILE IS. A pure test, no database: it runs `sendPass` against a small in-memory model of the table that behaves the
 * way the real table behaves for the four statements the pass issues (the window select, the lock probe, the two outcome
 * UPDATEs and the re-read), including a set of rows the "gate" hides from the UPDATE and from a locking read but not from a plain
 * SELECT. It proves the pass's LOGIC. That the real gate hides those rows from those statements is proved against Postgres by
 * outboxSendGate.integration.test.ts (in-process, adapter spy) and demo-api/outboxRunRefusal.integration.test.ts (over HTTP).
 *
 * SP-06 and SP-07 read the SQL text, because a statement that names its predicates cannot be seen in an outcome when the model
 * already applies them; they are labelled as such. SP-05d and SP-05e likewise drive the pass with a probe whose answer comes
 * from the model, which applies the status and attempts predicates itself: they pin what the PASS does with a candidate the
 * probe drops, not the predicates in the SQL. Those are pinned by SP-06 here and, against Postgres, by SG-10 and SG-10b.
 */
import { describe, it, expect } from 'vitest';
import { sendPass, DispatchMarkRefusedError, type RunSummary } from '../src/outboxProcessor.js';
import type { AdapterSet, OutboundMessage, SendResult } from '../src/notificationAdapters.js';

type Status = 'queued' | 'sent' | 'failed' | 'skipped';
interface Row {
  id: string; account_id: string; channel: string; recipient: string; recipient_name: string | null;
  rendered_subject: string; rendered_body: string; template_name: string | null; template_language: string | null;
  template_variables: unknown; status: Status; attempts: number; created_at: number; provider: string | null; error: string | null;
}
const ACC = '00000000-0000-4000-8000-0000000000a1';
let clock = 0;
const row = (id: string, over: Partial<Row> = {}): Row => ({
  id, account_id: ACC, channel: 'in_app', recipient: `${id}@x.test`, recipient_name: null, rendered_subject: `s ${id}`, rendered_body: `b ${id}`,
  template_name: null, template_language: null, template_variables: null, status: 'queued', attempts: 0, created_at: ++clock, provider: null, error: null, ...over,
});

/**
 * The table, as the pass sees it through a SessionTx. `hidden` rows are shown by a plain SELECT and refused by the lock probe and by
 * both UPDATEs (what the dispatch gate does to a seat without notifications.dispatch); `locked` rows are held by another run, so
 * the probe skips them; `gone` rows cannot be read at all. Every statement is recorded.
 */
function model(rows: Row[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const hidden = new Set<string>(), locked = new Set<string>(), gone = new Set<string>();
  const issued: Array<{ sql: string; params: unknown[] }> = [];
  const sendable = (r: Row, max: number) => (r.status === 'queued' || r.status === 'failed') && r.attempts < max;
  let breakNextSentUpdate: Error | null = null;
  const run = async (sql: string, params: unknown[]): Promise<{ rows: any[] }> => {
    const s = sql.trim();
    issued.push({ sql: s, params });
    if (/row_number\(\) over/.test(s)) {
      const [max, perChannel] = params as [number, number];
      const per = new Map<string, number>();
      return { rows: [...byId.values()].filter((r) => !gone.has(r.id) && sendable(r, max)).sort((a, b) => a.created_at - b.created_at)
        .filter((r) => { const n = (per.get(r.channel) ?? 0) + 1; per.set(r.channel, n); return n <= perChannel; }) };
    }
    if (/for update skip locked/.test(s)) {
      const [ids, max] = params as [string[], number];
      return { rows: ids.map((id) => byId.get(id)!).filter((r) => r && !gone.has(r.id) && sendable(r, max) && !hidden.has(r.id) && !locked.has(r.id))
        .sort((a, b) => a.created_at - b.created_at).map((r) => ({ id: r.id })) };
    }
    const mark = /^update public\.notification_dispatches set status='(sent|failed)'/.exec(s);
    if (mark) {
      if (mark[1] === 'sent' && breakNextSentUpdate) { const e = breakNextSentUpdate; breakNextSentUpdate = null; throw e; }
      const r = byId.get(params[0] as string);
      if (!r || gone.has(r.id) || hidden.has(r.id) || (r.status !== 'queued' && r.status !== 'failed')) return { rows: [] };
      r.status = mark[1] as Status; r.attempts += 1;
      if (mark[1] === 'sent') r.provider = params[2] as string; else { r.error = params[1] as string; r.provider = params[2] as string; }
      return { rows: [{ id: r.id }] };
    }
    if (/^select status::text as status from public\.notification_dispatches where id = \$1/.test(s)) {
      const r = byId.get(params[0] as string);
      return { rows: !r || gone.has(r.id) ? [] : [{ status: r.status }] };
    }
    throw new Error(`the model has no answer for: ${s.slice(0, 90)}`);
  };
  return {
    tx: (async (fn: any) => fn(run)) as any, issued, byId, hidden, locked, gone,
    updates: () => issued.filter((i) => i.sql.startsWith('update public.notification_dispatches')),
    breakSentUpdateOnce: (e: Error) => { breakNextSentUpdate = e; },
  };
}

const summary = (): RunSummary => ({
  passes: 0, claimed: 0, processed: 0, deadLettered: 0, unrouted: 0, preAlertsCreated: 0, dispatchesCreated: 0, skippedCreated: 0,
  sent: 0, failed: 0, held: 0, heldReasons: [], unclaimed: 0, preAlertSentEmitted: 0, errors: [],
});

/** An in_app adapter that remembers every message it was handed and can run a hook while it "sends". */
function spy(onSend?: (m: OutboundMessage) => void | Promise<void>, fail?: string) {
  const seen: OutboundMessage[] = [];
  const adapter = {
    provider: 'spy',
    send: async (m: OutboundMessage): Promise<SendResult> => {
      seen.push(m);
      await onSend?.(m);
      if (fail) throw new Error(fail);
      return { provider: 'spy', providerMessageId: `spy-${m.dispatchId}`, acceptedAt: new Date(0) };
    },
  };
  return { seen, set: { email: adapter, in_app: adapter } as unknown as AdapterSet };
}

describe('send pass · an adapter is called only for a dispatch this session can record (TRZ-202)', () => {
  it('SP-01 nothing queued: the window is the only statement, so there is no lock probe and no adapter', async () => {
    const t = model([]); const a = spy(); const s = summary();
    expect(await sendPass(t.tx, a.set, 3, s)).toBe(0);
    expect(t.issued).toHaveLength(1);
    expect(a.seen).toEqual([]);
    expect(s.unclaimed).toBe(0);
  });

  it('SP-02 a dispatch the gate hides from the session is NOT handed to the adapter, nothing is written, and it is counted', async () => {
    const t = model([row('d-1')]); t.hidden.add('d-1'); const a = spy(); const s = summary();
    const attempted = await sendPass(t.tx, a.set, 3, s);
    expect(a.seen, 'the adapter was handed a dispatch the session cannot record').toEqual([]);
    expect(t.updates(), 'no UPDATE at all').toEqual([]);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'queued', attempts: 0, provider: null });
    expect([s.sent, s.failed, s.held, s.unclaimed]).toEqual([0, 0, 0, 1]);
    expect(attempted, 'a dispatch left alone is not progress, so it cannot keep a run looping').toBe(0);
  });

  it('SP-03 the choice is per dispatch: the one it cannot record is skipped and the others still go', async () => {
    const t = model([row('d-1'), row('d-2'), row('d-3')]); t.hidden.add('d-2'); const a = spy(); const s = summary();
    expect(await sendPass(t.tx, a.set, 3, s)).toBe(2);
    expect(a.seen.map((m) => m.dispatchId)).toEqual(['d-1', 'd-3']);
    expect(['d-1', 'd-2', 'd-3'].map((id) => t.byId.get(id)!.status)).toEqual(['sent', 'queued', 'sent']);
    expect([s.sent, s.unclaimed]).toEqual([2, 1]);
  });

  it('SP-04 a failing adapter is never called for a dispatch the session cannot record, so no attempt is ever burnt on it', async () => {
    const t = model([row('d-1')]); t.hidden.add('d-1'); const a = spy(undefined, '550 mailbox unavailable'); const s = summary();
    for (let pass = 0; pass < 5; pass++) await sendPass(t.tx, a.set, 3, s);
    expect(a.seen).toEqual([]);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'queued', attempts: 0, error: null });
    expect(s.failed).toBe(0);
  });

  it('SP-05 a dispatch it cannot claim is counted ONCE however many passes see it, and never as progress', async () => {
    const t = model([row('d-1')]); t.hidden.add('d-1'); const a = spy(); const s = summary(); const unclaimed = new Set<string>();
    for (let pass = 0; pass < 4; pass++) expect(await sendPass(t.tx, a.set, 3, s, 200, new Set(), unclaimed)).toBe(0);
    expect(s.unclaimed).toBe(1);
  });

  it('SP-05b ...and when a later pass can claim it, it is sent and no longer counted as left alone', async () => {
    const t = model([row('d-1')]); t.locked.add('d-1'); const a = spy(); const s = summary(); const unclaimed = new Set<string>();
    expect(await sendPass(t.tx, a.set, 3, s, 200, new Set(), unclaimed)).toBe(0);
    expect(s.unclaimed).toBe(1);
    t.locked.delete('d-1');                                   // the other run committed
    expect(await sendPass(t.tx, a.set, 3, s, 200, new Set(), unclaimed)).toBe(1);
    expect([s.sent, s.unclaimed]).toEqual([1, 0]);
    expect(t.byId.get('d-1')!.status).toBe('sent');
  });

  it('SP-05c a dispatch another run holds is skipped, not waited for and not sent', async () => {
    const t = model([row('d-1'), row('d-2')]); t.locked.add('d-1'); const a = spy(); const s = summary();
    await sendPass(t.tx, a.set, 3, s);
    expect(a.seen.map((m) => m.dispatchId)).toEqual(['d-2']);
    expect(s.unclaimed).toBe(1);
  });

  /** A transaction over the model that runs `hook` once, right after the window read has been served: what another run would do in between. */
  const afterWindow = (t: ReturnType<typeof model>, hook: () => void) => {
    let fired = false;
    return (async (fn: any) => t.tx(async (q: any) => fn(async (sql: string, p: unknown[]) => {
      const out = await q(sql, p);
      if (!fired && /row_number\(\) over/.test(sql)) { fired = true; hook(); }
      return out;
    }))) as any;
  };

  it('SP-05d a dispatch another run recorded between the window read and the lock probe is not sent again', async () => {
    const t = model([row('d-1')]); const a = spy(); const s = summary();
    await sendPass(afterWindow(t, () => { const r = t.byId.get('d-1')!; r.status = 'sent'; r.attempts = 1; r.provider = 'other_run'; }), a.set, 3, s);
    expect(a.seen, 'sent again').toEqual([]);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'sent', attempts: 1, provider: 'other_run' });
  });

  it('SP-05e a dispatch whose last attempt another run burnt between the window read and the lock probe is not sent a further time (the model applies the predicate; SG-10b pins it in SQL)', async () => {
    const t = model([row('d-1', { status: 'failed', attempts: 2 })]); const a = spy(); const s = summary();
    await sendPass(afterWindow(t, () => { const r = t.byId.get('d-1')!; r.attempts = 3; r.provider = 'other_run'; }), a.set, 3, s);
    expect(a.seen, 'sent a fourth time').toEqual([]);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'failed', attempts: 3 });
    expect(s.unclaimed).toBe(1);
  });

  it('SP-06 (reads the SQL) the lock probe asks about exactly the candidates, locks FOR UPDATE SKIP LOCKED, and repeats the status and attempts predicates', async () => {
    const t = model([row('d-1'), row('d-2')]); const a = spy(); const s = summary();
    await sendPass(t.tx, a.set, 4, s);
    const probe = t.issued.find((i) => /for update skip locked/.test(i.sql))!;
    expect(probe, 'no lock probe was issued').toBeTruthy();
    expect(probe.params).toEqual([['d-1', 'd-2'], 4]);
    expect(probe.sql).toMatch(/where id = any\(\$1::uuid\[\]\)/);
    expect(probe.sql).toMatch(/status in \('queued','failed'\)/);
    expect(probe.sql).toMatch(/and attempts < \$2\s+order by created_at, id/);   // anchored: a weakened `attempts < $2 + 100` must not match
    expect(probe.sql).toMatch(/for update skip locked\s*$/);
    // and it runs BEFORE the first adapter call: the statement order is window, probe, then the outcome UPDATEs
    expect(t.issued.map((i) => (/row_number/.test(i.sql) ? 'window' : /for update skip locked/.test(i.sql) ? 'probe' : 'update'))).toEqual(['window', 'probe', 'update', 'update']);
  });

  it('SP-07 (reads the SQL) both outcome UPDATEs end in `returning id`, which is what lets the pass read their result', async () => {
    const t = model([row('d-ok'), row('d-bad')]); const s = summary();
    const seenBy = new Map<string, string>();
    const adapter = { provider: 'spy', send: async (m: OutboundMessage) => { if (m.dispatchId === 'd-bad') throw new Error('refused by the provider'); return { provider: 'spy', providerMessageId: 'x', acceptedAt: new Date(0) }; } };
    await sendPass(t.tx, { email: adapter, in_app: adapter } as unknown as AdapterSet, 3, s);
    for (const u of t.updates()) seenBy.set(/status='sent'/.test(u.sql) ? 'sent' : 'failed', u.sql);
    expect([...seenBy.keys()].sort()).toEqual(['failed', 'sent']);
    for (const sql of seenBy.values()) expect(sql).toMatch(/where id=\$1 and status in \('queued','failed'\) returning id$/);
  });

  it('SP-08 the sent mark changes no row and the dispatch is still queued: the run stops with DispatchMarkRefusedError and does not count a send it could not record', async () => {
    const t = model([row('d-1'), row('d-2')]); const s = summary();
    const a = spy(() => { t.hidden.add('d-1'); });          // the seat loses the permission while the adapter works
    const err = await sendPass(t.tx, a.set, 3, s).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchMarkRefusedError);
    expect(err).toMatchObject({ dispatchId: 'd-1', wanted: 'sent', found: 'queued' });
    expect(String(err.message)).toContain('changed 0 rows, not 1');
    expect(String(err.message)).toContain('may have left');
    expect(a.seen.map((m) => m.dispatchId), 'the run must stop at a recording it could not make, not carry on to d-2').toEqual(['d-1']);
    expect(s.sent).toBe(0);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'queued', attempts: 0 });
    expect(t.updates().some((u) => /status='failed'/.test(u.sql)), 'a refused recording was written down as a failed send').toBe(false);
  });

  it('SP-09 the failed mark changes no row and the dispatch is still queued: the same refusal, naming the failed mark', async () => {
    const t = model([row('d-1')]); const s = summary();
    const a = spy(() => { t.hidden.add('d-1'); }, '550 mailbox unavailable');
    const err = await sendPass(t.tx, a.set, 3, s).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchMarkRefusedError);
    expect(err).toMatchObject({ dispatchId: 'd-1', wanted: 'failed', found: 'queued' });
    expect(String(err.message)).toContain('failure is not recorded');
    expect(s.failed).toBe(0);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'queued', attempts: 0, error: null });
  });

  it('SP-09b a dispatch that is already failed and still hidden is the same refusal (found: failed)', async () => {
    const t = model([row('d-1', { status: 'failed', attempts: 1 })]); const s = summary();
    const a = spy(() => { t.hidden.add('d-1'); });
    const err = await sendPass(t.tx, a.set, 3, s).catch((e) => e);
    expect(err).toMatchObject({ dispatchId: 'd-1', wanted: 'sent', found: 'failed' });
  });

  it('SP-10 another run recorded the outcome first: the mark matches nothing, the re-read finds a settled dispatch, and the run goes on', async () => {
    const t = model([row('d-1'), row('d-2')]); const s = summary();
    const a = spy((m) => { if (m.dispatchId === 'd-1') { const r = t.byId.get('d-1')!; r.status = 'sent'; r.attempts = 1; r.provider = 'other_run'; } });
    await expect(sendPass(t.tx, a.set, 3, s)).resolves.toBe(2);
    expect(a.seen.map((m) => m.dispatchId)).toEqual(['d-1', 'd-2']);
    expect(t.byId.get('d-1'), 'this run must not overwrite or double count what the other run recorded').toMatchObject({ status: 'sent', attempts: 1, provider: 'other_run' });
    expect(t.byId.get('d-2')!.status).toBe('sent');
    expect(s.sent, 'sent counts what this run\'s adapters accepted').toBe(2);
  });

  it('SP-11 the same for a failed send: another run settled the dispatch first, so the unrecorded failure is not an error', async () => {
    const t = model([row('d-1')]); const s = summary();
    const a = spy(() => { const r = t.byId.get('d-1')!; r.status = 'sent'; r.attempts = 1; r.provider = 'other_run'; }, '550 mailbox unavailable');
    await expect(sendPass(t.tx, a.set, 3, s)).resolves.toBe(1);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'sent', attempts: 1, provider: 'other_run' });
    expect([s.failed, s.sent], 'the counters say what this run\'s adapter answered, not what the row ended up saying').toEqual([1, 0]);
  });

  it('SP-12 the mark changes no row and the dispatch can no longer be read: it cannot be shown that another run recorded it, so the run stops (found: null)', async () => {
    const t = model([row('d-1')]); const s = summary();
    const a = spy(() => { t.gone.add('d-1'); });
    const err = await sendPass(t.tx, a.set, 3, s).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchMarkRefusedError);
    expect(err).toMatchObject({ dispatchId: 'd-1', found: null });
    expect(String(err.message)).toContain('can no longer be read');
  });

  it('SP-13 a database error while recording a send reaches the caller as itself and is NOT written down as a failed send', async () => {
    const t = model([row('d-1')]); const s = summary(); const a = spy();
    t.breakSentUpdateOnce(new Error('connection reset by peer'));
    await expect(sendPass(t.tx, a.set, 3, s)).rejects.toThrow('connection reset by peer');
    expect(a.seen).toHaveLength(1);
    expect(t.updates().some((u) => /status='failed'/.test(u.sql))).toBe(false);
    expect(s.failed).toBe(0);
    expect(t.byId.get('d-1')).toMatchObject({ status: 'queued', attempts: 0 });
  });

  it('SP-14 the rightful session: every candidate is sent once, recorded once, and a second pass has nothing to do', async () => {
    const t = model([row('d-1'), row('d-2'), row('d-3')]); const a = spy(); const s = summary();
    expect(await sendPass(t.tx, a.set, 3, s)).toBe(3);
    expect(await sendPass(t.tx, a.set, 3, s)).toBe(0);
    expect(a.seen).toHaveLength(3);
    expect(['d-1', 'd-2', 'd-3'].map((id) => t.byId.get(id)!.attempts)).toEqual([1, 1, 1]);
    expect([s.sent, s.failed, s.held, s.unclaimed]).toEqual([3, 0, 0, 0]);
  });
});
