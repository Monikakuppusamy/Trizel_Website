/**
 * TRZ-173 · the command ledger across tenants. Black-box over HTTP against a running demo API
 * (TRIZEL_API_BASE) on the database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB), with
 * Postgres peeks as the superuser for what the API will not say.
 *
 * THE DEFECT. public.processed_operations, public.photo_upload_staging and public.lr_documents were
 * keyed by operation_id ALONE, across every tenant, while the replay lookup read through RLS. A
 * command or photo drained under the WRONG tenant (the field app's ensureClaimed pass 1 adopts
 * pre-v7 unowned queue rows to whoever signs in first on a shared handset) filed a row under that
 * tenant and consumed the id. The rightful tenant's resend then found nothing, ran the command, and
 * the insert failed on the primary key: HTTP 500, on every retry, for ever.
 *
 * TWO FAILURES, AND THE TWO HALVES OF THE FIX. They need different tests, which is why this file has
 * both families:
 *   · DISTINCT PEOPLE (the 500). Fixed by the key, migration dom120. Tests A, B and E1.
 *   · ONE PERSON AT TWO COMPANIES (silent). field_personas is UNIQUE (account_id, user_id) with no
 *     unique on user_id alone, and RLS follows the person's memberships, so an unscoped
 *     `where operation_id = $1` sees BOTH companies' rows and replays the other company's result as
 *     `replayed: true`, HTTP 200, with the command never applied. Fixed by reading the ledger with
 *     the SESSION's account_id. Tests D, D2 and E2. Re-keying alone does NOT make these pass, and
 *     the first family passes on a lookup that was never fixed, so neither family stands in for the
 *     other. Each was ablated on its own half.
 *
 * WHAT THIS ADVANCES: nothing. The seeded-LR ownership rule (scripts/seed-demo.sql, LR MUTATION
 * OWNERSHIP) lets a suite READ any LR and assert a REJECTION against any LR, and only the owning
 * suite advance one. Every command here targets BLIS/MAA/26/000985, which is delivered, and is
 * either refused or is CapturePOD, which emits an event and changes no status. The wrong-tenant
 * side is always refused: by the LR not being visible, or by the SESSION's persona, which does not
 * depend on RLS at all and so does not lean on the separate, larger finding (reported by the same
 * audit, not touched here) that the server never compares a command's target entity with the
 * session's account.
 *
 * What it writes and takes back: the two-seat fixtures (put back in finally), and the staging and
 * document rows of its own photos. Ledger rows and the one POD_CAPTURED event stay, as they do for
 * every other suite that drives the API.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2' };
const uuid = () => crypto.randomUUID();
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status).toBe(200);
  return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });
/** One POST, status AND body: the whole point of several cases is that the status is 200 and not 500. */
async function post(tok: string, path: string, body: unknown) {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: H(tok), body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() as any };
}
async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}
/** Every ledger row that carries this operation_id, by tenant slug. */
const ledger = (op: string) => withDb(async (pg) => (await pg.query(
  `select a.slug, po.result from public.processed_operations po join public.accounts a on a.id = po.account_id
    where po.operation_id = $1 order by a.slug`, [op])).rows as Array<{ slug: string; result: any }>);
const podEvents = (op: string) => withDb(async (pg) => Number((await pg.query(
  `select count(*) as n from public.domain_events where event_type = 'POD_CAPTURED' and correlation_id = $1`, [op])).rows[0].n));

const BK = 'broekman-demo', OL = 'other-lsp-demo';
let suresh: any, maya: any, priya: any, ops: any, otherOps: any;
let lr: string, accBk: string, accOl: string;
const photoOps: string[] = [];

const capturePod = (op: string) => ({ operation_id: op, entity_type: 'lr', entity_id: lr, command_type: 'CapturePOD', payload: { lr_id: lr, photo_operation_id: uuid() } });
const departForAirport = (op: string) => ({ operation_id: op, entity_type: 'lr', entity_id: lr, command_type: 'DepartForAirport', payload: {} });

/**
 * ONE PERSON, TWO COMPANIES. Gives `username`'s person a second seat at Other LSP as AIRPORT staff,
 * which neither /commands nor /ops/commands lets perform CapturePOD or DepartForAirport, so the
 * Other LSP seat is refused by a rule that is decided from the SESSION and not from RLS. Always put
 * back. Asserts first that the person has no seat there already, so teardown can never delete a
 * membership that was somebody's.
 */
async function withSecondSeat<T>(username: string, fn: (secondSeat: string) => Promise<T>): Promise<T> {
  const second = `${username}_ol`, secret = 'other_airport';
  const person = await withDb(async (pg) => {
    const p = (await pg.query(`select user_id from public.field_personas where demo_username = $1`, [username])).rows[0];
    expect(p).toBeTruthy();
    expect((await pg.query(`select 1 from public.accounts_memberships where user_id = $1 and account_id = $2`, [p.user_id, accOl])).rowCount).toBe(0);
    await pg.query(`insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, 'lsp_airport_staff')`, [p.user_id, accOl]);
    await pg.query(
      `insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash)
       values ($1, $2, 'airport', $3, $4, $5)`, [accOl, p.user_id, `${username} (Other LSP)`, second, sha256(secret)]);
    return p.user_id as string;
  });
  try {
    return await fn(second);
  } finally {
    await withDb(async (pg) => {
      await pg.query(`delete from public.field_personas where demo_username = $1`, [second]);
      await pg.query(`delete from public.accounts_memberships where user_id = $1 and account_id = $2`, [person, accOl]);
    });
  }
}

d('TRZ-173 · the ledger is per tenant, and is read by the key it is stored under', () => {
  beforeAll(async () => {
    suresh = await login('suresh', 'deliver'); maya = await login('maya', 'other');
    priya = await login('priya', 'ops'); ops = await login('ops', 'control'); otherOps = await login('other_ops', 'control');
    await withDb(async (pg) => {
      lr = (await pg.query(`select id from public.house_records where lr_number = 'BLIS/MAA/26/000985'`)).rows[0].id;
      accBk = (await pg.query(`select id from public.accounts where slug = $1`, [BK])).rows[0].id;
      accOl = (await pg.query(`select id from public.accounts where slug = $1`, [OL])).rows[0].id;
      expect((await pg.query(`select status from public.house_records where id = $1`, [lr])).rows[0].status).toBe('delivered');
    });
    expect(suresh.account_id).toBe(accBk); expect(maya.account_id).toBe(accOl);
  });

  afterAll(async () => {
    if (!photoOps.length) return;
    await withDb(async (pg) => {
      await pg.query(`delete from public.photo_upload_staging where operation_id = any($1::uuid[])`, [photoOps]);
      await pg.query(`delete from public.lr_documents where operation_id = any($1::uuid[])`, [photoOps]);
    });
  });

  /* ───────────────────────────── /commands · distinct people ───────────────────────────── */

  it('A · a command drained under the WRONG tenant first no longer strands the rightful tenant: it is processed, not a 500', async () => {
    const op = uuid(), body = capturePod(op);
    const wrong = await post(maya.access_token, '/commands', body);          // Other LSP drains it first
    expect(wrong.status).toBe(200);
    expect(wrong.json.result).toBe('REJECTED'); expect(wrong.json.reason).toMatch(/not visible to your account/);
    expect((await ledger(op)).map((r) => r.slug)).toEqual([OL]);              // the row that used to consume the id

    const right = await post(suresh.access_token, '/commands', body);         // Broekman resends, byte for byte
    expect(right.status).toBe(200);                                           // was 500: duplicate key ... "processed_operations_pkey"
    expect(right.json.result).toBe('ACCEPTED'); expect(right.json.replayed).toBeUndefined();
    expect(typeof right.json.server_version).toBe('number');

    const again = await post(suresh.access_token, '/commands', body);         // and the device retries
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ result: 'ACCEPTED', replayed: true, server_version: right.json.server_version });

    const mine = await post(maya.access_token, '/commands', body);            // the wrong tenant's own record is still its own
    expect(mine.json).toMatchObject({ result: 'REJECTED', replayed: true });

    const rows = await ledger(op);
    expect(rows.map((r) => [r.slug, r.result.result])).toEqual([[BK, 'ACCEPTED'], [OL, 'REJECTED']]);
    expect(await podEvents(op)).toBe(1);                                      // the capture took effect once, not zero and not twice
  });

  it('A · and the other way round: the rightful tenant first, then a wrong-tenant drain, is refused on its own merits and sees nothing of the rightful result', async () => {
    const op = uuid(), body = capturePod(op);
    const right = await post(suresh.access_token, '/commands', body);
    expect(right.json.result).toBe('ACCEPTED');
    const wrong = await post(maya.access_token, '/commands', body);           // was 500 on the primary key
    expect(wrong.status).toBe(200);
    expect(wrong.json.result).toBe('REJECTED'); expect(wrong.json.reason).toMatch(/not visible to your account/);
    expect(wrong.json.replayed).toBeUndefined();                               // evaluated, not handed Broekman's stored answer
    expect(wrong.json.server_version).toBeUndefined();
    expect((await ledger(op)).map((r) => [r.slug, r.result.result])).toEqual([[BK, 'ACCEPTED'], [OL, 'REJECTED']]);
  });

  /* ───────────────────────────── /photos · distinct people ───────────────────────────── */

  it('B · a photo whose first chunk was drained under the WRONG tenant no longer strands the rightful tenant', async () => {
    const op = uuid(); photoOps.push(op);
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(50, 0x41), Buffer.from([0xFF, 0xD9])]);   // 54 bytes
    const chunk = (tok: string, offset: number, from: number, to: number) =>
      fetch(`${BASE}/photos/chunk?op=${op}&lr=${lr}&offset=${offset}&total=${jpeg.length}`,
        { method: 'POST', headers: { ...V, authorization: `Bearer ${tok}`, 'content-type': 'text/plain' }, body: jpeg.subarray(from, to).toString('base64') });
    const status = async (tok: string) => (await fetch(`${BASE}/photos/status?op=${op}`, { headers: H(tok) })).json() as Promise<any>;

    expect((await chunk(maya.access_token, 0, 0, 20)).status).toBe(200);      // Other LSP stages the first 20 bytes
    expect((await status(maya.access_token))).toMatchObject({ received: 20, total: 54, complete: false });
    expect((await status(suresh.access_token))).toMatchObject({ received: 0, complete: false });   // Broekman does not see it

    const first = await chunk(suresh.access_token, 0, 0, 20);                  // was 500: duplicate key ... "photo_upload_staging_pkey"
    expect(first.status).toBe(200); expect((await first.json()).complete).toBe(false);
    const done = await chunk(suresh.access_token, 20, 20, 54);
    expect(done.status).toBe(200); expect((await done.json()).complete).toBe(true);
    expect((await status(suresh.access_token))).toMatchObject({ received: 54, total: 54, complete: true });
    expect((await status(maya.access_token))).toMatchObject({ received: 20, total: 54, complete: false });   // hers is still hers

    const mine = await fetch(`${BASE}/photos/file?op=${op}`, { headers: H(suresh.access_token) });
    expect(mine.status).toBe(200); expect(Buffer.from(await mine.arrayBuffer()).equals(jpeg)).toBe(true);
    expect((await fetch(`${BASE}/photos/file?op=${op}`, { headers: H(maya.access_token) })).status).toBe(403);   // no document under Other LSP, and Broekman's is not hers

    await withDb(async (pg) => {
      const docs = (await pg.query(`select a.slug, d.byte_size from public.lr_documents d join public.accounts a on a.id = d.account_id where d.operation_id = $1`, [op])).rows;
      expect(docs).toEqual([{ slug: BK, byte_size: 54 }]);
      const staged = (await pg.query(`select a.slug, s.received_bytes from public.photo_upload_staging s join public.accounts a on a.id = s.account_id where s.operation_id = $1`, [op])).rows;
      expect(staged).toEqual([{ slug: OL, received_bytes: 20 }]);              // Broekman's staging row was consumed; Other LSP's partial is its own
    });
  });

  /* ──────────────────────── one person at two companies (the silent failure) ──────────────────────── */

  it('D · /commands · one person at two companies is NOT handed the other company\'s stored result (the capture is applied)', async () => {
    await withSecondSeat('suresh', async (second) => {
      const otherSeat = await login(second, 'other_airport');
      const here = await login('suresh', 'deliver');
      expect(otherSeat.user_id).toBe(here.user_id);                            // the SAME person
      expect(otherSeat.account_id).not.toBe(here.account_id);                  // at two companies

      const op = uuid(), body = capturePod(op);
      const refused = await post(otherSeat.access_token, '/commands', body);   // drained under the person's OTHER seat
      expect(refused.json.result).toBe('REJECTED'); expect(refused.json.reason).toMatch(/airport.*cannot perform CapturePOD/);

      const right = await post(here.access_token, '/commands', body);
      expect(right.status).toBe(200);
      // On an unscoped lookup this is `{ REJECTED, reason: <the Other LSP seat's refusal>, replayed: true }`.
      expect(right.json.result).toBe('ACCEPTED'); expect(right.json.replayed).toBeUndefined();
      expect(right.json.reason).toBeUndefined();

      const again = await post(here.access_token, '/commands', body);
      expect(again.json).toMatchObject({ result: 'ACCEPTED', replayed: true, server_version: right.json.server_version });
      expect((await ledger(op)).map((r) => [r.slug, r.result.result])).toEqual([[BK, 'ACCEPTED'], [OL, 'REJECTED']]);
      expect(await podEvents(op)).toBe(1);
    });
  });

  it('D2 · /photos · one person at two companies reads and serves the photo of the company they are signed in to', async () => {
    await withSecondSeat('suresh', async (second) => {
      const here = await login('suresh', 'deliver');
      const op = uuid(); photoOps.push(op);
      const theirs = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(50, 0x5A), Buffer.from([0xFF, 0xD9])]);   // Other LSP's finished copy
      const mine = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(50, 0x41), Buffer.from([0xFF, 0xD9])]);     // what Broekman sends
      // The other company's completed document and a stray staging row, filed as the superuser: this is
      // the state a drain under the other seat would leave, without leaning on how the API got there.
      await withDb(async (pg) => {
        await pg.query(`insert into public.lr_documents (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes) values ($1, $2, 'pod_photo', $3, 'image/jpeg', $4, $5)`,
          [accOl, lr, op, theirs.length, theirs]);
        await pg.query(`insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes, received_bytes) values ($1, $2, $3, 54, 20)`, [op, accOl, lr]);
      });
      const chunk = (offset: number, from: number, to: number) =>
        fetch(`${BASE}/photos/chunk?op=${op}&lr=${lr}&offset=${offset}&total=${mine.length}`,
          { method: 'POST', headers: { ...V, authorization: `Bearer ${here.access_token}`, 'content-type': 'text/plain' }, body: mine.subarray(from, to).toString('base64') });

      // Unscoped, RLS shows this person the other company's finished document and /photos/status says "complete"
      const before = await (await fetch(`${BASE}/photos/status?op=${op}`, { headers: H(here.access_token) })).json() as any;
      expect(before).toMatchObject({ received: 0, complete: false });

      expect((await chunk(0, 0, 20)).status).toBe(200);
      const done = await chunk(20, 20, 54);
      expect(done.status).toBe(200); expect((await done.json()).complete).toBe(true);
      const served = await fetch(`${BASE}/photos/file?op=${op}`, { headers: H(here.access_token) });
      expect(served.status).toBe(200);
      expect(Buffer.from(await served.arrayBuffer()).equals(mine)).toBe(true);   // Broekman's bytes, not the other company's
      await withDb(async (pg) => {
        const docs = (await pg.query(`select a.slug, d.byte_size from public.lr_documents d join public.accounts a on a.id = d.account_id where d.operation_id = $1 order by a.slug`, [op])).rows;
        expect(docs).toEqual([{ slug: BK, byte_size: 54 }, { slug: OL, byte_size: 54 }]);
      });
    });
  });

  /* ───────────────────────────── /ops/commands · the desktop path ───────────────────────────── */

  it('E1 · /ops/commands · the same lookup, distinct people: processed on its own merits, not a 500', async () => {
    const op = uuid(), body = departForAirport(op);
    const wrong = await post(otherOps.access_token, '/ops/commands', body);
    expect(wrong.json.result).toBe('REJECTED'); expect(wrong.json.reason).toMatch(/not visible to your account/);
    const right = await post(ops.access_token, '/ops/commands', body);
    expect(right.status).toBe(200);                                              // was 500: duplicate key ... "processed_operations_pkey"
    expect(right.json.result).toBe('REJECTED'); expect(right.json.reason).toMatch(/Truck departure needs a picked up LR/);
    expect(right.json.replayed).toBeUndefined();
    expect((await ledger(op)).map((r) => r.slug)).toEqual([BK, OL]);
  });

  it('E2 · /ops/commands · one person at two companies is NOT handed the other company\'s stored refusal', async () => {
    await withSecondSeat('priya', async (second) => {
      const otherSeat = await login(second, 'other_airport');
      const op = uuid(), body = departForAirport(op);
      const refused = await post(otherSeat.access_token, '/ops/commands', body);
      expect(refused.json.result).toBe('REJECTED'); expect(refused.json.reason).toMatch(/airport.*cannot perform DepartForAirport/);
      const right = await post(priya.access_token, '/ops/commands', body);
      expect(right.status).toBe(200);
      expect(right.json.reason).toMatch(/Truck departure needs a picked up LR/);   // priya's own evaluation, not the persona refusal replayed
      expect(right.json.replayed).toBeUndefined();
      expect((await ledger(op)).map((r) => r.slug)).toEqual([BK, OL]);
    });
  });
});
if (!BASE || !DB) describe('TRZ-173 ledger tenant key', () => { it.skip('set TRIZEL_API_BASE and TRIZEL_TEST_DB', () => {}); });
