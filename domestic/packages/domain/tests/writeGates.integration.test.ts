/**
 * TRZ-179, TRZ-180 and TRZ-203 · 1A-IAM-015 / GAP-S11 · the write gates on the domestic tables: the census, the floor
 * under the services, and every platform role against every gated table.
 *
 * WHAT THE PGTAP SUITES ALREADY PROVE (migrations/tests/fin_write_gates, com_write_gates, ops_write_gates,
 * rpt_write_gates, num_write_gates, fin_issued_invoice_seal): nine, four, eight and six tables, three commands each,
 * then five tables and the outbox UPDATE, with named seats, a control beside every refusal, and the seal on an issued
 * invoice; and doc_pod_photo_write_gate, all 25 platform roles against one INSERT on lr_documents. Those are the database's
 * own claim and they run before the seed. THIS FILE IS THE OTHER THREE THINGS, the ones a table of cases cannot say:
 *
 *   0. dom150 (TRZ-SEC) puts a restrictive `<table>_outside_party_<cmd>` containment policy on every domestic tenant table. It is NOT a write gate
 *      (it asks who the caller IS on the account, never what the caller may DO there), so the census below ignores it by name when it asks whether a
 *      table is gated, and the matrix expects every outside-party role (public.trz_outside_party_role) to be refused whatever permission it holds.
 *      That every tenant table carries the containment is outsidePartyContainment.integration.test.ts and sec_outside_party_seat.test.sql.
 *
 *   1. THE CENSUS. The set of domestic tables that `authenticated` can write is DERIVED (the migrations say
 *      which tables are ours, the catalogue says what the role may do to them) and every one is either gated
 *      for every command it can perform, or listed in UNGATED with the reason it is not. A table somebody adds
 *      next week with a full set of DML grants and no gate fails here BY NAME, which is the standard
 *      pltNegativePaths.integration.test.ts set for money columns. The list of exceptions may not rot either:
 *      an entry that is gated now, or no longer exists, fails.
 *
 *   2. THE FLOOR UNDER THE SERVICES. dom064's header says the policies are "the floor under" the services'
 *      own assertions. A floor that is higher than the ceiling locks a legitimate seat out, which is the
 *      failure that matters. So the permission sets the services export (invoiceService.CREATE_PERMISSIONS,
 *      chargeLineService.LINE_PERMISSIONS, rateCardService's tiers, provisionService.RECORD_PERMISSIONS,
 *      spendAuthService.PERMISSION, masterShipmentService.PERMISSION) are IMPORTED, and so are the
 *      required_permissions of every command and route in public.trz_write_paths, and each is checked to be a
 *      subset of the policy that gates the write it performs. A service that starts asking for a permission the
 *      policy does not admit fails here, and so does a policy narrowed below what a registered command needs.
 *      (The reverse direction, that a policy is not wider than anything asks, is the typed SPEC below: it is
 *      the specification, the policies are compared to it exactly, and a widening is a diff in this file.)
 *
 *   3. EVERY ROLE, EVERY TABLE. All the platform roles (25 at the time of writing) are seated in one tenant,
 *      one specimen row exists in each of the 37 tables, and every role is made to INSERT, UPDATE and DELETE
 *      it directly as role authenticated. The expectation is computed from public.role_permissions and the
 *      typed SPEC, not from the policies, so the policies, the specification and the matrix are three
 *      independent statements that have to agree.
 *
 * HOW A REFUSAL IS TOLD FROM A CONSTRAINT. An INSERT is a verbatim copy of the specimen with ON CONFLICT DO
 * NOTHING: the RLS check runs before the conflict test, so a refused seat gets 42501 and an admitted seat gets
 * no error at all. (A BEFORE INSERT guard that cannot see its parent answers first with FN007 or FN010 for
 * credit_notes and invoice_receipts; that is also a refusal and is counted as one, and it cannot hide an
 * admitted seat, because an admitted seat reads its parent.) An UPDATE or DELETE that a restrictive policy
 * refuses does not raise, the row is simply absent for that seat, so each is paired with a SELECT as the same
 * seat: a seat that cannot SEE the row cannot be shown to be refused, and the expectation says so.
 *
 * Everything runs in ONE transaction that is rolled back in afterAll: the users, the tenant, the specimens
 * and every probe (each probe is a savepoint). It leaves the database exactly as it found it.
 * Requires a seeded clean-room database (TRIZEL_TEST_DB).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CREATE_PERMISSIONS as INVOICE_CREATE } from '../src/invoiceService';
import { CREATE_PERMISSIONS as CREDIT_CREATE } from '../src/creditNoteService';
import { RECORD_PERMISSIONS } from '../src/provisionService';
import { PERMISSION as PO_MANAGE } from '../src/spendAuthService';
import { LINE_PERMISSIONS } from '../src/chargeLineService';
import { RATE_CARD_WRITE_PERMISSIONS, RATE_APPLY_PERMISSIONS, OVERRIDE_PERMISSIONS } from '../src/rateCardService';
import { PERMISSION as MASTER_MANAGE } from '../src/masterShipmentService';
import { UPLOAD_PERMISSIONS } from '../src/documentService';
import { CW1_MAPPING_WRITE_PERMISSION } from '../src/cw1Mapping';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIGRATIONS_DIR = join(ROOT, '..', 'apps', 'web', 'supabase', 'migrations');

let client: Client;

/* ───────────────────────────── the specification ───────────────────────────── */

type Cmd = 'insert' | 'update' | 'delete';
const CMDS: readonly Cmd[] = ['insert', 'update', 'delete'];
/** An append-only table has no UPDATE or DELETE policy and no such privilege (isolation-convention section 2): NONE says so. */
const NONE = 'NONE' as const;
/** A command whose set is a pending DECISION: no write-gate policy exists for it, the table is listed in UNGATED with that command (lr_documents UPDATE is the one exception, see its SPEC entry), and the matrix expects every seat the tenant admits to be admitted. */
const OPEN = 'OPEN' as const;
/**
 * A gate that applies to ONE kind of row and lets every other kind through, in the shape dom102 uses for the money kinds on lr_documents:
 * `kind <> '<kind>' or trz_may_see(account_id, array[...])`. The set is the permissions that admit a row of that kind.
 */
type KindGate = { readonly kind: string; readonly permissions: readonly string[] };
type Gate = readonly string[] | KindGate | typeof NONE | typeof OPEN;
const isKindGate = (g: Gate): g is KindGate => typeof g === 'object' && 'permissions' in g;
/** The permissions a gate asks for; empty for NONE and OPEN, which ask for none. */
const permsOf = (g: Gate): readonly string[] => (g === NONE || g === OPEN ? [] : isKindGate(g) ? g.permissions : g);

const INV = ['invoices.create', 'invoices.admin'] as const;
const SHIP = ['shipments.manage'] as const;
const RATE_CARD_WRITE = ['rate_cards.create', 'rate_cards.edit', 'rate_cards.manage'] as const;
// Applying a rate: shipments.view removed by CR-36 (TRZ-195, dom127). Written out here, not imported, so a drift
// between the service and the policies fails this suite.
const APPLY = ['shipments.manage', 'invoices.create', 'invoices.admin'] as const;
const DISPATCH = ['notifications.dispatch'] as const;
// The registry's permission plus the one the finance personas hold (dom125): the report routes admit persona finance, whose
// roles do not hold reports.rebuild, so the gate is the union of the two and never refuses what a route offers.
const REBUILD = ['reports.rebuild', 'invoices.process'] as const;
const DELIVER = ['shipments.deliver'] as const;
/** dom183 · the CargoWise One mapping is reference data: the permission of the charge-code catalogue it keys on. */
const REFDATA = ['reference_data.manage'] as const;
// dom130 · filing a pod_photo document: the union of the two registered writers, POST /photos/chunk (shipments.deliver, dom063) and POST /doc/upload
// (documents.generate, dom103, documentService.UPLOAD_PERMISSIONS). Written out here, not imported, so a drift between the services and the policy fails this suite.
const POD_PHOTO_GATE: KindGate = { kind: 'pod_photo', permissions: ['shipments.deliver', 'documents.generate'] };

/**
 * THE SPECIFICATION. Table by table and command by command, the permissions that admit a write. The policies
 * in migrations dom122 to dom127 and dom130 are compared to this EXACTLY, and the services are compared to it as a subset.
 * Where a set is wider than one service asks for, the reason is in the migration's header.
 */
const SPEC: Record<string, Record<Cmd, Gate>> = {
  // dom122 · the invoice chain
  customer_invoices:       { insert: INV, update: INV, delete: INV },
  customer_invoice_lines:  { insert: INV, update: INV, delete: INV },
  invoice_lr_links:        { insert: INV, update: INV, delete: INV },
  credit_notes:            { insert: INV, update: INV, delete: INV },
  credit_note_lines:       { insert: INV, update: INV, delete: INV },
  invoice_receipts:        { insert: ['invoices.process', 'invoices.create', 'invoices.admin'], update: NONE, delete: NONE },
  provision_entries:       { insert: INV, update: ['invoices.process', 'invoices.create', 'invoices.admin'], delete: INV },
  // dom144 (TRZ-197) · update narrowed to purchase_orders.manage: the issuing seat now draws and reverses through SECURITY DEFINER functions
  spend_authorisations:    { insert: ['purchase_orders.manage'], update: ['purchase_orders.manage'], delete: ['purchase_orders.manage'] },
  // dom144 (TRZ-197) · written only by draw_down_spend_authorisation and reverse_spend_drawdown, SECURITY DEFINER: no seat inserts directly
  spend_drawdown_ledger:   { insert: NONE, update: NONE, delete: NONE },
  // dom123 · pricing
  customer_rate_cards:     { insert: RATE_CARD_WRITE, update: RATE_CARD_WRITE, delete: RATE_CARD_WRITE },
  customer_rate_lines:     { insert: RATE_CARD_WRITE, update: RATE_CARD_WRITE, delete: RATE_CARD_WRITE },
  lr_charge_lines:         { insert: APPLY, update: ['rate_cards.edit', 'rate_cards.manage', 'invoices.admin', 'invoices.process'], delete: APPLY },
  lr_cost_lines:           { insert: APPLY, update: ['shipments.manage', 'invoices.create', 'invoices.admin'], delete: APPLY },
  // dom124 · shipments and notifications
  house_records:           { insert: SHIP, update: ['shipments.manage', 'shipments.pickup', 'shipments.weigh', 'shipments.flight', 'shipments.deliver', 'invoices.create', 'invoices.admin'], delete: SHIP },
  lr_packages:             { insert: SHIP, update: SHIP, delete: SHIP },
  lr_customer_refs:        { insert: ['shipments.manage', 'shipments.pickup'], update: SHIP, delete: SHIP },
  transport_legs:          { insert: SHIP, update: SHIP, delete: SHIP },
  bookings:                { insert: SHIP, update: SHIP, delete: SHIP },
  master_shipments:        { insert: SHIP, update: ['shipments.manage', 'shipments.flight'], delete: SHIP },
  pre_alerts:              { insert: DISPATCH, update: DISPATCH, delete: DISPATCH },
  notification_dispatches: { insert: DISPATCH, update: DISPATCH, delete: DISPATCH },
  // dom125 · the reporting projection. Every writer is a SECURITY INVOKER projector function called through
  // /rpt/projection/refresh or /rpt/projection/consume: the registry records them as requiring reports.rebuild and the routes
  // admit the personas operations, supervisor and finance, so the set is the union (REBUILD above).
  rpt_shipment_facts:      { insert: REBUILD, update: REBUILD, delete: REBUILD },
  rpt_invoice_facts:       { insert: REBUILD, update: REBUILD, delete: REBUILD },
  rpt_invoice_lr_facts:    { insert: REBUILD, update: REBUILD, delete: REBUILD },
  rpt_cost_facts:          { insert: REBUILD, update: REBUILD, delete: REBUILD },
  rpt_po_facts:            { insert: REBUILD, update: REBUILD, delete: REBUILD },
  rpt_projection_state:    { insert: REBUILD, update: REBUILD, delete: REBUILD },
  // dom126 · the numbering series, booking references, POD photo staging and the outbox claim. The three series are each ONE
  // security invoker function that is ONE upsert (first number inserts, later numbers update), so INSERT and UPDATE share a set.
  invoice_number_counters:     { insert: INV, update: INV, delete: INV },
  credit_note_number_counters: { insert: INV, update: INV, delete: INV },
  lr_number_sequences:         { insert: SHIP, update: SHIP, delete: SHIP },
  // dom139 · TRZ-271 · the job number series. Same shape as the three above: one security invoker function (next_job_number), one upsert,
  // called by the master_shipments insert trigger as the seat creating the master, so the set is master_shipments' own INSERT set.
  job_number_counters:         { insert: SHIP, update: SHIP, delete: SHIP },
  booking_customer_refs:       { insert: SHIP, update: SHIP, delete: SHIP },
  photo_upload_staging:        { insert: DELIVER, update: DELIVER, delete: DELIVER },
  // dom183 · TRZ-213 · the CargoWise One mapping. The write gates require reference_data.manage, the permission
  // cw1Mapping.ts (createCw1MappingService) asserts. No route calls that service yet, so it is not yet the way these tables
  // are written; the gates hold for any authenticated write.
  cw1_charge_mappings:         { insert: REFDATA, update: REFDATA, delete: REFDATA },
  cw1_ledger_mappings:         { insert: REFDATA, update: REFDATA, delete: REFDATA },
  // outbox: UPDATE is the processor's claim and marks. INSERT is OPEN: emit_domain_event writes it with domain_events, so it is the same pending
  // decision (dom126 header). No DELETE privilege exists.
  outbox:                      { insert: OPEN, update: DISPATCH, delete: NONE },
  // dom130 · lr_documents. INSERT is gated for ONE kind (pod_photo) and every other kind is admitted as before; tax_invoice and credit_note
  // stay on dom102's money policy. UPDATE is OPEN: authenticated holds UPDATE, the restrictive UPDATE policies are dom102's visibility ones, and no
  // code sets out to update a pod_photo row (documentService.store() upserts at a deterministic operation id, but replaces only the row that is
  // the same kind of document for the same house record and raises DocumentCollisionError for any other: isolation-convention rule 6), so a seat
  // that can see a document can overwrite a stored pod_photo and can change a document's kind to
  // pod_photo with an UPDATE of its own: the INSERT gate bounds direct filing, not every way such a row can come to exist. Whether to gate UPDATE is a decision dom130 does
  // not take; the matrix pins today's answer. It is OPEN here and NOT in UNGATED because the census below counts any restrictive policy as a
  // gate and this table has the dom102 ones. No DELETE privilege exists.
  lr_documents:                { insert: POD_PHOTO_GATE, update: OPEN, delete: NONE },
};
const TABLES = Object.keys(SPEC);

/**
 * The restrictive write policies a SPEC table carries that are NOT write gates, by name. lr_documents has four from dom102 (parent-LR visibility and the
 * money kinds, on INSERT and UPDATE); they say who may see a row and which kinds need a finance permission. Listed so that a fifth restrictive
 * policy nobody listed still fails, and so that one of these going missing fails too.
 */
const OTHER_RESTRICTIVE: Record<string, readonly string[]> = {
  lr_documents: ['lr_documents_money_update_visibility', 'lr_documents_money_write_visibility',
                 'lr_documents_parent_lr_update_visibility', 'lr_documents_parent_lr_write_visibility'],
};
/**
 * Tables whose INSERT is also refused to a seat that cannot see the parent record (a dom102 policy), whatever its permissions. The matrix expects
 * an INSERT there only from a seat that holds the permission AND can see the row it would sit beside.
 */
const PARENT_VISIBLE_INSERT = new Set(['lr_documents']);
/**
 * Columns the DATABASE issues on insert and refuses from a signed-in seat, so the INSERT probe leaves them out of its copy of the specimen, as every
 * real insert does. master_shipments.job_number (dom139, TRZ-271): a BEFORE INSERT trigger issues it through next_job_number as the inserting seat,
 * which means the probe still exercises the real path, counter write gate included (its set is master_shipments' own INSERT set).
 */
const SYSTEM_ISSUED: Record<string, readonly string[]> = { master_shipments: ['job_number'] };

/** The columns that identify a specimen row. Every gated table has `id` except the ones keyed by their natural key (the per-tenant projector cursor is keyed by its account). */
const KEY: Record<string, readonly string[]> = {
  rpt_projection_state: ['account_id'],
  invoice_number_counters: ['account_id', 'financial_year'],
  credit_note_number_counters: ['account_id', 'financial_year'],
  lr_number_sequences: ['account_id', 'branch_code', 'year_yy'],
  job_number_counters: ['account_id', 'year_yy'],
  photo_upload_staging: ['account_id', 'operation_id'],
  outbox: ['event_id'],
};
const keyCols = (t: string): readonly string[] => KEY[t] ?? ['id'];
/** `a = $1 and b = $2` for the key columns of t, the parameters being the specimen's key values in the same order. */
const keyWhere = (t: string) => keyCols(t).map((c, i) => `${ident(c)} = $${i + 1}`).join(' and ');

/**
 * KNOWN AND UNFIXED. Domestic tables (or commands) that `authenticated` can write and that carry NO restrictive write policy
 * after TRZ-179 and TRZ-180, because the right set is a DECISION and not something the code determines. Stated as a tested
 * fact, the device dom064 used for public.locations: each is listed with the commands that are open and why, and the census
 * FAILS the day one is gated (delete or narrow the entry, say so in the PR) or a new one appears (decide, then gate it or
 * list it). A table whose other commands are gated is also in SPEC, with OPEN against the commands listed here. The options
 * and the evidence for each are in the header of dom126.
 */
const UNGATED: Record<string, { commands: Cmd[]; why: string }> = {
  devices:                    { commands: ['insert', 'update', 'delete'], why: 'no code reads or writes it, and the specification names no actor for registration or revocation (DEC-14 is open), so who may write a handset row is a decision; options D1 to D4 and the evidence are in the dom126 header.' },
  processed_operations:       { commands: ['insert', 'update', 'delete'], why: 'the command idempotency ledger: a row is written for every command including one the persona gate refused, so INSERT cannot be keyed on a command permission without changing what the API records; nothing performs UPDATE or DELETE, so no permission owns them. Options I1 to I5 and U1 to U4 are in the dom126 header.' },
  domain_events:              { commands: ['insert'], why: 'emit_domain_event is SECURITY INVOKER and any member may append an event of any type; the seat-run call sites assert nine permissions between them, but narrowing by event type is a catalogue decision (dom113 records the payloads as a known hole). Options E0 to E4 are in the dom126 header.' },
  outbox:                     { commands: ['insert'], why: 'inserted by emit_domain_event in the same call as the domain_events row (V-10, V-29, V-30 pin that), so its INSERT set cannot differ from the domain_events decision. UPDATE is gated by dom126 on notifications.dispatch.' },
};

/* ───────────────────────────── source scanning ───────────────────────────── */

/** Migration file names in the order a database applies them: the name leads with a fixed-width timestamp, so sorting the names is that order (the dom number is not: dom087 sorts after dom096). */
function inMigrationOrder(names: readonly string[]): string[] {
  return [...names].sort();
}

/** The domestic migrations in `dir` (filename carries _dom###_) in the order a database applies them. */
function domesticMigrationFiles(dir: string): string[] {
  return inMigrationOrder(readdirSync(dir).filter((n) => /_dom\d{3}_.*\.sql$/.test(n)));
}

/** Block comments and `--` comments blanked, so a statement that only a comment mentions is not read as one. */
function withoutComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
}

/**
 * How a migration is read as making a table: `create [unlogged] table [if not exists] <name>`, the name as written (`t`, `public.t`, `"public"."t"`,
 * or another schema's `s.t`, which plainTableName refuses). A name built at run time names nothing: it may not be followed by a word character, a
 * dot, a quote or a percent sign (`public.%I`, `public.t_%s`, `'create table public.t_' || x`), and it cannot be the words `if not exists` themselves
 * (the engine would otherwise back out of the optional group and read `if`). A name written with spaces around the dot, with a `$` or with a
 * non-ASCII letter is not read either: refused, never misread as another table. One pattern for the table scan and for the TRUNCATE census, so
 * the two cannot disagree about what a creation is.
 */
const CREATE_TABLE = /\bcreate\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?(?!if\s+not\s+exists\b)((?:"[^"]+"|[A-Za-z_]\w*)(?:\.(?:"[^"]+"|[A-Za-z_]\w*))?)(?![\w$"%']|\s*\.)/gi;

/**
 * Every ordinary table a DOMESTIC migration makes (filename carries _dom###_), by `create table` or by a rename to its name. Comments are blanked
 * first. A name that was later removed or renamed away is still listed: the catalogue says which of them are there.
 */
function scanDomesticTables(dir: string = MIGRATIONS_DIR): string[] {
  const out = new Set<string>();
  for (const e of migrationEvents(dir)) {
    if (e.kind === 'create') out.add(e.table);
    else if (e.kind === 'rename') out.add(e.to);
  }
  return [...out].sort();
}

/**
 * A write gate's expression, matched as a WHOLE in one of the two shapes the policies use, so that a trailing `or <anything>` or an extra clause cannot
 * ride along unread, with the permissions it passes to trz_may_see:
 *   plain        ( SELECT trz_may_see(t.account_id, ARRAY['a'::text, 'b'::text]) AS trz_may_see)
 *   kind-gated   ((kind <> 'pod_photo'::text) OR ( SELECT trz_may_see(t.account_id, ARRAY['a'::text, 'b'::text]) AS trz_may_see))
 * `kind` is the kind a kind-gated expression names, which is the one it GATES (every other kind passes); null for a plain gate. Null result: the
 * expression is neither shape, and nothing about it is trusted.
 * The table qualifier is `[a-z0-9_]+`: a table name may carry a digit (cw1_charge_mappings, cw1_ledger_mappings, dom183), and a narrower class
 * read those gates as no shape at all.
 */
const TRZ_MAY_SEE = String.raw`\(\s*SELECT\s+trz_may_see\(\s*[a-z0-9_]+\.account_id,\s*ARRAY\[((?:'[^']+'(?:::text)?(?:,\s*)?)+)\]\)\s+AS\s+trz_may_see\)`;
const PLAIN_GATE = new RegExp(`^${TRZ_MAY_SEE}$`);
const KIND_GATE = new RegExp(String.raw`^\(\(kind <> '([^']+)'(?:::text)?\)\s+OR\s+` + TRZ_MAY_SEE + String.raw`\)$`);
function shapeOf(expr: string | null): { kind: string | null; permissions: string[] } | null {
  if (expr === null) return null;
  const literals = (list: string) => [...list.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
  const plain = expr.match(PLAIN_GATE);
  if (plain) return { kind: null, permissions: literals(plain[1]!) };
  const kinded = expr.match(KIND_GATE);
  if (kinded) return { kind: kinded[1]!, permissions: literals(kinded[2]!) };
  return null;
}
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
const subset = (small: readonly string[], big: readonly string[]) => small.every((x) => big.includes(x));

/** The permission array each live gate policy carries, read from the catalogue: table -> command -> permissions (null where the command has no gate policy). */
async function livePolicies(): Promise<Record<string, Record<Cmd, string[] | null>>> {
  const rows = await sql1(
    `select c.relname as tbl, p.polcmd::text as cmd, pg_get_expr(p.polqual, p.polrelid) as using_expr, pg_get_expr(p.polwithcheck, p.polrelid) as check_expr
       from pg_policy p join pg_class c on c.oid = p.polrelid
      where c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[]) and not p.polpermissive and p.polname like '%\\_write\\_gate\\_%'`, [TABLES]);
  const out: Record<string, Record<Cmd, string[] | null>> = {};
  for (const t of TABLES) out[t] = { insert: null, update: null, delete: null };
  for (const r of rows) {
    const cmd: Cmd | null = r.cmd === 'a' ? 'insert' : r.cmd === 'w' ? 'update' : r.cmd === 'd' ? 'delete' : null;
    if (cmd) out[r.tbl]![cmd] = shapeOf(cmd === 'insert' ? r.check_expr : r.using_expr)?.permissions ?? null;
  }
  return out;
}

/* ───────────────────────────── the matrix fixture ───────────────────────────── */

const SLUG = 'wg-census';
let teamId: string;
let ROLES: string[] = [];
/** The roles the domestic module calls an outside party's (dom080): refused every domestic table by dom150, whatever permission they hold. */
let OUTSIDE = new Set<string>();
let rolePerms = new Map<string, string[]>();
const uidOf: Record<string, string> = {};
const specimen: Record<string, { key: unknown[]; json: string }> = {};

const PROBE = 'wg_probe';
type Probe = { rows: number | null; code: string | null };
/** Run one statement as one seat inside a savepoint that is always rolled back. */
async function probe(uid: string, sql: string, params: unknown[] = []): Promise<Probe> {
  await client.query(`savepoint ${PROBE}`);
  try {
    await client.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query('set local role authenticated');
    const r = await client.query(sql, params);
    return { rows: r.rowCount, code: null };
  } catch (e: any) {
    return { rows: null, code: String(e?.code ?? 'unknown') };
  } finally {
    await client.query(`rollback to savepoint ${PROBE}`);
    await client.query(`release savepoint ${PROBE}`);
  }
}

const REFUSAL_CODES = new Set(['42501', 'FN007', 'FN010']);
/** The kind the other-kind probe files: a real kind the pod_photo gate does not name, with a real writer (the signed lorry receipt that comes back from the customer). */
const OTHER_KIND = 'lr';
const ident = (t: string) => { if (!/^[a-z_0-9]+$/.test(t)) throw new Error(`not an identifier: ${t}`); return t; };

async function sql1(text: string, params: unknown[] = []) { return (await client.query(text, params)).rows; }

/** The specimen rows: one per gated table, in one tenant, built the way the services build them. */
async function buildFixture() {
  ROLES = (await sql1(`select name from public.roles order by hierarchy_level`)).map((r) => r.name);
  OUTSIDE = new Set((await sql1(`select name from public.roles where public.trz_outside_party_role(name)`)).map((r) => r.name as string));
  rolePerms = new Map(ROLES.map((r) => [r, [] as string[]]));
  for (const r of await sql1(`select role, permission::text as p from public.role_permissions`)) {
    rolePerms.get(r.role)?.push(r.p);
  }

  for (const role of ROLES) {
    uidOf[role] = (await sql1(`select tests.create_supabase_user($1, $2) as id`, [`wgc_${role}`, `wgc_${role}@test.com`]))[0].id;
  }
  await sql1(`select public.create_team_account('Wg Census'::text, $1::uuid)`, [uidOf['owner']]);
  teamId = (await sql1(`select id from public.accounts where slug = $1`, [SLUG]))[0].id;
  for (const role of ROLES) {
    await client.query(
      `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, $3)
       on conflict (user_id, account_id) do nothing`, [uidOf[role], teamId, role]);
  }

  await client.query(
    `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
     values ($1, $2, 'Wg Customer', 'WGC-1')`, [teamId, uidOf['owner']]);
  await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
       mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
     select $1, 'WGC/MAA/26/' || (830000 + n), cr.id, 'Wg Shipper', 'Wg Receiver', 'air_a2a', 'to_be_billed', 'delivered',
            'Tamil Nadu', 'Karnataka', 3, 30, 30
       from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'WGC-1'`, [teamId]);
  // D1 is a draft (header, line, link): the specimen for the header, the lines and the links. I1 is issued: the credit note, receipt and tracker hang off it.
  await client.query(
    `insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
       origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
     select $1, 'individual', 'draft', v.num, v.fy, v.dt, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst',
            v.t, v.t * 18 / 100, v.t * 18 / 100, v.t * 118 / 100, v.iss
       from public.customer_relationships cr,
            (values (null::text, null::text, null::date, 310000, null::timestamptz),
                    ('WGC/INV/26-27/00001', '2026-27', current_date, 100000, now())) as v(num, fy, dt, t, iss)
      where cr.customer_code = 'WGC-1'`, [teamId]);
  await client.query(
    `insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
       quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', ci.taxable_paise, ci.taxable_paise, false, 18,
            ci.taxable_paise * 18 / 100, ci.taxable_paise * 118 / 100
       from public.customer_invoices ci join public.house_records hr on hr.lr_number = case ci.taxable_paise when 310000 then 'WGC/MAA/26/830002' else 'WGC/MAA/26/830001' end
      where ci.account_id = $1`, [teamId]);
  await client.query(
    `insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
     select ci.account_id, ci.id, hr.id
       from public.customer_invoices ci join public.house_records hr on hr.lr_number = case ci.taxable_paise when 310000 then 'WGC/MAA/26/830002' else 'WGC/MAA/26/830001' end
      where ci.account_id = $1`, [teamId]);
  await client.query(`update public.customer_invoices set status = 'issued' where invoice_number = 'WGC/INV/26-27/00001'`);
  await client.query(
    `insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
       origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
     select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Wg', ci.origin_state, ci.destination_state,
            ci.place_of_supply, ci.gst_type, 1000, 0, 180, 180, 1180 from public.customer_invoices ci where ci.invoice_number = 'WGC/INV/26-27/00001'`);
  await client.query(
    `insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
       quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
     select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT', 1000, false, 18, 180, 1180
       from public.credit_notes cn, public.customer_invoice_lines cil
      where cn.account_id = $1 and cil.customer_invoice_id = cn.customer_invoice_id`, [teamId]);
  await client.query(
    `insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
     select ci.account_id, ci.id, current_date, 100, 'neft', 'UTR/WGC/1' from public.customer_invoices ci where ci.invoice_number = 'WGC/INV/26-27/00001'`);
  await client.query(
    `insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
     select $1, cr.id, 'WGC-PO-1', 1000.00, current_date - 30, current_date + 300, 'active', 80 from public.customer_relationships cr where cr.customer_code = 'WGC-1'`, [teamId]);
  await client.query(
    `insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
     select sa.account_id, sa.id, (select id from public.customer_invoices where invoice_number = 'WGC/INV/26-27/00001'), 'draw', 100, 99900
       from public.spend_authorisations sa where sa.po_number = 'WGC-PO-1'`);
  await client.query(
    `insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
     select $1, cr.id, 'WGC-RC-1', 'Wg card', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'WGC-1'`, [teamId]);
  await client.query(
    `insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
     select c.account_id, c.id, 'WGC-LINE-1', 'per_shipment', 1000 from public.customer_rate_cards c where c.card_code = 'WGC-RC-1'`);
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise)
     select hr.account_id, hr.id, 1, 'FREIGHT', 'Air freight', 100000, 100000 from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  await client.query(
    `insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise)
     select hr.account_id, hr.id, 1, 'AIR_FREIGHT', 'Airline', 60000, 60000 from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  await client.query(
    `insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm)
     select hr.account_id, hr.id, 5, 10, 10, 10 from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  await client.query(
    `insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number)
     select hr.account_id, hr.id, 'WGCREF-1' from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  await client.query(
    `insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence)
     select hr.account_id, hr.id, 'pickup', 1 from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  await client.query(
    `insert into public.bookings (account_id, customer_id, pieces) select $1, cr.id, 7 from public.customer_relationships cr where cr.customer_code = 'WGC-1'`, [teamId]);
  await client.query(`insert into public.master_shipments (account_id, flight_number) values ($1, 'WGC-101')`, [teamId]);
  await client.query(
    `insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
     select ms.account_id, ms.id, 'MAWB-WGC-1', 'PA/26/91001', 'probe', 'probe' from public.master_shipments ms where ms.flight_number = 'WGC-101'`);
  await client.query(
    `select public.emit_domain_event($1, 'lr', (select id from public.house_records where lr_number = 'WGC/MAA/26/830003'), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null)`, [teamId]);
  await client.query(
    `insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
     select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'ops@example.test', 'customer', 'milestone', 'wgc-nd-1', 'probe', 'probe'
       from public.domain_events e where e.account_id = $1 order by e.id desc limit 1`, [teamId]);
  // the numbering series through the real allocators (next_* are SECURITY INVOKER; the connecting role is not bound by the policies), then one row in each staging table
  await client.query(`select public.next_invoice_seq($1::uuid, '2026-27')`, [teamId]);
  await client.query(`select public.next_credit_note_seq($1::uuid, '2026-27')`, [teamId]);
  await client.query(`select public.next_lr_number($1::uuid, 'WGC', 'WGC/{branch}/{yy}/{seq6}', '26')`, [teamId]);
  await client.query(
    `insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number)
     select b.account_id, b.id, 'WGC-BR-1', 'EWB-WGC-1' from public.bookings b where b.account_id = $1 limit 1`, [teamId]);
  await client.query(
    `insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes)
     select gen_random_uuid(), hr.account_id, hr.id, 1000 from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  // dom130 · one stored pod_photo document, the specimen for lr_documents (as the connecting role, which the policies to authenticated do not bind)
  await client.query(
    `insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
     select hr.account_id, hr.id, 'pod_photo', gen_random_uuid(), 4, decode('ffd8ffd9', 'hex') from public.house_records hr where hr.lr_number = 'WGC/MAA/26/830003'`);
  // the reporting projection, built by the product's own function from everything above, as the connecting role
  // (the policies are to authenticated). It leaves a row in each of the five fact tables and the tenant's cursor.
  await client.query(`select public.rpt_refresh_reporting_projection($1::uuid)`, [teamId]);
  // dom183 · one row in each CargoWise One mapping table (as the connecting role)
  await client.query(
    `insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
     values ($1, 'sell', 'FREIGHT', 'FRT', '4100', 'GST18-L', 'IGST18-L')`, [teamId]);
  await client.query(`insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger) values ($1, 'receivable', '1200')`, [teamId]);

  // one specimen per table: the DRAFT invoice for the header and its lines/links, a plain row for every other
  const pick: Record<string, string> = {
    customer_invoices: `select id from public.customer_invoices where account_id = $1 and invoice_number is null`,
    customer_invoice_lines: `select l.id from public.customer_invoice_lines l join public.customer_invoices i on i.id = l.customer_invoice_id where l.account_id = $1 and i.invoice_number is null`,
    invoice_lr_links: `select l.id from public.invoice_lr_links l join public.customer_invoices i on i.id = l.customer_invoice_id where l.account_id = $1 and i.invoice_number is null`,
  };
  for (const t of TABLES) {
    const q = pick[t] ?? `select ${keyCols(t).map(ident).join(', ')} from public.${ident(t)} where account_id = $1 limit 1`;
    const row = (await sql1(q, [teamId]))[0];
    expect(row, `the fixture must leave one ${t} row for the matrix to probe`).toBeTruthy();
    const key = keyCols(t).map((c) => row[c]);
    const json = (await sql1(`select to_jsonb(t)::text as j from public.${ident(t)} t where ${keyWhere(t)}`, key))[0].j as string;
    specimen[t] = { key, json };
  }
}

d('TRZ-179, TRZ-180 and TRZ-203 · the write gates on the domestic tables', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    await buildFixture();
  }, 120_000);
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  /* ═══════════ 1 · THE CENSUS ═══════════ */

  it('every domestic table that authenticated can write is gated for every command it can perform, or is a named, reasoned exception', async () => {
    const domestic = scanDomesticTables();
    expect(domestic.length, 'the scan found the domestic tables rather than silently matching nothing').toBeGreaterThan(55);

    const rows = await sql1(
      `select c.relname as tbl,
              has_table_privilege('authenticated', c.oid, 'insert') as can_insert,
              has_table_privilege('authenticated', c.oid, 'update') as can_update,
              has_table_privilege('authenticated', c.oid, 'delete') as can_delete,
              coalesce(array_agg(p.polcmd::text) filter (where p.polname is not null and not p.polpermissive and p.polname not like '%\\_outside\\_party\\_%'), '{}') as restrictive
         from pg_class c
         left join pg_policy p on p.polrelid = c.oid
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname = any($1::text[])
          and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
        group by c.oid, c.relname order by c.relname`, [domestic]);

    const letter: Record<Cmd, string> = { insert: 'a', update: 'w', delete: 'd' };
    const ungatedNow: Record<string, Cmd[]> = {};
    for (const r of rows) {
      const open: Cmd[] = [];
      for (const cmd of CMDS) {
        const can = r[`can_${cmd}`] as boolean;
        const gated = (r.restrictive as string[]).includes(letter[cmd]) || (r.restrictive as string[]).includes('*');
        if (can && !gated) open.push(cmd);
      }
      if (open.length) ungatedNow[r.tbl] = open;
    }

    const listed = Object.keys(UNGATED);
    const unlisted = Object.keys(ungatedNow).filter((t) => !listed.includes(t)).sort();
    expect(unlisted, 'a domestic table authenticated can write has no restrictive write policy and is not in UNGATED: gate it, or list it with the reason').toEqual([]);

    // the register may not rot: an entry must still be exactly as open as it says
    for (const [t, e] of Object.entries(UNGATED)) {
      expect(ungatedNow[t] ?? [], `${t} is in UNGATED but is now gated (or no longer writable) for some of its listed commands: delete or narrow the entry and say so in the PR`)
        .toEqual(e.commands);
      expect(e.why.length, `${t} needs a reason`).toBeGreaterThan(20);
    }

    // and the gated half is not vacuous: every spec table is in the census, gated for every command it can perform and is not OPEN (the append-only pair has no UPDATE or DELETE privilege and no such policy, which the next test pins)
    const byName = new Map(rows.map((r) => [r.tbl, r]));
    for (const t of TABLES) expect(byName.has(t), `${t} must be in the census`).toBe(true);
    expect(TABLES.length).toBe(37);
  });

  /* ═══════════ 2 · THE POLICIES ARE EXACTLY THE SPECIFICATION ═══════════ */

  it('each gated table carries one restrictive policy per command that exists, and each permission set is exactly the specification', async () => {
    const rows = await sql1(
      `select c.relname as tbl, p.polname, p.polcmd::text as cmd, p.polpermissive,
              pg_get_expr(p.polqual, p.polrelid) as using_expr, pg_get_expr(p.polwithcheck, p.polrelid) as check_expr,
              (select array_agg(r.rolname::text) from pg_roles r where r.oid = any(p.polroles)) as roles
         from pg_policy p join pg_class c on c.oid = p.polrelid
        where c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[]) and p.polname like '%\\_write\\_gate\\_%'`, [TABLES]);

    const letter: Record<Cmd, string> = { insert: 'a', update: 'w', delete: 'd' };
    for (const t of TABLES) {
      const mine = rows.filter((r) => r.tbl === t);
      const wanted = CMDS.filter((c) => SPEC[t]![c] !== NONE && SPEC[t]![c] !== OPEN);
      expect(mine.map((r) => r.polname).sort(), `${t}: exactly one write-gate policy per command that exists`)
        .toEqual(wanted.map((c) => `${t}_write_gate_${c}`).sort());
      for (const cmd of CMDS) {
        const want = SPEC[t]![cmd];
        if (want === NONE || want === OPEN) continue;
        const p = mine.find((r) => r.polname === `${t}_write_gate_${cmd}`)!;
        expect(p.polpermissive, `${t}.${cmd} must be RESTRICTIVE: a permissive policy would widen access`).toBe(false);
        expect(p.cmd, `${t}.${cmd} must name its command, never FOR ALL (a restrictive FOR ALL would also restrict SELECT)`).toBe(letter[cmd]);
        expect(p.roles, `${t}.${cmd} is to authenticated only`).toEqual(['authenticated']);
        const expr: string | null = cmd === 'insert' ? p.check_expr : p.using_expr;
        const have = shapeOf(expr);
        expect(have, `${t}.${cmd} is exactly one trz_may_see gate, plain or kind-conditioned, and nothing more: ${expr}`).not.toBeNull();
        expect(sameSet(have!.permissions, permsOf(want)), `${t}.${cmd}: policy ${JSON.stringify(have!.permissions)} vs specification ${JSON.stringify(permsOf(want))}`).toBe(true);
        // a kind-conditioned gate gates exactly the kind the specification names and lets every other kind through; a plain gate carries no kind condition at all
        expect(have!.kind, isKindGate(want)
          ? `${t}.${cmd}: the gate must apply to kind ${want.kind} only (kind <> '${want.kind}' or ...), so every other kind is admitted as before`
          : `${t}.${cmd}: a plain gate carries no kind condition`).toBe(isKindGate(want) ? want.kind : null);
        if (cmd === 'update') {
          // USING and WITH CHECK must agree, or a row could be moved out of a gate it was admitted through
          expect(shapeOf(p.check_expr), `${t}.update: WITH CHECK must equal USING`).toEqual(shapeOf(p.using_expr));
        }
      }
    }
    // nothing else restrictive writes these tables behind our back, except what OTHER_RESTRICTIVE names: the visibility policies a table already carried
    const others = await sql1(
      `select c.relname as tbl, p.polname from pg_policy p join pg_class c on c.oid = p.polrelid
        where c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[]) and not p.polpermissive
          and p.polcmd in ('a', 'w', 'd', '*') and p.polname not like '%\\_write\\_gate\\_%' and p.polname not like '%\\_outside\\_party\\_%' order by 1, 2`, [TABLES]);
    expect(others.filter((o) => !(OTHER_RESTRICTIVE[o.tbl] ?? []).includes(o.polname)),
      'a second restrictive write policy on a gated table is a gate nobody listed').toEqual([]);
    for (const [t, names] of Object.entries(OTHER_RESTRICTIVE)) {
      expect(others.filter((o) => o.tbl === t).map((o) => o.polname).sort(), `${t}: the restrictive visibility policies OTHER_RESTRICTIVE lists are all still there`).toEqual([...names].sort());
    }

    // THE APPEND-ONLY PAIR. A command the specification marks NONE must stay impossible by the documented convention (no privilege, no
    // policy of any kind for it), so a GRANT or a permissive policy added later breaks THIS test instead of quietly opening the ledger.
    for (const t of TABLES) for (const cmd of CMDS) {
      if (SPEC[t]![cmd] !== NONE) continue;
      const priv = (await sql1(`select has_table_privilege('authenticated', $1::regclass, $2) as ok`, [`public.${ident(t)}`, cmd]))[0].ok;
      expect(priv, `${t}: authenticated must hold no ${cmd.toUpperCase()} privilege (append-only)`).toBe(false);
      const pol = await sql1(
        `select p.polname from pg_policy p where p.polrelid = $1::regclass and p.polcmd in ($2, '*')`, [`public.${ident(t)}`, letter[cmd]]);
      expect(pol, `${t}: no ${cmd.toUpperCase()} or FOR ALL policy may exist (append-only, isolation-convention section 2)`).toEqual([]);
    }
  });

  /* ═══════════ 3 · THE FLOOR UNDER THE SERVICES ═══════════ */

  it('every permission set a service asserts is admitted by the live policy that gates the write it performs', async () => {
    const live = await livePolicies();
    const admits = (t: string, cmd: Cmd, perms: readonly string[]) => {
      const g = live[t]![cmd];
      expect(g, `${t}.${cmd} has a live gate policy`).not.toBeNull();
      expect(subset(perms, g as string[]), `${t}.${cmd}: the service asks for [${perms.join(', ')}] and the live policy admits only [${(g as string[]).join(', ')}]`).toBe(true);
    };
    // invoiceService · generate, issue, cancelDraft. Issuing also moves the LRs (house_records) and creates the tracker row. It draws the PO through
    // draw_down_spend_authorisation, SECURITY DEFINER with its own check since dom144 (TRZ-197), so the ledger and the authorisation are not written as the seat.
    for (const [t, c] of [['customer_invoices', 'insert'], ['customer_invoices', 'update'], ['customer_invoice_lines', 'insert'], ['invoice_lr_links', 'insert'],
      ['invoice_lr_links', 'delete'], ['house_records', 'update'], ['provision_entries', 'insert'],
      ['invoice_number_counters', 'insert'], ['invoice_number_counters', 'update']] as const) {
      admits(t, c, INVOICE_CREATE);
    }
    // creditNoteService · create, issue, cancel; a full credit note releases links and moves the LR. It reverses the draw through reverse_spend_drawdown,
    // SECURITY DEFINER with its own check since dom144 (TRZ-197).
    for (const [t, c] of [['credit_notes', 'insert'], ['credit_notes', 'update'], ['credit_note_lines', 'insert'], ['invoice_lr_links', 'update'],
      ['house_records', 'update'],
      ['credit_note_number_counters', 'insert'], ['credit_note_number_counters', 'update']] as const) {
      admits(t, c, CREDIT_CREATE);
    }
    // provisionService · receipts and tracker acts
    admits('invoice_receipts', 'insert', RECORD_PERMISSIONS);
    admits('provision_entries', 'update', RECORD_PERMISSIONS);
    // spendAuthService
    for (const c of CMDS) admits('spend_authorisations', c, [PO_MANAGE]);
    // chargeLineService.LINE_PERMISSIONS · addChargeLine, addCostLine
    admits('lr_charge_lines', 'insert', LINE_PERMISSIONS);
    admits('lr_cost_lines', 'insert', LINE_PERMISSIONS);
    admits('lr_cost_lines', 'update', LINE_PERMISSIONS);
    // rateCardService · three tiers
    for (const t of ['customer_rate_cards', 'customer_rate_lines'] as const) for (const c of CMDS) admits(t, c, RATE_CARD_WRITE_PERMISSIONS);
    for (const t of ['lr_charge_lines', 'lr_cost_lines'] as const) { admits(t, 'insert', RATE_APPLY_PERMISSIONS); admits(t, 'delete', RATE_APPLY_PERMISSIONS); }
    admits('lr_charge_lines', 'update', OVERRIDE_PERMISSIONS);
    // masterShipmentService · the insert also issues the job number (dom139 trigger -> next_job_number, as the same seat)
    admits('master_shipments', 'insert', [MASTER_MANAGE]);
    admits('job_number_counters', 'insert', [MASTER_MANAGE]);
    admits('job_number_counters', 'update', [MASTER_MANAGE]);
    // documentService.upload · the desk files a pod_photo under documents.generate (the handset's /photos/chunk is checked against the registry below)
    admits('lr_documents', 'insert', UPLOAD_PERMISSIONS);
    // cw1Mapping.ts · upsertChargeMapping and upsertLedgerMapping (an upsert: INSERT, and UPDATE on conflict)
    for (const t of ['cw1_charge_mappings', 'cw1_ledger_mappings'] as const) for (const c of ['insert', 'update'] as const) admits(t, c, [CW1_MAPPING_WRITE_PERMISSION]);
  });

  it('every command and route in public.trz_write_paths that writes a gated table is admitted by that table\'s policy', async () => {
    // WHAT EACH REGISTERED WRITE DOES TO A GATED TABLE, read from the source in packages/demo-api and packages/domain/src. A command that
    // is in the registry and not here fails the census below, so adding one forces a decision about its tables.
    const WRITES: Record<string, Array<[string, Cmd]>> = {
      'cmd:/commands:ConfirmPickup':           [['house_records', 'update'], ['lr_customer_refs', 'insert']],
      'cmd:/commands:UpdateCustomerRefs':      [['lr_customer_refs', 'insert']],
      'cmd:/commands:ConfirmAirportArrival':   [['house_records', 'update']],
      'cmd:/commands:ConfirmAirlineWeight':    [['house_records', 'update']],
      'cmd:/commands:AssignMAWB':              [],   // public.assign_mawb, SECURITY DEFINER
      'cmd:/commands:ConfirmDelivery':         [['house_records', 'update']],
      'cmd:/commands:CapturePOD':              [],   // emits an event only
      'cmd:/commands:MarkPODReceived':         [['house_records', 'update']],
      'cmd:/ops/commands:CreateBooking':       [['bookings', 'insert'], ['booking_customer_refs', 'insert']],
      'cmd:/ops/commands:DeclineBooking':      [['bookings', 'update']],
      'cmd:/ops/commands:CreateDraftLR':       [['house_records', 'insert'], ['lr_packages', 'insert'], ['lr_customer_refs', 'insert'], ['bookings', 'update'], ['lr_charge_lines', 'insert'], ['lr_number_sequences', 'insert'], ['lr_number_sequences', 'update']],
      'cmd:/ops/commands:AssignDriver':        [['house_records', 'update']],
      'cmd:/ops/commands:LinkToMaster':        [['house_records', 'update']],
      'cmd:/ops/commands:DepartForAirport':    [['house_records', 'update']],
      'cmd:/ops/commands:DepartAirport':       [['master_shipments', 'update'], ['house_records', 'update']],
      'cmd:/ops/commands:ArriveDestination':   [['master_shipments', 'update'], ['house_records', 'update']],
      'cmd:/ops/commands:DispatchForDelivery': [['house_records', 'update']],
      'cmd:/ops/commands:CloseLR':             [['house_records', 'update']],
      // dom139 · the insert trigger issues the job number as the same seat: the first of a year inserts the counter row, every later one updates it
      'cmd:/ops/commands:CreateMasterShipment': [['master_shipments', 'insert'], ['job_number_counters', 'insert'], ['job_number_counters', 'update']],
      'cmd:/ops/commands:AssignMAWB':          [],   // public.assign_mawb, SECURITY DEFINER
      'route:/fin/invoices:POST':              [['customer_invoices', 'insert'], ['customer_invoice_lines', 'insert'], ['invoice_lr_links', 'insert']],
      // dom144 (TRZ-197) · the draw goes through public.draw_down_spend_authorisation, SECURITY DEFINER, so the ledger and the authorisation are not written as the seat
      'route:re:/fin/invoices/(:POST':         [['customer_invoices', 'update'], ['invoice_lr_links', 'delete'], ['house_records', 'update'], ['provision_entries', 'insert'], ['invoice_number_counters', 'insert'], ['invoice_number_counters', 'update']],
      'route:/com/rate-cards:POST':            [['customer_rate_cards', 'insert']],
      'route:re:/com/rate-cards/(:POST':       [['customer_rate_lines', 'insert']],
      'route:re:/com/lrs/(:POST':              [['lr_charge_lines', 'insert'], ['lr_charge_lines', 'delete'], ['lr_cost_lines', 'insert'], ['lr_cost_lines', 'delete']],
      'route:/svc/outbox/run:POST':            [['pre_alerts', 'insert'], ['pre_alerts', 'update'], ['notification_dispatches', 'insert'], ['notification_dispatches', 'update'], ['outbox', 'update']],
      // dom126 · one handler, one flow: the first chunk inserts the staging row, every chunk updates it, the final chunk deletes it. The route checks no permission itself (dom126 header); the registry's is what the policy follows.
      // dom130 · the final chunk also INSERTs the stored document, kind pod_photo, in the same transaction; the gate on that INSERT is the union with /doc/upload below.
      'route:/photos/chunk:POST':              [['photo_upload_staging', 'insert'], ['photo_upload_staging', 'update'], ['photo_upload_staging', 'delete'], ['lr_documents', 'insert']],
      // dom130 · documentService.upload files lr, mawb, tax_invoice or pod_photo under documents.generate; only pod_photo meets the gate, which is why the set is a kind-conditioned one.
      'route:/doc/upload:POST':                [['lr_documents', 'insert']],
      // The generating routes store the generated kinds (lr, mawb, tax_invoice, credit_note), which the gate does not name, so the gate refuses none of them. They are listed so
      // that a registry permission the gate would not admit is still noticed, and so that no REGISTERED route that writes lr_documents hides in NO_GATED_TABLE
      // (POST /fin/credit-notes/:id/document also writes it and has no row in trz_write_paths at all, an existing registry gap this census cannot see).
      // The comparison reads the permission set of each policy without its kind condition, so for these routes it can only raise a false alarm, never hide a hole.
      'route:/doc/backfill:POST':              [['lr_documents', 'insert']],
      'route:re:/doc/invoices/(:POST':         [['lr_documents', 'insert']],
      'route:re:/doc/lr/(:POST':               [['lr_documents', 'insert']],
      'route:re:/doc/mawb/(:POST':             [['lr_documents', 'insert']],
      // dom041 (rpt_project_shipment redefined by dom098), all SECURITY INVOKER: the rebuild upserts every fact, deletes the facts whose source is gone,
      // and upserts the cursor; the catch-up projects only what the events name (no orphan sweep, so no DELETE on the three upserted tables) and advances the cursor.
      'route:/rpt/projection/refresh:POST':    [['rpt_shipment_facts', 'insert'], ['rpt_shipment_facts', 'update'], ['rpt_shipment_facts', 'delete'],
                                                ['rpt_invoice_facts', 'insert'], ['rpt_invoice_facts', 'update'], ['rpt_invoice_facts', 'delete'],
                                                ['rpt_invoice_lr_facts', 'insert'], ['rpt_invoice_lr_facts', 'delete'],
                                                ['rpt_cost_facts', 'insert'], ['rpt_cost_facts', 'delete'],
                                                ['rpt_po_facts', 'insert'], ['rpt_po_facts', 'update'], ['rpt_po_facts', 'delete'],
                                                ['rpt_projection_state', 'insert'], ['rpt_projection_state', 'update']],
      'route:/rpt/projection/consume:POST':    [['rpt_shipment_facts', 'insert'], ['rpt_shipment_facts', 'update'],
                                                ['rpt_invoice_facts', 'insert'], ['rpt_invoice_facts', 'update'],
                                                ['rpt_invoice_lr_facts', 'insert'], ['rpt_invoice_lr_facts', 'delete'],
                                                ['rpt_cost_facts', 'insert'], ['rpt_cost_facts', 'delete'],
                                                ['rpt_po_facts', 'insert'], ['rpt_po_facts', 'update'],
                                                ['rpt_projection_state', 'insert'], ['rpt_projection_state', 'update']],
    };
    // registered write paths that touch NO gated table (administration, documents, reports, the vendor and settings surfaces dom064 and later already gate)
    const NO_GATED_TABLE = new Set([
      '/cfg/*', '/cfg/settings', '/cus/customers', '/cus/customers/status', 're:/cus/customers/(', '/flt/drivers', '/flt/drivers/active', '/flt/drivers/login',
      '/flt/drivers/login/remove', '/flt/drivers/update', '/flt/vehicles', '/flt/vehicles/active', '/flt/vehicles/update', '/plt/notification-settings',
      '/plt/reference/airports', '/plt/reference/brackets', '/plt/reference/charge-codes', '/rol/invitations', '/rol/invitations/revoke', '/rol/members/role',
      're:/plt/vendors/(', '/com/vendor-rates', '/com/vendors',
      '/debug/net', '/commands', '/ops/commands',
    ]);

    const live = await livePolicies();
    const reg = await sql1(
      `select path_key, method, command, required_permissions from public.trz_write_paths where is_write and audience = 'staff'`);
    const seen = new Set<string>();
    let checked = 0;
    for (const r of reg) {
      const key = r.command ? `cmd:${r.path_key}:${r.command}` : `route:${r.path_key}:${r.method}`;
      seen.add(key);
      if (WRITES[key]) {
        for (const [t, cmd] of WRITES[key]!) {
          const g = live[t]![cmd];
          expect(g, `${key} writes ${t}.${cmd}, which has no live gate policy`).not.toBeNull();
          expect(subset(r.required_permissions as string[], g as string[]),
            `${key} requires [${(r.required_permissions as string[]).join(', ')}] and the ${t} ${cmd} policy admits only [${(g as string[]).join(', ')}]: a seat the registry lets in would be refused by the database`).toBe(true);
          checked++;
        }
      } else {
        expect(NO_GATED_TABLE.has(r.path_key) && !r.command,
          `the registry has a write path ${key} that this census has not classified: say which gated tables it writes (WRITES) or that it writes none (NO_GATED_TABLE)`).toBe(true);
      }
    }
    for (const k of Object.keys(WRITES)) expect(seen.has(k), `WRITES names ${k}, which is not a registered staff write path`).toBe(true);
    expect(checked, 'the registry check actually compared something').toBeGreaterThan(30);
  });

  /* ═══════════ 4 · EVERY ROLE, EVERY TABLE, EVERY COMMAND ═══════════ */

  it('every platform role is admitted or refused exactly as the specification and its permissions say, on every table and every command', async () => {
    expect(ROLES.length, 'the matrix covers every platform role').toBeGreaterThanOrEqual(25);
    const mismatches: string[] = [];
    const tally = { insert: { admitted: 0, refused: 0 }, update: { admitted: 0, refused: 0 }, delete: { admitted: 0, refused: 0 } };
    const otherKind = { admitted: 0, refused: 0 };

    for (const t of TABLES) {
      const sp = specimen[t]!;
      for (const role of ROLES) {
        const uid = uidOf[role]!;
        const holds = (g: Gate) => g === OPEN || (g !== NONE && (rolePerms.get(role) ?? []).some((p) => permsOf(g).includes(p)));

        // can the seat SEE the specimen? UPDATE and DELETE need it to hit the row, and so does an INSERT beside a parent the seat cannot see (PARENT_VISIBLE_INSERT)
        const see = await probe(uid, `select 1 from public.${ident(t)} where ${keyWhere(t)}`, sp.key);
        const canSee = see.code === null && (see.rows ?? 0) > 0;

        // INSERT · a verbatim copy of the specimen, ON CONFLICT DO NOTHING, less any column the database issues itself (SYSTEM_ISSUED)
        const ins = await probe(uid,
          `insert into public.${ident(t)} select * from jsonb_populate_record(null::public.${ident(t)}, $1::jsonb - $2::text[]) on conflict do nothing`,
          [sp.json, [...(SYSTEM_ISSUED[t] ?? [])]]);
        const insRefused = ins.code !== null && REFUSAL_CODES.has(ins.code);
        // an outside party is refused whatever it holds (dom150); every other seat is as the specification says
        const outside = OUTSIDE.has(role);
        const insWant = !outside && holds(SPEC[t]!.insert) && (!PARENT_VISIBLE_INSERT.has(t) || canSee);
        if (insWant === insRefused) mismatches.push(`INSERT ${t} as ${role}: want ${insWant ? 'admitted' : 'refused'}, got ${ins.code ?? 'no error'}`);
        tally.insert[insRefused ? 'refused' : 'admitted']++;

        // A KIND-CONDITIONED GATE gates the kind it names and nothing else. The specimen is a row of the gated kind, so the probe above is the gated case;
        // the same copy with the kind changed to one the gate does not name must be admitted to every seat that tenancy and the parent policy admit,
        // whatever the seat's permissions. This is what makes "other kinds unchanged" a measurement on every role rather than a reading of the policy text.
        const insGate = SPEC[t]!.insert;
        if (isKindGate(insGate)) {
          expect(JSON.parse(sp.json).kind, `${t}: the specimen must be a row of the gated kind ${insGate.kind}`).toBe(insGate.kind);
          const other = await probe(uid,
            `insert into public.${ident(t)} select * from jsonb_populate_record(null::public.${ident(t)}, jsonb_set($1::jsonb, '{kind}', to_jsonb($2::text))) on conflict do nothing`,
            [sp.json, OTHER_KIND]);
          const otherRefused = other.code !== null && REFUSAL_CODES.has(other.code);
          const otherWant = !outside && (!PARENT_VISIBLE_INSERT.has(t) || canSee);
          if (otherWant === otherRefused) mismatches.push(`INSERT ${t} (kind ${OTHER_KIND}) as ${role}: want ${otherWant ? 'admitted' : 'refused'}, got ${other.code ?? 'no error'}`);
          otherKind[otherRefused ? 'refused' : 'admitted']++;
        }

        // UPDATE and DELETE · the row must be visible to the seat for either to be able to hit it
        for (const cmd of ['update', 'delete'] as const) {
          const stmt = cmd === 'update'
            ? `update public.${ident(t)} set account_id = account_id where ${keyWhere(t)}`
            : `delete from public.${ident(t)} where ${keyWhere(t)}`;
          const o = await probe(uid, stmt, sp.key);
          // admitted = a row changed, or something other than the policy stopped a statement the policy let through (an FK, the seal)
          const admitted = o.code === null ? (o.rows ?? 0) > 0 : o.code !== '42501';
          const want = !outside && holds(SPEC[t]![cmd]) && canSee;
          if (want !== admitted) mismatches.push(`${cmd.toUpperCase()} ${t} as ${role}: want ${want ? 'admitted' : 'refused or hidden'}, got ${o.code ?? `${o.rows} row(s)`} (can see: ${canSee})`);
          tally[cmd][admitted ? 'admitted' : 'refused']++;
        }
      }
    }
    expect(mismatches, 'the database disagrees with the specification for these seats').toEqual([]);
    // not vacuous in either direction, for any command
    for (const cmd of CMDS) {
      expect(tally[cmd].admitted, `some seat is admitted to ${cmd}`).toBeGreaterThan(20);
      expect(tally[cmd].refused, `some seat is refused ${cmd}`).toBeGreaterThan(100);
    }
    // and the kind-conditioned probe really ran, once per role: the other kind is admitted to all of them, so the seats refused the gated kind are the gate's doing
    expect(otherKind.admitted + otherKind.refused, 'the other-kind probe ran for every role').toBe(ROLES.length);
    // the other kind is admitted to every seat the tenant and the parent policy admit, and since dom150 that is every role except the outside parties,
    // which are refused it with everything else: exactly those, no more and no fewer
    expect(otherKind.admitted, 'the other kind is admitted to every role that is not an outside party').toBe(ROLES.length - OUTSIDE.size);
    expect(otherKind.refused, 'and refused to exactly the outside parties').toBe(OUTSIDE.size);
  }, 300_000);

  /* ═══════════ 5 · A PRIVILEGE NO POLICY CAN GOVERN: TRUNCATE (TRZ-095, dom129) ═══════════ */

  // Everything above is a statement about ROWS. TRUNCATE is a table privilege and row level security does not apply to it, so a
  // restrictive policy cannot refuse it where a role holds it. dom129 revokes it from anon and authenticated on every domestic
  // table. Two questions, because a clean room can answer only one of them for a table that does not exist yet:
  //
  //   A. THE DATABASE. Does either role hold TRUNCATE on any domestic table, by any path (a direct grant, PUBLIC, a role it
  //      inherits)? has_table_privilege answers for all of them. The probe is shown to find something before its silence is trusted.
  //   B. THE SOURCE. Does every domestic table have a plain `revoke truncate on table public.<t> from anon, authenticated;` on record
  //      in a domestic migration SINCE THE TABLE WAS LAST MADE? The migrations are read in filename order, and a table that is made
  //      again (removed and created, or rebuilt under another name and renamed into place) is a new table that holds whatever the
  //      project's defaults give it, so a revoke from before does not count: the fixtures at the end of this file show each case.
  //      A clean room sets no default privileges on tables, so a table added or rebuilt tomorrow holds nothing here and A passes for
  //      it, while a project whose default privileges grant the privilege would give that table TRUNCATE. B is the check that fails
  //      for it, by name.

  it('no domestic table lets anon or authenticated TRUNCATE it, and the probe can tell', async () => {
    const domestic = scanDomesticTables();
    expect(domestic.length, 'the scan found the domestic tables rather than silently matching nothing').toBeGreaterThan(55);
    expect((await domesticTablesPresent(domestic)).length, 'the scanned names resolve to tables in the database rather than to nothing').toBeGreaterThan(55);

    expect(await truncateHolders(domestic),
      'TRUNCATE is a table privilege that row security does not govern, so no policy refuses it: revoke it from anon and authenticated on these tables (dom129)').toEqual([]);

    // THE PROBE CAN FIND SOMETHING. Give authenticated the privilege on one table inside a savepoint: the probe must list exactly that
    // pair. The savepoint is then rolled back and the probe must be silent again, so the control leaves the database as it found it.
    await client.query(`savepoint ${TRUNCATE_CONTROL}`);
    try {
      await client.query(`grant truncate on table public.${ident('house_records')} to authenticated`);
      expect(await truncateHolders(domestic), 'the probe lists a table on which authenticated holds TRUNCATE').toEqual(['house_records (authenticated)']);
    } finally {
      await client.query(`rollback to savepoint ${TRUNCATE_CONTROL}`);
      await client.query(`release savepoint ${TRUNCATE_CONTROL}`);
    }
    expect(await truncateHolders(domestic), 'the control was rolled back and the probe is silent again').toEqual([]);
  });

  it('every domestic table has a plain REVOKE TRUNCATE from anon and authenticated on record since it was last made', async () => {
    // The reader first: it must read what it is meant to read and refuse what it is not, or its silence means nothing.
    const specimen = truncateRevokesOnRecord(parseTableEvents([
      'revoke truncate on table public.t_plain from anon, authenticated;',
      'REVOKE ALL PRIVILEGES ON TABLE "public"."t_all", public.t_two FROM anon, authenticated CASCADE;',
      'revoke truncate on table public.t_one_role from authenticated;',
      'revoke select, insert on table public.t_other_privilege from anon, authenticated;',
      'revoke all on function public.f_not_a_table(uuid) from anon, authenticated;',
      '-- revoke truncate on table public.t_line_comment from anon, authenticated;',
      '/* revoke truncate on table public.t_block_comment from anon, authenticated; */',
    ].join('\n')));
    expect([...specimen].map(([t, roles]) => `${t}: ${[...roles].sort().join(',')}`).sort(), 'the reader of revoke statements')
      .toEqual(['t_all: anon,authenticated', 't_one_role: authenticated', 't_plain: anon,authenticated', 't_two: anon,authenticated']);

    const domestic = scanDomesticTables();
    expect(domestic.length, 'the scan found the domestic tables rather than silently matching nothing').toBeGreaterThan(55);
    const tables = await domesticTablesPresent(domestic);
    expect(tables.length, 'the scanned names resolve to tables in the database rather than to nothing').toBeGreaterThan(55);

    expect(withoutTruncateRevoke(scanTruncateRevokes(), tables), TRUNCATE_REVOKE_HINT).toEqual([]);
  });
});

/* ───────────────────────────── TRUNCATE (dom129) ───────────────────────────── */

/** The two roles a client reaches the database as. service_role is the server-side key and is not asked about. */
const API_ROLES = ['anon', 'authenticated'] as const;
const TRUNCATE_CONTROL = 'wg_truncate_control';
const TRUNCATE_REVOKE_HINT =
  'a domestic table has no `revoke truncate on table public.<table> from anon, authenticated;` on record since it was last made: add the statement to the migration that creates it, below the `create table` '
  + '(a table that is removed and made again, or rebuilt under another name and renamed into place, needs it again). '
  + 'A clean room sets no default privileges on tables, so it cannot show you that a project whose defaults grant the privilege would give this table TRUNCATE';

/** The domestic tables the database actually has: the scan reads the migrations, the catalogue says which of the names it finds are still there. */
async function domesticTablesPresent(domestic: string[]): Promise<string[]> {
  const rows = await sql1(
    `select c.relname from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname = any($1::text[]) order by c.relname`, [domestic]);
  return rows.map((r) => r.relname as string);
}

/** "<table> (<role>)" for every domestic table on which anon or authenticated holds TRUNCATE by any path: a direct grant, PUBLIC, or a role it inherits. */
async function truncateHolders(domestic: string[]): Promise<string[]> {
  const rows = await sql1(
    `select c.relname as tbl, r.rolname as role
       from pg_class c cross join unnest($2::text[]) as r(rolname)
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname = any($1::text[])
        and has_table_privilege(r.rolname, c.oid, 'TRUNCATE')
      order by c.relname, r.rolname`, [domestic, [...API_ROLES]]);
  return rows.map((r) => `${r.tbl} (${r.role})`);
}

/**
 * `public.t`, `"public"."t"`, `"t"` and `t` all name the table t. Anything else (another schema, a function call, an expression, a quoted name that
 * is not lower case, which is a different table from the lower case one) names nothing the census follows.
 */
function plainTableName(raw: string): string | null {
  const rest = raw.trim().replace(/^(?:"public"|public)\./i, '');
  const name = /^"[^"]+"$/.test(rest) ? rest.slice(1, -1) : rest.toLowerCase();
  return /^[a-z_0-9]+$/.test(name) ? name : null;
}

/**
 * A statement that decides whether a TRUNCATE revoke on a table still stands: the table is made, removed or renamed (its privileges go with
 * the object, not with the name), or TRUNCATE is revoked on it from some roles. `at` is the statement's offset in the comment-free text of its
 * migration, so two statements of one file keep the order the database runs them.
 */
type TableEvent = { at: number } & (
  | { kind: 'create'; table: string }
  | { kind: 'remove'; table: string }
  | { kind: 'rename'; table: string; to: string }
  | { kind: 'revoke'; table: string; roles: string[] }
);

/**
 * The statements of one migration the TRUNCATE census follows, in file order:
 *   `create [unlogged] table [if not exists] t`, `drop table [if exists] t[, u] [cascade]`, `alter table [only] t rename to u`, and
 *   `revoke truncate on table public.t[, public.u] from a[, b];` (`revoke all` names it too; a revoke on a function, a sequence or a schema is not a table revoke).
 * Comments are blanked first. A statement is read as text wherever it stands, so one inside a function body or a string counts as if it ran, and
 * what is not written out is not read: a name built at run time (`format` with `EXECUTE`) and `alter table ... set schema`. Only a plain statement
 * counts: the record this census wants is one a reader can grep.
 */
function parseTableEvents(source: string): TableEvent[] {
  const text = withoutComments(source);
  const events: TableEvent[] = [];
  for (const m of text.matchAll(CREATE_TABLE)) {
    const table = plainTableName(m[1]!);
    if (table) events.push({ at: m.index!, kind: 'create', table });
  }
  for (const m of text.matchAll(/\bdrop\s+table\s+(?:if\s+exists\s+)?([^;]*?)(?:\s+(?:cascade|restrict))?\s*;/gi)) {
    for (const o of m[1]!.split(',')) {
      const table = plainTableName(o);
      if (table) events.push({ at: m.index!, kind: 'remove', table });
    }
  }
  for (const m of text.matchAll(/\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(\S+)\s+rename\s+to\s+([^\s;]+)/gi)) {
    const table = plainTableName(m[1]!);
    const to = plainTableName(m[2]!);
    if (table && to) events.push({ at: m.index!, kind: 'rename', table, to });
  }
  for (const m of text.matchAll(/\brevoke\s+([^;]*?)\s+on\s+([^;]*?)\s+from\s+([^;]*?)\s*;/gi)) {
    const privileges = m[1]!.toLowerCase().split(',').map((p) => p.trim());
    if (!privileges.some((p) => p === 'truncate' || p === 'all' || p === 'all privileges')) continue;
    const objects = m[2]!.trim();
    if (/^(?:sequence|function|procedure|routine|schema|type|domain|database|tablespace|language|large\s+object|foreign|all\s+\w+\s+in\s+schema)\b/i.test(objects)) continue;
    const roles = m[3]!.replace(/\s+(?:cascade|restrict)\s*$/i, '').split(',').map((r) => r.trim().replace(/^"|"$/g, '').toLowerCase());
    for (const o of objects.replace(/^table\s+/i, '').split(',')) {
      const table = plainTableName(o);
      if (table) events.push({ at: m.index!, kind: 'revoke', table, roles });
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

/** The statements of every domestic migration in `dir` in the order a database runs them: the files by name, the statements of a file by position. */
function migrationEvents(dir: string): TableEvent[] {
  return domesticMigrationFiles(dir).flatMap((f) => parseTableEvents(readFileSync(join(dir, f), 'utf8')));
}

/**
 * For each table, the roles TRUNCATE is revoked from ON RECORD SINCE THE TABLE WAS LAST MADE. A revoke belongs to the table it was issued on,
 * so a `create table` of the name starts the record again (the new table holds whatever the project's default privileges give it), a removal
 * ends it, a rename moves it to the new name, and a revoke adds to it.
 * Every `create table` counts as making the table, `if not exists` on a table that is already there included: the text cannot say whether
 * the table was there, and one more revoke line costs less than a rebuilt table that nobody revoked.
 */
function truncateRevokesOnRecord(events: readonly TableEvent[]): Map<string, Set<string>> {
  const record = new Map<string, Set<string>>();
  for (const e of events) {
    if (e.kind === 'create') {
      record.set(e.table, new Set());
    } else if (e.kind === 'remove') {
      record.delete(e.table);
    } else if (e.kind === 'rename') {
      if (e.to === e.table) continue;
      record.set(e.to, record.get(e.table) ?? new Set());
      record.delete(e.table);
    } else {
      const have = record.get(e.table) ?? new Set<string>();
      for (const r of e.roles) have.add(r);
      record.set(e.table, have);
    }
  }
  return record;
}

/** Every domestic table's TRUNCATE revoke on record in the domestic migrations in `dir`, since the table was last made, and the roles it is revoked from. */
function scanTruncateRevokes(dir: string = MIGRATIONS_DIR): Map<string, Set<string>> {
  return truncateRevokesOnRecord(migrationEvents(dir));
}

/** The tables among `tables` that do not have TRUNCATE revoked from both API roles on `record`. */
function withoutTruncateRevoke(record: Map<string, Set<string>>, tables: readonly string[]): string[] {
  return tables.filter((t) => !API_ROLES.every((role) => record.get(t)?.has(role)));
}

/** The domestic tables the migrations leave in place: the names the replay still records at the end. (The database-gated test asks the catalogue instead.) */
function domesticTablesLeftInPlace(dir: string = MIGRATIONS_DIR): string[] {
  const record = scanTruncateRevokes(dir);
  return scanDomesticTables(dir).filter((t) => record.has(t));
}

/* ──────────── the TRUNCATE source census follows the order of the migrations (TRZ-095 · no database) ──────────── */

// Scratch migrations in a temporary directory, never in the repository, read by the functions the census uses on the real ones. A table
// that is removed and made again is a NEW table: on a project whose default privileges grant everything it holds TRUNCATE again, and the
// clean room (which sets no default privileges) cannot show it, so the source census is the only check. Every fixture lists the domestic
// tables the census must name. A fixture with `anywhere` also pins what the rule this census had before (a revoke counts wherever it
// sits, whatever happened to the table afterwards) names for the same files: where that differs from `missing`, the old rule was silent
// or wrong and this one is not, and where it is the same, both rules agree.

/** The rule this census had before it followed the order of the migrations: only the revokes count, wherever they sit. */
const truncateRevokesAnywhere = (events: readonly TableEvent[]) => truncateRevokesOnRecord(events.filter((e) => e.kind === 'revoke'));

const eventLabel = (e: TableEvent): string =>
  e.kind === 'rename' ? `rename ${e.table} -> ${e.to}` : e.kind === 'revoke' ? `revoke ${e.table} from ${e.roles.join(',')}` : `${e.kind} ${e.table}`;

const F1 = '20260101000001_dom001_first.sql';
const F2 = '20260101000002_dom002_second.sql';
const F3 = '20260101000003_dom003_third.sql';
const makeTable = (t: string) => `create table if not exists public.${t} (id uuid primary key);`;
const revokeTruncate = (t: string, from = 'anon, authenticated') => `revoke truncate on table public.${t} from ${from};`;
const sqlOf = (...statements: string[]) => statements.join('\n');

type CensusFixture = {
  name: string;
  /** Migration file name -> SQL, written to disk in the order given. The census sorts the names itself (a directory listing is only sorted on some filesystems). */
  files: Record<string, string>;
  /** The tables the scan must find in the scratch migrations (every table they make, and every name a rename gives), where that is worth pinning. */
  domestic?: string[];
  /** The tables the database has, where that is not the tables the migrations leave in place (a table something the census cannot read made again). */
  present?: string[];
  /** The domestic tables the census must name. */
  missing: string[];
  /** What the rule this census had before names for the same files. */
  anywhere?: string[];
};

const CENSUS_FIXTURES: CensusFixture[] = [
  { name: 'a revoke below the create in the same migration is enough',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')) },
    missing: [] },
  { name: 'a revoke in a later migration is enough (the shape of dom129)',
    files: { [F2]: revokeTruncate('t'), [F1]: makeTable('t') },
    missing: [] },
  { name: 'two statements with one role each add up to both roles',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t', 'anon'), revokeTruncate('t', 'authenticated')) },
    missing: [] },
  { name: 'a table with no revoke is named and the one beside it that has one is not',
    files: { [F1]: sqlOf(makeTable('t'), makeTable('u'), revokeTruncate('u')) },
    missing: ['t'], anywhere: ['t'] },
  { name: 'a revoke from one role only is not enough',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t', 'authenticated')) },
    missing: ['t'], anywhere: ['t'] },
  { name: 'a table removed and made again WITHOUT a new revoke is named (the gap this closes)',
    files: { [F1]: sqlOf(makeTable('t'), makeTable('u'), revokeTruncate('t'), revokeTruncate('u')),
             [F2]: sqlOf('drop table public.t;', 'create table public.t (id uuid primary key, label text);') },
    missing: ['t'], anywhere: [] },
  { name: 'a table removed and made again and revoked again in the same migration is not named',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: sqlOf('drop table public.t;', makeTable('t'), revokeTruncate('t')) },
    missing: [], anywhere: [] },
  { name: 'a table removed and made again and revoked again in a later migration is not named',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: sqlOf('drop table public.t;', makeTable('t')),
             [F3]: revokeTruncate('t') },
    missing: [], anywhere: [] },
  { name: 'a revoke above the new table in the same migration does not count: it was issued on the old one',
    files: { [F1]: makeTable('t'),
             [F2]: sqlOf(revokeTruncate('t'), 'drop table public.t;', makeTable('t')) },
    missing: ['t'], anywhere: [] },
  { name: 'several tables removed by one statement: only the one revoked again is clear',
    files: { [F1]: sqlOf(makeTable('t'), makeTable('u'), revokeTruncate('t'), revokeTruncate('u')),
             [F2]: sqlOf('drop table if exists public.t, public.u cascade;', makeTable('t'), makeTable('u'), revokeTruncate('u')) },
    missing: ['t'], anywhere: [] },
  { name: 'a removal ends the record: a table the database still has, made again by something the census cannot read, is named',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: 'drop table public.t;' },
    present: ['t'], missing: ['t'], anywhere: [] },
  { name: 'made again with IF NOT EXISTS after its revoke counts as made again, because the text cannot say the table was already there',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: makeTable('t') },
    missing: ['t'], anywhere: [] },
  { name: 'made again the way `supabase db diff` writes it ("public"."t") counts as made again',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: 'create table "public"."t" (id uuid primary key);' },
    domestic: ['t'], missing: ['t'], anywhere: [] },
  { name: 'made again as an UNLOGGED table counts as made again',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: 'create unlogged table public.t (id uuid primary key);' },
    domestic: ['t'], missing: ['t'], anywhere: [] },
  { name: 'a table of the same name in another schema is not the domestic table',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: 'create table archive.t (id uuid primary key);' },
    domestic: ['t'], missing: [] },
  { name: 'rebuilt under another name and renamed into place: the new table has no revoke',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: sqlOf(makeTable('t_new'), 'drop table public.t;', 'alter table public.t_new rename to t;') },
    missing: ['t'], anywhere: [] },
  { name: 'rebuilt under another name, revoked before the rename: the revoke goes with the table',
    files: { [F1]: makeTable('t'),
             [F2]: sqlOf(makeTable('t_new'), revokeTruncate('t_new'), 'drop table public.t;', 'alter table public.t_new rename to t;') },
    missing: [], anywhere: ['t'] },
  { name: 'a table that exists only under the name it was renamed to is still a domestic table, and is asked about',
    files: { [F1]: makeTable('t_x'),
             [F2]: 'alter table public.t_x rename to t_final;' },
    domestic: ['t_final', 't_x'], missing: ['t_final'] },
  { name: 'a statement that only a comment makes is not read',
    files: { [F1]: sqlOf(makeTable('t'), revokeTruncate('t')),
             [F2]: sqlOf('-- drop table public.t;', '/* create table public.t (id int); alter table public.t rename to u; */') },
    missing: [] },
  { name: 'a migration whose name does not carry _dom###_ is not read',
    files: { [F1]: makeTable('t'), '20260101000002_platform_grants.sql': revokeTruncate('t') },
    missing: ['t'] },
];

describe('the TRUNCATE source census follows the order of the migrations (TRZ-095)', () => {
  it('reads the statements it is meant to read and refuses what a comment, a column rename, another schema or a name built at run time says', () => {
    const specimen = [
      'create table if not exists public.t_a (id int);',
      'CREATE TABLE public.t_b (id int);',
      'create table "public"."t_q" (id int);',
      'create unlogged table public.t_u (id int);',
      'create table archive.t_s (id int);',
      'create temp table t_tmp (id int);',
      "do $$ begin execute format('create table public.%I (id int)', 't_dyn'); end $$;",
      "do $$ begin execute format('create table if not exists public.%I (id int)', 't_dyn2'); end $$;",
      "do $$ begin execute format('create table public.t_%s (id int)', 't_dyn3'); end $$;",
      "do $$ begin execute 'create table public.t_' || 't_dyn4'; end $$;",
      'create table public."T" (id int);',
      'create table "public" . "t_sp" (id int);',
      'drop table if exists public.t_c, t_d cascade;',
      'DROP TABLE "public"."t_e" RESTRICT;',
      'drop table public.t_cascade;',
      'drop table public."T";',
      'alter table public.t_f rename to t_g;',
      'ALTER TABLE IF EXISTS ONLY public.t_h RENAME TO "t_i";',
      'alter table public.t_j rename column a to b;',
      'alter table public.t_k rename constraint c to d;',
      'drop table other_schema.t_l;',
      'revoke truncate on table public.t_m from anon, authenticated;',
      '-- create table public.t_n (id int);',
      '/* drop table public.t_o; alter table public.t_p rename to t_q; */',
    ].join('\n');
    expect(parseTableEvents(specimen).map(eventLabel), 'the reader of table statements, in file order').toEqual([
      'create t_a', 'create t_b', 'create t_q', 'create t_u',
      'remove t_c', 'remove t_d', 'remove t_e', 'remove t_cascade',
      'rename t_f -> t_g', 'rename t_h -> t_i',
      'revoke t_m from anon,authenticated',
    ]);
  });

  it('orders migrations by filename, the order a database applies them, which is not the order of the dom numbers', () => {
    expect(inMigrationOrder([
      '20260823170103_dom087_customer_directory.sql',
      '20260823200021_dom129_revoke_truncate_on_domestic_tables.sql',
      '20260823170001_dom096_tenant_provisioning.sql',
      '20260823200020_dom128_ai_provider_keys_column_only.sql',
    ])).toEqual([
      '20260823170001_dom096_tenant_provisioning.sql',
      '20260823170103_dom087_customer_directory.sql',
      '20260823200020_dom128_ai_provider_keys_column_only.sql',
      '20260823200021_dom129_revoke_truncate_on_domestic_tables.sql',
    ]);
  });

  it('the real domestic migrations leave every table they make with the revoke on record since it was last made', () => {
    // The same rule as the database-gated test, on the files alone: the tables the migrations leave in place stand in for the catalogue.
    const tables = domesticTablesLeftInPlace();
    expect(tables.length, 'the scan found the domestic tables rather than silently matching nothing').toBeGreaterThan(55);
    expect(withoutTruncateRevoke(scanTruncateRevokes(), tables), TRUNCATE_REVOKE_HINT).toEqual([]);
  });

  for (const f of CENSUS_FIXTURES) {
    it(f.name, () => {
      const dir = mkdtempSync(join(tmpdir(), 'wg-truncate-census-'));
      try {
        for (const [name, sql] of Object.entries(f.files)) writeFileSync(join(dir, name), sql);
        const made = scanDomesticTables(dir);
        expect(made, 'the scratch migrations were read: they make at least one table').not.toEqual([]);
        if (f.domestic) expect(made, 'the tables the scan finds in the scratch migrations').toEqual(f.domestic);
        const tables = f.present ?? domesticTablesLeftInPlace(dir);
        expect(withoutTruncateRevoke(scanTruncateRevokes(dir), tables), 'the census, reading the migrations in filename order').toEqual(f.missing);
        if (f.anywhere) {
          expect(withoutTruncateRevoke(truncateRevokesAnywhere(migrationEvents(dir)), tables), 'the rule this census had before, for the same files').toEqual(f.anywhere);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});
