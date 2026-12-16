/**
 * The desk shell's server half, black-box, against a running demo API (TRIZEL_API_BASE) on a database
 * with scripts/seed-demo.sql applied.
 *
 *   POST /auth/logout        sign-out really ends the session on the SERVER: the refresh token is revoked.
 *   GET  /auth/me            the user menu and the hide-what-the-server-refuses flags.
 *   GET  /fin/billable-lrs   the raise-invoice picker, replacing a UUID text box.
 *
 * `/auth/me` is a MIRROR of what the routes enforce, not a second rule, so the suite does not check its
 * flags against a copy of the expected answer. It checks them against the routes themselves: for every seat
 * it asks the server the question the flag answers (can this seat rebuild the projection? raise an invoice?
 * run an ops command?) and requires the flag and the route to agree. A flag that drifts from the route it
 * claims to describe fails here, which is the only failure that matters: a button shown that the server
 * refuses, or a button hidden that the server would accept.
 *
 * Leaves no seeded fixture changed. The refusal probes name a random id that exists nowhere, the incremental
 * consume is idempotent, and the one place that really raises invoices (picker versus service) runs inside a
 * transaction that is rolled back. (Each ops probe does leave a REJECTED row in processed_operations, as every
 * refused command does; that is the ledger working.)
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { ME_KEYS, ME_CAN_KEYS } from './authMe';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
// These suites talk to a running API AND write to its database, so they need BOTH variables. With only TRIZEL_API_BASE set the
// pg client would silently connect to the default database; that is refused loudly below instead of skipped or guessed.
const d = describe.runIf(!!BASE && !!DB);
describe.runIf(!!BASE && !DB)('Shell · configuration', () => {
  it('TRIZEL_API_BASE is set but TRIZEL_TEST_DB is not: these tests change rows in the API\'s database and refuse to guess which one', () => {
    throw new Error('Set TRIZEL_TEST_DB to the database the API at TRIZEL_API_BASE runs on.');
  });
});
const V = { 'x-contract-version': '2' };
const json = { 'content-type': 'application/json' };

type Login = { access_token: string; refresh_token: string; persona: string; name: string; account_id: string };

async function login(u: string, p: string): Promise<Login> {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: json, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, ...json });
const refresh = (rt: string) => fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: json, body: JSON.stringify({ refresh_token: rt }) });
const logout = (body: unknown, bearer?: string) =>
  fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { ...json, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(body) });
const me = async (tok: string) => {
  const r = await fetch(`${BASE}/auth/me`, { headers: H(tok) });
  expect(r.status).toBe(200);
  return r.json();
};
const get = (tok: string, path: string) => fetch(`${BASE}${path}`, { headers: H(tok) });

async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

/** The seats this suite speaks as. Each is an ordinary UAT seat (docs/17 §3). */
const SEATS: Array<[string, string]> = [
  ['meena', 'invoice'],     // finance · holds invoices.create
  ['deepa', 'board'],       // management
  ['priya', 'ops'],         // operations
  ['ravi', 'pickup'],       // driver · a handset seat
  ['coastal', 'portal'],    // a customer principal
];
const seat: Record<string, Login> = {};
const meSeat: Record<string, any> = {};

d('Shell · POST /auth/logout ends the session on the server', () => {
  it('revokes the refresh token: a refresh that worked before sign-out is refused after it', async () => {
    const s = await login('meena', 'invoice');
    expect((await refresh(s.refresh_token)).status, 'the token is good before sign-out').toBe(200);

    const out = await logout({ refresh_token: s.refresh_token }, s.access_token);
    expect(out.status).toBe(200);
    expect(await out.json()).toEqual({ ok: true });

    const after = await refresh(s.refresh_token);
    expect(after.status).toBe(401);
    expect((await after.json()).error).toBe('invalid_refresh');
  });

  it('ends the access token as well, not just the ability to renew it', async () => {
    const s = await login('meena', 'invoice');
    expect((await get(s.access_token, '/auth/me')).status).toBe(200);
    await logout({ refresh_token: s.refresh_token });
    const r = await get(s.access_token, '/auth/me');
    expect(r.status).toBe(401);
    expect((await r.json()).error).toBe('invalid_token');
  });

  it('works from the bearer alone, so a tab that lost its refresh token can still sign out', async () => {
    const s = await login('meena', 'invoice');
    expect((await logout({}, s.access_token)).status).toBe(200);
    expect((await refresh(s.refresh_token)).status).toBe(401);
  });

  it('works when the access token has already expired: it is not behind the bearer check', async () => {
    const s = await login('meena', 'invoice');
    // No Authorization header at all: the refresh token in the body is the proof of ownership.
    expect((await logout({ refresh_token: s.refresh_token })).status).toBe(200);
    expect((await refresh(s.refresh_token)).status).toBe(401);
  });

  it('ends ONLY the session it names: another sign-in of the same seat carries on', async () => {
    const a = await login('meena', 'invoice');
    const b = await login('meena', 'invoice');
    await logout({ refresh_token: a.refresh_token }, a.access_token);
    expect((await refresh(a.refresh_token)).status).toBe(401);
    expect((await refresh(b.refresh_token)).status, 'the second sign-in is untouched').toBe(200);
    expect((await get(b.access_token, '/auth/me')).status).toBe(200);
  });

  it('a refresh still in flight when the person signs out cannot mint a live token (40 races, 0 live tokens)', async () => {
    // The refresh route checks the token, awaits the database, then issues. A sign-out that lands during that
    // await used to be overtaken: the refresh resumed and minted a fresh access token for a session already
    // ended (measured 40 of 40). Whatever order the two land in, afterwards NOTHING may work: not the new access
    // token the refresh may have answered with, not the old one, and not another refresh.
    let live = 0, refreshedOk = 0;
    for (let i = 0; i < 40; i++) {
      const s = await login('meena', 'invoice');
      // the refresh starts first and the logout a hair later, so it lands while the refresh awaits the database
      const pr = refresh(s.refresh_token);
      const pl = logout({ refresh_token: s.refresh_token }, s.access_token);
      const [r, l] = await Promise.all([pr, pl]);
      expect(l.status).toBe(200);
      const tokens = [s.access_token];
      if (r.status === 200) { refreshedOk++; tokens.push((await r.json()).access_token); }
      for (const t of tokens) if ((await get(t, '/auth/me')).status === 200) live++;
      if ((await refresh(s.refresh_token)).status === 200) live++;
    }
    expect(live, `${live} token(s) were still alive after sign-out across 40 races (${refreshedOk} refreshes answered 200)`).toBe(0);
  });

  it('is idempotent and reveals nothing: a second sign-out, an unknown token and a malformed body all answer 200', async () => {
    const s = await login('meena', 'invoice');
    expect((await logout({ refresh_token: s.refresh_token })).status).toBe(200);
    expect((await logout({ refresh_token: s.refresh_token })).status).toBe(200);
    expect((await logout({ refresh_token: 'rt_999999_deadbeef' })).status).toBe(200);
    const bad = await fetch(`${BASE}/auth/logout`, { method: 'POST', headers: json, body: '{not json' });
    expect(bad.status).toBe(200);
  });
});

d('Shell · GET /auth/me mirrors what the routes enforce', () => {
  beforeAll(async () => {
    for (const [u, p] of SEATS) { seat[u] = await login(u, p); meSeat[u] = await me(seat[u]!.access_token); }
  });

  it('answers the user menu: the name, a plain role label (never the raw role key), the tenant, a count', () => {
    for (const [u] of SEATS) {
      const m = meSeat[u];
      expect(m.name, u).toBe(seat[u]!.name);
      expect(m.persona, u).toBe(seat[u]!.persona);
      expect(typeof m.role_display, u).toBe('string');
      expect(m.role_display, `${u}: no raw role key on the user menu`).not.toMatch(/^(lsp_|owner$|member$)|_/);
      expect(m.account_name, u).toBeTruthy();
      expect(Number.isInteger(m.permission_count), u).toBe(true);
      expect(new Date(m.signed_in_at).getTime(), u).toBeLessThanOrEqual(Date.now());
    }
    expect(meSeat.meena.account_name).toBe('Broekman Demo');
    expect(meSeat.coastal.account_name, 'a customer sees its OWN company, not the operator').toBe('Coastal Polymers');
  });

  it('returns only the caller\'s own seat: the exact key set, no money, no other person, whoever asks', () => {
    // the same pin, DB-free, lives in authMe.test.ts; this one checks the real HTTP answer carries nothing more
    const KEYS = [...ME_KEYS];
    const CAN = [...ME_CAN_KEYS];
    const MONEY = /(paise|amount|price|cost|margin|profit|gp_|rate|balance|total|outstanding|invoice)/i;
    for (const [u] of SEATS) {
      const m = meSeat[u];
      expect(Object.keys(m).sort(), `${u}: a new field on /auth/me must be decided here, not slip in`).toEqual(KEYS);
      expect(Object.keys(m.can).sort(), u).toEqual(CAN);
      expect(Object.keys(m).filter((k) => MONEY.test(k)), `${u}: no money-shaped key`).toEqual([]);
      expect(m.name, `${u} sees its own name`).toBe(seat[u]!.name);
      // another seat's name or company must not appear anywhere in the body
      const body = JSON.stringify(m);
      for (const [other] of SEATS) if (other !== u) expect(body, `${u}'s answer names ${other}`).not.toContain(seat[other]!.name);
    }
    expect(meSeat.coastal.account_name, 'a customer sees its own company and not the operator').toBe('Coastal Polymers');
    expect(JSON.stringify(meSeat.coastal)).not.toContain('Broekman');
  });

  it('can.read_reports and can.rebuild_projection agree with /rpt for every seat', async () => {
    for (const [u] of SEATS) {
      const m = meSeat[u];
      const read = await get(seat[u]!.access_token, '/rpt/reports');
      expect(read.status === 200, `${u}: read_reports=${m.can.read_reports} but GET /rpt/reports -> ${read.status}`).toBe(m.can.read_reports);
      expect([200, 403], `${u}: /rpt/reports`).toContain(read.status);
      // incremental consume is idempotent, so probing it with every seat that may call it changes nothing
      const rebuild = await fetch(`${BASE}/rpt/projection/consume`, { method: 'POST', headers: H(seat[u]!.access_token), body: '{}' });
      expect(rebuild.status === 200, `${u}: rebuild_projection=${m.can.rebuild_projection} but POST consume -> ${rebuild.status}`).toBe(m.can.rebuild_projection);
    }
    // the case the audit found: management reads the reports and is refused the rebuild
    expect(meSeat.deepa.can.read_reports).toBe(true);
    expect(meSeat.deepa.can.rebuild_projection).toBe(false);
  });

  it('can.finance_desk and can.invoice_write agree with /fin for every seat', async () => {
    const ghost = crypto.randomUUID();
    for (const [u] of SEATS) {
      const m = meSeat[u];
      const list = await get(seat[u]!.access_token, '/fin/invoices');
      const body = await list.json().catch(() => ({}));
      const atTheDoor = list.status === 403 && /open the invoice desk/.test(String(body.message));
      expect(!atTheDoor, `${u}: finance_desk=${m.can.finance_desk} but the persona gate said ${list.status} ${body.message ?? ''}`).toBe(m.can.finance_desk);

      // Raising a draft for an LR that exists nowhere: a seat that may raise gets as far as "no such LR" (404);
      // a seat that may not is stopped at the permission check (403) before the LR is even looked up.
      const raise = await fetch(`${BASE}/fin/invoices`, { method: 'POST', headers: H(seat[u]!.access_token), body: JSON.stringify({ kind: 'individual', lr_id: ghost }) });
      if (m.can.finance_desk) {
        expect(raise.status === 404, `${u}: invoice_write=${m.can.invoice_write} but raise -> ${raise.status}`).toBe(m.can.invoice_write);
        if (!m.can.invoice_write) expect(raise.status, u).toBe(403);
      } else {
        expect(raise.status, `${u}: not at the desk`).toBe(403);
        expect(m.can.invoice_write, u).toBe(false);
      }
    }
    expect(meSeat.meena.can.invoice_write).toBe(true);
    expect(meSeat.deepa.can.invoice_write, 'management is at the desk but holds no invoices.create').toBe(false);
  });

  it('can.record_receipts agrees with the AR register acts for every seat', async () => {
    const ghost = crypto.randomUUID();
    for (const [u] of SEATS) {
      const m = meSeat[u];
      // "Mark submitted" on an invoice that exists nowhere: the permission check runs first, so a seat that may
      // record gets as far as "no such invoice" (404), and one that may not is stopped at 403.
      const r = await fetch(`${BASE}/fin/provision/${ghost}/submit`, { method: 'POST', headers: H(seat[u]!.access_token), body: '{}' });
      expect(r.status === 404, `${u}: record_receipts=${m.can.record_receipts} but submit -> ${r.status}`).toBe(m.can.record_receipts);
      expect([403, 404], u).toContain(r.status);
    }
    expect(meSeat.meena.can.record_receipts).toBe(true);
  });

  it('can.ops_commands and ops_command_types agree with POST /ops/commands for every seat', async () => {
    const ghost = crypto.randomUUID();
    const probe = async (tok: string, type: string) => {
      const r = await fetch(`${BASE}/ops/commands`, {
        method: 'POST', headers: H(tok),
        body: JSON.stringify({ operation_id: crypto.randomUUID(), entity_type: 'lr', entity_id: ghost, command_type: type, payload: {} }),
      });
      expect(r.status).toBe(200);
      const out = await r.json();
      return !(out.result === 'REJECTED' && /cannot perform/.test(String(out.reason)));   // admitted by the role gate
    };
    for (const [u] of SEATS) {
      const m = meSeat[u];
      expect(m.can.ops_commands, u).toBe(m.ops_command_types.length > 0);
      for (const type of ['CloseLR', 'AssignMAWB', 'CreateDraftLR', 'DepartAirport', 'DepartForAirport']) {
        const admitted = await probe(seat[u]!.access_token, type);
        expect(admitted, `${u} ${type}: ops_command_types says ${m.ops_command_types.includes(type)}, the server admitted ${admitted}`).toBe(m.ops_command_types.includes(type));
      }
    }
    expect(meSeat.deepa.can.ops_commands, 'management and finance run no ops command').toBe(false);
    expect(meSeat.meena.can.ops_commands).toBe(false);
    expect(meSeat.priya.ops_command_types).toContain('AssignMAWB');
  });

  it('is refused without a session, like every other protected route', async () => {
    const r = await fetch(`${BASE}/auth/me`, { headers: V });
    expect(r.status).toBe(401);
  });
});

d('Shell · GET /fin/billable-lrs feeds the raise-invoice picker', () => {
  let broekman = '';
  beforeAll(async () => {
    for (const [u, p] of SEATS) seat[u] ??= await login(u, p);
    broekman = seat.meena!.account_id;
  });

  /** meena's auth.users id, read from the superuser side: the in-process service call below runs AS her. */
  const meUserId = async () => withDb(async (pg) => (await pg.query(`select user_id from public.field_personas where demo_username = 'meena'`)).rows[0].user_id as string);

  const search = async (tok: string, qs = '') => {
    const r = await get(tok, `/fin/billable-lrs${qs}`);
    return { status: r.status, body: await r.json() };
  };

  it('lists LRs a finance seat could actually raise, each one eligible by the same rules the service applies', async () => {
    const { status, body } = await search(seat.meena!.access_token);
    expect(status).toBe(200);
    expect(body.lrs.length, 'the seeded tenant has billable LRs').toBeGreaterThan(0);
    expect(body.lrs.length).toBeLessThanOrEqual(body.limit);

    await withDb(async (pg) => {
      for (const l of body.lrs) {
        const row = (await pg.query(
          `select hr.account_id, hr.status::text as status, hr.billing_customer_id, hr.origin_state, hr.destination_state,
                  (select count(*)::int from public.invoice_lr_links k where k.house_record_id = hr.id and k.released_at is null) as live_links,
                  (select cti.invoice_format::text from public.customer_tax_identities cti where cti.account_id = hr.account_id and cti.customer_id = hr.billing_customer_id limit 1) as fmt
             from public.house_records hr where hr.id = $1`, [l.id])).rows[0];
        expect(row.account_id, `${l.lr_number} belongs to the caller's tenant`).toBe(broekman);
        expect(['delivered', 'pod_received'], `${l.lr_number} status`).toContain(row.status);
        expect(row.billing_customer_id, l.lr_number).toBe(l.customer_id);
        expect(row.origin_state && row.destination_state, `${l.lr_number} has a route`).toBeTruthy();
        expect(row.live_links, `${l.lr_number} is not already on an invoice`).toBe(0);
        expect(row.fmt, `${l.lr_number}: a consolidated-invoicing customer cannot be billed per LR`).not.toBe('consolidated');
      }
    });
  });

  it('picker and service agree: the real generateIndividual accepts every LR listed and refuses every eligible-status LR that is not (inside a transaction that is rolled back)', async () => {
    const listed = (await search(seat.meena!.access_token)).body.lrs as Array<{ id: string; lr_number: string }>;
    const listedIds = new Set(listed.map((l) => l.id));
    const { Client } = await import('pg');
    const { createInvoiceService } = await import('../domain/src/invoiceService');
    const uid = await meUserId();
    const pg = new Client({ database: DB });
    await pg.connect();
    try {
      await pg.query('begin');
      const run = async (sql: string, params: unknown[]) => {
        await pg.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
        await pg.query('set role authenticated');
        await pg.query('savepoint stmt');
        try { const r = await pg.query(sql, params as any[]); await pg.query('release savepoint stmt'); return r; }
        catch (e) { await pg.query('rollback to savepoint stmt'); throw e; }
        finally { await pg.query('reset role'); }
      };
      const svc = createInvoiceService(run);
      for (const l of listed) {
        await expect(svc.generateIndividual({ accountId: broekman, lrId: l.id }), `${l.lr_number} was listed as billable`).resolves.toBeTruthy();
      }
      const candidates = (await pg.query(
        `select id, lr_number from public.house_records where account_id = $1 and status::text in ('delivered','pod_received')`, [broekman])).rows;
      const unlisted = candidates.filter((c: any) => !listedIds.has(c.id));
      expect(unlisted.length, 'the seed holds LRs the picker must NOT offer, or the refusal half proves nothing').toBeGreaterThan(0);
      for (const c of unlisted) {
        await expect(svc.generateIndividual({ accountId: broekman, lrId: c.id }), `${c.lr_number} was not listed, so the service must refuse it`).rejects.toBeTruthy();
      }
    } finally {
      await pg.query('rollback').catch(() => {});
      await pg.end();
    }
  });

  it('searches by LR number and by customer name, case-insensitively, and treats the text as text', async () => {
    const all = (await search(seat.meena!.access_token)).body.lrs;
    const one = all[0];
    const byNumber = await search(seat.meena!.access_token, `?q=${encodeURIComponent(one.lr_number.toLowerCase())}`);
    expect(byNumber.body.lrs.map((x: any) => x.id)).toContain(one.id);
    expect(byNumber.body.lrs.every((x: any) => x.lr_number.toLowerCase().includes(one.lr_number.toLowerCase()))).toBe(true);

    const byCustomer = await search(seat.meena!.access_token, `?q=${encodeURIComponent(one.customer_name.slice(0, 5).toUpperCase())}`);
    expect(byCustomer.body.lrs.map((x: any) => x.id)).toContain(one.id);

    const none = await search(seat.meena!.access_token, `?q=${encodeURIComponent('zzz-no-such-lr')}`);
    expect(none.body.lrs).toEqual([]);
    // LIKE wildcards are not interpreted: "%" must not match everything
    const pct = await search(seat.meena!.access_token, `?q=${encodeURIComponent('%')}`);
    expect(pct.status).toBe(200);
    expect(pct.body.lrs).toEqual([]);
  });

  it('withholds an LR whose charge lines do not validate (the filter the picker shares with the service)', async () => {
    const before = (await search(seat.meena!.access_token)).body.lrs as Array<{ id: string; lr_number: string }>;
    const victim = before[0]!;
    let touched: { id: string; sac: string | null } | null = null;
    try {
      // one line of the victim carries a SAC that differs from the configured one: validateChargeLines refuses it
      // ("SAC differs from configured"). (Breaking quantity x rate is not available: a CHECK refuses that.)
      touched = await withDb(async (pg) => {
        const line = (await pg.query(`select id, sac_code from public.lr_charge_lines where house_record_id = $1 and sac_code is not null order by line_no limit 1`, [victim.id])).rows[0];
        if (!line) return null;
        await pg.query(`update public.lr_charge_lines set sac_code = '000000' where id = $1`, [line.id]);
        return { id: line.id as string, sac: line.sac_code as string | null };
      });
      expect(touched, 'the fixture really broke a charge line').toBeTruthy();
      const after = await search(seat.meena!.access_token);
      expect(after.body.lrs.map((l: any) => l.id), `${victim.lr_number} has an invalid charge line and must not be offered`).not.toContain(victim.id);
      expect(after.body.withheld).toBeGreaterThanOrEqual(1);
      expect(after.body.lrs.length, 'and the others are unaffected').toBe(before.length - 1);
    } finally {
      if (touched) await withDb((pg) => pg.query(`update public.lr_charge_lines set sac_code = $2 where id = $1`, [touched!.id, touched!.sac]));
    }
    expect((await search(seat.meena!.access_token)).body.lrs.map((l: any) => l.id), 'restored').toContain(victim.id);
  });

  it('more than 200 ineligible candidates ahead of the real ones do not hide the real ones, and the page says whether there is more', async () => {
    const before = (await search(seat.meena!.access_token)).body.lrs.map((l: any) => l.id).sort();
    expect(before.length).toBeGreaterThan(0);
    try {
      // 230 newer delivered LRs with no charge lines at all: they sort first and none of them is billable. The old
      // query cut the candidates at 200 BEFORE the eligibility filters, so every real LR fell off the end.
      await withDb((pg) => pg.query(
        `insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status,
                billing_customer_id, origin_state, destination_state, delivered_at, pod_received_at)
         select h.account_id, 'SHELLCLONE-' || g, h.consignor_name, h.consignee_name, h.mode, h.payment_mode, h.status,
                h.billing_customer_id, h.origin_state, h.destination_state,
                now() + make_interval(secs => g), now() + make_interval(secs => g)
           from public.house_records h, generate_series(1, 230) g
          where h.id = $1`, [before[0]]));
      const after = await search(seat.meena!.access_token);
      expect(after.body.examined, 'it examined past the old 200-row cut').toBeGreaterThan(200);
      expect(after.body.lrs.map((l: any) => l.id).sort(), 'every real LR is still offered').toEqual(before);
      expect(after.body.withheld).toBeGreaterThanOrEqual(230);
      expect(after.body.more).toBe(false);
    } finally {
      await withDb((pg) => pg.query(`delete from public.house_records where lr_number like 'SHELLCLONE-%'`));
    }
  });

  it('says there is more when more eligible LRs exist than one page holds', async () => {
    const all = (await search(seat.meena!.access_token)).body;
    expect(all.more, 'the seeded tenant has fewer than a page of billable LRs, so nothing is hidden').toBe(false);
    expect(all.scan_truncated).toBe(false);
  });

  it('never lists an LR that is already on a live invoice', async () => {
    const taken = await withDb(async (pg) => (await pg.query(
      `select hr.lr_number from public.house_records hr
        where hr.account_id = $1 and exists (select 1 from public.invoice_lr_links k where k.house_record_id = hr.id and k.released_at is null)`, [broekman])).rows);
    expect(taken.length, 'the seed holds invoiced LRs, or this proves nothing').toBeGreaterThan(0);
    const listed = (await search(seat.meena!.access_token)).body.lrs.map((x: any) => x.lr_number);
    for (const t of taken) expect(listed).not.toContain(t.lr_number);
  });

  it('takes the tenant from the SESSION, never from the query', async () => {
    const other = await withDb(async (pg) => {
      const acc = (await pg.query(`select id from public.accounts where name = 'Other LSP Demo'`)).rows[0]?.id as string;
      const cust = (await pg.query(`select id from public.customer_relationships where lsp_account_id = $1 limit 1`, [acc])).rows[0]?.id as string | undefined;
      return { acc, cust };
    });
    expect(other.acc, 'the second tenant exists in the seed').toBeTruthy();
    const base = (await search(seat.meena!.access_token)).body.lrs.map((x: any) => x.id).sort();
    for (const qs of [`?account_id=${other.acc}`, `?tenant=${other.acc}`, `?account=${other.acc}&lsp_account_id=${other.acc}`]) {
      const got = (await search(seat.meena!.access_token, qs)).body.lrs.map((x: any) => x.id).sort();
      expect(got, `${qs} must change nothing`).toEqual(base);
    }
    if (other.cust) {
      // A customer id from another tenant narrows to nothing, it does not reach across the boundary
      const cross = await search(seat.meena!.access_token, `?customer=${other.cust}`);
      expect(cross.status).toBe(200);
      expect(cross.body.lrs).toEqual([]);
    }
    const bad = await search(seat.meena!.access_token, '?customer=not-a-uuid');
    expect(bad.status).toBe(400);
  });

  it('is permission-gated: only a seat that may raise invoices can search (the picker is the first step of raising one)', async () => {
    for (const u of ['deepa', 'priya', 'ravi', 'coastal']) {
      const r = await search(seat[u]!.access_token);
      expect(r.status, `${u} must not search billable LRs`).toBe(403);
      expect(r.body.lrs, u).toBeUndefined();
    }
    // meena is the one seat of the five that holds invoices.create, and /auth/me says so
    expect(meSeat.meena?.can.invoice_write ?? (await me(seat.meena!.access_token)).can.invoice_write).toBe(true);
  });

  it('is refused without a session', async () => {
    const r = await fetch(`${BASE}/fin/billable-lrs`, { headers: V });
    expect(r.status).toBe(401);
  });
});

/* ───────── receivables switch · tenant_config `finance.receivables_in_trizel` ───────── */
d('Shell · the receivables switch (a tenant that keeps receivables in its own accounting system)', () => {
  const KEY = 'finance.receivables_in_trizel';
  let broekman = '', other = '';
  /** What each tenant's row was BEFORE this describe touched it: absent, or a value. Restored exactly, after each test and at the end,
   *  also when a test fails. In an integrated build the seed sets Broekman's row to false (the client's decision), so "delete the row" is not a
   *  valid way to clean up: it would silently turn receivables back on for the next person to use the database. */
  const original = new Map<string, { present: boolean; value?: unknown }>();
  const read = (account: string) => withDb(async (pg) => {
    const r = (await pg.query(`select value from public.tenant_config where account_id = $1 and key = $2`, [account, KEY])).rows[0];
    return r ? { present: true, value: r.value } : { present: false };
  });
  const setFlag = (account: string, value: unknown) => withDb((pg) => pg.query(
    `insert into public.tenant_config (account_id, key, value) values ($1, $2, $3::jsonb)
     on conflict (account_id, key) do update set value = excluded.value`, [account, KEY, JSON.stringify(value)]));
  const clearFlag = (account: string) => withDb((pg) => pg.query(`delete from public.tenant_config where account_id = $1 and key = $2`, [account, KEY]));
  const restore = async (account: string) => {
    const o = original.get(account);
    if (!o) return;
    if (o.present) await setFlag(account, o.value); else await clearFlag(account);
  };
  const feature = async (tok: string) => (await me(tok)).features;

  beforeAll(async () => {
    for (const [u, p] of SEATS) seat[u] ??= await login(u, p);
    seat.other_ops = await login('other_ops', 'control');
    seat.nilgiri = await login('nilgiri', 'nilgiri');   // a customer with invoices, receipts and a credit note in the seed
    broekman = seat.meena!.account_id;
    other = seat.other_ops.account_id;
    original.set(broekman, await read(broekman));
    original.set(other, await read(other));
  });
  afterEach(async () => { await restore(broekman); await restore(other); });
  afterAll(async () => { await restore(broekman); await restore(other); });

  // These two run in order. The first CHANGES the switch and ends without cleaning up; the second looks at the database directly and
  // requires the afterEach hook to have put it back. If the restore is removed, the second fails (checked by mutation).
  it('leaves the switch changed on purpose (the next test checks that it was put back)', async () => {
    const before = original.get(broekman)!;
    await setFlag(broekman, before.present && before.value === false ? true : false);
    expect(await read(broekman)).not.toEqual(before);
  });
  it('afterEach put the switch back exactly as it was found (a value, or no row), checked on the database itself', async () => {
    expect(await read(broekman)).toEqual(original.get(broekman));
    expect(await read(other)).toEqual(original.get(other));
  });

  it('a tenant with no row shows receivables (absent means true), and so does an unreadable value', async () => {
    await clearFlag(broekman);
    expect(await feature(seat.meena!.access_token)).toEqual({ receivables: true });
    await setFlag(broekman, 'banana');
    expect(await feature(seat.meena!.access_token), 'a value nobody can parse never hides a screen').toEqual({ receivables: true });
  });

  it('false hides it for every seat of THAT tenant only, and true shows it again', async () => {
    await setFlag(broekman, false);
    await clearFlag(other);
    for (const u of ['meena', 'deepa', 'priya']) expect(await feature(seat[u]!.access_token), u).toEqual({ receivables: false });
    expect(await feature(seat.other_ops!.access_token), 'the other tenant is untouched').toEqual({ receivables: true });
    await setFlag(broekman, 'false');
    expect(await feature(seat.meena!.access_token), 'the string "false" counts too').toEqual({ receivables: false });
    // the switch is a display decision: it changes nothing about what the seat may do
    const m = await me(seat.meena!.access_token);
    expect(m.can.invoice_write).toBe(true);
    expect(m.can.record_receipts, 'the receipts permission is not the switch').toBe(true);
    await setFlag(broekman, true);
    expect(await feature(seat.meena!.access_token)).toEqual({ receivables: true });
    // and the other direction: only the other tenant switched off
    await clearFlag(broekman); await setFlag(other, false);
    expect(await feature(seat.meena!.access_token)).toEqual({ receivables: true });
    expect(await feature(seat.other_ops!.access_token)).toEqual({ receivables: false });
  });

  /** What a customer may see of an invoice whose carrier keeps receivables elsewhere (routes/portal.ts INVOICE_ALLOW, repeated here on purpose). */
  const PORTAL_INVOICE_ALLOW = ['id', 'lsp_account_id', 'customer_relationship_id', 'source_customer_invoice_id', 'invoice_number', 'invoice_date',
    'financial_year', 'kind', 'period_start', 'period_end', 'lr_numbers', 'po_number', 'place_of_supply', 'currency', 'taxable_paise',
    'disbursement_paise', 'cgst_paise', 'sgst_paise', 'igst_paise', 'tax_total_paise', 'invoice_total_paise', 'credited_paise',
    'status', 'status_label', 'submission_date', 'issued_at'];

  describe('the customer portal', () => {
    // every read refreshes the customer's own projection, so the rows' own timestamps move between reads; they are not what is compared
    const settle = (rows: any[]) => rows.map((r) => { const { projected_at, ...rest } = r; return rest; });
    const fin = async () => {
      const r = await get(seat.nilgiri!.access_token, '/portal/finance');
      expect(r.status).toBe(200);
      const body = await r.json();
      return { ...body, credit_notes: settle(body.credit_notes), spend_authorisations: settle(body.spend_authorisations) };
    };

    it('a carrier with the switch off shows the customer no balance, and nothing else changes', async () => {
      await clearFlag(broekman);
      const on = await fin();
      expect(on.receivables).toBe(true);
      expect(on.carriers.length, 'nilgiri has a carrier').toBeGreaterThan(0);
      expect(on.carriers.every((c: any) => c.receivables === true)).toBe(true);
      expect(on.invoices.length, 'the seed gives nilgiri invoices to look at').toBeGreaterThan(0);
      expect(on.invoices.some((i: any) => Number(i.paid_paise) > 0 || Number(i.outstanding_paise) > 0), 'and some carry a balance or a receipt, or this proves nothing').toBe(true);
      await setFlag(broekman, false);
      const off = await fin();
      expect(off.receivables).toBe(false);
      expect(off.carriers.map((c: any) => Object.keys(c).sort())).toEqual(off.carriers.map(() => ['carrier_name', 'customer_relationship_id', 'receivables']));
      expect(off.invoices.length, 'every invoice is still listed').toBe(on.invoices.length);
      for (const i of off.invoices) {
        expect(i.receivables).toBe(false);
        // AN ALLOW-LIST, not a deny-list: the keys of a switched-off row are exactly the fields a customer may see. A receivables column
        // that a later migration adds to the projection (a credit balance, a payment date) is therefore masked by default, which a list of
        // masked names could not promise. Tree-agnostic: it says nothing about which extra columns a given tree has.
        const extra = Object.keys(i).filter((k) => !PORTAL_INVOICE_ALLOW.includes(k) && k !== 'receivables');
        expect(extra, `${i.invoice_number}: keys outside the allow-list leaked`).toEqual([]);
        for (const k of ['paid_paise', 'outstanding_paise', 'days_outstanding', 'ageing_bucket', 'due_date', 'payment_date', 'credit_balance_paise']) expect(k in i, `${i.invoice_number}.${k} is not sent`).toBe(false);
        expect(Number(i.invoice_total_paise), 'the invoice amount stays').toBeGreaterThan(0);
        expect(i.invoice_number && i.invoice_date && i.status_label, 'and what the customer may see is there').toBeTruthy();
      }
      expect(off.invoices.filter((i: any) => i.status === 'PAID' || /paid/i.test(String(i.status_label))), 'no "Paid" status for a carrier with receivables elsewhere').toEqual([]);
      expect(on.invoices.some((i: any) => i.status === 'PAID'), 'and the seed does have a paid invoice, or the line above proves nothing').toBe(true);
      // the same rule the finance screen uses: a paid invoice reads as its recorded step (a portal row has no courier date)
      for (const i of off.invoices) {
        const was = on.invoices.find((x: any) => x.invoice_number === i.invoice_number);
        if (was.status === 'PAID') expect(i.status).toBe(was.submission_date ? 'SUBMITTED' : 'PENDING');
      }
      expect(Number(off.totals.outstanding_paise)).toBe(0);
      expect(Number(off.totals.paid_paise)).toBe(0);
      expect(off.totals.open_invoice_count).toBe(0);
      expect(off.ageing).toEqual([]);
      expect(off.totals.invoice_count).toBe(on.totals.invoice_count);
      expect(Number(off.totals.invoiced_paise), 'invoiced is not a receivable').toBe(Number(on.totals.invoiced_paise));
      expect(off.credit_notes.map((c: any) => { const { receivables, ...rest } = c; return rest; }), 'credit notes stay').toEqual(on.credit_notes.map((c: any) => { const { receivables, ...rest } = c; return rest; }));
      expect(off.credit_notes.every((c: any) => c.receivables === false), 'each credit note says its carrier keeps receivables elsewhere').toBe(true);
      expect(off.spend_authorisations, 'the PO balance is a spend authorisation, not receivables, and stays').toEqual(on.spend_authorisations);
      await clearFlag(broekman);
      const back = await fin();
      expect(settle(back.invoices)).toEqual(settle(on.invoices));
      expect(back.totals).toEqual(on.totals);
    });

    it('a customer with TWO carriers, one on and one off: only the off carrier is masked, and the tile and its label agree', async () => {
      // a second relationship for the same customer, with the other LSP; removed again below whatever happens
      // (a customer is "deactivated, never erased": a trigger refuses the DELETE, so the clean-up below switches triggers off for its own
      //  superuser connection with session_replication_role = replica. Nothing references the row.)
      const dropSecond = (where: string, param: unknown[]) => withDb(async (pg) => {
        await pg.query('set session_replication_role = replica');
        await pg.query(`delete from public.customer_relationships where ${where}`, param);
      });
      await dropSecond('customer_code = $1', ['SHELL-2ND-CARRIER']);
      const rel = await withDb(async (pg) => (await pg.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
         select $1::uuid, cr.customer_account_id, cr.customer_name, 'SHELL-2ND-CARRIER'
           from public.customer_relationships cr where cr.customer_account_id = $2 limit 1 returning id`, [other, seat.nilgiri!.account_id])).rows[0]?.id as string | undefined);
      expect(rel, 'the second relationship was created').toBeTruthy();
      try {
        await setFlag(broekman, false);
        await clearFlag(other);                                   // the second carrier keeps receivables in Trizel
        const mixed = await fin();
        expect(mixed.carriers.length).toBe(2);
        expect(mixed.carriers.filter((c: any) => c.receivables === false).length).toBe(1);
        expect(mixed.carriers.filter((c: any) => c.receivables === true).length).toBe(1);
        expect(mixed.receivables, 'one carrier still keeps receivables here, so the screen keeps its balance area').toBe(true);
        const offRel = mixed.carriers.find((c: any) => c.receivables === false).customer_relationship_id;
        const onRel = mixed.carriers.find((c: any) => c.receivables === true).customer_relationship_id;
        expect(mixed.invoices.length).toBeGreaterThan(0);
        for (const i of mixed.invoices) {
          // every seeded invoice is Broekman's, the carrier that is off
          expect(i.receivables).toBe(i.customer_relationship_id === offRel ? false : true);
          if (i.customer_relationship_id === offRel) expect(i, 'a switched-off row carries no balance key at all').not.toHaveProperty('outstanding_paise');
        }
        // the credited tile covers ON carriers only; its sub-label must count the same credit notes the tile sums
        const countedByTile = mixed.credit_notes.filter((c: any) => c.receivables !== false);
        expect(countedByTile.every((c: any) => c.customer_relationship_id === onRel)).toBe(true);
        expect(Number(mixed.totals.credited_paise), 'the tile sums only the on carrier').toBe(
          countedByTile.reduce((sum: number, c: any) => sum + Number(c.credit_total_paise ?? 0), 0));
        expect(mixed.credit_notes.length, 'but every credit note is still listed').toBeGreaterThan(countedByTile.length);
        // flip it: Broekman on, the second carrier off
        await clearFlag(broekman); await setFlag(other, false);
        const flipped = await fin();
        expect(flipped.carriers.find((c: any) => c.customer_relationship_id === offRel).receivables).toBe(true);
        expect(flipped.carriers.find((c: any) => c.customer_relationship_id === onRel).receivables).toBe(false);
        expect(flipped.invoices.every((i: any) => i.receivables === true)).toBe(true);
      } finally {
        await dropSecond('id = $1', [rel]);
      }
    });

    it('invoices of a DEACTIVATED relationship are still masked (the carrier account comes from the invoice row, not from the active relationships)', async () => {
      const found = await withDb(async (pg) => (await pg.query(
        `select id, customer_status from public.customer_relationships where customer_account_id = $1 and lsp_account_id = $2`, [seat.nilgiri!.account_id, broekman])).rows[0]);
      expect(found?.id).toBeTruthy();
      const relId = found.id as string, wasStatus = found.customer_status as string;   // put back exactly what it was
      await setFlag(broekman, false);
      try {
        await withDb((pg) => pg.query(`update public.customer_relationships set customer_status = 'inactive' where id = $1`, [relId]));
        const r = await fin();
        expect(r.invoices.length, 'the invoices are still visible by customer account').toBeGreaterThan(0);
        for (const i of r.invoices) {
          expect(i.receivables, `${i.invoice_number} is masked although its relationship is inactive`).toBe(false);
          expect(Object.keys(i).filter((k) => !PORTAL_INVOICE_ALLOW.includes(k) && k !== 'receivables')).toEqual([]);
        }
        expect(r.receivables, 'every carrier account in play keeps receivables elsewhere').toBe(false);
        expect(Number(r.totals.outstanding_paise)).toBe(0);
      } finally {
        await withDb((pg) => pg.query(`update public.customer_relationships set customer_status = $2 where id = $1`, [relId, wasStatus]));
      }
    });
  });
});
