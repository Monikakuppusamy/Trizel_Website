/**
 * dom112 · the event envelope's schema version, END TO END against the real schema:
 * publishEvent -> public.emit_domain_event -> public.domain_events, and then the real outbox
 * consumer's claim of the row.
 *
 * WHAT THE OTHER TWO LAYERS ALREADY HOLD, AND THE GAP THIS CLOSES. events.test.ts proves the
 * contract with the function against a FAKE runner (which argument carries the version, what is
 * refused before the database is touched), and domain_event_version.test.sql proves the column and
 * the function in SQL. Neither can catch the mistake that lives between them: the TypeScript and the
 * function disagreeing about the ORDER of the arguments. A fake runner accepts a version in any slot.
 * So this suite sends every column a different, recognisable value and reads all of them back: if the
 * ninth argument had shifted anything, one of them would be in the wrong column.
 *
 * It also proves the consumer half. The outbox processor is the one consumer the build has, and a
 * version it is never handed is a version no handler can ever branch on, so the claim query is
 * observed returning each event's version rather than the type being trusted.
 *
 * FIXTURES ARE THIS FILE'S OWN (nerv/SESSIONS.md rule 11). One user, whose personal account is the
 * tenant, created inside ONE transaction that is rolled back at the end: nothing is committed, so the
 * suite depends on no seed, moves nothing another suite asserts about, and can run at clean-room
 * step 7, before scripts/seed-demo.sql. The events it writes are LR_CREATED, which the notification
 * engine routes nowhere, so running the real processor over them sends nothing and creates no
 * dispatch.
 *
 * Requires TRIZEL_TEST_DB. Skips loudly otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { publishEvent, DEFAULT_EVENT_VERSION } from '../src/events.js';
import { runOutboxOnce, type SessionTx } from '../src/outboxProcessor.js';
import type { QueryRunner } from '../src/spendAuthService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const uuid = () => crypto.randomUUID();

let client: Client;
let uid: string;

const claims = () => JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' });

/** One statement as the authenticated user, in its own savepoint so an expected database error is observable without poisoning the fixture transaction. */
const runAsUser: QueryRunner = async (sql, params) => {
  await client.query(`select set_config('request.jwt.claims', $1, false)`, [claims()]);
  await client.query(`set role authenticated`);
  await client.query(`savepoint stmt`);
  try { const r = await client.query(sql, params as any[]); await client.query(`release savepoint stmt`); return r; }
  catch (e) { await client.query(`rollback to savepoint stmt`); throw e; }
  finally { await client.query(`reset role`); }
};

/** What the outbox consumer gets for a SessionTx here: the user's role and claims, and NO begin or commit, because the fixture transaction is the transaction. The processor takes its own savepoints, which a per-statement-savepoint runner would release out from under it. */
function sessionTxRecording(seen: Array<{ event_id: number; version: unknown }>): SessionTx {
  return async (fn) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [claims()]);
    await client.query(`set role authenticated`);
    try {
      return await fn(async (sql, params) => {
        const r = await client.query(sql, params as any[]);
        if (/from public\.outbox o join public\.domain_events e/.test(sql)) {
          for (const row of r.rows) seen.push({ event_id: Number(row.event_id), version: row.version });
        }
        return r;
      });
    } finally { await client.query(`reset role`); }
  };
}

const eventRow = async (id: number) =>
  (await client.query(
    `select account_id, entity_type, entity_id, event_type, device_id, source, correlation_id, payload, version
       from public.domain_events where id = $1`, [id])).rows[0];
const outboxCount = async (id: number) =>
  (await client.query(`select count(*)::int as n from public.outbox where event_id = $1`, [id])).rows[0].n;

d('dom112 · the schema version on the envelope, end to end', () => {
  // Remembered so the consumer test can check each event against the version it was PUBLISHED with.
  const published = new Map<number, number>();

  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    uid = (await client.query(`select tests.create_supabase_user('ev_ver_owner', 'ev_ver_o@test.com') as id`)).rows[0].id;
  });
  afterAll(async () => { await client.query('rollback'); await client.end(); });

  it('publishEvent with no version: the database default applies, and 1 is returned and read back', async () => {
    const entityId = uuid();
    const out = await publishEvent(runAsUser, {
      accountId: uid, entityType: 'lr', entityId, eventType: 'LR_CREATED', correlationId: uuid(), payload: {},
    });
    published.set(out.id, 1);
    expect(DEFAULT_EVENT_VERSION).toBe(1);
    expect(out.version).toBe(1);
    expect((await eventRow(out.id)).version).toBe(1);
  });

  it('publishEvent with version 2: persisted, read back, returned, and written with its outbox row in the same call', async () => {
    const out = await publishEvent(runAsUser, {
      accountId: uid, entityType: 'lr', entityId: uuid(), eventType: 'LR_CREATED', correlationId: uuid(), payload: {}, version: 2,
    });
    published.set(out.id, 2);
    expect(out.version).toBe(2);
    expect((await eventRow(out.id)).version).toBe(2);
    expect(await outboxCount(out.id), 'the outbox row rides in the same call').toBe(1);
  });

  it('every other column is where it was with the ninth argument added: nothing shifted', async () => {
    const entityId = uuid(); const correlationId = uuid();
    const out = await publishEvent(runAsUser, {
      accountId: uid, entityType: 'lr', entityId, eventType: 'LR_CREATED', correlationId,
      payload: { lr_number: 'EV-VER-1', seed: true }, source: 'mobile', deviceId: 'device-ev-ver', version: 3,
    });
    published.set(out.id, 3);
    const row = await eventRow(out.id);
    expect(row).toMatchObject({
      account_id: uid, entity_type: 'lr', entity_id: entityId, event_type: 'LR_CREATED',
      device_id: 'device-ev-ver', source: 'mobile', correlation_id: correlationId, version: 3,
    });
    expect(row.payload).toEqual({ lr_number: 'EV-VER-1', seed: true });     // and the version is not in the payload
  });

  it('the statement every direct-SQL producer sends (six parameters, as invoiceService, creditNoteService and provisionService do) still lands on 1', async () => {
    const r = await runAsUser(
      `select public.emit_domain_event($1,$2,$3,$4,$5::jsonb,'web',null,$6) as id`,
      [uid, 'lr', uuid(), 'LR_CREATED', JSON.stringify({}), uuid()]);
    const id = Number(r.rows[0].id);
    published.set(id, 1);
    expect((await eventRow(id)).version).toBe(1);
    expect(await outboxCount(id)).toBe(1);
  });

  it('the database refuses a version the TypeScript would never send, and a refused call writes no event', async () => {
    const tag = uuid();
    await expect(runAsUser(
      `select public.emit_domain_event($1,'lr',$2,'LR_CREATED','{}'::jsonb,'web',null,$3,0)`, [uid, uuid(), tag]))
      .rejects.toMatchObject({ code: '23514' });                              // domain_events_version_positive
    const n = (await client.query(`select count(*)::int as n from public.domain_events where correlation_id = $1`, [tag])).rows[0].n;
    expect(n).toBe(0);
  });

  it('the outbox consumer is handed the version of every event it claims', async () => {
    const seen: Array<{ event_id: number; version: unknown }> = [];
    const summary = await runOutboxOnce(sessionTxRecording(seen), { accountId: uid });   // the tenant the events above were published to
    expect(summary.claimed, 'the processor found the events published above').toBeGreaterThanOrEqual(published.size);
    expect(summary.errors, 'and routed none of them to an error').toEqual([]);
    for (const [id, version] of published) {
      const got = seen.find((s) => s.event_id === id);
      expect(got, `event ${id} was claimed`).toBeDefined();
      expect(got!.version, `event ${id} was published as version ${version}`).toBe(version);
    }
    // Not merely "defined": a number, because a string or a null here would pass a truthiness check.
    expect(seen.every((s) => typeof s.version === 'number')).toBe(true);
    expect(new Set(seen.map((s) => s.version))).toEqual(new Set([1, 2, 3]));
  });
});

if (!DBNAME) { describe('dom112 event version integration', () => { it.skip('set TRIZEL_TEST_DB', () => {}); }); }
