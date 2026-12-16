/**
 * TRZ-SEC · dom150 · the census that keeps outside-party containment true: every domestic tenant table refuses a seat that
 * belongs to an OUTSIDE party, and a domestic table added next week without the refusal fails here by name.
 *
 * THE DEFECT THIS GUARDS. The platform seats `customer`, `vendor`, `partner` and `subcontractor` (and the shipper_* roles) on an
 * LSP's own account, and every domestic table's base policy (`account_id = auth.uid() or has_role_on_account(account_id)`)
 * answers true for any role. dom150 adds one restrictive policy per command to every tenant table:
 * `<table>_outside_party_<select|insert|update|delete>`, `not (account_id = any ((select trz_outside_party_accounts())::uuid[]))` (an InitPlan: one probe per statement, not one call per row).
 *
 * WHAT THE PGTAP SUITE ALREADY PROVES (migrations/tests/sec_outside_party_seat.test.sql): the BEHAVIOUR, as one seat per outside
 * role, every statement run, a negative control beside every refusal. THIS FILE IS THE OTHER HALF, the one a fixture cannot give:
 *
 *   1. THE CENSUS, FROM THE SOURCE. The domestic tables are DERIVED from the migrations (every `create table` in a `_dom###_` file,
 *      the same scan writeGates.integration.test.ts uses, 66 today and equal to the count in REVERSE.sql's header). Each is either
 *      contained, or is in EXEMPT with the reason it is not, and an EXEMPT entry may not rot: it must still exist, and still be
 *      what it says. A table somebody adds with an `account_id` column and no containment fails by name.
 *   2. THE SHAPE. For every contained table, one restrictive, authenticated-only policy per command that has a permissive policy
 *      (an append-only table has no update or delete policy of any kind, isolation-convention section 2, and gets none), the
 *      expression exactly `NOT (account_id = ANY ((SELECT trz_outside_party_accounts())::uuid[]))` (an InitPlan), and an UPDATE whose WITH CHECK equals its USING.
 *   3. THE HELPER (and the one definer gate that leaned on has_role_on_account, dom151). security definer with an empty search_path, stable, EXECUTE to authenticated and service_role only, built on
 *      the module's one definition of an outside role (public.trz_outside_party_role, dom080), and that set pinned so changing it is a
 *      decision this suite shows.
 *   4. THE CENSUS CAN FAIL. A containment policy is dropped inside a savepoint and the same census function is shown to name the
 *      table, so its silence on the real database is not a scan that cannot find anything (rule 12).
 *
 * Everything runs in one transaction that is rolled back. Requires a seeded or clean-room database (TRIZEL_TEST_DB).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let client: Client;
async function sql1(text: string, params: unknown[] = []) { return (await client.query(text, params)).rows; }

/** Every ordinary table a DOMESTIC migration creates (filename carries _dom###_). Comments are blanked first. */
function scanDomesticTables(): string[] {
  const dir = join(ROOT, '..', 'apps', 'web', 'supabase', 'migrations');
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => /_dom\d{3}_.*\.sql$/.test(n))) {
    const src = readFileSync(join(dir, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
    for (const m of src.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_0-9]+)"?/gi)) {
      out.add(m[1]!.toLowerCase());
    }
  }
  return [...out].sort();
}

/**
 * The domestic tables dom150 does NOT contain, with the reason. An entry is checked, not trusted: it must exist, and a table with
 * no tenant column must have none, and a portal table must be a portal table.
 */
const EXEMPT: Record<string, { why: string }> = {
  rpt_report_catalogue:     { why: 'global reference table: report definitions, no account_id, `using (true)` by design (isolation-convention section 5)' },
  trz_customer_field_rules: { why: 'global reference table: which fields a customer-facing surface may show, no account_id, `using (true)` by design' },
  trz_domestic_roles:       { why: 'global reference table: persona and role labels, no account_id, `using (true)` by design' },
  trz_notifiable_events:    { why: 'global reference table: the event catalogue, no account_id, `using (true)` by design' },
  trz_write_paths:          { why: 'global reference table: the write-path registry, no account_id, `using (true)` by design' },
  trz_mawb_write_ticket:    { why: 'a one-transaction write permit with no RLS and no grant to any role, by design (dom089); mas_master_shipments pins "RLS off" for exactly this table' },
};
/** The customer portal projection (ADR-013): keyed on the CUSTOMER's account, the surface a customer is meant to read, written only by a definer function. */
const isPortal = (t: string) => t.startsWith('portal_');
/** The outside roles, as dom080's public.trz_outside_party_role names them, pinned so a change to that definition is a visible decision. */
const OUTSIDE_ROLES = ['customer', 'partner', 'shipper_account_manager', 'shipper_auditor', 'shipper_finance_controller',
  'shipper_operations_coordinator', 'shipper_procurement_manager', 'subcontractor', 'vendor'];

const COMMANDS = ['select', 'insert', 'update', 'delete'] as const;
const LETTER: Record<(typeof COMMANDS)[number], string> = { select: 'r', insert: 'a', update: 'w', delete: 'd' };
const EXPECTED_EXPR = '(NOT (account_id = ANY (( SELECT trz_outside_party_accounts() AS trz_outside_party_accounts)::uuid[])))';
const norm = (e: string | null) => (e ?? '').replace(/public\./g, '');

/**
 * What is wrong with the containment of the given tables: "<table>: <what>". Empty when every table is as dom150 says.
 * Shared by the census and by the test that shows the census can fail.
 */
async function containmentProblems(tables: string[]): Promise<string[]> {
  const out: string[] = [];
  const rows = await sql1(
    `select c.relname as tbl, c.oid,
            exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped) as has_account
       from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname = any($1::text[]) order by 1`, [tables]);
  const byName = new Map(rows.map((r) => [r.tbl as string, r]));
  for (const t of tables) {
    const r = byName.get(t);
    if (!r) { out.push(`${t}: no such table (the migration scan and the database disagree)`); continue; }
    const mine = await sql1(
      `select p.polname, p.polcmd::text as cmd, p.polpermissive, pg_get_expr(p.polqual, p.polrelid) as using_expr, pg_get_expr(p.polwithcheck, p.polrelid) as check_expr,
              (select array_agg(x.rolname::text order by x.rolname) from pg_roles x where x.oid = any(p.polroles)) as roles
         from pg_policy p where p.polrelid = $1 and p.polname like '%\\_outside\\_party\\_%'`, [r.oid]);
    if (EXEMPT[t] || isPortal(t)) {
      if (mine.length) out.push(`${t}: is exempt but carries ${mine.map((m) => m.polname).join(', ')}`);
      continue;
    }
    if (!r.has_account) { out.push(`${t}: has no account_id and is not in EXEMPT (a tenant table needs the column; a reference table needs an EXEMPT reason)`); continue; }
    const permissive = await sql1(`select distinct p.polcmd::text as cmd from pg_policy p where p.polrelid = $1 and p.polpermissive`, [r.oid]);
    const has = (letter: string) => permissive.some((p) => p.cmd === letter || p.cmd === '*');
    for (const cmd of COMMANDS) {
      const name = `${t}_outside_party_${cmd}`;
      const p = mine.find((m) => m.polname === name);
      if (!has(LETTER[cmd])) { if (p) out.push(`${t}: ${name} exists but nobody can perform ${cmd} on this table (no permissive policy), and the append-only convention allows no policy for it`); continue; }
      if (!p) { out.push(`${t}: no ${name}`); continue; }
      if (p.polpermissive) out.push(`${t}: ${name} is PERMISSIVE and would widen access`);
      if (p.cmd !== LETTER[cmd]) out.push(`${t}: ${name} is for command ${p.cmd}, not ${cmd} (a FOR ALL restrictive would also restrict reads)`);
      if (JSON.stringify(p.roles) !== JSON.stringify(['authenticated'])) out.push(`${t}: ${name} is to ${JSON.stringify(p.roles)}, not authenticated only`);
      const expr = norm(cmd === 'insert' ? p.check_expr : p.using_expr);
      if (expr !== EXPECTED_EXPR) out.push(`${t}: ${name} reads ${expr}, not ${EXPECTED_EXPR}`);
      if (cmd === 'update' && norm(p.check_expr) !== EXPECTED_EXPR) out.push(`${t}: ${name} WITH CHECK reads ${norm(p.check_expr)}, not ${EXPECTED_EXPR}`);
    }
    const extra = mine.filter((m) => !COMMANDS.some((c) => m.polname === `${t}_outside_party_${c}`));
    if (extra.length) out.push(`${t}: unexpected containment policy ${extra.map((e) => e.polname).join(', ')}`);
  }
  return out;
}

d('TRZ-SEC · dom150 · outside-party containment: the census', () => {
  let domestic: string[] = [];

  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    domestic = scanDomesticTables();
  }, 60_000);
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  it('the scan found the domestic tables, and each one is contained or a named, reasoned exception', async () => {
    expect(domestic.length, 'the scan found the domestic tables rather than silently matching nothing').toBeGreaterThan(55);
    const present = await sql1(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname = any($1::text[])`, [domestic]);
    expect(present.map((r) => r.relname).sort(), 'every table the migrations create is still in the database').toEqual(domestic);

    // the exceptions may not rot
    for (const [t, e] of Object.entries(EXEMPT)) {
      expect(domestic, `${t} is in EXEMPT but is no longer a domestic table`).toContain(t);
      expect(e.why.length, `${t} needs a reason`).toBeGreaterThan(20);
      const hasAccount = (await sql1(`select 1 from pg_attribute a where a.attrelid = $1::regclass and a.attname = 'account_id' and not a.attisdropped`, [`public.${t}`])).length > 0;
      expect(hasAccount, `${t} is exempt as a table with no tenant column, and now has one: contain it`).toBe(false);
    }
    const portal = domestic.filter(isPortal);
    expect(portal.length, 'the seven portal projection tables').toBe(7);
    for (const t of portal) {
      const priv = (await sql1(
        `select has_table_privilege('authenticated', $1::regclass, 'insert') or has_table_privilege('authenticated', $1::regclass, 'update')
             or has_table_privilege('authenticated', $1::regclass, 'delete') as writable`, [`public.${t}`]))[0].writable;
      expect(priv, `${t} is exempt as a read-only projection written by a definer function, and authenticated can now write it: contain it`).toBe(false);
    }

    const problems = await containmentProblems(domestic);
    expect(problems, 'a domestic table is not contained as dom150 says: add the policies in the migration that creates it (isolation-convention section 2.4)').toEqual([]);
    const contained = domestic.filter((t) => !EXEMPT[t] && !isPortal(t));
    expect(contained.length, '53 tenant tables are contained: 66 minus 7 portal, 5 reference and the write ticket (dom150 contained 50; dom182 added trz_portal_grants, contained on select; dom183 added the two CargoWise One mapping tables with their own containment)').toBe(53);
  });

  it('the census can fail: with one containment policy dropped it names that table', async () => {
    await client.query('savepoint sec_census_probe');
    try {
      await client.query('drop policy house_records_outside_party_select on public.house_records');
      await client.query('drop policy lr_charge_lines_outside_party_insert on public.lr_charge_lines');
      const problems = await containmentProblems(['house_records', 'lr_charge_lines', 'bookings']);
      expect(problems.some((p) => p.startsWith('house_records: no house_records_outside_party_select')), 'the dropped select policy is named').toBe(true);
      expect(problems.some((p) => p.startsWith('lr_charge_lines: no lr_charge_lines_outside_party_insert')), 'the dropped insert policy is named').toBe(true);
      expect(problems.some((p) => p.startsWith('bookings:')), 'and a table that was left alone is not').toBe(false);
    } finally {
      await client.query('rollback to savepoint sec_census_probe');
      await client.query('release savepoint sec_census_probe');
    }
    expect(await containmentProblems(['house_records', 'lr_charge_lines', 'bookings']), 'and the savepoint put them back').toEqual([]);
  });

  it('the helpers are a gated security definer list over the module\'s one definition of an outside role, and a scalar form that holds no privilege', async () => {
    const info = async (sig: string) => (await sql1(
      `select p.prosecdef, p.provolatile::text as vol, p.proconfig, pg_get_functiondef(p.oid) as def,
              has_function_privilege('authenticated', p.oid, 'execute') as auth_exec, has_function_privilege('service_role', p.oid, 'execute') as svc_exec,
              has_function_privilege('anon', p.oid, 'execute') as anon_exec,
              coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false) as public_exec
         from pg_proc p where p.oid = to_regprocedure($1)`, [sig]))[0];
    const list = await info('public.trz_outside_party_accounts()');
    expect(list, 'public.trz_outside_party_accounts() exists').toBeTruthy();
    expect(list.prosecdef, 'security definer, so a session failing the MFA policy on accounts_memberships cannot read an empty membership and fail open').toBe(true);
    expect(list.vol, 'stable').toBe('s');
    expect(list.proconfig, 'search_path pinned to the empty string').toContain('search_path=""');
    expect(list.def, 'it consults the caller (auth.uid()), so rls-coverage-audit check f does not flag it').toMatch(/auth\.uid\(\)/);
    expect(list.def, 'it uses the module\'s one definition of an outside role rather than a second list').toMatch(/public\.trz_outside_party_role\(m\.account_role\)/);
    expect([list.auth_exec, list.svc_exec, list.anon_exec, list.public_exec], 'EXECUTE: authenticated and service_role, not anon and not PUBLIC').toEqual([true, true, false, false]);

    const scalar = await info('public.trz_is_outside_party(uuid)');
    expect(scalar, 'public.trz_is_outside_party(uuid) exists').toBeTruthy();
    expect(scalar.prosecdef, 'the scalar form holds no privilege of its own: it only asks the definer list').toBe(false);
    expect(scalar.def, 'and asks that list, not a second query').toMatch(/public\.trz_outside_party_accounts\(\)/);
    expect([scalar.auth_exec, scalar.svc_exec, scalar.anon_exec, scalar.public_exec], 'EXECUTE: authenticated and service_role only').toEqual([true, true, false, false]);

    // dom151: the portal functions' idea of "staff of this LSP" excludes an outside seat, or a customer seat could read the LSP's customer list
    const staff = (await sql1(`select pg_get_functiondef(to_regprocedure('public.portal_is_lsp_staff(uuid)')) as def`))[0].def as string;
    expect(staff, 'portal_is_lsp_staff must not be a bare has_role_on_account').toMatch(/trz_outside_party_role\(r\.name\)/);
    expect(staff, 'and must name only objects that outlive dom150 (dom080 and the platform), or reversing dom150 strands every LSP operator\'s refresh').not.toMatch(/trz_is_outside_party|trz_outside_party_accounts/);

    // dom152: the persona-role census goes through the gate that refuses an outside role first, like the other membership definers
    const drift = (await sql1(`select pg_get_functiondef(to_regprocedure('public.trz_persona_role_drift(uuid)')) as def`))[0].def as string;
    expect(drift, 'trz_persona_role_drift gates with trz_require_membership_admin').toMatch(/trz_require_membership_admin\(/);
    expect(drift, 'and not with trz_require_any, which an outside role holding members.manage passes').not.toMatch(/trz_require_any\(/);

    const roles = (await sql1(`select name from public.roles where public.trz_outside_party_role(name) order by name`)).map((r) => r.name);
    expect(roles, 'the outside roles are the nine dom080 names; changing that definition changes what dom150 contains, which is a decision').toEqual(OUTSIDE_ROLES);
  });
});
