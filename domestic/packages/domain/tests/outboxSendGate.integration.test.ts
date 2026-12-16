/**
 * TRZ-202 · the outbox send stage hands an adapter only what the session can record, against the real schema and the real policies.
 *
 * WHAT IS PROVEN. The dispatch gate (dom124: a restrictive UPDATE policy on notification_dispatches that asks for
 * notifications.dispatch) refuses an UPDATE by HIDING the row: the statement changes no row and raises nothing, and a plain SELECT
 * still shows the row. `POST /svc/outbox/run` admits a seat by PERSONA (operations, supervisor), which the database never reads,
 * so a seat whose platform role has drifted from its persona reaches runOutboxOnce, reads a queued dispatch, and (before this
 * change) handed it to the channel adapter, ran an UPDATE that changed nothing, left the row queued, and did the same on every
 * pass. This suite runs the REAL processor as a real seat with RLS in force, with an adapter spy in place of the channel:
 *
 *     ObsA  the seat holds lsp_operations_manager   holds notifications.dispatch   (the role its persona rests on, dom062)
 *     ObsB  the seat holds lsp_management           does NOT hold it                 (a role that has drifted from the persona)
 *
 * and shows, per case: how many times the adapter was called, what the dispatch row looks like afterwards, and what the run
 * reported. SG-01 first states the mechanism on the live policies (a plain read sees the row, a locking read and an UPDATE do not),
 * so no later case can pass for a reason other than the one it is about.
 *
 * TWO CASES SIMULATE ANOTHER ACTOR WHILE THE ADAPTER WORKS (the adapter spy runs a statement as the fixture role: it changes the
 * seat's role, or records the outcome as another run would). The fixture is one transaction, so those statements are visible to
 * the next statement the processor issues, which is all the cases need. A second connection cannot see an uncommitted fixture, so
 * the case that needs one (a row another transaction holds locked) is in demo-api/outboxRunRefusal.integration.test.ts, which uses
 * committed fixtures.
 *
 * FIXTURES ARE THIS FILE'S OWN. Two users and two team accounts are created inside ONE transaction that is rolled back at the end,
 * every test runs inside a savepoint it rolls back, nothing is committed, no seed is read, and the suite runs at clean-room step 7.
 * The events and dispatches are inserted as the fixture's own role; only the processor runs as the seat.
 *
 * Requires TRIZEL_TEST_DB. Skips loudly otherwise.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { Client } from 'pg';
import { runOutboxOnce, DispatchMarkRefusedError, type SessionTx } from '../src/outboxProcessor.js';
import type { AdapterSet, OutboundMessage, SendResult } from '../src/notificationAdapters.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const uuid = () => crypto.randomUUID();

/** The role an `operations` persona rests on: holds notifications.dispatch. */
const RIGHTFUL = 'lsp_operations_manager';
/** Holds none of the permissions dom124 asks for on notification_dispatches. */
const REFUSED = 'lsp_management';

let client: Client;
let seat = '';
const acct = { a: '', b: '' };

interface Hooks { afterWindow?: () => Promise<void> }

/**
 * What the processor gets for a SessionTx here: the seat's role and claims, and NO begin or commit, because the fixture transaction
 * is the transaction. `afterWindow` runs once, as the fixture's own role, right after the call that read the send candidates.
 */
function sessionTx(userId: string, hooks: Hooks = {}): SessionTx {
  let fired = false;
  return async (fn) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    let sawWindow = false;
    try {
      return await fn(async (sql, params) => { if (/row_number\(\) over/.test(sql)) sawWindow = true; return client.query(sql, params as any[]); });
    } finally {
      await client.query(`reset role`);
      if (sawWindow && !fired && hooks.afterWindow) { fired = true; await hooks.afterWindow(); }
    }
  };
}

/** A block of statements run as the seat, RLS in force, with the fixture's own role restored afterwards. */
async function asSeat<T>(fn: () => Promise<T>): Promise<T> {
  await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: seat, role: 'authenticated', aal: 'aal1' })]);
  await client.query(`set role authenticated`);
  try { return await fn(); } finally { await client.query(`reset role`); }
}

const setRole = (account: string, role: string) => client.query(
  `update public.accounts_memberships set account_role = $3 where user_id = $1 and account_id = $2 and account_role <> $3`, [seat, account, role]);

/** One queued in_app dispatch whose event is already processed, so the route stage of a run has nothing to do. */
async function mkDispatch(account: string, over: { status?: string; attempts?: number } = {}): Promise<string> {
  const evId = Number((await client.query(
    `select public.emit_domain_event($1,'lr',$2,'PICKUP_COMPLETED','{}'::jsonb,'web',null,$3) as id`, [account, uuid(), uuid()])).rows[0].id);
  await client.query(`update public.outbox set processed_at = now() where event_id = $1`, [evId]);
  return (await client.query(
    `insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body, attempts)
     values ($1,$2,$2,'PICKUP_COMPLETED','lr',$3,'in_app',$4,'none','milestone',$5,$6::public.dispatch_status,'sg subject','sg body',$7) returning id`,
    [account, evId, uuid(), `sg-${uuid().slice(0, 8)}@x.test`, `sg:${uuid()}`, over.status ?? 'queued', over.attempts ?? 0])).rows[0].id as string;
}

interface State { status: string; attempts: number; sent_at_set: boolean; provider: string | null; provider_message_id: string | null; error: string | null }
const stateOf = async (id: string): Promise<State> => (await client.query(
  `select status::text as status, attempts, sent_at is not null as sent_at_set, provider, provider_message_id, error from public.notification_dispatches where id = $1`, [id])).rows[0];
const UNTOUCHED: State = { status: 'queued', attempts: 0, sent_at_set: false, provider: null, provider_message_id: null, error: null };

/** An adapter set whose in_app and email channels are one spy: it remembers every message and can run a hook, or fail, while it "sends". */
function spy(opts: { onSend?: (m: OutboundMessage) => Promise<void>; fail?: string } = {}) {
  const seen: OutboundMessage[] = [];
  const adapter = {
    provider: 'spy',
    send: async (m: OutboundMessage): Promise<SendResult> => {
      seen.push(m);
      await opts.onSend?.(m);
      if (opts.fail) throw new Error(opts.fail);
      return { provider: 'spy', providerMessageId: `spy-${m.dispatchId}`, acceptedAt: new Date('2026-10-18T00:00:00Z') };
    },
  };
  return { seen, adapters: { email: adapter, in_app: adapter } as unknown as AdapterSet };
}

let dA = '';

d('outbox send stage · an adapter is called only for a dispatch the session can record', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    const mk = async (name: string): Promise<string> =>
      (await client.query(`select tests.create_supabase_user($1, $1 || '@test.com') as id`, [name])).rows[0].id;
    seat = await mk('obs_seat');
    const owner = await mk('obs_owner');
    await client.query(`set local role postgres`);
    for (const [name, key] of [['ObsA', 'a'], ['ObsB', 'b']] as const) {
      await client.query(`select public.create_team_account($1::text, $2::uuid)`, [name, owner]);
      acct[key] = (await client.query(`select makerkit.get_account_id_by_slug($1) as id`, [name.toLowerCase()])).rows[0].id;
    }
    // create_team_account makes its creator the owner; the seat joins both explicitly, with the two roles this suite is about.
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,$3)`, [seat, acct.a, RIGHTFUL]);
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,$3)`, [seat, acct.b, REFUSED]);
    await client.query(`reset role`);
    // The fixture states its own shape before any test reads it.
    const shape = await client.query(
      `select a.name as account, m.account_role from public.accounts_memberships m join public.accounts a on a.id = m.account_id where m.user_id = $1 order by a.name`, [seat]);
    expect(shape.rows.map((r: any) => `${r.account}=${r.account_role}`)).toEqual([`ObsA=${RIGHTFUL}`, `ObsB=${REFUSED}`]);
    const perms = async (role: string) => (await client.query(`select permission::text as p from public.role_permissions where role = $1`, [role])).rows.map((r: any) => r.p as string);
    expect(await perms(RIGHTFUL)).toContain('notifications.dispatch');
    expect(await perms(REFUSED)).not.toContain('notifications.dispatch');
  }, 60_000);
  afterAll(async () => { await client.query('rollback'); await client.end(); });

  // every test starts from the fixture as built, with one fresh queued dispatch on A (B's is made by the cases that need it)
  beforeEach(async () => {
    await client.query('savepoint sg_test');
    dA = await mkDispatch(acct.a);
  });
  afterEach(async () => { await client.query('rollback to savepoint sg_test'); await client.query('release savepoint sg_test'); });

  it('SG-01 · the mechanism, on the live policies: a plain read sees the dispatch, a locking read and an UPDATE are refused where the permission is missing, and nothing is raised', async () => {
    const dB = await mkDispatch(acct.b);
    const plain = (id: string) => asSeat(async () => (await client.query(`select id from public.notification_dispatches where id = $1`, [id])).rowCount);
    const locking = (id: string) => asSeat(async () => (await client.query(`select id from public.notification_dispatches where id = $1 for update skip locked`, [id])).rowCount);
    const update = (id: string) => asSeat(async () => (await client.query(`update public.notification_dispatches set last_modified = last_modified where id = $1`, [id])).rowCount);
    expect([await plain(dA), await locking(dA), await update(dA)], 'A: the seat holds the permission').toEqual([1, 1, 1]);
    expect([await plain(dB), await locking(dB), await update(dB)], 'B: the seat does not').toEqual([1, 0, 0]);
  });

  it('SG-02 · a seat the gate refuses SENDS NOTHING: the adapter is not called, the dispatch is untouched, and the run reports nothing sent', async () => {
    await setRole(acct.a, REFUSED);
    const a = spy();
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen, 'the channel adapter was handed a dispatch the seat cannot record').toEqual([]);
    expect(await stateOf(dA)).toEqual(UNTOUCHED);
    expect([s.sent, s.failed, s.held, s.unclaimed, s.passes]).toEqual([0, 0, 0, 1, 1]);
  });

  it('SG-03 · and it stays that way on every further run (before this change each run handed the dispatch to the adapter once per pass, twenty times)', async () => {
    await setRole(acct.a, REFUSED);
    const a = spy();
    for (let run = 1; run <= 3; run++) {
      const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
      expect(s.sent, `run ${run}`).toBe(0);
    }
    expect(a.seen).toEqual([]);
    expect(await stateOf(dA)).toEqual(UNTOUCHED);
  });

  it('SG-04 · a failing adapter is never called for such a seat, so no attempt is burnt and no failure is written (before: called on every pass, the failed mark hidden, attempts stuck at 0)', async () => {
    await setRole(acct.a, REFUSED);
    const a = spy({ fail: '550 mailbox unavailable' });
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen).toEqual([]);
    expect(await stateOf(dA)).toEqual(UNTOUCHED);
    expect([s.failed, s.sent]).toEqual([0, 0]);
  });

  it('SG-05 · the rightful seat then sends it ONCE: one adapter call, one recorded send, and a second run finds nothing to do', async () => {
    await setRole(acct.a, REFUSED);
    await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: spy().adapters });   // refused: nothing happens
    await setRole(acct.a, RIGHTFUL);
    const a = spy();
    const first = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen.map((m) => m.dispatchId)).toEqual([dA]);
    expect(await stateOf(dA)).toMatchObject({ status: 'sent', attempts: 1, sent_at_set: true, provider: 'spy', provider_message_id: `spy-${dA}`, error: null });
    expect(first.sent).toBe(1);
    const second = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen.map((m) => m.dispatchId), 'sent again').toEqual([dA]);
    expect([second.sent, second.unclaimed]).toEqual([0, 0]);
  });

  it('SG-06 · the choice is per dispatch, not per run: a seat allowed on A and refused on B sends A\'s and leaves B\'s exactly as it was', async () => {
    const dB = await mkDispatch(acct.b);
    const a = spy();
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen.map((m) => m.dispatchId)).toEqual([dA]);
    expect(await stateOf(dA)).toMatchObject({ status: 'sent', attempts: 1 });
    expect(await stateOf(dB)).toEqual(UNTOUCHED);
    expect([s.sent, s.unclaimed]).toEqual([1, 1]);
  });

  it('SG-07 · the permission is lost WHILE the adapter works: the sent mark changes no row and the dispatch is still queued, so the run stops loudly and says the message may have left', async () => {
    const a = spy({ onSend: async () => { await setRole(acct.a, REFUSED); } });
    const err = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters }).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchMarkRefusedError);
    expect(err).toMatchObject({ dispatchId: dA, wanted: 'sent', found: 'queued' });
    expect(String(err.message)).toContain('may have left');
    expect(a.seen.filter((m) => m.dispatchId === dA)).toHaveLength(1);
    expect(await stateOf(dA), 'a send that could not be recorded must not look recorded').toEqual(UNTOUCHED);
  });

  it('SG-08 · the same for a failing send: the failed mark is hidden, the dispatch is still queued, and the run stops instead of counting a failure it did not record', async () => {
    const a = spy({ fail: '550 mailbox unavailable', onSend: async () => { await setRole(acct.a, REFUSED); } });
    const err = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters }).catch((e) => e);
    expect(err).toBeInstanceOf(DispatchMarkRefusedError);
    expect(err).toMatchObject({ dispatchId: dA, wanted: 'failed', found: 'queued' });
    expect(await stateOf(dA)).toEqual(UNTOUCHED);
  });

  it('SG-09 · another run records the send first: this run\'s mark matches nothing, the re-read finds a settled dispatch, and the run neither fails nor overwrites it', async () => {
    const a = spy({ onSend: async (m) => {
      await client.query(`update public.notification_dispatches set status='sent', sent_at=now(), attempts=1, provider='other_run' where id = $1`, [m.dispatchId]);
    } });
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: a.adapters });
    expect(s.sent).toBe(1);
    expect(await stateOf(dA), 'what the other run recorded stands: not overwritten, attempts not counted twice').toMatchObject({ status: 'sent', attempts: 1, provider: 'other_run' });
  });

  it('SG-10 · another run records it between the candidate read and the lock: it is not sent again', async () => {
    const a = spy();
    const hooks: Hooks = { afterWindow: async () => {
      await client.query(`update public.notification_dispatches set status='sent', sent_at=now(), attempts=1, provider='other_run' where id = $1`, [dA]);
    } };
    const s = await runOutboxOnce(sessionTx(seat, hooks), { accountId: acct.a, adapters: a.adapters });
    expect(a.seen.filter((m) => m.dispatchId === dA), 'sent again').toEqual([]);
    expect(await stateOf(dA)).toMatchObject({ status: 'sent', attempts: 1, provider: 'other_run' });
    expect(s.unclaimed).toBe(1);
  });

  it('SG-10b · another run burns the last attempt between the candidate read and the lock: it is not sent a further time', async () => {
    const failing = await mkDispatch(acct.a, { status: 'failed', attempts: 2 });
    const a = spy();
    const hooks: Hooks = { afterWindow: async () => {
      await client.query(`update public.notification_dispatches set attempts = 3, provider = 'other_run' where id = $1`, [failing]);
    } };
    await runOutboxOnce(sessionTx(seat, hooks), { accountId: acct.a, adapters: a.adapters, maxSendAttempts: 3 });
    expect(a.seen.filter((m) => m.dispatchId === failing), 'sent a fourth time').toEqual([]);
    expect(await stateOf(failing)).toMatchObject({ status: 'failed', attempts: 3, provider: 'other_run' });
  });

  it('SG-11 · the other two stages of the same run are inert for a refused seat (measured, not assumed): no outbox row is claimed and no pre-alert is finalised; the rightful seat moves both', async () => {
    // ROUTE has one unprocessed outbox row to claim (an LR_CREATED event, which the engine routes nowhere, so a claim marks it processed).
    const route = Number((await client.query(
      `select public.emit_domain_event($1,'lr',$2,'LR_CREATED','{}'::jsonb,'web',null,$3) as id`, [acct.a, uuid(), uuid()])).rows[0].id);
    // FINALISE has one generated pre-alert whose only dispatch is already sent.
    const ms = (await client.query(`insert into public.master_shipments (account_id) values ($1) returning id`, [acct.a])).rows[0].id as string;
    const pa = (await client.query(
      `insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body, correlation_id)
       values ($1,$2,'098-00000001',$3,'sg pre-alert','sg body',$4) returning id`, [acct.a, ms, `PA/SG/${uuid().slice(0, 6)}`, uuid()])).rows[0].id as string;
    const evId = Number((await client.query(`select event_id from public.notification_dispatches where id = $1`, [dA])).rows[0].event_id);
    await client.query(
      `insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, pre_alert_id, channel, recipient, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body, attempts, sent_at, provider)
       values ($1,$2,$2,'PRE_ALERT_GENERATED','master_shipment',$3,$4,'in_app','agent@x.test','destination_agent','pre_alert',$5,'sent','sg pre-alert','sg body',1,now(),'in_app')`, [acct.a, evId, ms, pa, `sg-pa:${uuid()}`]);
    const view = async () => ({
      routeRowProcessed: (await client.query(`select processed_at is not null as p from public.outbox where event_id = $1`, [route])).rows[0].p as boolean,
      preAlert: (await client.query(`select status from public.pre_alerts where id = $1`, [pa])).rows[0].status as string,
      sentEvents: (await client.query(`select count(*)::int as n from public.domain_events where account_id = $1 and event_type = 'PRE_ALERT_SENT'`, [acct.a])).rows[0].n as number,
    });

    await setRole(acct.a, REFUSED);
    const refused = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: spy().adapters });
    expect([refused.claimed, refused.preAlertSentEmitted]).toEqual([0, 0]);
    expect(await view()).toEqual({ routeRowProcessed: false, preAlert: 'generated', sentEvents: 0 });

    await setRole(acct.a, RIGHTFUL);
    const rightful = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, adapters: spy().adapters });
    expect(rightful.claimed).toBeGreaterThanOrEqual(1);
    expect(rightful.preAlertSentEmitted).toBe(1);
    expect(await view()).toEqual({ routeRowProcessed: true, preAlert: 'sent', sentEvents: 1 });
  });
});
