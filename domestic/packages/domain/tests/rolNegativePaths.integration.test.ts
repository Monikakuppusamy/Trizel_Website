/**
 * AT-PLT-013 · the role-management negative suite · every seat that must be refused, refused, at
 * the API AND at the database, plus the escalation matrix measured rather than assumed.
 *
 * THE CLAIM THIS FILE MAKES, in the words of migration 061's own comment: "a field handset must
 * never be able to change anybody's membership". A screen that hides a button is not authorisation,
 * and a route that returns 403 proves something about the route. So each refusal is asserted twice,
 * on the same seat and the same act: once over HTTP, and once against Postgres as that user's own
 * authenticated session with RLS in force. Section 3 is the half that would catch a route being
 * removed and the hole underneath it being left open.
 *
 * THE SECOND THING IT MEASURES is the platform, not this module. Section 4 asks what happens when a
 * management seat reaches for more than it holds, and it does not assume the platform stops it -
 * it checks, and records the answer either way. The answer, at the time of writing, is that the
 * platform's own role-change path does NOT stop it (GAP-01/02 below and in
 * migrations/tests/rol_membership_authority.test.sql), and that this module's does.
 *
 * FIXTURES. nerv/SESSIONS.md rule 11: a suite owns what it mutates. This file re-seats only `bala`
 * and `nithya` - created by scripts/seed-demo-rol.sql and recorded as ROL-owned under ROLE MUTATION
 * OWNERSHIP in scripts/seed-demo.sql - and puts them back before it ends, so it is re-runnable on
 * one database. Every REFUSAL it probes is aimed at a seat it does NOT own, on purpose: a refusal
 * that lands leaves no state to restore.
 *
 * Requires a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DBNAME = process.env.TRIZEL_TEST_DB;
const BASE = process.env.TRIZEL_API_BASE ?? 'http://127.0.0.1:8801';
const d = describe.runIf(!!DBNAME);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let client: Client;
let teamId: string;
let primaryOwner: string;
const uid: Record<string, string> = {};
const tokens: Record<string, string> = {};

/* ─────────────────────────── HTTP ─────────────────────────── */
async function login(username: string, password: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(r.status, `sign-in for ${username}`).toBe(200);
  return r.json() as Promise<{ access_token: string }>;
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

/** The six seats the matrix defines, plus the two this lane owns. */
const SEATS = [
  { user: 'ravi',    pass: 'pickup',  role: 'lsp_driver' },
  { user: 'anita',   pass: 'airport', role: 'lsp_airport_staff' },
  { user: 'suresh',  pass: 'deliver', role: 'lsp_delivery_staff' },
  { user: 'raghav',  pass: 'ledger',  role: 'lsp_accounts' },
  { user: 'deepa',   pass: 'board',   role: 'lsp_management' },
  { user: 'priya',   pass: 'ops',     role: 'lsp_operations_manager' },
] as const;
const FIELD = ['ravi', 'anita', 'suresh'] as const;

/** The six routes this lane serves, with the permissions the registry records for each. */
const ROUTES = [
  { method: 'GET',  path: '/rol/members',            perms: ['members.manage', 'roles.manage'], body: null },
  { method: 'GET',  path: '/rol/invitations',        perms: ['members.manage', 'roles.manage'], body: null },
  { method: 'GET',  path: '/rol/audit',              perms: ['members.manage', 'roles.manage'], body: null },
  { method: 'POST', path: '/rol/members/role',       perms: ['members.manage', 'roles.manage'],
    body: { user_id: '00000000-0000-0000-0000-000000000001', role: 'lsp_driver' } },
  // A DELIBERATELY INVALID email, like the deliberately non-existent uuid above it. The seat that
  // DOES hold invites.manage reaches the handler and gets 400; every seat that does not is turned
  // away with 403 first, which is the only thing this matrix claims. A valid address here would
  // have management actually creating an invitation on every run - a suite quietly seeding the
  // fixture it is measuring.
  { method: 'POST', path: '/rol/invitations',        perms: ['invites.manage'],
    body: { email: 'probe', role: 'lsp_driver' } },
  { method: 'POST', path: '/rol/invitations/revoke', perms: ['invites.manage'], body: { id: 2147483647 } },
] as const;

const INVITEE = 'rol.invitee@svaan.local';

d('AT-PLT-013 · the role-management negative suite', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    primaryOwner = (await client.query(
      `select primary_owner_user_id from public.accounts where slug='broekman-demo'`)).rows[0].primary_owner_user_id;
    for (const s of SEATS) tokens[s.user] = (await login(s.user, s.pass)).access_token;
    for (const u of [...SEATS.map((s) => s.user), 'bala', 'nithya']) {
      uid[u] = (await client.query(
        `select user_id from public.field_personas where demo_username=$1`, [u])).rows[0].user_id;
    }
    // Leave no state from a previous run: this file may be run twice against one database.
    await client.query(`delete from public.invitations where account_id=$1 and email=$2`, [teamId, INVITEE]);
    await client.query(
      `delete from public.accounts_memberships m using auth.users u
        where u.id = m.user_id and m.account_id = $1 and u.email = $2`, [teamId, INVITEE]);
  });
  afterAll(async () => {
    // bala and nithya go back to the roles seed-demo-rol.sql gave them, whatever this file did.
    for (const [who, role] of [['bala', 'lsp_driver'], ['nithya', 'lsp_airport_staff']] as const) {
      await client.query(
        `update public.accounts_memberships set account_role=$3
          where account_id=$1 and user_id=$2 and account_role <> $3`, [teamId, uid[who], role]);
      await client.query(
        `update public.field_personas set persona = public.trz_persona_for_role($3), is_active = true
          where account_id=$1 and user_id=$2 and persona <> public.trz_persona_for_role($3)`,
        [teamId, uid[who], role]);
    }
    await client.query(
      `delete from public.invitations where account_id=$1 and email = any($2::text[])`,
      [teamId, [INVITEE, 'rol.audit-fixture@svaan.local', 'rol.revoked@svaan.local', 'outsider@svaan.local']]);
    await client.query(
      `delete from public.accounts_memberships m using auth.users u
        where u.id = m.user_id and m.account_id = $1 and u.email = $2`, [teamId, INVITEE]);
    await client.end();
  });

  /* ═══════════ 1 · THE CENSUS · this lane's surface is registered ═══════════ */

  it('every /rol/ path in the source is registered, and every registered /rol/ row is served', async () => {
    // The same derivation migration 063's census uses, narrowed to this lane's file so a route
    // added here without a registry row fails in THIS suite too, next to the code that added it.
    const src = readFileSync(join(ROOT, 'packages/demo-api/routes/rol.ts'), 'utf8');
    const found = new Set<string>();
    for (const m of src.matchAll(/url\.pathname\s*===\s*'([^']+)'/g)) found.add(m[1]!);
    for (const m of src.matchAll(/url\.pathname\.startsWith\('([^']+)'\)/g)) found.add(`${m[1]!}*`);
    // SIX distinct path keys, not seven rows: /rol/invitations is served by both GET and POST, and
    // path_key is the KEY, not the row. The registry carries 7 rows over these 6 keys.
    expect(found.size, 'the scan found a surface rather than silently matching nothing').toBe(6);

    const registered = new Set<string>((await client.query(
      `select distinct path_key from public.trz_write_paths where path_key like '/rol/%'`))
      .rows.map((r) => r.path_key));
    expect([...found].filter((p) => !registered.has(p)).sort(),
      'a new /rol/ endpoint must be registered with the permission it needs before it ships').toEqual([]);
    expect([...registered].filter((p) => !found.has(p)).sort(),
      'and the registry must not describe a path that does not exist').toEqual([]);
  });

  it('every registered /rol/ row names a permission, and the write rows are marked as writes', async () => {
    const rows = (await client.query(
      `select path_key, method, is_write, required_permissions, audience
         from public.trz_write_paths where path_key like '/rol/%' order by path_key, method`)).rows;
    expect(rows.length).toBe(7);
    for (const r of rows) {
      expect(r.required_permissions.length, `${r.method} ${r.path_key} must require a permission`).toBeGreaterThan(0);
      expect(r.audience, `${r.method} ${r.path_key} is a staff surface`).toBe('staff');
    }
    expect(rows.filter((r) => r.is_write).map((r) => r.path_key).sort())
      .toEqual(['/rol/invitations', '/rol/invitations/revoke', '/rol/members/role']);
  });

  /* ═══════════ 2 · THE REFUSAL MATRIX AT THE API · 6 seats x 6 routes ═══════════ */

  it('every route refuses every seat the matrix does not grant it, and the 403 names the permission', async () => {
    let refusals = 0, admitted = 0;
    for (const route of ROUTES) {
      for (const seat of SEATS) {
        const holds = (await client.query(
          `select exists (select 1 from public.role_permissions
                           where role=$1 and permission::text = any($2::text[])) as ok`,
          [seat.role, route.perms])).rows[0].ok as boolean;
        const r = route.method === 'GET'
          ? await get(tokens[seat.user]!, route.path)
          : await post(tokens[seat.user]!, route.path, route.body);
        const b = await r.json();
        if (holds) {
          // It reached the handler. Whether the (deliberately impossible) body succeeds is not this
          // suite's claim - only that the seat was not turned away for lacking the permission.
          expect(r.status, `${seat.role} on ${route.method} ${route.path}`).not.toBe(403);
          admitted++;
        } else {
          expect(r.status, `${seat.role} on ${route.method} ${route.path}`).toBe(403);
          expect(route.perms.some((p) => String(b.message).includes(p)),
            `the 403 for ${route.path} must name the permission it wants, not just say "access": ${b.message}`).toBe(true);
          refusals++;
        }
      }
    }
    expect(refusals + admitted).toBe(ROUTES.length * SEATS.length);
    // Five of the six seats hold nothing here. If this number ever drops, a permission has moved.
    expect(refusals, 'the great majority of the 36 combinations must be refusals').toBe(30);
    expect(admitted, 'and exactly one seat - management - gets through').toBe(6);
  });

  it('a client asserting a role in the body, a header or the query string is ignored', async () => {
    for (const attempt of [
      { label: 'body field', init: { role: 'lsp_management', account_role: 'owner', persona: 'management' }, headers: {} },
      { label: 'header',     init: {}, headers: { 'x-account-role': 'lsp_management', 'x-persona': 'management' } },
    ]) {
      const r = await fetch(`${BASE}/rol/members/role`, {
        method: 'POST', headers: { ...H(tokens['ravi']!), ...attempt.headers },
        body: JSON.stringify({ user_id: uid['bala'], ...attempt.init }),
      });
      expect(r.status, `spoofing via ${attempt.label}`).toBe(403);
      expect(String((await r.json()).message)).toContain('members.manage');
    }
    const q = await fetch(`${BASE}/rol/members?role=lsp_management&account_role=owner`, { headers: H(tokens['ravi']!) });
    expect(q.status, 'spoofing via the query string').toBe(403);
    // ...and bala did not move, which is the assertion that the refusals above were real.
    expect((await client.query(
      `select account_role from public.accounts_memberships where account_id=$1 and user_id=$2`,
      [teamId, uid['bala']])).rows[0].account_role).toBe('lsp_driver');
  });

  /* ═══════════ 3 · RLS AGREES · the same refusals, at the database ═══════════ */

  it('no path where the API refuses and RLS would not: each field seat is refused at Postgres too', async () => {
    for (const who of FIELD) {
      await asUser(uid[who]!, async () => {
        await expect(client.query(`select * from public.trz_account_members($1::uuid)`, [teamId]),
          `${who}: the seat directory`).rejects.toThrow(/members\.manage/);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(
          `select * from public.trz_set_member_role($1::uuid,$2::uuid,'lsp_delivery_staff')`, [teamId, uid['bala']]),
          `${who}: changing a role`).rejects.toThrow(/members\.manage/);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(
          `select * from public.trz_set_member_role($1::uuid,$2::uuid,'lsp_management')`, [teamId, uid[who]]),
          `${who}: changing their OWN role, which is the escalation a handset would try`).rejects.toThrow(/members\.manage/);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(
          `select * from public.trz_invite_member($1::uuid,$2,'lsp_driver')`, [teamId, `${who}-invented@svaan.local`]),
          `${who}: inviting`).rejects.toThrow(/invites\.manage/);
      });
      // Every function on this surface refuses the SAME WAY - it raises, it does not hand back an
      // empty list. Found by deliberately removing the route check (rule 12) and watching a driver
      // get 200 with an empty body from a function that filtered instead of refusing.
      await asUser(uid[who]!, async () => {
        await expect(client.query(`select * from public.trz_assignable_roles($1::uuid)`, [teamId]),
          `${who}: the role list`).rejects.toThrow(/members\.manage/);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(`select * from public.trz_account_invitations($1::uuid)`, [teamId]),
          `${who}: the invitation list`).rejects.toThrow(/members\.manage/);
      });
      // the raw tables, with no function in the way at all
      await asUser(uid[who]!, async () => {
        const u = await client.query(
          `update public.accounts_memberships set account_role='owner' where account_id=$1 and user_id=$2`,
          [teamId, uid['bala']]);
        expect(u.rowCount, `${who}: a raw membership UPDATE changes no row (there is no UPDATE policy at all)`).toBe(0);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(
          `insert into public.accounts_memberships (user_id, account_id, account_role)
           values (gen_random_uuid(), $1, 'lsp_management')`, [teamId]),
          `${who}: a raw membership INSERT`).rejects.toThrow(/row-level security/);
      });
      await asUser(uid[who]!, async () => {
        await expect(client.query(
          `insert into public.invitations (email, account_id, invited_by, role, invite_token)
           values ($2, $1, $3, 'lsp_management', 'rol-probe')`, [teamId, `${who}-raw@svaan.local`, uid[who]]),
          `${who}: a raw invitation INSERT`).rejects.toThrow();
      });
      // ...and none of that is a broken session: he still reads the membership list.
      await asUser(uid[who]!, async () => {
        const r = await client.query(
          `select count(*)::int as n from public.accounts_memberships where account_id=$1`, [teamId]);
        expect(r.rows[0].n, `${who} still READS the seats - the refusals are about changing, not about being locked out`)
          .toBeGreaterThan(5);
      });
    }
  });

  it('the audit trail is unreadable to a field seat — and readable to management, which is what makes the zero mean something', async () => {
    // THIS SUITE MAKES THE HISTORY IT THEN PROVES IS INVISIBLE. It did not, at first, and the
    // clean-room caught it on the very first fresh database: trz_membership_audit is empty until
    // something writes to it, this test runs before the role-change test, and "a field seat reads
    // zero rows" was therefore true of an empty table. That is the exact defect the assertion below
    // exists to prevent, one level up (nerv/SESSIONS.md rule 11 and rule 12 together).
    // An invite + revoke pair is used rather than a role change: it produces two audit rows and
    // leaves no membership altered, so it cannot disturb the seats other tests assert against.
    const made = await (await post(tokens['deepa']!, '/rol/invitations',
      { email: 'rol.audit-fixture@svaan.local', role: 'lsp_driver', note: 'rolNegativePaths: audit fixture' })).json();
    expect(made.id, 'the fixture invitation was created').toBeGreaterThan(0);
    expect((await post(tokens['deepa']!, '/rol/invitations/revoke', { id: made.id })).status).toBe(200);

    const mgmt = await asUser(uid['deepa']!, async () =>
      (await client.query(`select count(*)::int as n from public.trz_membership_audit where account_id=$1`, [teamId])).rows[0].n);
    expect(mgmt, 'management must see history, or the zeros below prove only that the table is empty').toBeGreaterThanOrEqual(2);
    for (const who of FIELD) {
      const n = await asUser(uid[who]!, async () =>
        (await client.query(`select count(*)::int as n from public.trz_membership_audit`)).rows[0].n);
      expect(n, `${who} reads no membership history`).toBe(0);
    }
  });

  /* ═══════════ 4 · ESCALATION · what management may reach for ═══════════ */

  it('management cannot grant itself, or anybody, more than its own seat holds', async () => {
    const probes = [
      { role: 'owner',                  why: 'the account-owner role' },
      { role: 'lsp_account_manager',    why: 'level 11, above management at 16' },
      { role: 'lsp_owner',              why: 'level 12' },
      { role: 'lsp_operations_manager', why: 'level 13 - a DOMESTIC role management still cannot hand out' },
      { role: 'lsp_billing_specialist', why: 'level 14' },
      { role: 'invoice_admin',          why: 'level 4, a platform role with 20 permissions' },
    ];
    // ...and the ones hierarchy does NOT stop, because management out-ranks every one of them.
    // Handed to this lane by TRZ-VEN: `customer` carries vendors.view, which migration 064's cost
    // policies accept, so this seat would read the partner network, the buy rates and the cost
    // lines. Three shipper_* roles are in the same state. Hierarchy answers "go ahead" for all nine.
    const outside = ['customer', 'partner', 'subcontractor', 'vendor',
                     'shipper_account_manager', 'shipper_procurement_manager',
                     'shipper_operations_coordinator', 'shipper_finance_controller', 'shipper_auditor'];
    let hierarchyWouldAllow = 0;
    for (const role of outside) {
      const elevated = (await client.query(
        `select public.has_more_elevated_role($1::uuid,$2::uuid,$3::varchar) as ok`,
        [uid['deepa'], teamId, role])).rows[0].ok as boolean;
      if (elevated) hierarchyWouldAllow++;
      const r = await post(tokens['deepa']!, '/rol/members/role', { user_id: uid['bala'], role });
      expect(r.status, `management seating an outside party as ${role}`).toBe(403);
      expect(String((await r.json()).message), role).toMatch(/party OUTSIDE the logistics operator/);
      const inv = await post(tokens['deepa']!, '/rol/invitations', { email: 'outsider@svaan.local', role });
      expect(inv.status, `management INVITING an outside party as ${role}`).toBe(403);
    }
    // All nine sit BELOW management on this LSP tenant, for two different reasons. customer, partner,
    // subcontractor and vendor are outside every account's family, so from dom141 (TRZ-318) they rank
    // 1000 + level. The five shipper_* roles are NOT outside here: the tenant is typed 'shipper' (the
    // column default), so they keep their raw levels, 19-23, which are simply below management's 16.
    // Either way the platform's own predicate answers "go ahead" and only the outside-party rule stops
    // them. On the old global ladder this was six: partner 8, subcontractor 9 and vendor 10 sat ABOVE
    // management, which is why the outside-party rule is checked first, and still is.
    expect(hierarchyWouldAllow,
      'the per-family ladder ranks all nine outside roles below management, so only the outside-party rule refuses them').toBe(9);
    // and the screen is offered none of them, from the same function the write asks
    const roles = (await (await get(tokens['deepa']!, '/rol/members')).json()).roles;
    expect(roles.filter((x: any) => x.assignable && outside.includes(x.role_name)), 'none offered').toEqual([]);
    expect(roles.filter((x: any) => x.assignable).map((x: any) => x.role_name).sort(),
      'exactly the five LSP seats management may fill, and nothing else').toEqual(
      ['lsp_accounts', 'lsp_airport_staff', 'lsp_delivery_staff', 'lsp_driver', 'lsp_management']);
    for (const p of probes) {
      const r = await post(tokens['deepa']!, '/rol/members/role', { user_id: uid['bala'], role: p.role });
      expect(r.status, `management granting ${p.role} (${p.why})`).toBe(403);
      const msg = String((await r.json()).message);
      expect(msg, `the refusal for ${p.role} must explain itself`).toMatch(
        p.role === 'owner' ? /Ownership is transferred, not granted/ : /sits at hierarchy level|only grant a role at or below/);
    }
    // and the target did not move
    expect((await client.query(
      `select account_role from public.accounts_memberships where account_id=$1 and user_id=$2`,
      [teamId, uid['bala']])).rows[0].account_role).toBe('lsp_driver');
  });

  it('management cannot re-seat itself, the primary owner, or anybody who out-ranks it', async () => {
    const cases: Array<[string, string, RegExp]> = [
      [uid['deepa']!,  'itself',            /cannot update your own account membership/i],
      [primaryOwner,   'the primary owner', /primary account owner cannot be actioned/i],
      [uid['priya']!,  'the ops desk',      /do not have permission to action a member/i],
    ];
    for (const [target, label, pattern] of cases) {
      const r = await post(tokens['deepa']!, '/rol/members/role', { user_id: target, role: 'lsp_accounts' });
      expect(r.status, `management re-seating ${label}`).toBe(403);
      expect(String((await r.json()).message), `${label}`).toMatch(pattern);
    }
  });

  it('THE PLATFORM GAP, measured rather than assumed: its own path would have allowed exactly what ours refuses', async () => {
    // This is not an assertion about this module. It is the measurement the module exists for, taken
    // live so it cannot go stale, and it is what makes the six refusals above worth having.
    const args = (await client.query(
      `select p.pronargs::int as n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
        where ns.nspname='public' and p.proname='can_action_account_member'`)).rows[0].n;
    expect(args, 'can_action_account_member takes (account, target user) and nothing else, so the platform\'s role-change path has nowhere to check the role being GRANTED').toBe(2);

    const verdict = await asUser(uid['deepa']!, async () =>
      (await client.query(`select public.can_action_account_member($1::uuid,$2::uuid) as ok`, [teamId, uid['bala']])).rows[0].ok);
    expect(verdict, 'and it answers TRUE for management against a driver, which is the whole of what the platform checks before writing whatever role it was handed').toBe(true);

    // The write the platform's server action performs after that verdict is a service-role UPDATE
    // (account-members.service.ts: "we use the Admin client ... since we do not set any RLS
    // policies"). Reproduced here in a rolled-back transaction, to show the outcome rather than
    // describe it - and then rolled back, because it is a demonstration and not a state we keep.
    await client.query('begin');
    await client.query(
      `update public.accounts_memberships set account_role='owner' where account_id=$1 and user_id=$2`,
      [teamId, uid['bala']]);
    const escalated = (await client.query(
      `select m.account_role, (select count(*)::int from public.role_permissions rp where rp.role=m.account_role) as perms
         from public.accounts_memberships m where m.account_id=$1 and m.user_id=$2`, [teamId, uid['bala']])).rows[0];
    await client.query('rollback');
    expect(escalated.account_role, 'the platform path leaves a driver holding `owner`').toBe('owner');
    expect(escalated.perms, 'with every permission on the platform').toBeGreaterThan(40);

    // ...and this module's path, same caller, same target, same role.
    const ours = await post(tokens['deepa']!, '/rol/members/role', { user_id: uid['bala'], role: 'owner' });
    expect(ours.status, 'while this module refuses it').toBe(403);

    // Since dom136 the platform's server action no longer makes that service-role write: it calls
    // update_account_member_role as the signed-in user, which checks the role being granted.
    const platformNow = await asUser(uid['deepa']!, async () => {
      try {
        await client.query(`select public.update_account_member_role($1::uuid, $2::uuid, 'owner')`, [teamId, uid['bala']]);
        return 'granted';
      } catch (e) {
        return (e as { code?: string }).code ?? 'error';
      }
    });
    expect(platformNow, 'and the platform path, same caller, same target, same role, now refuses it too (TRZ-032)').toBe('42501');
  });

  it('management CAN re-seat somebody it out-ranks, and the demo persona follows the role', async () => {
    const r = await post(tokens['deepa']!, '/rol/members/role',
      { user_id: uid['bala'], role: 'lsp_delivery_staff', note: 'rolNegativePaths: the positive case' });
    expect(r.status, 'the refusals above are about the permission, not about the path being inert').toBe(200);
    const b = await r.json();
    expect(b.from_role).toBe('lsp_driver');
    expect(b.to_role).toBe('lsp_delivery_staff');
    expect(b.persona_before).toBe('driver');
    expect(b.persona_after, 'migration 062 binds the persona to the role, so a role change that left it behind would manufacture drift on every use').toBe('delivery');
    // bigint arrives from node-postgres as a string, deliberately - it does not fit a JS number.
    expect(Number(b.audit_id)).toBeGreaterThan(0);

    const drift = (await client.query(
      `select count(*)::int as n from public.trz_persona_role_drift() where account_id=$1`, [teamId])).rows[0].n;
    expect(drift, 'and the change creates no drift').toBe(0);

    // a no-op is refused with a sentence, not with the platform trigger's "Only the account_role can be updated"
    const again = await post(tokens['deepa']!, '/rol/members/role', { user_id: uid['bala'], role: 'lsp_delivery_staff' });
    expect(again.status).toBe(400);
    expect(String((await again.json()).message)).toMatch(/already holds/);

    // put him back — this file owns bala, and leaves him where the seed put him
    const back = await post(tokens['deepa']!, '/rol/members/role',
      { user_id: uid['bala'], role: 'lsp_driver', note: 'rolNegativePaths: restoring the fixture' });
    expect(back.status).toBe(200);
    expect((await back.json()).persona_after).toBe('driver');
  });

  /* ═══════════ 5 · INVITATIONS ═══════════ */

  it('an invitation cannot be created into a role the inviter does not out-rank', async () => {
    for (const role of ['owner', 'lsp_account_manager', 'lsp_operations_manager']) {
      const r = await post(tokens['deepa']!, '/rol/invitations', { email: 'escalate@svaan.local', role });
      expect(r.status, `inviting into ${role}`).toBe(403);
    }
    const dup = await post(tokens['deepa']!, '/rol/invitations', { email: 'ravi@svaan.local', role: 'lsp_driver' });
    expect(dup.status, 'inviting somebody who already holds a seat').toBe(409);
    const bad = await post(tokens['deepa']!, '/rol/invitations', { email: 'not-an-address', role: 'lsp_driver' });
    expect(bad.status, 'inviting a string that is not an email address').toBe(400);
    expect((await client.query(
      `select count(*)::int as n from public.invitations where account_id=$1 and email like 'escalate%'`,
      [teamId])).rows[0].n, 'and none of them left a row behind').toBe(0);
  });

  it('an invitation into a named role is created, is listed without its token, and puts the invitee in that seat', async () => {
    const r = await post(tokens['deepa']!, '/rol/invitations',
      { email: INVITEE, role: 'lsp_airport_staff', note: 'rolNegativePaths' });
    expect(r.status).toBe(201);
    const inv = await r.json();
    expect(inv.role).toBe('lsp_airport_staff');
    expect(inv.persona, 'the screen can say which handset this person will get').toBe('airport');
    expect(Object.keys(inv), 'the token does not come back to the operator: it is a credential, and this call sends no email (dom135)')
      .not.toContain('invite_token');
    const token = (await client.query(
      `select invite_token from public.invitations where account_id=$1 and email=$2`, [teamId, INVITEE])).rows[0].invite_token;
    expect(String(token).length, 'the row still carries one, for the email to send').toBeGreaterThan(30);

    const listed = await (await get(tokens['deepa']!, '/rol/invitations')).json();
    const row = listed.invitations.find((x: any) => x.email === INVITEE);
    expect(row, 'it is in the directory').toBeTruthy();
    expect(Object.keys(row), 'and the directory does not carry the token - a directory is not a place to leave credentials lying')
      .not.toContain('invite_token');
    expect(row.invited_by).toBe('Deepa Krishnan');

    // the PLATFORM's own accept, unchanged, is what seats them
    const invitee = (await client.query(
      `select coalesce((select id from auth.users where email=$1),
                       tests.create_supabase_user('rolinvitee', $1)) as id`, [INVITEE])).rows[0].id;
    await client.query(`select public.accept_invitation($1, $2::uuid)`, [token, invitee]);
    const seated = (await client.query(
      `select account_role from public.accounts_memberships where account_id=$1 and user_id=$2`, [teamId, invitee])).rows;
    expect(seated.length, 'the invitee holds a seat').toBe(1);
    expect(seated[0].account_role, 'on exactly the role they were invited into - AT-PLT-013\'s invite half, end to end').toBe('lsp_airport_staff');
    expect((await client.query(`select count(*)::int as n from public.invitations where invite_token=$1`,
      [token])).rows[0].n, 'and the token is consumed, so it cannot be replayed').toBe(0);
  });

  it('an invitation can be revoked, and the history records both acts with who did them', async () => {
    const made = await (await post(tokens['deepa']!, '/rol/invitations',
      { email: 'rol.revoked@svaan.local', role: 'lsp_driver' })).json();
    const rev = await post(tokens['deepa']!, '/rol/invitations/revoke', { id: made.id });
    expect(rev.status).toBe(200);
    expect((await client.query(`select count(*)::int as n from public.invitations where id=$1`, [made.id])).rows[0].n).toBe(0);

    const audit = await (await get(tokens['deepa']!, '/rol/audit')).json();
    const actions = audit.entries.map((e: any) => e.action);
    expect(actions, 'the history carries every kind of act this lane performs').toEqual(
      expect.arrayContaining(['role_changed', 'invited', 'invite_revoked']));
    expect(audit.entries.every((e: any) => e.actor && e.actor !== 'unknown'),
      'and every entry names who did it - a revoked invitation that leaves no trace is the half that hides a mistake').toBe(true);
  });
});
