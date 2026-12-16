/**
 * TRZ-202 · POST /svc/outbox/run, for a seat the route admits and the dispatch gate refuses. Black-box over HTTP against a
 * running demo API (TRIZEL_API_BASE) on the database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB), with Postgres peeks as
 * the superuser for what the API will not say.
 *
 * THE DEFECT. The route admits a seat by PERSONA (operations, supervisor), which the database never reads. The processor behind it
 * asserted no permission: its send stage picked the queued dispatches with a plain SELECT, called the channel adapter, and only
 * then ran the UPDATE that records the send, discarding its result. The dispatch gate (dom124: notifications.dispatch) refuses that
 * UPDATE by HIDING the row, so for a seat whose platform role had drifted from its persona the statement changed no row and
 * raised nothing. Measured on the base (fd2e428, 18 Oct 2026, 16:51 IST) with a seat whose persona is `operations` and whose
 * role was moved to lsp_management, one queued in_app dispatch: HTTP 200 with `sent` at 20 per run (one adapter call per
 * pass), the dispatch still queued with attempts 0 after each run; with the role put back, `sent` 1 and the dispatch sent. With
 * a real email or WhatsApp adapter the twenty would be twenty messages.
 *
 * WHAT IT ASSERTS. The route now asks for notifications.dispatch itself (the founder's decision on TRZ-202, its own commit): a seat
 * it admits by persona and the gate refuses gets HTTP 403 naming the permission, before anything is claimed, and the dispatch is
 * byte for byte as it was, run after run; the rightful seat then sends it once; and a dispatch another transaction holds locked is
 * skipped, not waited for and not sent (the lock probe's SKIP LOCKED). The processor's OWN refusal of a seat the gate hides
 * (nothing sent, the queue reported as `unclaimed`) no longer shows over this route for a drifted seat, because the route stops it
 * first; outboxSendGate.integration.test.ts runs it against the same policies, in process, with an adapter spy, which also
 * covers what cannot be spied on over HTTP (the server builds its own adapters).
 *
 * THE FIXTURE is a private tenant, like commandWriteRefusal.integration.test.ts: two users, one team account provisioned like the
 * demo tenants, one seat with persona `operations` whose ROLE is moved with an UPDATE of accounts_memberships (that is what makes
 * it drift), and one queued in_app dispatch whose event is already processed, so the route stage of a run has nothing to do.
 * Everything is removed in afterAll by deleting the account and the two users. The seeded seats are never re-seated.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2', 'content-type': 'application/json' };
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** The role an `operations` persona rests on (dom062): holds notifications.dispatch. */
const RIGHTFUL = 'lsp_operations_manager';
/** Holds none of the permissions dom124 asks for on notification_dispatches. */
const REFUSED = 'lsp_management';

const sfx = randomUUID().slice(0, 8);
let acct: string, owner: string, seatUser: string, token: string, lr: string, disp: string;

/** Move the seat's platform role. kit.prevent_memberships_update refuses an UPDATE that leaves the role unchanged, so skip that case. */
const setRole = (role: string) => withDb((pg) => pg.query(
  `update public.accounts_memberships set account_role = $3 where user_id = $1 and account_id = $2 and account_role <> $3`, [seatUser, acct, role]));

async function run(): Promise<{ status: number; json: any }> {
  const r = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: { ...V, authorization: `Bearer ${token}` }, body: '{}', signal: AbortSignal.timeout(10_000) });
  return { status: r.status, json: await r.json() };
}

/** One queued in_app dispatch whose event is already processed. */
const mkDispatch = () => withDb(async (pg) => {
  const ev = Number((await pg.query(`select public.emit_domain_event($1,'lr',$2,'PICKUP_COMPLETED','{}'::jsonb,'system',null,null) as id`, [acct, lr])).rows[0].id);
  await pg.query(`update public.outbox set processed_at = now() where event_id = $1`, [ev]);
  return (await pg.query(
    `insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body, attempts)
     values ($1,$2,$2,'PICKUP_COMPLETED','lr',$3,'in_app','ops@ror.test','none','milestone',$4,'queued','ROR subject','ROR body',0) returning id`,
    [acct, ev, lr, `ror:${randomUUID()}`])).rows[0].id as string;
});

interface State { status: string; attempts: number; sent_at_set: boolean; provider: string | null; provider_message_id: string | null; error: string | null }
const stateOf = (id: string) => withDb(async (pg) => (await pg.query(
  `select status::text as status, attempts, sent_at is not null as sent_at_set, provider, provider_message_id, error from public.notification_dispatches where id = $1`, [id])).rows[0] as State);
const UNTOUCHED: State = { status: 'queued', attempts: 0, sent_at_set: false, provider: null, provider_message_id: null, error: null };

d('TRZ-202 · POST /svc/outbox/run for a seat the dispatch gate refuses sends nothing, and the rightful seat sends it once', () => {
  beforeAll(async () => {
    await withDb(async (pg) => {
      const user = async (name: string) => (await pg.query(`select tests.create_supabase_user($1, $2) as id`, [`ror_${name}_${sfx}`, `ror_${name}_${sfx}@svaan.local`])).rows[0].id as string;
      owner = await user('owner'); seatUser = await user('seat');
      await pg.query(`select public.create_team_account($1::text, $2::uuid)`, [`ROR ${sfx}`, owner]);
      acct = (await pg.query(`select id from public.accounts where primary_owner_user_id = $1 and not is_personal_account`, [owner])).rows[0].id;
      await pg.query(`select public.trz_provision_tenant($1)`, [acct]);
      // membership first, persona second: dom062's trigger then has a role to check the persona against
      await pg.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, $3)`, [seatUser, acct, RIGHTFUL]);
      await pg.query(
        `insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash) values ($1, $2, 'operations', 'ROR seat', $3, $4)`,
        [acct, seatUser, `ror_seat_${sfx}`, sha256('ror')]);
      lr = (await pg.query(
        `insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, status, declared_pieces, gross_weight_declared)
         values ($1,$2,'ROR Shipper','ROR Receiver','picked_up',2,50) returning id`, [acct, `ROR/${sfx}/1`])).rows[0].id;
    });
    const login = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: V, body: JSON.stringify({ username: `ror_seat_${sfx}`, password: 'ror' }) });
    expect(login.status).toBe(200);
    const j = await login.json();
    expect(j.persona).toBe('operations'); expect(j.account_id).toBe(acct);
    token = j.access_token;
  });

  afterAll(async () => {
    if (!acct) return;
    await withDb(async (pg) => {
      await pg.query(`delete from public.house_records where account_id = $1`, [acct]);
      await pg.query(`delete from public.accounts where id = $1`, [acct]);
      await pg.query(`delete from auth.users where id = any($1::uuid[])`, [[owner, seatUser]]);
    });
  });

  // every case starts with the seat on its rightful role and ONE fresh queued dispatch (the rest of the tenant's are removed)
  beforeEach(async () => {
    await setRole(RIGHTFUL);
    await withDb((pg) => pg.query(`delete from public.notification_dispatches where account_id = $1`, [acct]));
    disp = await mkDispatch();
  });

  it('ROR-01 · the route admits the seat by persona (operations) and asks for the permission as well: HTTP 403 naming it, nothing claimed or sent, the dispatch untouched, run after run', async () => {
    await setRole(REFUSED);
    expect(await stateOf(disp)).toEqual(UNTOUCHED);
    // an outbox row a run of the rightful seat would claim. For this seat a run would claim nothing whether or not the route
    // refused first (the dom126 gate hides the row from it, SG-11 in outboxSendGate), so this shows that a refused call leaves
    // the row unprocessed, not that the 403 comes before the claim. ROR-02 and ROR-03 would go red if the route ran the
    // processor before its check, but only because the rightful seat's call would then run it twice.
    const unprocessed = await withDb(async (pg) => Number((await pg.query(
      `select public.emit_domain_event($1,'lr',$2,'LR_CREATED','{}'::jsonb,'system',null,null) as id`, [acct, lr])).rows[0].id));
    const processed = () => withDb(async (pg) => (await pg.query(`select processed_at is not null as p from public.outbox where event_id = $1`, [unprocessed])).rows[0].p as boolean);
    expect(await processed()).toBe(false);
    for (let i = 1; i <= 2; i++) {
      const r = await run();
      // before TRZ-202: HTTP 200 with sent 20 and passes 20 (one adapter call per pass), the dispatch still queued with attempts 0
      expect(r.status, `run ${i}`).toBe(403);
      expect(r.json.error, `run ${i}`).toBe('forbidden');
      expect(r.json.message, `run ${i}: it is the permission that refuses this seat, not its persona (which the route admits)`).toContain('notifications.dispatch');
      expect(r.json.sent, `run ${i}: the processor must not have run`).toBeUndefined();
      expect(await stateOf(disp), `run ${i}`).toEqual(UNTOUCHED);
      expect(await processed(), `run ${i}: nothing may be claimed for a seat the route refuses`).toBe(false);
    }
  });

  it('ROR-02 · the rightful role then sends it ONCE: sent 1, the dispatch recorded as sent with attempts 1, and a further run finds nothing', async () => {
    await setRole(REFUSED);
    expect((await run()).status).toBe(403);
    await setRole(RIGHTFUL);
    const first = await run();
    expect(first.status).toBe(200);
    expect([first.json.sent, first.json.failed, first.json.unclaimed]).toEqual([1, 0, 0]);
    expect(await stateOf(disp)).toMatchObject({ status: 'sent', attempts: 1, sent_at_set: true, provider: 'in_app', error: null });
    const second = await run();
    expect([second.json.sent, second.json.unclaimed]).toEqual([0, 0]);
    expect((await stateOf(disp)).attempts, 'sent again').toBe(1);
  });

  it('ROR-03 · a dispatch another transaction holds locked is skipped, not waited for and not sent; once it is released the next run sends it once (SKIP LOCKED)', async () => {
    const { Client } = await import('pg');
    const holder = new Client({ database: DB });
    await holder.connect();
    try {
      await holder.query('begin');
      await holder.query(`select id from public.notification_dispatches where id = $1 for update`, [disp]);
      const r = await run();     // would hang until the 10 s timeout if the probe waited for the lock
      expect(r.status).toBe(200);
      expect([r.json.sent, r.json.failed, r.json.unclaimed]).toEqual([0, 0, 1]);
      expect(await stateOf(disp)).toEqual(UNTOUCHED);
    } finally {
      await holder.query('rollback').catch(() => {});
      await holder.end();
    }
    const after = await run();
    expect([after.json.sent, after.json.unclaimed]).toEqual([1, 0]);
    expect(await stateOf(disp)).toMatchObject({ status: 'sent', attempts: 1 });
  });
});
