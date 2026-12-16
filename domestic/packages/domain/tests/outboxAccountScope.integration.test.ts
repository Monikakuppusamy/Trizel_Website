/**
 * TRZ-200 · the outbox processor drains ONE NAMED tenant, against the real schema and the real policies.
 *
 * WHAT IS PROVEN, AND WHY IT NEEDS A SEAT IN SEVERAL TENANTS. Row level security answers "may this
 * session see and write this row", and for a session that belongs to several tenants the answer is yes for each
 * of them. The processor's claim (select ... for update of o skip locked) used to ask RLS and nothing else, so a
 * session that belonged to more than one tenant claimed the outbox rows of all of them, and marked them processed
 * or dead-lettered them, whichever tenant the run was for (finding 2 of the post-hoc review of PR 182).
 * runOutboxOnce now takes `accountId`, and the claim and both bookkeeping updates carry it. This suite builds ONE
 * seat that belongs to four tenants and puts the same three outbox rows in each:
 *
 *     ObxA  the seat is an owner       holds notifications.dispatch
 *     ObxB  the seat is an owner       holds notifications.dispatch
 *     ObxC  the seat is a plain member does NOT hold notifications.dispatch
 *     ObxD  the seat is not a member   cannot see its rows at all
 *
 * A and B are the proof that the NAME does the work: the seat holds the same permission in both, so no policy keyed
 * on a permission can tell them apart for it, and the only thing left separating the two is the tenant the run
 * names. C is the tenant the seat lacks the permission on. D is a tenant the seat is not a member of.
 *
 * The three rows per tenant: two LR_CREATED events, which the notification engine routes nowhere (the run marks
 * them processed), and one PICKUP_COMPLETED event on an LR that does not exist, which fails routing every time
 * (with maxRouteAttempts 1 the first failure dead-letters it, with the default 3 the third does). That gives a row
 * that is marked, a row that is retried, and a row that is dead-lettered.
 *
 * Two kinds of test, said plainly. OAS-02 to OAS-08 are OUTCOME tests: they read the rows back, or the refusal.
 * OAS-09 reads the STATEMENTS the run sent, because an update that names the tenant on top of ids the claim already
 * filtered changes no row and so cannot be seen in any outcome; the only way to hold the code to "the updates say
 * it too" is to look at the statements.
 *
 * FIXTURES ARE THIS FILE'S OWN (nerv/SESSIONS.md rule 11). Three users and four team accounts are created inside
 * ONE transaction that is rolled back at the end, and every test runs inside a savepoint it rolls back, so nothing
 * is committed, no seed is read, no test depends on another, and the suite runs at clean-room step 7, before
 * scripts/seed-demo.sql. The events are published as the fixture's own role (publishing is not under test); only
 * the processor runs as the seat, with RLS in force.
 *
 * Requires TRIZEL_TEST_DB. Skips loudly otherwise.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { Client } from 'pg';
import { runOutboxOnce, type SessionTx } from '../src/outboxProcessor.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const uuid = () => crypto.randomUUID();

let client: Client;
let seat = '';
const acct = { a: '', b: '', c: '', d: '' };
type Key = keyof typeof acct;
const KEYS: Key[] = ['a', 'b', 'c', 'd'];

interface Seen { sql: string; params: unknown[] }
interface OutboxRow { event_id: number; processed: boolean; attempts: number; last_error: string | null }

/**
 * What the processor gets for a SessionTx here: the seat's role and claims, and NO begin or commit, because the
 * fixture transaction is the transaction (the processor takes its own savepoints, which a per-statement-savepoint
 * runner would release out from under it). Every statement is recorded, and `calls` counts how often it was opened.
 */
function sessionTx(userId: string, seen: Seen[] = [], calls = { n: 0 }): SessionTx & { calls: { n: number } } {
  const tx: SessionTx = async (fn) => {
    calls.n += 1;
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    try {
      return await fn(async (sql, params) => { seen.push({ sql, params }); return client.query(sql, params as any[]); });
    } finally { await client.query(`reset role`); }
  };
  return Object.assign(tx, { calls });
}

/** A block of queries run as the seat, RLS in force, with the fixture's own role restored afterwards. */
async function asSeat<T>(fn: () => Promise<T>): Promise<T> {
  await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: seat, role: 'authenticated', aal: 'aal1' })]);
  await client.query(`set role authenticated`);
  try { return await fn(); } finally { await client.query(`reset role`); }
}

const emit = async (account: string, type: string, entityId = uuid()): Promise<number> =>
  Number((await client.query(
    `select public.emit_domain_event($1,'lr',$2,$3,'{}'::jsonb,'web',null,$4) as id`, [account, entityId, type, uuid()])).rows[0].id);

/** The outbox rows of one tenant exactly as stored, read as the fixture's role so nothing is hidden. */
const outboxOf = async (account: string): Promise<OutboxRow[]> =>
  (await client.query(
    `select event_id, processed_at is not null as processed, attempts, last_error
       from public.outbox where account_id = $1 order by event_id`, [account]))
    .rows.map((r: any) => ({ event_id: Number(r.event_id), processed: r.processed, attempts: r.attempts, last_error: r.last_error }));

const everyTenant = async (): Promise<Record<Key, OutboxRow[]>> => {
  const out = {} as Record<Key, OutboxRow[]>;
  for (const k of KEYS) out[k] = await outboxOf(acct[k]);
  return out;
};

// the ids of the three events per tenant, in publish order
const ev = {} as Record<Key, { ok: [number, number]; poison: number }>;
// every tenant's outbox exactly as the fixture left it
let pristine = {} as Record<Key, OutboxRow[]>;

d('outbox processor · a run drains the ONE tenant it names', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    const mk = async (name: string): Promise<string> =>
      (await client.query(`select tests.create_supabase_user($1, $1 || '@test.com') as id`, [name])).rows[0].id;
    seat = await mk('obx_seat');
    const ownerC = await mk('obx_owner_c');
    const ownerD = await mk('obx_owner_d');

    await client.query(`set local role postgres`);
    // create_team_account makes its creator an `owner`, so the seat owns A and B; C and D belong to other users.
    for (const [name, key, creator] of [['ObxA', 'a', seat], ['ObxB', 'b', seat], ['ObxC', 'c', ownerC], ['ObxD', 'd', ownerD]] as const) {
      await client.query(`select public.create_team_account($1::text, $2::uuid)`, [name, creator]);
      acct[key] = (await client.query(`select makerkit.get_account_id_by_slug($1) as id`, [name.toLowerCase()])).rows[0].id;
    }
    // The seat joins C as a plain member. (The creator-membership trigger keys on auth.uid(), which is null here,
    // so every membership is stated explicitly.)
    await client.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1,$2,'member')`, [seat, acct.c]);
    await client.query(`reset role`);

    // The fixture asserts its OWN shape before any test reads it.
    const shape = await client.query(
      `select a.name as account, m.account_role from public.accounts_memberships m join public.accounts a on a.id = m.account_id
        where m.user_id = $1 order by a.name`, [seat]);
    expect(shape.rows.map((r: any) => `${r.account}=${r.account_role}`)).toEqual(['ObxA=owner', 'ObxB=owner', 'ObxC=member']);

    for (const k of KEYS) {
      ev[k] = {
        ok: [await emit(acct[k], 'LR_CREATED'), await emit(acct[k], 'LR_CREATED')],
        // an LR that does not exist: routing throws "not visible to this session" on every attempt
        poison: await emit(acct[k], 'PICKUP_COMPLETED'),
      };
    }
    pristine = await everyTenant();
  }, 60_000);
  afterAll(async () => { await client.query('rollback'); await client.end(); });
  // every test starts from the fixture as built
  beforeEach(async () => { await client.query('savepoint obx_test'); });
  afterEach(async () => { await client.query('rollback to savepoint obx_test'); await client.query('release savepoint obx_test'); });

  it('OAS-01 · the fixture means what the suite says: RLS shows the seat three tenants, and the permission differs between them', async () => {
    expect(Object.values(pristine).every((rows) => rows.length === 3)).toBe(true);
    expect(Object.values(pristine).flat().every((r) => !r.processed && r.attempts === 0 && r.last_error === null)).toBe(true);

    const visible = await asSeat(async () => (await client.query(
      `select account_id, count(*)::int as n from public.outbox where account_id = any($1::uuid[]) group by 1`,
      [[acct.a, acct.b, acct.c, acct.d]])).rows);
    // the seat READS A, B and C (three rows each) and sees nothing of D: this is the whole reason RLS alone is not a scope
    expect(Object.fromEntries(visible.map((r: any) => [r.account_id, r.n]))).toEqual({ [acct.a]: 3, [acct.b]: 3, [acct.c]: 3 });

    const holds = async (account: string) => asSeat(async () =>
      (await client.query(`select public.trz_may_see($1::uuid, array['notifications.dispatch']) as ok`, [account])).rows[0].ok);
    expect(await holds(acct.a)).toBe(true);
    expect(await holds(acct.b)).toBe(true);
    expect(await holds(acct.c)).toBe(false);
  });

  it('OAS-02 · a run for A claims A\'s three rows, marks two, dead-letters one, and leaves B, C and D byte for byte as they were', async () => {
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, maxRouteAttempts: 1 });
    expect(s.claimed).toBe(3);
    expect(s.processed).toBe(3);
    expect(s.unrouted).toBe(2);
    expect(s.deadLettered).toBe(1);
    expect(s.errors).toHaveLength(1);
    expect(Number(s.errors[0]!.eventId)).toBe(ev.a.poison);   // Number(): node-postgres hands a bigint back as a string
    expect(s.errors[0]!.error).toMatch(/not visible to this session/);

    const after = await everyTenant();
    expect(after.a.map((r) => [r.event_id, r.processed, r.attempts, r.last_error === null])).toEqual([
      [ev.a.ok[0], true, 1, true], [ev.a.ok[1], true, 1, true], [ev.a.poison, true, 1, false],
    ]);
    expect(after.a.find((r) => r.event_id === ev.a.poison)!.last_error).toMatch(/not visible to this session/);
    expect(after.b, 'B untouched').toEqual(pristine.b);
    expect(after.c, 'C untouched').toEqual(pristine.c);
    expect(after.d, 'D untouched').toEqual(pristine.d);
  });

  it('OAS-03 · the same run for B touches only B: the name decides, not which tenant happens to come first', async () => {
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.b, maxRouteAttempts: 1 });
    expect([s.claimed, s.processed, s.deadLettered]).toEqual([3, 3, 1]);
    const after = await everyTenant();
    expect(after.b.every((r) => r.processed && r.attempts === 1)).toBe(true);
    expect(after.a, 'A untouched').toEqual(pristine.a);
    expect(after.c, 'C untouched').toEqual(pristine.c);
    expect(after.d, 'D untouched').toEqual(pristine.d);
  });

  it('OAS-04 · a failing event is retried and dead-lettered inside the named tenant only, and a second run for the other tenant leaves the first alone', async () => {
    const first = await runOutboxOnce(sessionTx(seat), { accountId: acct.a });            // default: three attempts
    expect(first.deadLettered).toBe(1);
    expect(first.errors.map((e) => Number(e.eventId))).toEqual([ev.a.poison, ev.a.poison, ev.a.poison]);   // one per attempt, all A's
    let after = await everyTenant();
    expect(after.a.find((r) => r.event_id === ev.a.poison)).toMatchObject({ processed: true, attempts: 3 });
    expect(after.b).toEqual(pristine.b);
    expect(after.c).toEqual(pristine.c);

    const aAfterFirst = after.a;
    const second = await runOutboxOnce(sessionTx(seat), { accountId: acct.b });
    expect(second.deadLettered).toBe(1);
    expect(second.errors.map((e) => Number(e.eventId))).toEqual([ev.b.poison, ev.b.poison, ev.b.poison]);
    after = await everyTenant();
    expect(after.a, 'the second run did not touch A\'s rows again').toEqual(aAfterFirst);
    expect(after.b.every((r) => r.processed)).toBe(true);
    expect(after.c, 'C still untouched after both runs').toEqual(pristine.c);
    expect(after.d).toEqual(pristine.d);
  });

  it('OAS-05 · naming a tenant the seat is not a member of drains nothing: the name widens no access', async () => {
    const s = await runOutboxOnce(sessionTx(seat), { accountId: acct.d, maxRouteAttempts: 1 });
    expect([s.claimed, s.processed, s.deadLettered, s.errors.length]).toEqual([0, 0, 0, 0]);
    expect(await everyTenant()).toEqual(pristine);
  });

  it('OAS-06 · an outbox row whose account disagrees with its event\'s account is drained by no run', async () => {
    // Outbox side says A, event side says B. emit_domain_event cannot produce this; a direct insert can.
    const eid = Number((await client.query(
      `insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, correlation_id, payload)
       values ($1,'lr',$2,'LR_CREATED','web',$3,'{}'::jsonb) returning id`, [acct.b, uuid(), uuid()])).rows[0].id);
    await client.query(`insert into public.outbox (event_id, account_id) values ($1,$2)`, [eid, acct.a]);

    const forA = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, maxRouteAttempts: 1 });
    const forB = await runOutboxOnce(sessionTx(seat), { accountId: acct.b, maxRouteAttempts: 1 });
    expect(forA.claimed, 'A\'s three rows, not four').toBe(3);
    expect(forB.claimed, 'B\'s three rows, not four').toBe(3);
    const stuck = (await client.query(`select processed_at is not null as processed, attempts, last_error from public.outbox where event_id = $1`, [eid])).rows[0];
    expect(stuck).toEqual({ processed: false, attempts: 0, last_error: null });
  });

  it('OAS-07 · a run with nothing to claim for the named tenant claims nothing, however much the seat can read elsewhere', async () => {
    await runOutboxOnce(sessionTx(seat), { accountId: acct.a, maxRouteAttempts: 1 });
    const again = await runOutboxOnce(sessionTx(seat), { accountId: acct.a, maxRouteAttempts: 1 });
    expect([again.claimed, again.processed, again.errors.length]).toEqual([0, 0, 0]);
    const after = await everyTenant();
    expect(after.b).toEqual(pristine.b);
    expect(after.c).toEqual(pristine.c);
  });

  it('OAS-08 · a run that names no tenant is refused before any statement is issued, whatever else it carries', async () => {
    const bad: Array<[string, unknown]> = [
      ['no options at all', undefined],
      ['an empty options object', {}],
      ['accountId undefined', { accountId: undefined }],
      ['accountId null', { accountId: null }],
      ['accountId an empty string', { accountId: '' }],
      ['accountId a slug, not a uuid', { accountId: 'obxa' }],
      ['accountId a uuid with a character missing', { accountId: acct.a.slice(0, -1) }],
      ['accountId a number', { accountId: 42 }],
      ['accountId an array of uuids', { accountId: [acct.a, acct.b] }],
      ['other options but no tenant', { batchSize: 10, maxRouteAttempts: 1 }],
    ];
    for (const [what, opts] of bad) {
      const tx = sessionTx(seat);
      await expect(runOutboxOnce(tx, opts as any), what).rejects.toThrow(/opts\.accountId is required/);
      expect(tx.calls.n, `${what}: the session was never opened`).toBe(0);
    }
    expect(await everyTenant(), 'and no row anywhere moved').toEqual(pristine);
  });

  it('OAS-09 · the statements say it: the claim and every outbox update name the tenant, both sides of the claim\'s join included', async () => {
    const seen: Seen[] = [];
    await runOutboxOnce(sessionTx(seat, seen), { accountId: acct.a, maxRouteAttempts: 1 });

    const claims = seen.filter((s) => /from public\.outbox o join public\.domain_events e/.test(s.sql));
    expect(claims.length).toBeGreaterThan(0);
    for (const c of claims) {
      expect(c.sql).toMatch(/o\.account_id\s*=\s*\$\d/);
      expect(c.sql).toMatch(/e\.account_id\s*=\s*\$\d/);
      expect(c.params).toContain(acct.a);
    }

    const updates = seen.filter((s) => /^\s*update\s+public\.outbox\b/i.test(s.sql));
    expect(updates, 'two events marked processed and one failure recorded').toHaveLength(3);
    for (const u of updates) {
      expect(u.sql).toMatch(/\bwhere\s+account_id\s*=\s*\$\d/);
      expect(u.params).toContain(acct.a);
    }

    // and nothing in the run's outbox statements carries another tenant
    const others = [acct.b, acct.c, acct.d];
    for (const s of seen.filter((x) => /public\.outbox/.test(x.sql))) {
      for (const o of others) expect(s.params, s.sql).not.toContain(o);
    }
  });
});

if (!DBNAME) { describe('outbox account scope integration', () => { it.skip('set TRIZEL_TEST_DB', () => {}); }); }
