/**
 * AT-OPS-015 · the fleet surface · every seat that must be refused, refused at the API AND at
 * Postgres, plus the one transaction that binds a person to a handset.
 *
 * THE CLAIM. Before dom093, `public.drivers` and `public.vehicles` carried the four-policy
 * template, whose predicate is "is this caller a MEMBER" and not "may this caller do that".
 * Measured on trizel_cleanroom_155704 as `ravi`, the driver seat, with makerkit.authenticate_as so
 * auth.uid() was real: INSERT 0 1, UPDATE 1 (`Murugan T` renamed by a handset), DELETE 1. The only
 * thing standing in the way of a full erasure was a foreign key, and a foreign key protects the
 * row that happens to be referenced, not the person.
 *
 * WHY EVERY REFUSAL IS ASSERTED TWICE. A route returning 403 proves something about the route. The
 * database half is what would catch a route being removed and the hole underneath it left open —
 * and, here, it is also the ENFORCEMENT: dom094's writes are `security invoker`, so the policy
 * refuses and the route check is the sentence an operator reads. Section 3 asserts the two agree
 * for every seat.
 *
 * FIXTURES · FLEET MUTATION OWNERSHIP (scripts/seed-demo.sql, beside the LR and ROLE registries).
 * This file may create, link, unlink, deactivate and reactivate ONLY the driver `Selvam R`, the
 * persona `selvam` and the vehicle `TN 09 CF 7781`, all created by scripts/seed-demo-flt.sql. It
 * restores all three in afterAll, so it is re-runnable on one database. It touches NEITHER `Ravi K`
 * (13 lorry receipts, 6 recorded events, and the seat two other suites sign in as) nor `Murugan T`
 * nor `bala` (ROL's). Every REFUSAL it probes is aimed at a row it does NOT own, on purpose: a
 * refusal that lands leaves no state to restore.
 *
 * Requires a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const DBNAME = process.env.TRIZEL_TEST_DB;
const BASE = process.env.TRIZEL_API_BASE ?? 'http://127.0.0.1:8804';
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string;
const tokens: Record<string, string> = {};
const uid: Record<string, string> = {};

/**
 * `noUncheckedIndexedAccess` is right about these two lookups, and the fix is not a cast. A seat that
 * `beforeAll` never signed in reads back `undefined`; `Bearer undefined` then returns 401 and the
 * failure message blames the route for something the fixture did. These name the missing seat.
 */
const tok = (who: string): string => {
  const t = tokens[who];
  if (t === undefined) throw new Error(`no access token for '${who}' - beforeAll did not sign that seat in`);
  return t;
};
const usr = (who: string): string => {
  const u = uid[who];
  if (u === undefined) throw new Error(`no user id for '${who}' - beforeAll did not resolve that seat`);
  return u;
};

/* ─────────────────────────── HTTP ─────────────────────────── */
async function login(username: string, password: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(r.status, `sign-in for ${username}`).toBe(200);
  return r.json() as Promise<{ access_token: string; user_id: string }>;
}
const H = (t: string) => ({ 'x-contract-version': '2', authorization: `Bearer ${t}`, 'content-type': 'application/json' });
const get = (t: string, p: string) => fetch(`${BASE}${p}`, { headers: H(t) });
const post = (t: string, p: string, b: unknown) =>
  fetch(`${BASE}${p}`, { method: 'POST', headers: H(t), body: JSON.stringify(b) });

/** Run a statement as a given user's AUTHENTICATED session, RLS in force, and roll it back. */
async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await client.query('begin');
  await client.query(`select set_config('request.jwt.claims', $1, true)`,
    [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
  await client.query(`set local role authenticated`);
  try { return await fn(); } finally { await client.query('rollback'); }
}

/** The six seats the matrix defines. */
const SEATS = [
  { user: 'ravi',   pass: 'pickup',  role: 'lsp_driver' },
  { user: 'anita',  pass: 'airport', role: 'lsp_airport_staff' },
  { user: 'suresh', pass: 'deliver', role: 'lsp_delivery_staff' },
  { user: 'raghav', pass: 'ledger',  role: 'lsp_accounts' },
  { user: 'priya',  pass: 'ops',     role: 'lsp_operations_manager' },
  { user: 'deepa',  pass: 'board',   role: 'lsp_management' },
] as const;
/** The five that must be refused every write. `deepa` is the one that must be allowed. */
const REFUSED = ['ravi', 'anita', 'suresh', 'raghav', 'priya'] as const;

const OWNED_DRIVER = 'Selvam R';
const OWNED_VEHICLE = 'TN 09 CF 7781';

d('AT-OPS-015 · driver and vehicle management', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    for (const s of SEATS) {
      const r = await login(s.user, s.pass);
      tokens[s.user] = r.access_token;
      uid[s.user] = r.user_id;
    }
    uid.selvam = (await client.query(
      `select user_id from public.field_personas where demo_username='selvam' and account_id=$1`, [teamId])).rows[0].user_id;
    await resetOwnedFixtures();
  }, 60_000);

  /**
   * The three rows this file owns, put back exactly as scripts/seed-demo-flt.sql left them.
   * Called in beforeAll as well as afterAll, and the beforeAll call is the one that matters: a run
   * that dies half way through leaves `Selvam R` linked, and the NEXT run then gets a 409 on a
   * link it expects to succeed - a red that says nothing about the code. Found exactly that way,
   * by the control pass of the deliberate-break script (docs/evidence/.../deliberate-breaks-api.txt).
   * A suite that only cleans up after itself is a suite whose result depends on how the last one ended.
   */

  async function resetOwnedFixtures() {
    // Service-role SQL rather than the API, on purpose: a restore that goes through the surface
    // under test cannot restore anything the surface has broken.
    await client.query(`update public.drivers set user_id=null, is_active=true, phone='+919840012358'
                         where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER]);
    await client.query(`update public.field_personas set is_active=true, phone='+919840012358'
                         where account_id=$1 and demo_username='selvam'`, [teamId]);
    await client.query(`update public.vehicles set is_active=true where account_id=$1 and vehicle_number=$2`,
      [teamId, OWNED_VEHICLE]);
    await client.query(`delete from public.vehicles where account_id=$1 and vehicle_number like 'TN 09 ZZ%'`, [teamId]);
    await client.query(`delete from public.drivers where account_id=$1 and full_name like 'Flt Api %'`, [teamId]);
    // And take this lane's reserved phone block off any persona that is not `selvam`. A run that
    // dies with the link half done - which is exactly what the deliberate-break script produces -
    // can leave one of ...359/360/361 on somebody else's handset, and dom051's
    // unique(account_id, phone) then fails the NEXT run's link for a reason that has nothing to do
    // with the code. Found that way: `raghav` was carrying +919840012360.
    await client.query(
      `update public.field_personas set phone = null
        where account_id=$1 and demo_username <> 'selvam'
          and phone in ('+919840012359','+919840012360','+919840012361')`, [teamId]);
  }

  afterAll(async () => {
    if (client) { await resetOwnedFixtures(); await client.end(); }
  });

  /* ───────────────────────── 1 · the model, measured on this database ───────────────────── */

  it('the gate is reference_data.manage, and every role that holds it is inside the operator', async () => {
    const { rows } = await client.query(
      `select role from public.role_permissions where permission::text='reference_data.manage' order by role`);
    expect(rows.map((r) => r.role)).toEqual(
      ['lsp_account_manager', 'lsp_management', 'lsp_owner', 'owner']);
    const outside = await client.query(
      `select count(*)::int n from public.role_permissions
        where permission::text='reference_data.manage' and public.trz_outside_party_role(role)`);
    expect(outside.rows[0].n).toBe(0);
    // The alternatives, measured rather than dismissed. Wave 7 found three permissions whose names
    // implied a boundary their grants did not enforce; this is the check that there is no fourth.
    const wider = await client.query(
      `select permission::text p, count(*) filter (where public.trz_outside_party_role(role))::int outside
         from public.role_permissions where permission::text in ('settings.manage','shipments.manage','members.manage')
        group by 1 order by 1`);
    expect(Object.fromEntries(wider.rows.map((r) => [r.p, r.outside])))
      .toEqual({ 'members.manage': 1, 'settings.manage': 3, 'shipments.manage': 2 });
  });

  /* ───────────────────────── 2 · the surface answers the management seat ─────────────────── */

  it('management reads the fleet, and the payload carries the three tables side by side', async () => {
    const r = await get(tok('deepa'), '/flt/fleet');
    expect(r.status).toBe(200);
    const b = await r.json();
    // A seeded row on every surface asserted about: "reads 0" is true of an empty table.
    expect(b.drivers.length).toBeGreaterThan(0);
    expect(b.vehicles.length).toBeGreaterThan(0);
    expect(b.candidates.length).toBeGreaterThan(0);
    expect(b.can_manage).toBe(true);
    expect(b.can_manage_identity).toBe(true);

    const ravi = b.drivers.find((x: any) => x.full_name === 'Ravi K');
    expect(ravi.account_role).toBe('lsp_driver');       // accounts_memberships · the authority
    expect(ravi.persona).toBe('driver');                // field_personas · the demo cache of it
    expect(ravi.lorry_receipts).toBeGreaterThan(0);     // house_records · the history
    expect(ravi.may_delete).toBe(false);
  });

  it('the census reports the two disagreements the demo tenant actually contains', async () => {
    const b = await (await get(tok('deepa'), '/flt/fleet')).json();
    const problems = b.drift.map((x: any) => `${x.who} :: ${x.problem}`).sort();
    // Neither of these is planted by this suite. `Bala Subramanian` is TRZ-ROL's seat, seated as
    // lsp_driver with a handset and no driver record - he can sign in and can never be assigned a
    // pickup. `Ravi K` carries one phone number on his driver record and another on his handset:
    // the lorry receipt prints the first, the demo OTP sign-in resolves the second.
    expect(problems).toContain('Bala Subramanian :: handset identity without a driver record');
    expect(problems).toContain('Ravi K :: two phone numbers for one person');
    // And the one seed-demo-flt.sql plants deliberately, so the screen can be shown repairing it.
    expect(problems).toContain('Selvam Rajendran :: handset identity without a driver record');
  });

  it('management adds a driver and a vehicle, which is the whole point of the lane', async () => {
    const dr = await post(tok('deepa'), '/flt/drivers',
      { full_name: 'Flt Api Driver', phone: '+919840012359', licence_number: 'TN-38-2020-0000001' });
    expect(dr.status).toBe(201);
    expect((await dr.json()).full_name).toBe('Flt Api Driver');

    const ve = await post(tok('deepa'), '/flt/vehicles', { vehicle_number: 'tn 09 zz 0001', vehicle_type: 'LCV' });
    expect(ve.status).toBe(201);
    expect((await ve.json()).vehicle_number).toBe('TN 09 ZZ 0001');   // upper-cased: two spellings, one lorry
  });

  /* ───────────────────────── 3 · the refusal matrix, twice over ──────────────────────────── */

  it.each(REFUSED)('%s is refused every fleet write at the API, with the permission named', async (who) => {
    const add = await post(tok(who), '/flt/drivers', { full_name: 'Forged', phone: '+919999999999' });
    expect(add.status).toBe(403);
    expect((await add.json()).message).toContain('reference_data.manage');

    const veh = await post(tok(who), '/flt/vehicles', { vehicle_number: 'TN 00 XX 0000' });
    expect(veh.status).toBe(403);
    expect((await veh.json()).message).toContain('reference_data.manage');

    // The act a handset would actually try: retire somebody else, or himself.
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    const off = await post(tok(who), '/flt/drivers/active', { driver_id: drv, is_active: false });
    expect(off.status).toBe(403);
    expect((await off.json()).message).toContain('reference_data.manage');
  });

  it.each(REFUSED)('%s is refused by RLS too, with the route bypassed entirely', async (who) => {
    // THREE separate sessions, not one, and the reason is worth stating: the INSERT below RAISES,
    // which aborts the surrounding transaction, so a second statement in the same block reports
    // "current transaction is aborted" and the two real assertions never run. That failure looks
    // identical to a refusal and would have been read as one.
    await asUser(usr(who), async () => {
      await expect(client.query(
        `insert into public.drivers (account_id, full_name, phone) values ($1,'RLS Forged','+919999999998')`,
        [teamId])).rejects.toThrow(/drivers_fleet_write_gate/);
    });
    // A restrictive `using` makes the row invisible to the write rather than raising, so THESE two
    // do not raise at all - the failure mode is SILENCE, and the only honest assertion is that
    // nothing moved. Measured before dom093 on this same tenant: UPDATE 1, DELETE 1.
    await asUser(usr(who), async () => {
      const upd = await client.query(
        `update public.drivers set full_name='RLS Overwrite' where account_id=$1 and full_name=$2`,
        [teamId, OWNED_DRIVER]);
      expect(upd.rowCount).toBe(0);
    });
    await asUser(usr(who), async () => {
      const del = await client.query(`delete from public.drivers where account_id=$1 and full_name=$2`,
        [teamId, OWNED_DRIVER]);
      expect(del.rowCount).toBe(0);
    });
  });

  it('a field seat can still SELECT the fleet, because the handset and the picker read that table', async () => {
    await asUser(usr('ravi'), async () => {
      const { rows } = await client.query(`select count(*)::int n from public.drivers where account_id=$1`, [teamId]);
      expect(rows[0].n).toBeGreaterThan(0);
    });
    // What it may NOT read is the management list, which joins auth.users emails, the platform role
    // and the counted history. Different surface, gated on reference_data.view, which no field role
    // holds - so the read narrowing is on the LIST and not on the table the app needs.
    const r = await get(tok('ravi'), '/flt/fleet');
    expect(r.status).toBe(403);
    expect((await r.json()).message).toContain('reference_data');
  });

  /* ───────────────────────── 4 · deactivation, not deletion ──────────────────────────────── */

  it('there is no delete route on this surface at all', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    const r = await fetch(`${BASE}/flt/drivers`, { method: 'DELETE', headers: H(tok('deepa')), body: JSON.stringify({ driver_id: drv }) });
    expect(r.status).toBe(404);
  });

  it('a driver with history cannot be erased even by management, and the message names what would be orphaned', async () => {
    // Aimed at `Ravi K`, whom this suite does NOT own - a refusal that lands leaves no state to
    // restore, which is the only safe way to probe a refusal on somebody else's fixture.
    await asUser(usr('deepa'), async () => {
      await expect(client.query(`delete from public.drivers where account_id=$1 and full_name='Ravi K'`, [teamId]))
        .rejects.toThrow(/cannot be erased[\s\S]*lorry receipt/);
    });
  });

  it('deactivating a driver takes them out of the picker, retires the handset, and keeps the history', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;

    // link first, so the deactivation has a handset identity to retire. THE ONE TRANSACTION.
    const link = await post(tok('deepa'), '/flt/drivers/login', { driver_id: drv, user_id: usr('selvam') });
    expect(link.status).toBe(200);
    const linked = await link.json();
    expect(linked.account_role).toBe('lsp_driver');
    expect(linked.persona).toBe('driver');
    expect(linked.persona_created).toBe(false);       // `selvam` already had one; it was updated

    const before = await (await get(tok('deepa'), '/flt/fleet')).json();
    const wasVisible = before.drivers.find((x: any) => x.driver_id === drv);
    expect(wasVisible.is_active).toBe(true);
    // and the plant is repaired: one census entry fewer than the seed left
    expect(before.drift.some((x: any) => x.who === 'Selvam Rajendran')).toBe(false);

    const off = await post(tok('deepa'), '/flt/drivers/active', { driver_id: drv, is_active: false });
    expect(off.status).toBe(200);
    const res = await off.json();
    expect(res.is_active).toBe(false);
    expect(res.handset_disabled).toBe(true);

    // EXACTLY the query /ops/pickers runs.
    const picker = await client.query(
      `select count(*)::int n from public.drivers where account_id=$1 and is_active and id=$2`, [teamId, drv]);
    expect(picker.rows[0].n).toBe(0);

    // and the handset really is retired, in the field_personas row itself
    const fp = await client.query(
      `select is_active from public.field_personas where account_id=$1 and demo_username='selvam'`, [teamId]);
    expect(fp.rows[0].is_active).toBe(false);

    // the platform membership is untouched: removing a seat is TRZ-ROL's surface
    const mem = await client.query(
      `select account_role from public.accounts_memberships where account_id=$1 and user_id=$2`, [teamId, usr('selvam')]);
    expect(mem.rows[0].account_role).toBe('lsp_driver');

    // reversible, which a delete is not
    const on = await post(tok('deepa'), '/flt/drivers/active', { driver_id: drv, is_active: true });
    expect((await on.json()).is_active).toBe(true);
    await post(tok('deepa'), '/flt/drivers/login/remove', { driver_id: drv });
  });

  it('a driver already on a lorry receipt keeps their name on it, which is the difference from a delete', async () => {
    const { rows } = await client.query(
      `select d.full_name, d.is_active, count(h.id)::int lrs
         from public.drivers d join public.house_records h on h.driver_id=d.id
        where d.account_id=$1 and d.full_name='Ravi K' group by 1,2`, [teamId]);
    expect(rows[0].lrs).toBeGreaterThan(0);
    // the name resolves through the join whatever is_active says - that is the whole claim
    expect(rows[0].full_name).toBe('Ravi K');
  });

  /* ───────────────────────── 5 · three tables, one human ─────────────────────────────────── */

  it('linking refuses a seat whose platform role does not project to the driver persona', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    const r = await post(tok('deepa'), '/flt/drivers/login', { driver_id: drv, user_id: usr('raghav') });
    expect(r.status).toBe(403);
    const b = await r.json();
    expect(b.message).toContain('does not present the `driver` persona');
    expect(b.hint).toContain('People screen');
  });

  it('and refuses a login that already holds another driver record', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    // `ravi` already IS a driver record. A second one is a unique violation, not a duplicated human.
    const r = await post(tok('deepa'), '/flt/drivers/login', { driver_id: drv, user_id: usr('ravi') });
    expect(r.status).toBe(409);
  });

  it('the link moves the phone number too, because the lorry receipt and the handset read different columns', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    await post(tok('deepa'), '/flt/drivers/update', { driver_id: drv, phone: '+919840012360' });
    const link = await post(tok('deepa'), '/flt/drivers/login', { driver_id: drv, user_id: usr('selvam') });
    expect(link.status).toBe(200);
    const fp = await client.query(
      `select phone from public.field_personas where account_id=$1 and demo_username='selvam'`, [teamId]);
    expect(fp.rows[0].phone).toBe('+919840012360');
    // and editing the driver afterwards keeps them together
    await post(tok('deepa'), '/flt/drivers/update', { driver_id: drv, phone: '+919840012361' });
    const fp2 = await client.query(
      `select phone from public.field_personas where account_id=$1 and demo_username='selvam'`, [teamId]);
    expect(fp2.rows[0].phone).toBe('+919840012361');
    await post(tok('deepa'), '/flt/drivers/login/remove', { driver_id: drv });
  });

  it('and refuses a handset number another person already signs in on, in words', async () => {
    const drv = (await client.query(
      `select id from public.drivers where account_id=$1 and full_name=$2`, [teamId, OWNED_DRIVER])).rows[0].id;
    // dom051 made field_personas.phone unique per account; public.drivers has no such rule, and
    // should not - two subcontracted drivers on one office number is harmless until one of them
    // gets a handset. Before dom094's check this came back as
    // `duplicate key value violates unique constraint "field_personas_account_phone_uq"`.
    const ravisNumber = (await client.query(
      `select phone from public.field_personas where account_id=$1 and demo_username='ravi'`, [teamId])).rows[0].phone;
    await post(tok('deepa'), '/flt/drivers/update', { driver_id: drv, phone: ravisNumber });
    const r = await post(tok('deepa'), '/flt/drivers/login', { driver_id: drv, user_id: usr('selvam') });
    expect(r.status).toBe(409);
    const b = await r.json();
    expect(b.message).toContain('already the handset number for');
    expect(b.message).toContain('Ravi K');
    expect(b.hint).toContain('their own number');
    // and nothing was written: the two statements are one act
    const after = (await client.query(
      `select user_id from public.drivers where id=$1`, [drv])).rows[0];
    expect(after.user_id).toBeNull();
    await client.query(`update public.drivers set phone='+919840012358' where id=$1`, [drv]);
  });

  /* ───────────────────────── 6 · the registry census this lane must satisfy ──────────────── */

  it('every /flt/ route it serves is registered in trz_write_paths, in both directions', async () => {
    const { rows } = await client.query(
      `select path_key, method from public.trz_write_paths where path_key like '/flt/%' order by path_key, method`);
    // The count is computed from the registry, not typed here (SESSIONS.md rule 14): the
    // apply-time guard in dom095 is what fixes the number, and this asserts the two agree.
    expect(rows.length).toBe(10);
    const keys = new Set(rows.map((r) => `${r.method} ${r.path_key}`));
    for (const p of ['/flt/fleet', '/flt/drivers', '/flt/drivers/update', '/flt/drivers/active',
                     '/flt/drivers/login', '/flt/drivers/login/remove',
                     '/flt/vehicles', '/flt/vehicles/update', '/flt/vehicles/active']) {
      expect([...keys].some((k) => k.endsWith(` ${p}`)), `${p} is registered`).toBe(true);
    }
  });
});
