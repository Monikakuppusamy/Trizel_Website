/**
 * AT-PLT-015 · the negative-path suite · every write path, every role, and the census that keeps it
 * exhaustive instead of illustrative.
 *
 * AT-PLT-015 asks for: "API tests proving every write path that matters per-role rejects a spoofed
 * role claim, and that persona resolution + RLS agree (no path where API allows what RLS denies or
 * vice versa) for the 5 roles", with the acceptance criterion "the suite failing if any endpoint
 * starts trusting a client-supplied role".
 *
 * THE STANDARD THIS MATCHES is TRZ-COM's AT-COM-014 (buySideConfidentiality.test.ts): the surface
 * is DERIVED FROM SOURCE and compared against a declared registry, so a lane that adds an endpoint
 * without classifying it fails this file. A suite that lists the paths it knows about proves only
 * the paths it knows about, and stops being true the first week nobody updates it.
 *
 * Five things are derived here rather than typed:
 *   1. every HTTP path, scanned out of packages/demo-api/server.ts and routes/*.ts;
 *   2. the mobile command catalogue, out of server.ts's ALLOWED map AND its switch statement;
 *   3. the ops command catalogue, out of routes/ops.ts's OPS_ALLOWED map AND its switch;
 *   4. the permission matrix, out of public.role_permissions;
 *   5. the set of DOMESTIC relations that carry a money column, out of the migrations (which tables
 *      are ours) and the live catalogue (which of their columns are numeric and money-named).
 * 1-4 are compared against public.trz_write_paths (migration 063). Number 5 is compared against what
 * a field seat can actually read. A disagreement in any direction is a failure that names itself.
 *
 * ONE THING THE COM CENSUS MISSES, AND THIS ONE DOES NOT. Its scanner looks for
 * `url.pathname === '...'`, `url.pathname.startsWith('...')` and ``new RegExp(`^...``. routes/ops.ts
 * matches two of its routes with an INLINE regex literal (`/^\/ops\/lrs\/[0-9a-f-]{36}$/.test(...)`),
 * which none of those three forms catches - so `/ops/lrs/:id` and `/ops/bookings/:id` have been
 * unclassified since the wave-1 merge, in a census whose whole purpose is to have no unclassified
 * endpoints. The scanner below adds that fourth form.
 *
 * Requires a seeded clean-room database (TRIZEL_TEST_DB) and the demo API on TRIZEL_API_BASE.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DBNAME = process.env.TRIZEL_TEST_DB;
const BASE = process.env.TRIZEL_API_BASE ?? 'http://127.0.0.1:8797';
const d = describe.runIf(!!DBNAME);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let client: Client;
let teamId: string;

/* ─────────────────────────── the source scanners ─────────────────────────── */

function routeFiles(): string[] {
  return ['packages/demo-api/server.ts',
    ...readdirSync(join(ROOT, 'packages/demo-api/routes')).filter((f) => f.endsWith('.ts'))
      .map((f) => `packages/demo-api/routes/${f}`)];
}

/** Every HTTP path key the demo API serves, in the form migration 063 records them. */
function scanPaths(): Set<string> {
  const found = new Set<string>();
  for (const f of routeFiles()) {
    const s = readFileSync(join(ROOT, f), 'utf8');
    for (const m of s.matchAll(/url\.pathname\s*===\s*'([^']+)'/g)) found.add(m[1]!);
    for (const m of s.matchAll(/url\.pathname\.startsWith\('([^']+)'\)/g)) found.add(`${m[1]!}*`);
    for (const m of s.matchAll(/new RegExp\(`\^([^`$]*)/g)) found.add(`re:${m[1]!}`);
    // THE FOURTH FORM. An inline regex literal tested against url.pathname. Two ops routes use it
    // and were invisible to every census in the build until this line.
    for (const m of s.matchAll(/\/\^\\\/([a-z-]+)\\\/([a-z-]+)\\\/\[[^\]]+\][^/]*\/\.test\(url\.pathname\)/g)) {
      found.add(`re:/${m[1]!}/${m[2]!}/`);
    }
  }
  return found;
}

/** `const NAME: ... = { persona: [ 'Cmd', ... ], ... }` -> Map<persona, commands>. */
function scanPersonaMap(file: string, constName: string): Map<string, string[]> {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const start = src.indexOf(`const ${constName}`);
  expect(start, `${constName} must exist in ${file}`).toBeGreaterThan(-1);
  const open = src.indexOf('{', start);
  let depth = 0, end = open;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  const body = src.slice(open + 1, end);
  const out = new Map<string, string[]>();
  for (const m of body.matchAll(/(\w+)\s*:\s*\[([^\]]*)\]/g)) {
    out.set(m[1]!, [...m[2]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!));
  }
  return out;
}

/** `case 'Cmd':` inside a handler — the commands that are actually IMPLEMENTED. */
function scanSwitchCases(file: string, fnName: string): string[] {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const start = src.indexOf(fnName);
  expect(start, `${fnName} must exist in ${file}`).toBeGreaterThan(-1);
  const seg = src.slice(start, src.indexOf('\nasync function', start + 10) > -1
    ? src.indexOf('\nasync function', start + 10) : src.length);
  return [...seg.matchAll(/case '([A-Za-z]+)':/g)].map((m) => m[1]!);
}

/**
 * Every table, view and materialised view a DOMESTIC migration creates. A migration is domestic when
 * its filename carries `_dom###_` (ADR-016). The platform's own relations are deliberately out of
 * this set: they belong to the client's platform code and are not ours to gate or to assert about.
 * Comments are blanked first, so a relation named in prose is not mistaken for one that is created.
 */
function scanDomesticRelations(): string[] {
  const dir = join(ROOT, '..', 'apps', 'web', 'supabase', 'migrations');
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => /_dom\d{3}_.*\.sql$/.test(n))) {
    const src = readFileSync(join(dir, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
    for (const m of src.matchAll(
      /create\s+(?:or\s+replace\s+)?(?:materialized\s+)?(?:table|view)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_0-9]+)"?/gi)) {
      out.add(m[1]!.toLowerCase());
    }
  }
  return [...out].sort();
}

/**
 * What counts as a money column: a NUMERIC column whose name says so. The type test is what keeps
 * `payment_mode`, `gstin` and `chargeable_weight` out without a list of their names; the name test is
 * deliberately wide, so an unknown money column is caught and a false positive is a reasoned entry in
 * MONEY_NAMED_BUT_NOT_BILLING below rather than a silent miss.
 */
const MONEY_COLUMN_SQL = `(paise|amount|price|balance|revenue|profit|margin|outstanding|cost|fee|payable|receivable)`;
const NUMERIC_TYPES = ['int2', 'int4', 'int8', 'numeric', 'float4', 'float8'];

/**
 * The relations the census finds that a field seat MAY read, and why that is not a leak. Pinned by
 * name: an entry that stops matching the money test is stale and fails (the register may not rot),
 * and a relation that starts leaking is not an entry here, so it fails.
 */
const MONEY_NAMED_BUT_NOT_BILLING: Record<string, string> = {
  house_records:
    'insured_value_paise is the declared cargo value printed on the lorry receipt (dom109). It is a property of the '
    + 'shipment the handset already carries, not a billing figure, and a driver works from the lorry receipt.',
  rpt_projection_state:
    'cost_rows is a ROW COUNT of the cost projection, one of the freshness counters beside shipment_rows and '
    + 'invoice_rows. It is an integer called cost_something, not an amount.',
};

/* ─────────────────────────── HTTP helpers ─────────────────────────── */

async function login(username: string, password: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(r.status, `sign-in for ${username}`).toBe(200);
  return r.json() as Promise<{ access_token: string; persona: string; name: string; user_id: string }>;
}
const H = (t: string) => ({ 'x-contract-version': '2', authorization: `Bearer ${t}`, 'content-type': 'application/json' });
const get = (t: string, p: string) => fetch(`${BASE}${p}`, { headers: H(t) });
const post = (t: string, p: string, b: unknown) =>
  fetch(`${BASE}${p}`, { method: 'POST', headers: H(t), body: JSON.stringify(b) });

/** The six demo seats, one per role the matrix defines. */
const SEATS = [
  { user: 'ravi',    pass: 'pickup',  persona: 'driver',     role: 'lsp_driver' },
  { user: 'anita',   pass: 'airport', persona: 'airport',    role: 'lsp_airport_staff' },
  { user: 'suresh',  pass: 'deliver', persona: 'delivery',   role: 'lsp_delivery_staff' },
  { user: 'raghav',  pass: 'ledger',  persona: 'finance',    role: 'lsp_accounts' },
  { user: 'deepa',   pass: 'board',   persona: 'management', role: 'lsp_management' },
  { user: 'priya',   pass: 'ops',     persona: 'operations', role: 'lsp_operations_manager' },
] as const;

const tokens: Record<string, string> = {};
/** public.trz_membership_admin_permissions(), read from the database in beforeAll: the gate on the
 *  drift census (dom114) is built from that function, so naming the permissions here would be a
 *  second copy of the matrix. */
let CENSUS_PERMS: string[] = [];

/**
 * How many rows of public.<rel> does this seat read, with RLS and column privileges in force exactly
 * as the demo API's asUser sets them? 'denied' is a seat that cannot read the relation at all, which
 * is also a closed door. Any OTHER error is rethrown: a probe that swallowed it would turn a broken
 * query into a reassuring zero.
 */
async function rowsAs(userId: string, rel: string): Promise<number | 'denied'> {
  if (!/^[a-z_0-9]+$/.test(rel)) throw new Error(`refusing to interpolate a relation name that is not an identifier: ${rel}`);
  await client.query('begin');
  try {
    await client.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
    await client.query('set local role authenticated');
    return (await client.query(`select count(*)::int as n from public."${rel}"`)).rows[0].n as number;
  } catch (e: any) {
    if (e?.code === '42501') return 'denied';
    throw e;
  } finally {
    await client.query('rollback');
  }
}

d('AT-PLT-015 · the negative-path suite', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    CENSUS_PERMS = (await client.query(`select public.trz_membership_admin_permissions() as p`)).rows[0].p;
    for (const s of SEATS) tokens[s.user] = (await login(s.user, s.pass)).access_token;
  });
  afterAll(async () => { await client.end(); });

  /* ═══════════ 1 · THE CENSUS · the surface is derived, not typed ═══════════ */

  it('every HTTP path the demo API serves is registered in public.trz_write_paths', async () => {
    const found = scanPaths();
    const registered = new Set<string>(
      (await client.query(`select distinct path_key from public.trz_write_paths`)).rows.map((r) => r.path_key));
    const unregistered = [...found].filter((p) => !registered.has(p)).sort();
    expect(unregistered,
      'a new endpoint must be registered in migration 063 with the permission it needs before it ships').toEqual([]);
    // ...and the other direction: a registry row for a path nobody serves is a rule about nothing.
    const orphaned = [...registered].filter((p) => !found.has(p)).sort();
    expect(orphaned, 'the registry must not describe a path that does not exist').toEqual([]);
    expect(found.size, 'and the scan actually found a surface, rather than silently matching nothing')
      .toBeGreaterThan(40);
  });

  it('the mobile command catalogue in server.ts is exactly what the registry says, in both directions', async () => {
    const allowed = scanPersonaMap('packages/demo-api/server.ts', 'ALLOWED');
    const implemented = new Set(scanSwitchCases('packages/demo-api/server.ts', 'async function handleCommand'));
    const registered = (await client.query(
      `select command, personas_today, required_permissions from public.trz_write_paths
        where path_key='/commands' and command <> '' order by command`)).rows;

    // every command a persona is allowed is implemented, and vice versa
    const allAllowed = new Set([...allowed.values()].flat());
    expect([...allAllowed].filter((c) => !implemented.has(c)).sort(),
      'the ALLOWED map must not name a command handleCommand does not implement').toEqual([]);
    expect([...implemented].filter((c) => !allAllowed.has(c)).sort(),
      'and handleCommand must not implement a command no persona can reach').toEqual([]);

    // the registry names exactly those commands
    expect(registered.map((r) => r.command).sort()).toEqual([...implemented].sort());

    // and for each, the personas the RUNNING CODE lets through equal what the registry records
    for (const row of registered) {
      const fromSource = [...allowed.entries()].filter(([, cs]) => cs.includes(row.command)).map(([p]) => p).sort();
      expect(row.personas_today.slice().sort(), `${row.command}: server.ts ALLOWED vs the registry`).toEqual(fromSource);
      expect(row.required_permissions.length, `${row.command} must require a permission`).toBeGreaterThan(0);
    }
  });

  it('the ops command catalogue in routes/ops.ts is exactly what the registry says, in both directions', async () => {
    const allowed = scanPersonaMap('packages/demo-api/routes/ops.ts', 'OPS_ALLOWED');
    const implemented = new Set(scanSwitchCases('packages/demo-api/routes/ops.ts', 'async function handleOpsCommand'));
    const registered = (await client.query(
      `select command, personas_today, required_permissions from public.trz_write_paths
        where path_key='/ops/commands' and command <> '' order by command`)).rows;

    const allAllowed = new Set([...allowed.values()].flat());
    expect([...allAllowed].filter((c) => !implemented.has(c)).sort()).toEqual([]);
    expect([...implemented].filter((c) => !allAllowed.has(c)).sort()).toEqual([]);
    expect(registered.map((r) => r.command).sort()).toEqual([...implemented].sort());
    for (const row of registered) {
      const fromSource = [...allowed.entries()].filter(([, cs]) => cs.includes(row.command)).map(([p]) => p).sort();
      expect(row.personas_today.slice().sort(), `${row.command}: OPS_ALLOWED vs the registry`).toEqual(fromSource);
    }
  });

  it('every registered WRITE path names at least one permission, or is explicitly public or customer', async () => {
    const rows = (await client.query(
      `select path_key, method, command, audience, required_permissions
         from public.trz_write_paths where is_write order by path_key, method, command`)).rows;
    const naked = rows.filter((r) => r.required_permissions.length === 0 && r.audience === 'staff'
      && !['/commands', '/ops/commands'].includes(r.path_key));
    expect(naked.map((r) => `${r.method} ${r.path_key}`),
      'a staff write path with no permission is a path nobody decided the rules for').toEqual([]);
    expect(rows.length, 'and there are writes to check').toBeGreaterThan(25);
  });

  /* ═══════════ 2 · THE MATRIX AGREES WITH THE PERSONA GATE ═══════════ */

  it('for every command, the personas the running code allows are exactly the roles the matrix allows', async () => {
    // THE ASSERTION AT-PLT-015 IS ACTUALLY ABOUT: "no path where API allows what RLS denies or vice
    // versa". The demo API gates on a persona string; the platform gates on a permission. This
    // compares them per command, through trz_personas_for_role, so a drift in either fails here.
    const rows = (await client.query(
      `select path_key, command, personas_today, required_permissions from public.trz_write_paths
        where command <> '' order by path_key, command`)).rows;
    const disagreements: string[] = [];
    for (const row of rows) {
      const roles = (await client.query(
        `select r.name,
                exists (select 1 from public.role_permissions rp
                         where rp.role = r.name and rp.permission::text = any($1::text[])) as by_permission,
                -- ::text[] deliberately: node-postgres has no parser for an array of a CUSTOM
                -- enum type, so public.field_persona[] arrives as the raw literal string
                -- "{driver}" and .some() is not a function on it. Casting in SQL is the fix;
                -- casting in JS would be parsing Postgres array syntax by hand.
                public.trz_personas_for_role(r.name)::text[] as personas
           from public.roles r
          where cardinality(public.trz_personas_for_role(r.name)) > 0`, [row.required_permissions])).rows;
      for (const r of roles) {
        const byPersona = (r.personas as string[]).some((p) => row.personas_today.includes(p));
        if (byPersona !== r.by_permission) {
          disagreements.push(
            `${row.path_key} ${row.command}: role ${r.name} (personas ${r.personas.join('/')}) ` +
            `persona-gate=${byPersona} permission-gate=${r.by_permission}`);
        }
      }
    }
    expect(disagreements, 'the persona gate and the permission matrix must agree for every command and every domestic role').toEqual([]);
  });

  /* ═══════════ 3 · THE LIVE REFUSALS · every command, every seat ═══════════ */

  it('every field command refuses every persona the matrix does not grant it — all 8 x 6 = 48 combinations', async () => {
    const cmds = (await client.query(
      `select command, personas_today from public.trz_write_paths where path_key='/commands' and command <> '' order by command`)).rows;

    // A UUID THAT IS NOT AN LR, deliberately. 8 commands x 6 seats = 48 posts, and the seats the
    // matrix DOES grant would otherwise reach the handler and advance a real shipment - this file
    // owns no LR block (see LR MUTATION OWNERSHIP in scripts/seed-demo.sql), so it must mutate
    // nothing. It costs the suite nothing: the claim is about WHICH REASON comes back. A refused
    // role is refused before the LR is ever looked up; a granted role gets "not visible to your
    // account", which is the handler answering, which is exactly what "reached the handler" means.
    const lrId = crypto.randomUUID();

    let refusals = 0, allowedThrough = 0;
    for (const c of cmds) {
      for (const seat of SEATS) {
        const r = await post(tokens[seat.user]!, '/commands', {
          command_type: c.command, entity_id: lrId, operation_id: crypto.randomUUID(),
          payload: {}, device_id: 'plt-negative-suite',
        });
        expect(r.status).toBe(200);
        const b = await r.json();
        const shouldReach = c.personas_today.includes(seat.persona);
        if (!shouldReach) {
          // The refusal must be the ROLE refusal, not an accidental state rejection: an LR in the
          // wrong status would also say REJECTED, and counting that as proof would make this suite
          // pass on a system with no authorisation at all.
          expect(b.result, `${seat.persona} on ${c.command}`).toBe('REJECTED');
          expect(b.reason, `${seat.persona} on ${c.command} must be refused for the ROLE, not for the LR's state`)
            .toMatch(/cannot perform/i);
          expect(b.reason).toContain(seat.persona);
          refusals++;
        } else {
          // It reached the handler. Whether the LR is in the right state is not this suite's claim.
          expect(b.reason ?? '', `${seat.persona} on ${c.command} must NOT be refused for the role`)
            .not.toMatch(/cannot perform/i);
          allowedThrough++;
        }
      }
    }
    expect(refusals + allowedThrough).toBe(cmds.length * SEATS.length);
    expect(refusals, 'the great majority of the 48 combinations must be refusals, or the matrix is not doing anything')
      .toBeGreaterThan(25);
  });

  it('every ops command refuses every persona the matrix does not grant it', async () => {
    const cmds = (await client.query(
      `select command, personas_today from public.trz_write_paths where path_key='/ops/commands' and command <> '' order by command`)).rows;
    let refusals = 0, reached = 0;
    for (const c of cmds) {
      for (const seat of SEATS) {
        const r = await post(tokens[seat.user]!, '/ops/commands', {
          command_type: c.command, entity_id: crypto.randomUUID(), operation_id: crypto.randomUUID(), payload: {},
        });
        const b = await r.json();
        if (!c.personas_today.includes(seat.persona)) {
          expect(b.result, `${seat.persona} on ${c.command}`).toBe('REJECTED');
          expect(b.reason).toMatch(/cannot perform/i);
          refusals++;
        } else {
          expect(b.reason ?? '').not.toMatch(/cannot perform/i);
          reached++;
        }
      }
    }
    expect(refusals + reached).toBe(cmds.length * SEATS.length);
    expect(refusals).toBeGreaterThan(20);
  });

  /* ═══════════ 4 · THE HTTP SURFACE · every gated route, every seat ═══════════ */

  it('every route this lane gates refuses every seat the matrix does not grant it', async () => {
    const probes: Array<{ path: string; perms: string[] }> = [
      { path: '/plt/reference',            perms: ['reference_data.view', 'reference_data.manage'] },
      { path: '/plt/notification-settings',perms: ['notifications.view', 'notifications.manage', 'notifications.dispatch'] },
      { path: '/plt/vendors',              perms: ['vendors.view', 'vendors.manage', 'partners.manage'] },
    ];
    for (const probe of probes) {
      for (const seat of SEATS) {
        const holds = (await client.query(
          `select exists (select 1 from public.role_permissions
                           where role=$1 and permission::text = any($2::text[])) as ok`,
          [seat.role, probe.perms])).rows[0].ok as boolean;
        const r = await get(tokens[seat.user]!, probe.path);
        if (holds) {
          expect(r.status, `${seat.role} on ${probe.path}`).toBe(200);
        } else {
          expect(r.status, `${seat.role} on ${probe.path}`).toBe(403);
          const b = await r.json();
          // The message must name the permission, so an operator can ask for the right thing.
          expect(probe.perms.some((p) => String(b.message).includes(p)),
            `the 403 for ${probe.path} must name the permission it wants: ${b.message}`).toBe(true);
        }
      }
    }
  });

  it('the reports surface refuses the three field roles and admits the four desk roles', async () => {
    // The coarse line TRZ-RPT had to draw, now measurable against the matrix rather than a string set.
    for (const seat of SEATS) {
      const r = await get(tokens[seat.user]!, '/rpt/reports');
      const isField = ['lsp_driver', 'lsp_airport_staff', 'lsp_delivery_staff'].includes(seat.role);
      expect(r.status, `${seat.role} on /rpt/reports`).toBe(isField ? 403 : 200);
    }
  });

  /* ═══════════ 5 · THE CLIENT CANNOT ASSERT A ROLE ═══════════ */

  it('a client asserting a role in the body, the query string or a header is ignored', async () => {
    const lrId = crypto.randomUUID();   // same reason as above: this file mutates no LR
    // Three spoofing shapes, all against the same driver session trying an airport command.
    const attempts = [
      { label: 'body field',  init: { persona: 'airport', role: 'lsp_airport_staff', account_role: 'owner' }, headers: {} },
      { label: 'header',      init: {}, headers: { 'x-persona': 'airport', 'x-account-role': 'lsp_account_manager' } },
    ];
    for (const a of attempts) {
      const r = await fetch(`${BASE}/commands`, {
        method: 'POST',
        headers: { ...H(tokens['ravi']!), ...a.headers },
        body: JSON.stringify({
          command_type: 'AssignMAWB', entity_id: lrId, operation_id: crypto.randomUUID(),
          payload: { mawb_number: '098-99999999' }, ...a.init,
        }),
      });
      const b = await r.json();
      expect(b.result, `spoofing via ${a.label}`).toBe('REJECTED');
      expect(b.reason).toMatch(/Your role \(driver\) cannot perform AssignMAWB/);
    }
    // and via the query string
    const r = await fetch(`${BASE}/commands?persona=airport&role=owner`, {
      method: 'POST', headers: H(tokens['ravi']!),
      body: JSON.stringify({ command_type: 'AssignMAWB', entity_id: lrId, operation_id: crypto.randomUUID(), payload: {} }),
    });
    expect((await r.json()).result).toBe('REJECTED');
  });

  it('the platform, not the demo table, is what /plt/whoami reports as the authority — and they agree for every seat', async () => {
    for (const seat of SEATS) {
      const b = await (await get(tokens[seat.user]!, '/plt/whoami')).json();
      expect(b.demo_persona, `${seat.user} demo persona`).toBe(seat.persona);
      expect(b.platform.account_role, `${seat.user} platform role`).toBe(seat.role);
      expect(b.agrees, `${seat.user}: the demo persona must be one the platform role accepts`).toBe(true);
      // dom114 made the drift census a members.manage | roles.manage question, so this loop asked
      // ONE account-wide question six times and five of the six seats may no longer ask it at all.
      // The census from the seat that MAY ask covers every seat on the account, so the claim is
      // proved once and the other five assert the refusal instead: `null`, not `[]`, because "you
      // may not ask" and "there is none" are different answers.
      const mayAsk = (b.platform.permissions as string[]).some((p) => CENSUS_PERMS.includes(p));
      if (mayAsk) {
        expect(b.drift_on_this_account, `${seat.user}: no seat on this account may rest on the demo value alone`).toEqual([]);
      } else {
        expect(b.drift_on_this_account, `${seat.user}: holds no membership-admin permission, so it is told it may not ask rather than handed every tenant's census`).toBeNull();
      }
    }
    // and the loop is not vacuous in either direction
    const askers = [] as string[];
    for (const seat of SEATS) {
      const b = await (await get(tokens[seat.user]!, '/plt/whoami')).json();
      if (b.drift_on_this_account !== null) askers.push(seat.user);
    }
    expect(askers.length, 'at least one seat must be able to ask, or the claim above is never proved').toBeGreaterThan(0);
    expect(askers.length, 'and at least one must not, or dom114 gated nothing').toBeLessThan(SEATS.length);
  });

  /* ═══════════ 6 · RLS AGREES WITH THE API ═══════════ */

  it('no path where the API allows what RLS denies: a field seat reads zero rows of every DOMESTIC table or view that carries a money column', async () => {
    // THIS TEST WAS TITLED "a field seat reads zero money rows" AND READ FOUR TABLES (one of which,
    // house_records, was not money - it was the control). That was a sentence about four tables
    // dressed as a sentence about money, and migration dom064's header made the same claim from the
    // same four: both were false the day a driver was measured reading credit_notes, invoice_receipts,
    // rpt_invoice_facts and rpt_po_facts (dom113). The list was also a LOWER BOUND: behind it sit three
    // more tables (two found by the census below, one - provision_entries - named because it holds no
    // amount) and six report views.
    //
    // So nothing here is listed by hand. The relations are the ones the migrations CREATE, filtered by
    // what the live catalogue says about their columns, and a relation nobody thought about fails by
    // name the day it is added. What it still does not see is money that is not in a COLUMN: see the
    // KNOWN AND UNFIXED test just below, which is the same device dom064 used for public.locations.
    const domestic = scanDomesticRelations();
    expect(domestic.length, 'the scan found the domestic relations rather than silently matching nothing').toBeGreaterThan(60);

    const money = (await client.query(
      `select c.relname, c.relkind::text as kind,
              coalesce(c.reloptions::text, '') like '%security_invoker=true%' as security_invoker,
              -- ::text[] deliberately: attname is the type called name, and node-postgres has no parser for name[], so it
              -- would arrive as the raw string "{a,b}" and the leak message below would be built from a string.
              array_agg(a.attname::text order by a.attnum) as money_cols,
              exists (select 1 from pg_policy p
                       where p.polrelid = c.oid and not p.polpermissive and p.polcmd in ('r', '*')
                         and pg_get_expr(p.polqual, p.polrelid) like '%trz_may_see%') as restrictive_gate
         from pg_class c
         join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         join pg_type t on t.oid = a.atttypid
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
          and c.relname = any($1::text[])
          and t.typname = any($2::text[]) and a.attname ~* $3
        group by c.oid, c.relname, c.relkind, c.reloptions
        order by c.relname`, [domestic, NUMERIC_TYPES, MONEY_COLUMN_SQL])).rows as Array<{
      relname: string; kind: string; security_invoker: boolean; money_cols: string[]; restrictive_gate: boolean;
    }>;
    const census = new Map(money.map((r) => [r.relname, r]));

    // the census itself is not vacuous, and it contains what was first reported AND what that report missed
    expect(money.length, 'a money census that found almost nothing has stopped looking').toBeGreaterThan(25);
    for (const named of ['customer_invoices', 'lr_cost_lines', 'vendor_rates',           // dom064, the buy side and the chain
                         'credit_notes', 'invoice_receipts', 'rpt_invoice_facts', 'rpt_po_facts',   // the four first reported
                         'credit_note_lines', 'rpt_invoice_lr_facts',                                // two the census added
                         'rpt_consolidated_invoice_report', 'rpt_customer_billing_report', 'rpt_customer_revenue_report',
                         'rpt_invoice_submission_report', 'rpt_outstanding_report', 'rpt_po_utilisation_report']) {
      expect(census.has(named), `${named} must be in the money census`).toBe(true);
    }
    // the register of exceptions may not rot: every entry still matches the money test
    for (const name of Object.keys(MONEY_NAMED_BUT_NOT_BILLING)) {
      expect(census.has(name), `${name} is in MONEY_NAMED_BUT_NOT_BILLING but no longer matches the money test; delete the entry`).toBe(true);
    }

    const fieldSeats = SEATS.filter((s) => ['lsp_driver', 'lsp_airport_staff', 'lsp_delivery_staff'].includes(s.role));
    expect(fieldSeats.map((s) => s.role).sort()).toEqual(['lsp_airport_staff', 'lsp_delivery_staff', 'lsp_driver']);
    const uid: Record<string, string> = {};
    for (const s of fieldSeats) {
      uid[s.user] = (await client.query(`select user_id from public.field_personas where demo_username=$1`, [s.user])).rows[0].user_id;
    }

    const leaks: string[] = [], ungated: string[] = [], viewsNotInvoker: string[] = [];
    let provenByRows = 0;
    for (const r of money) {
      if (MONEY_NAMED_BUT_NOT_BILLING[r.relname]) continue;
      const ownerRows = (await client.query(`select count(*)::int as n from public."${r.relname}"`)).rows[0].n as number;
      for (const s of fieldSeats) {
        const n = await rowsAs(uid[s.user]!, r.relname);
        if (n !== 'denied' && n > 0) leaks.push(`${s.role} reads ${n} of ${ownerRows} rows of ${r.relname} (${r.money_cols.slice(0, 3).join(', ')}...)`);
      }
      if (r.kind === 'v') {
        // a view that is not security_invoker runs as its owner and bypasses every policy underneath it
        if (!r.security_invoker) viewsNotInvoker.push(r.relname);
      } else if (ownerRows > 0) {
        provenByRows++;                       // the zero above is a refusal, because there was something to refuse
      } else if (!r.restrictive_gate) {
        ungated.push(r.relname);              // empty in the seed AND no gate: nothing here proves it closed
      }
    }
    expect(leaks, 'a field seat must read no row of any domestic relation that carries a money column').toEqual([]);
    expect(viewsNotInvoker, 'a money view must be security_invoker, or it bypasses the policies on the tables under it').toEqual([]);
    expect(ungated, 'a money table that is empty in the seed must carry a restrictive trz_may_see gate, or its zero proves nothing').toEqual([]);
    expect(provenByRows, 'and most of the census is proven by rows that exist, not by emptiness').toBeGreaterThan(15);

    // the seats themselves are not broken: they still read the shipments they work on
    for (const s of fieldSeats) {
      expect(await rowsAs(uid[s.user]!, 'house_records'), `${s.role} must still see the shipments they work on`).toBeGreaterThan(0);
    }

    // provision_entries is the receivables SUBMISSION register (submitted, couriered, credit days, due
    // date) of an invoice. It holds no amount, so no census over money columns can find it, and dom113
    // gates it with the rest of the invoice chain anyway. It is named here so it is checked and not
    // merely remembered: a relation that belongs to the chain by meaning and not by column.
    const register = 'provision_entries';
    expect((await client.query(`select count(*)::int as n from public.${register}`)).rows[0].n, 'the register has rows to refuse').toBeGreaterThan(0);
    for (const s of fieldSeats) {
      const n = await rowsAs(uid[s.user]!, register);
      expect(n === 'denied' ? 0 : n, `${s.role} must read no row of ${register}`).toBe(0);
    }
    expect((await client.query(
      `select count(*)::int as n from pg_policy p
        where p.polrelid = 'public.${register}'::regclass and not p.polpermissive and p.polcmd in ('r', '*')
          and pg_get_expr(p.polqual, p.polrelid) like '%trz_may_see%'`)).rows[0].n,
      `${register} carries a restrictive trz_may_see gate`).toBe(1);

    // CONTROL: same account, same rows, a seat that SHOULD read them still does. Without this the
    // zeros above are satisfied by a gate that locks everybody out.
    const raghav = (await client.query(`select user_id from public.field_personas where demo_username='raghav'`)).rows[0].user_id;
    for (const rel of ['credit_notes', 'credit_note_lines', 'invoice_receipts', 'provision_entries',
                       'rpt_invoice_facts', 'rpt_invoice_lr_facts', 'rpt_po_facts',
                       'rpt_consolidated_invoice_report', 'rpt_customer_billing_report', 'rpt_customer_revenue_report',
                       'rpt_invoice_submission_report', 'rpt_outstanding_report', 'rpt_po_utilisation_report']) {
      const n = await rowsAs(raghav, rel);
      expect(n === 'denied' ? 0 : n, `the accounts seat must still read ${rel}`).toBeGreaterThan(0);
    }
  });

  it('no path where the API allows what RLS denies: a field seat reads zero rows of every DOMESTIC relation that holds message text (TRZ-297, dom142)', async () => {
    // The same census as the money test above, over a different kind of column: the stored TEXT of a message. rendered_subject and
    // rendered_body hold what was sent to a customer, a destination agent or the tenant's finance contact, and `recipient` holds
    // whose address it went to. Nothing is listed by hand: the relations are the ones the migrations create, filtered by what the
    // live catalogue says about their columns, so a table nobody thought about fails by name the day it is added. It is a SEPARATE
    // census because the money one filters on numeric types and these columns are text. (A platform table, incoming_emails, also has
    // a `recipient` column; it is not a domestic relation, so this census does not read it. The pgTAP census in
    // svc_message_text_read_gate_dom142.test.sql names it, and the other platform tables the wider names find, with the reason each is
    // not gated.) The names are the pgTAP census's: the stored text and its parameters (rendered_subject, rendered_body, recipient,
    // template_variables, template_data), the mail columns (subject, body_text, body_html, email_body), `message`, and JSON `payload`.
    const domestic = scanDomesticRelations();
    const TEXT_COLUMNS = ['rendered_subject', 'rendered_body', 'recipient', 'template_variables', 'template_data', 'subject',
      'body_text', 'body_html', 'message', 'email_body', 'payload', 'body', 'title', 'email_subject', 'email_sent_to', 'sender', 'headers'];
    // The DOMESTIC relations the wider names find that a field seat may read, and why that is not a leak. Pinned by name, so an entry
    // that stops matching is stale and fails (below), and a relation that is not an entry here must carry the gate.
    const NOT_MESSAGE_TEXT: Record<string, string> = {
      trz_customer_field_rules: 'dom086 reference data: `message` is the validation hint a form shows for a field rule. A handset needs it; it is not sent mail.',
      rpt_report_catalogue: 'reference data: `title` is the name of a report (dom040), select true for every seat; it is a heading, not message text.',
      portal_documents: 'dom034 portal document register: `title` is the heading of a document the customer portal lists (tenant isolation); it is a heading, not message text.',
      domain_events: 'the event ledger: `payload` is tenant-readable by design (dom021, dom064 KNOWN AND UNFIXED below for money). TRZ-297 stops writing the recipient address into it '
        + 'and 20260823200129_dom189_redact_pre_alert_event_recipients.sql removed it from the rows stored before; the demo API still strips it from every payload it returns (the API test below).',
    };
    const holders = (await client.query(
      `select c.relname, c.relkind::text as kind,
              coalesce(c.reloptions::text, '') like '%security_invoker=true%' as security_invoker,
              array_agg(a.attname::text order by a.attnum) as text_cols,
              exists (select 1 from pg_policy p
                       where p.polrelid = c.oid and not p.polpermissive and p.polcmd in ('r', '*')
                         and (pg_get_expr(p.polqual, p.polrelid) like '%trz_may_read_message_text(%'
                              or (pg_get_expr(p.polqual, p.polrelid) like '%trz_may_see%'
                                  and pg_get_expr(p.polqual, p.polrelid) like '%notifications.view%'
                                  and pg_get_expr(p.polqual, p.polrelid) like '%notifications.manage%'
                                  and pg_get_expr(p.polqual, p.polrelid) like '%notifications.dispatch%'))) as restrictive_gate
         from pg_class c
         join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
          and c.relname = any($1::text[]) and a.attname = any($2::text[])
        group by c.oid, c.relname, c.relkind, c.reloptions
        order by c.relname`, [domestic, TEXT_COLUMNS])).rows as Array<{
      relname: string; kind: string; security_invoker: boolean; text_cols: string[]; restrictive_gate: boolean;
    }>;

    // the census is not vacuous, and it contains the two tables this was written for
    expect(holders.map((h) => h.relname), 'the message-text census must find the tables that hold message text')
      .toEqual(expect.arrayContaining(['notification_dispatches', 'pre_alerts']));
    expect(Object.keys(NOT_MESSAGE_TEXT).filter((n) => !holders.some((h) => h.relname === n)),
      'a NOT_MESSAGE_TEXT entry that the census no longer finds is stale').toEqual([]);
    // the gate the census accepts is the helper, so what the helper asks is pinned here too: all three notifications permissions, and no other
    const helperDef = (await client.query(`select pg_get_functiondef('public.trz_may_read_message_text(uuid)'::regprocedure) as def`)).rows[0].def as string;
    expect([...helperDef.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]).sort(),
      'trz_may_read_message_text must ask exactly notifications.view, .manage and .dispatch')
      .toEqual(['notifications.dispatch', 'notifications.manage', 'notifications.view']);

    const fieldSeats = SEATS.filter((s) => ['lsp_driver', 'lsp_airport_staff', 'lsp_delivery_staff'].includes(s.role));
    const uid: Record<string, string> = {};
    for (const s of fieldSeats) uid[s.user] = (await client.query(`select user_id from public.field_personas where demo_username=$1`, [s.user])).rows[0].user_id;
    const priya = (await client.query(`select user_id from public.field_personas where demo_username='priya'`)).rows[0]?.user_id as string | undefined;
    // the control seat must exist: a census whose control silently skipped would prove a gate that locks everybody out as well as one that does not
    expect(priya, 'the ops desk seat (priya) must exist in this database: it is the control for every refusal below').toBeTruthy();

    const leaks: string[] = [], ungated: string[] = [], viewsNotInvoker: string[] = [], controlsMissing: string[] = [];
    for (const h of holders) {
      if (h.relname in NOT_MESSAGE_TEXT) continue;
      const ownerRows = (await client.query(`select count(*)::int as n from public."${h.relname}"`)).rows[0].n as number;
      for (const s of fieldSeats) {
        const n = await rowsAs(uid[s.user]!, h.relname);
        if (n !== 'denied' && n > 0) leaks.push(`${s.role} reads ${n} of ${ownerRows} rows of ${h.relname} (${h.text_cols.join(', ')})`);
      }
      if (h.kind === 'v') {
        if (!h.security_invoker) viewsNotInvoker.push(h.relname);     // a view that is not security_invoker bypasses the policies under it
      } else {
        if (!h.restrictive_gate) ungated.push(h.relname);             // every table that holds message text carries the notifications gate, rows or not
        if (ownerRows > 0) {
          // CONTROL: a seat that SHOULD read them still does, so the zeros above are not a gate that locks everybody out
          const n = await rowsAs(priya!, h.relname);
          if (n === 'denied' || n === 0) controlsMissing.push(h.relname);
        }
      }
    }
    expect(leaks, 'a field seat must read no row of any domestic relation that holds message text').toEqual([]);
    expect(viewsNotInvoker, 'a view over message text must be security_invoker, or it bypasses the policies on the table under it').toEqual([]);
    expect(ungated, 'a domestic table that holds message text must carry a restrictive gate on the notifications triple (trz_may_read_message_text, or trz_may_see with the three permissions)').toEqual([]);
    expect(controlsMissing, 'the ops desk (priya) must still read the message text of the tenant').toEqual([]);
    // Whether a table holds rows here depends on which suites ran before this one (the clean room runs svcNotifications first), so the refusal
    // of ROWS is proven by the API test below, which builds its own fixture; what this census proves unconditionally is the structure: the
    // `ungated` check above holds for a table that is empty here, and the control above runs for every table that is not.
  });

  it('a field seat reads no message text through the API either, and the pre-alert timeline carries no recipient address (TRZ-297, dom142)', async () => {
    // GET /svc/pre-alerts, GET /svc/dispatches and GET /ops/masters/<id> are the three routes that returned the stored text, and the
    // master timeline returned PRE_ALERT_SENT's recipients[].recipient. The ops desk is the control for each of them.
    const findSent = async () => ((await (await get(tokens['priya']!, '/ops/masters')).json()) as any[]).find((m) => m.pre_alert_reference && m.mawb_state === 'sent');
    let sent = await findSent();
    if (!sent) {
      // this file runs after svcNotifications in the clean room, which sends the seeded pre-alerts; run on its own, drain the outbox once
      // as the ops desk (the same call that suite makes) so that there is a sent pre-alert to refuse
      const run = await fetch(`${BASE}/svc/outbox/run`, { method: 'POST', headers: H(tokens['priya']!), body: '{}' });
      expect(run.status, 'draining the outbox as the ops desk').toBe(200);
      sent = await findSent();
    }
    expect(sent, 'the seed must hold a master whose pre-alert was sent, or there is nothing to refuse').toBeTruthy();

    const opsPa = await (await get(tokens['priya']!, `/svc/pre-alerts?master=${sent.id}`)).json();
    expect(opsPa.count, 'CONTROL: the ops desk reads the pre-alert document').toBeGreaterThan(0);
    expect(opsPa.rows[0].rendered_body.length).toBeGreaterThan(0);
    const opsDetail = await (await get(tokens['priya']!, `/ops/masters/${sent.id}`)).json();
    expect(opsDetail.pre_alert?.rendered_body, 'CONTROL: the ops desk reads the document through the master detail').toBeTruthy();
    expect(opsDetail.dispatches.length, 'CONTROL: and who it went to').toBeGreaterThan(0);
    expect(opsDetail.dispatch_count, 'CONTROL: and a real count, not the null a hidden seat gets').toBeGreaterThan(0);
    expect(opsDetail.pre_alert_visible).toBe(true);
    // the event timeline never returns an address, whoever asks
    const addresses = opsDetail.dispatches.map((x: any) => x.recipient).filter(Boolean) as string[];
    expect(addresses.length, 'there are addresses to look for').toBeGreaterThan(0);
    const timelineText = JSON.stringify(opsDetail.timeline);
    expect(timelineText, 'the timeline carries the PRE_ALERT_SENT event the addresses would hide in').toContain('PRE_ALERT_SENT');
    for (const a of addresses) expect(timelineText, `the timeline must not contain the address ${a}`).not.toContain(a);

    for (const seat of ['ravi', 'anita', 'suresh']) {
      // a route that refuses the seat outright is as closed as one that answers with no rows
      const pa = await get(tokens[seat]!, `/svc/pre-alerts?master=${sent.id}`);
      if (pa.status === 200) expect((await pa.json()).count, `${seat} reads no pre-alert document`).toBe(0);
      else expect([401, 403], `${seat} is refused the pre-alert route`).toContain(pa.status);
      const dsp = await get(tokens[seat]!, '/svc/dispatches');
      if (dsp.status === 200) expect((await dsp.json()).count, `${seat} reads no dispatch`).toBe(0);
      else expect([401, 403], `${seat} is refused the dispatch route`).toContain(dsp.status);
      const det = await get(tokens[seat]!, `/ops/masters/${sent.id}`);
      if (det.status === 200) {
        const body = await det.json();
        expect(body.pre_alert, `${seat}: no pre-alert document through the master detail`).toBeNull();
        expect(body.dispatches, `${seat}: no dispatches through the master detail`).toEqual([]);
        expect(body.dispatch_count, `${seat}: dispatch_count is null (unavailable), not a zero beside a sent MAWB`).toBeNull();
        expect(body.pre_alert_visible).toBe(false);
        expect(body.mawb_state, `${seat}: the MAWB is still shown as sent, because the event says so`).toBe('sent');
        const text = JSON.stringify(body);
        for (const a of addresses) expect(text, `${seat} must not read the address ${a} anywhere in the master detail`).not.toContain(a);
      } else {
        expect([401, 403, 404], `${seat} is refused the master detail outright`).toContain(det.status);
      }
    }
  });

  it('LEGACY events: a PRE_ALERT_SENT stored with recipient addresses is stripped on EVERY API path that returns an event payload, for every seat (TRZ-297, dom142)', async () => {
    // The events the processor wrote before it stopped copying the address (dom142) were redacted in the stored rows by dom189, and the API
    // still strips the address as a second line (an environment where dom189 has not run, or a row written by an old build). Their shape is
    // planted here by a direct INSERT, so this test does not depend on what the processor writes today. Two paths in
    // the demo API return an event payload: GET /ops/lrs/<id> (the LR timeline, which also carries the master events that name the LR, or
    // that name no LR at all) and GET /ops/masters/<id> (the master timeline). GET /changes returns the event NAME only. Both timelines go
    // through the one helper, eventsForResponse, so a removed or bypassed strip fails here by naming the address that came back.
    const pick = (await client.query(
      `select ms.id as master_id, h.id as lr_id
         from public.master_shipments ms join public.house_records h on h.master_shipment_id = ms.id
        where ms.account_id = $1
        order by (select count(*) from public.notification_dispatches d where d.master_shipment_id = ms.id) desc, ms.created_at limit 1`, [teamId])).rows[0];
    expect(pick, 'the seed must hold a master shipment with a linked LR').toBeTruthy();
    const ADDR_A = 'legacy-address-a@example.test', ADDR_B = 'legacy-address-b@example.test';
    const legacy = (addr: string, houseIds?: string[]) => ({
      pre_alert_id: '00000000-0000-4000-8000-000000000001', reference: 'PA/26/LEGACY', mawb_number: '098-LEGACY',
      ...(houseIds ? { house_record_ids: houseIds } : {}),
      recipients: [{ dispatch_id: '00000000-0000-4000-8000-000000000002', channel: 'email', recipient: addr, role: 'customer', status: 'sent' }],
      sent_at: '2026-08-22T10:00:00Z',
    });
    const ids: number[] = [];
    try {
      // A names the LR (the house_record_ids arm of the LR timeline); B names none (the whole-flight arm). Both are master_shipment events.
      for (const [addr, houses] of [[ADDR_A, [pick.lr_id]], [ADDR_B, undefined]] as const) {
        ids.push(Number((await client.query(
          `insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
           values ($1, 'master_shipment', $2, 'PRE_ALERT_SENT', 'system', $3::jsonb) returning id`,
          [teamId, pick.master_id, JSON.stringify(legacy(addr, houses as string[] | undefined))])).rows[0].id));
      }
      const planted = (await client.query(`select id, payload::text as p from public.domain_events where id = any($1::bigint[])`, [ids])).rows;
      expect(planted.length, 'both legacy events are stored').toBe(2);
      for (const a of [ADDR_A, ADDR_B]) expect(planted.some((r) => r.p.includes(a)), `the fixture really holds ${a} in the stored payload`).toBe(true);

      const fixtureIn = (timeline: any[]) => timeline.filter((e) => ids.includes(Number(e.id)));
      const noAddress = (label: string, body: unknown) => {
        const text = JSON.stringify(body);
        for (const a of [ADDR_A, ADDR_B]) expect(text, `${label} must not return ${a}`).not.toContain(a);
      };
      const routes = [`/ops/lrs/${pick.lr_id}`, `/ops/masters/${pick.master_id}`];

      // CONTROL: the messaging seat (the ops desk) gets the SAME events, with the payload intact except for the address
      const expectedStripped = (houses?: string[]) => {
        const { recipients, ...rest } = legacy('x', houses);
        return { ...rest, recipients: recipients.map(({ recipient: _a, ...r }) => r) };
      };
      for (const route of routes) {
        const res = await get(tokens['priya']!, route);
        expect(res.status, `CONTROL: the ops desk reads ${route}`).toBe(200);
        const body = await res.json();
        const ev = fixtureIn(body.timeline);
        expect(ev.map((e) => Number(e.id)).sort(), `CONTROL: ${route} still lists both legacy events for the ops desk`).toEqual([...ids].sort());
        const byId = new Map(ev.map((e) => [Number(e.id), e]));
        expect(byId.get(ids[0]!)!.payload, `${route}: event A's payload is unchanged apart from the address`).toEqual(expectedStripped([pick.lr_id]));
        expect(byId.get(ids[1]!)!.payload, `${route}: event B's payload is unchanged apart from the address`).toEqual(expectedStripped());
        expect(byId.get(ids[0]!)!.event_type).toBe('PRE_ALERT_SENT');
        noAddress(`the ops desk's ${route}`, body.timeline);
      }
      // and the messaging seat still reads the addresses where they belong: the dispatches of the master, which sit behind the gate
      const opsMaster = await (await get(tokens['priya']!, `/ops/masters/${pick.master_id}`)).json();
      const dbDispatches = (await client.query(`select recipient from public.notification_dispatches where master_shipment_id = $1 and account_id = $2 order by recipient`, [pick.master_id, teamId])).rows.map((r) => r.recipient);
      expect(opsMaster.dispatches.map((x: any) => x.recipient).sort(), 'CONTROL: the ops desk\'s master detail still carries the dispatch addresses').toEqual(dbDispatches);
      expect(opsMaster.pre_alert_visible).toBe(true);

      // the field seats: whatever each route answers, the address is nowhere in it, and at least one seat really received the events
      let received = 0;
      for (const seat of ['ravi', 'anita', 'suresh']) {
        for (const route of routes) {
          const res = await get(tokens[seat]!, route);
          if (res.status !== 200) { expect([401, 403, 404], `${seat} ${route} is refused outright`).toContain(res.status); continue; }
          const body = await res.json();
          noAddress(`${seat}'s ${route}`, body);
          const ev = fixtureIn(body.timeline);
          if (ev.length) received++;
          expect(ev.every((e) => e.event_type === 'PRE_ALERT_SENT' && Array.isArray(e.payload.recipients)
            && e.payload.recipients.every((r: any) => !('recipient' in r) && r.dispatch_id && r.channel && r.role && r.status)),
            `${seat} ${route}: the legacy events arrive with the address dropped and the rest of each recipient kept`).toBe(true);
        }
      }
      expect(received, 'the field seats really were served the legacy events (so the strip, not a refusal or an empty timeline, is what removed the address)').toBeGreaterThan(0);
    } finally {
      if (ids.length) await client.query(`delete from public.domain_events where id = any($1::bigint[])`, [ids]);
    }
  });

  it('KNOWN AND UNFIXED (dom113): a field seat reads money out of domain_events PAYLOADS, which no census over columns can see', async () => {
    // Asserted so that it is a tested fact and not an assumption (the device dom064 used for
    // public.locations). PO_CONSUMED and PO_CREDIT_RESTORED carry amount_paise, all three of them
    // (with SPEND_THRESHOLD_REACHED) carry balance_after_paise, and public.domain_events has no
    // restrictive policy, so a field seat reading it DIRECTLY gets them. The handset's own feed
    // (GET /changes) selects id, entity_type, entity_id and event_type and never the payload, so this is
    // a direct-database exposure and not an API one. Closing it means deciding which event types are
    // money across a loosely typed catalogue, which is a design decision rather than a gate; it is
    // dom113's header, item one under "what this deliberately does not do".
    // WHEN SOMEBODY CLOSES THIS, THIS TEST FAILS: delete it, and say so in the decision register.
    const ravi = (await client.query(`select user_id from public.field_personas where demo_username='ravi'`)).rows[0].user_id;
    await client.query('begin');
    try {
      await client.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub: ravi, role: 'authenticated', aal: 'aal1' })]);
      await client.query('set local role authenticated');
      const leaked = (await client.query(
        `select count(*)::int as n from public.domain_events
          where payload ?| array['amount_paise', 'balance_after_paise', 'balance_before_paise']`)).rows[0].n as number;
      expect(leaked, 'KNOWN AND UNFIXED: a field seat reads money out of domain_events payloads. If this is now 0, delete this test and record the closure.')
        .toBeGreaterThan(0);
    } finally {
      await client.query('rollback');
    }
  });

  it('no configured notification can be invisible on the screen that claims to show the configuration', async () => {
    // The defect this catches happened: the first version of the settings screen hard-coded the
    // client brief's §18.1 milestone names, the seeded configuration uses the build's canonical
    // names from packages/domain/src/events.ts, and six configured rows - including
    // VEHICLE_NUMBER_NOTIFICATION, which REQ-OPS-12 asks for by name - were simply not rendered.
    // A settings screen that cannot show you a setting you have is worse than no screen.
    const r = await get(tokens['deepa']!, '/plt/notification-settings');
    expect(r.status).toBe(200);
    const body = await r.json();
    const shown = new Set<string>(
      body.customers.flatMap((c: any) => c.configs.map((x: any) => x.event_type)));
    const configured = (await client.query(
      `select distinct event_type from public.notification_configs where account_id = $1`, [teamId]))
      .rows.map((x) => x.event_type);
    expect(configured.length, 'there must be configurations to check').toBeGreaterThan(5);
    expect(configured.filter((e: string) => !shown.has(e)),
      'every event_type with a config row must appear on the settings surface').toEqual([]);
    // ...and every event the CATALOGUE names is a real event type, not one somebody invented from
    // the client's wording. EVENT_TYPES in events.ts is the source of truth for what can be emitted.
    const src = readFileSync(join(ROOT, 'packages/domain/src/events.ts'), 'utf8');
    const block = src.slice(src.indexOf('export const EVENT_TYPES'), src.indexOf('export type EventType'));
    const real = new Set([...block.matchAll(/'([A-Z][A-Z0-9_]+)'/g)].map((m) => m[1]!));
    const catalogue = (await client.query(`select event_type from public.trz_notifiable_events`)).rows.map((x) => x.event_type);
    expect(catalogue.length).toBeGreaterThan(10);
    expect(catalogue.filter((e: string) => !real.has(e)),
      'the notifiable-event catalogue must name only events the build can actually emit').toEqual([]);
  });

  it('and the accounts seat, on the same account and the same rows, reads all of it', async () => {
    const uid = (await client.query(`select user_id from public.field_personas where demo_username='raghav'`)).rows[0].user_id;
    await client.query(`begin`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set local role authenticated`);
    const counts = (await client.query(
      `select (select count(*)::int from public.lr_cost_lines)     as cost_lines,
              (select count(*)::int from public.customer_invoices) as invoices`)).rows[0];
    await client.query(`rollback`);
    expect(counts.cost_lines).toBeGreaterThan(0);
    expect(counts.invoices).toBeGreaterThan(0);
  });
});
