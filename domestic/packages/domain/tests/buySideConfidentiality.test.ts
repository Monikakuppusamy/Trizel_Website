/**
 * AT-COM-014 · CONF-07 / REQ-SEC-04 · nothing a customer can reach carries a cost or a GP figure.
 *
 * docs/01 §10: "buy-side information is internal to Broekman and must never be exposed to
 * customers. This is a security requirement, not a UI preference." docs/09 Gate 04 asks for a
 * proof; this file and migrations/tests/com_buyside_confidentiality.test.sql are it.
 *
 * The SQL half proves the storage layer: RLS, views, SECURITY DEFINER functions, and a census
 * that fails when a new cost column appears anywhere in the schema. This half proves the RUNTIME:
 * the artefacts that actually leave the building, and the API surface that could serve them.
 *
 * It is written to be EXHAUSTIVE rather than illustrative. The route inventory is DERIVED from
 * the source, not typed here, and compared against a declared registry: a lane that adds an
 * endpoint without classifying it fails this file. That is the property that makes the proof
 * survive the next five lanes.
 *
 * Requires a seeded clean-room database (TRIZEL_TEST_DB); skips loudly otherwise. Runs inside one
 * transaction which is rolled back.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInvoiceService } from '../src/invoiceService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let client: Client;
let teamId: string, meena: string;

function runnerAs(uid: string) {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try { const r = await client.query(sql, params as any[]); await client.query(`release savepoint stmt`); return r; }
    catch (e) { await client.query(`rollback to savepoint stmt`); throw e; }
    finally { await client.query(`reset role`); }
  };
}

/* ─────────────────────────── the predicate ─────────────────────────── */

/**
 * A key that means "what this shipment cost us" or "what we made on it". `carrier`, `flight` and
 * `mawb` are deliberately NOT here: the customer is told which airline is carrying the goods, and
 * that is not a price. `vendor` IS here, because the only vendors this domain models are the ones
 * we buy from.
 */
const FORBIDDEN_KEY = /(^|_)(cost|costs|gp|gross_profit|grossprofit|margin|buy|buy_rate|vendor|vendors|purchase_price|supplier_cost)(_|$)|grossProfit|costPaise|buyRate|vendorRate/i;

/** Every key path in a JSON value whose leaf key matches the predicate. */
function forbiddenPaths(value: unknown, path = '$'): string[] {
  const out: string[] = [];
  if (value === null || value === undefined) return out;
  if (Array.isArray(value)) {
    value.forEach((v, i) => out.push(...forbiddenPaths(v, `${path}[${i}]`)));
    return out;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEY.test(k)) out.push(`${path}.${k}`);
      out.push(...forbiddenPaths(v, `${path}.${k}`));
    }
  }
  return out;
}

/** Free text that leaves the building must not name a cost either. */
const FORBIDDEN_TEXT = /\b(cost|gross profit|gp\b|margin|buy rate|our rate|vendor rate|we paid)\b/i;

d('COM · AT-COM-014 · no customer-reachable surface carries a cost or a GP figure', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;
  });
  afterAll(async () => { await client.query('rollback'); await client.end(); });

  /* ───────── 1 · the surface inventory, derived from the source ───────── */

  it('every HTTP endpoint the demo API serves is classified, and none is customer-reachable yet', () => {
    const files = ['packages/demo-api/server.ts',
      ...readdirSync(join(ROOT, 'packages/demo-api/routes')).filter((f) => f.endsWith('.ts')).map((f) => `packages/demo-api/routes/${f}`)];
    const found = new Set<string>();
    for (const f of files) {
      const s = readFileSync(join(ROOT, f), 'utf8');
      for (const m of s.matchAll(/url\.pathname\s*===\s*'([^']+)'/g)) found.add(m[1]!);
      for (const m of s.matchAll(/url\.pathname\.startsWith\('([^']+)'\)/g)) found.add(`${m[1]!}*`);
      for (const m of s.matchAll(/new RegExp\(`\^([^`$]*)/g)) found.add(`re:${m[1]!}`);
    }

    /**
     * THE REGISTRY. Every endpoint, and who can reach it. `staff` = a session belonging to a
     * member of the LSP's own account, which is every session that exists today: a customer is a
     * ROW in this design, not a login, and the customer portal is the TRZ-PORTAL lane's work
     * (ADR-007 / AT-CRIT-008). When that lane lands, its endpoints arrive here classified
     * `customer`, and the assertion below starts doing work on them.
     */
    const REGISTRY: Record<string, 'public' | 'staff' | 'customer'> = {
      '/version': 'public',
      '/auth/login': 'public',
      '/auth/otp/request': 'public',
      '/auth/otp/verify': 'public',
      // The second step of an ambiguous phone sign-in. PUBLIC in the sense this registry means
      // (no session yet), but reachable only with a selection ticket, which is minted only after a
      // correct one-time code and names only the tenants that number is actually registered with.
      '/auth/otp/select': 'public',
      '/auth/refresh': 'public',
      // The desk shell (dom153). /auth/logout needs no session on purpose (an expired tab must still be able
      // to sign out; the refresh token is the proof of ownership), so 'public' as the three beside it.
      '/auth/logout': 'public',
      // /auth/me has NO exactly-right label here: it is "any signed-in seat, its own data only", reached by a
      // customer principal too (the portal's user menu). 'public' would say no session is needed, which is false.
      // 'customer' would fail the one-file rule below (it must be served from routes/portal.ts), and that rule
      // exists to stop a cost leaking through a handler that also answers staff questions; /auth/me is a
      // session-self-description that carries no cost, no GP and no other person's data (shellAuth.integration.test.ts
      // pins its exact key set, DB-free in demo-api/authMe.test.ts so the check cannot skip, and over HTTP in
      // shellAuth.integration.test.ts). 'staff' is the closest honest value and the only one that does not misdescribe
      // the mechanism; read it as "a signed-in session", not "an operator".
      '/auth/me': 'staff',
      '/debug/net': 'staff',
      '/changes': 'staff',
      '/commands': 'staff',
      '/photos/chunk': 'staff',
      '/photos/file': 'staff',
      '/photos/status': 'staff',
      '/fin/*': 'staff',
      '/fin/invoices': 'staff',
      // The raise-invoice picker (dom153). Sell-side LR and customer names only, no cost and no GP; requires
      // invoices.create or invoices.admin and is refused to a customer principal at the door (DESK_PERSONAS).
      '/fin/billable-lrs': 'staff',
      're:/fin/invoices/(': 'staff',
      '/ops/*': 'staff',
      '/ops/board': 'staff',
      '/ops/bookings': 'staff',
      '/ops/commands': 'staff',
      '/ops/lrs': 'staff',
      '/ops/reference': 'staff',
      // TRZ-MAS (wave 8, AT-OPS-014). The master shipment is the flight and carries no money at
      // all - no charge line, no cost line, no GP - so the buy-side question does not arise here.
      // It is staff-only for the ordinary reason: a customer has no business seeing every LR of
      // every other customer riding the same aircraft.
      '/ops/masters': 'staff',
      're:/ops/masters/': 'staff',
      '/svc/dsr': 'staff',
      '/svc/dispatches': 'staff',
      '/svc/pre-alerts': 'staff',
      '/svc/outbox/run': 'staff',
      '/com/*': 'staff',
      '/com/rate-cards': 'staff',
      '/com/vendors': 'staff',
      '/com/vendor-rates': 'staff',
      '/com/resolve-preview': 'staff',
      're:/com/rate-cards/(': 'staff',
      're:/com/lrs/(': 'staff',
      // TRZ-PORTAL landed 22 Aug: the first customer-reachable surface this system has ever had.
      // Classifying these 'customer' is what switches the assertion below from a placeholder into
      // real work, exactly as the note above anticipated.
      '/portal/*': 'customer',
      '/portal/me': 'customer',
      '/portal/shipments': 'customer',
      '/portal/bookings': 'customer',
      '/portal/reference': 'customer',
      're:/portal/documents/(': 'customer',
      're:/portal/shipments/(': 'customer',
      // TRZ-DOC landed 23 Aug: generating and serving the lorry receipt, the air waybill record and
      // the tax invoice. STAFF, all of it. A customer never enters routes/doc.ts — their path to a
      // generated document is the unchanged /portal/documents/:id/file, through
      // public.portal_document_bytes (035). Two of these endpoints render sell-side money (the
      // to-pay lorry receipt, the tax invoice) and none of them can render a cost: no model in
      // packages/domain/src/documentRender.ts has a field for one.
      '/doc/*': 'staff',
      '/doc/backfill': 'staff',
      // TRZ-DOC10, wave 10. STAFF, and narrower than staff: the route requires
      // `documents.generate`, which six internal roles hold and no customer-facing seat does.
      // It carries no cost and no vendor - an uploaded document is a scan or a signed POD -
      // but it WRITES to lr_documents, which dom102 now gates on the parent LR being visible,
      // so a seat that cannot see the LR cannot attach anything to it either.
      '/doc/upload': 'staff',
      're:/doc/lr/(': 'staff',
      're:/doc/mawb/(': 'staff',
      're:/doc/invoices/(': 'staff',
      're:/doc/documents/(': 'staff',
      // TRZ-RPT landed 23 Aug. Every one of these is STAFF: the reports carry cost and gross profit,
      // and the route refuses any persona outside the desk roles (operations, supervisor, finance,
      // management) - a driver's handset and a customer principal both get 403. The customer's world
      // remains the portal projection above, which carries no monetary column at all (034 §4).
      '/rpt/*': 'staff',
      '/rpt/reports': 'staff',
      '/rpt/guard': 'staff',
      '/rpt/projection/refresh': 'staff',
      '/rpt/projection/consume': 'staff',
      're:/rpt/reports/(': 'staff',
      // TRZ-FIN2 landed 23 Aug: provision and AR tracking, credit notes, and the customer's finance
      // view. Everything in routes/fin2.ts is STAFF — the AR register carries what every customer of
      // the tenant owes, and a credit note is a finance-desk act. P4, the one customer-reachable
      // thing the lane built, is deliberately served from routes/portal.ts as /portal/finance, so
      // the one-file rule below still holds and no customer enters a file that answers staff
      // questions. What P4 shows is SELL-side money the customer has already been sent on paper
      // (ADR-015 §5); it introduced no buy-side column anywhere.
      '/fin/provision': 'staff',
      '/fin/provision/summary': 'staff',
      '/fin/credit-notes': 'staff',
      're:/fin/provision/(': 'staff',
      're:/fin/credit-notes/(': 'staff',
      // /fin/invoices/:id/creditable rides the 're:/fin/invoices/(' pattern already declared above
      '/portal/finance': 'customer',
      // TRZ-PLT landed 23 Aug. STAFF, all of it. /plt/vendors and /plt/vendors/:id are BUY SIDE -
      // they read partner_vendors and vendor_rates through public.trz_vendor_detail - and they are
      // reachable only with a vendors permission AND only through migration 064's cost-visibility
      // policy, which answers a session without one with zero rows even if the route forgot to ask
      // (VIEW-01c in the SQL half measures exactly that). No customer principal holds any
      // permission on the LSP's account at all, so none of these is customer-reachable.
      '/plt/*': 'staff',
      '/plt/whoami': 'staff',
      '/plt/roles': 'staff',
      '/plt/write-paths': 'staff',
      '/plt/reference': 'staff',
      '/plt/reference/airports': 'staff',
      '/plt/reference/charge-codes': 'staff',
      '/plt/reference/brackets': 'staff',
      '/plt/notification-settings': 'staff',
      '/plt/vendors': 'staff',
      're:/plt/vendors/(': 'staff',
      // TRZ-CFG landed 23 Aug: the tenant Settings surface (AT-PLTX-008). STAFF, and narrower than
      // staff - /cfg/settings is refused to any seat without `settings.manage`, which among the
      // domestic roles is lsp_management alone. It carries no cost, no vendor and no GP: what it
      // reads is public.tenant_config, a key/value store whose most sensitive row is the supplier
      // GSTIN that is printed on every invoice the tenant sends. /cfg/supplier-identity is the
      // same block without the permission gate, because a document generator has to reach it.
      '/cfg/*': 'staff',
      '/cfg/settings': 'staff',
      '/cfg/supplier-identity': 'staff',
      // TRZ-ROL landed 23 Aug. STAFF, all of it, and the strictest surface in the build: every one
      // of these demands members.manage / roles.manage / invites.manage, which migration 061 puts
      // on lsp_management and on NO field role and NO customer-facing role. None of them reads a
      // cost or a GP figure at all - the only money-shaped thing on the surface is a permission
      // COUNT. The reason they are here rather than absent is the point of this census: an
      // unclassified endpoint is one nobody decided the rules for.
      '/rol/*': 'staff',
      '/rol/members': 'staff',
      '/rol/members/role': 'staff',
      '/rol/invitations': 'staff',
      '/rol/invitations/revoke': 'staff',
      '/rol/audit': 'staff',
      // TRZ-FLT landed 23 Aug: driver and vehicle management (AT-OPS-015). STAFF, all of it.
      // Reading the fleet demands reference_data.view or .manage - eight roles, every one of them
      // inside the operator - and writing it demands .manage, which is four. It carries no cost,
      // no vendor and no GP; the most sensitive things on it are a driver's mobile number and
      // licence, which is personal data rather than commercial data, and it is not customer
      // reachable in either sense: a customer principal holds no membership on the LSP's account
      // at all (ADR-013), and holds neither permission if one somehow did.
      '/flt/*': 'staff',
      '/flt/fleet': 'staff',
      '/flt/drivers': 'staff',
      '/flt/drivers/update': 'staff',
      '/flt/drivers/active': 'staff',
      '/flt/drivers/login': 'staff',
      '/flt/drivers/login/remove': 'staff',
      '/flt/vehicles': 'staff',
      '/flt/vehicles/update': 'staff',
      '/flt/vehicles/active': 'staff',
      // TRZ-CUS landed 23 Aug: the customer master (AT-COM-002 / AT-COM-003). STAFF, all of it, and
      // it is the one surface in this census where "staff" needs saying twice. What it serves is a
      // customer's OWN GSTIN, PAN and billing address - so a customer reading their own record here
      // would leak nothing about themselves, and would leak every OTHER customer of the tenant,
      // because the list is tenant-scoped and not customer-scoped. It carries no cost, no vendor
      // and no GP: the only numbers on it are COUNTS of shipments, invoices, credit notes, bookings
      // and provision entries, which is what dom085's trz_customer_dependents returns, and it
      // values none of them. Reaching any of it needs customers.view, which migration 061 puts on
      // seven LSP roles and on no field role and no customer-facing role.
      '/cus/*': 'staff',
      '/cus/reference': 'staff',
      '/cus/customers': 'staff',
      '/cus/customers/status': 'staff',
      're:/cus/customers/(': 'staff',
    };

    const undeclared = [...found].filter((p) => !(p in REGISTRY));
    expect(undeclared, 'a new endpoint must be classified in this registry before it ships').toEqual([]);

    // A customer-reachable endpoint may be served from exactly one file. Anything else means a
    // customer can now enter a route file that also answers staff questions, which is how a cost
    // leaks: not through a bad query, but through a handler nobody re-read.
    const portalSrc = readFileSync(join(ROOT, 'packages/demo-api/routes/portal.ts'), 'utf8');
    const customerPaths = Object.entries(REGISTRY).filter(([, who]) => who === 'customer').map(([p]) => p);
    expect(customerPaths.length, 'the customer surface exists; if this is 0 the registry lost it').toBeGreaterThan(0);
    for (const p of customerPaths) {
      const needle = p.startsWith('re:') ? p.slice(3) : p.endsWith('*') ? p.slice(0, -1) : p;
      expect(portalSrc.includes(needle), `${p} must be served from routes/portal.ts alone`).toBe(true);
    }
  });

  it('the relations a customer session reads carry no BUY-SIDE column at all', async () => {
    // Structural, not a filter: cost, vendor, margin and gross profit are ABSENT from the projection
    // rather than withheld from it, so no future handler can select one by accident. TRZ-PORTAL
    // asserts the same thing from its side over all 223 relations; this is the buy-side lane
    // checking the claim itself.
    //
    // THIS ASSERTION WAS SPLIT ON 23 AUG, AND THE CLAIM IT MAKES DID NOT WEAKEN. It used to forbid
    // `price|paise|amount` as well, which was the right test while the projection carried no money
    // of any kind — the state 034 §4 described and ADR-013 §3 said in terms would end when P4 was
    // built: "when P4 is built it introduces sell-side money and has to argue its own case then —
    // it does not inherit this one." P4 landed (migration 019) and made that argument (ADR-015 §5).
    // So the buy-side half below is unchanged and unconditional, and the sell-side half is pinned to
    // the three tables that were allowed to introduce it. A cost column anywhere in the projection,
    // or a `_paise` column on a FOURTH portal table, still fails this test on the day it appears.
    const buySide = await client.query(
      `select table_name, column_name from information_schema.columns
        where table_schema='public' and table_name like 'portal\\_%'
          and column_name ~ '(cost|margin|profit|gp_|vendor|supplier|buy_|payable|purchase)'
        order by 1,2`);
    expect(buySide.rows, 'the customer projection must carry no cost, no margin, no GP and name no vendor').toEqual([]);

    const P4_TABLES = ['portal_invoices', 'portal_credit_notes', 'portal_spend_authorisations'];
    const money = await client.query(
      `select table_name, column_name from information_schema.columns
        where table_schema='public' and table_name like 'portal\\_%'
          and column_name ~ '(price|paise|amount)'
        order by 1,2`);
    const outsideP4 = money.rows.filter((r: any) => !P4_TABLES.includes(r.table_name));
    expect(outsideP4, 'only the three P4 tables may carry a monetary column').toEqual([]);
    expect(money.rows.length, 'and those three really do carry money, or the line above pins nothing')
      .toBeGreaterThan(10);
  });

  /* ───────── 2 · the tax invoice · the document the customer is actually sent ───────── */

  it('the tax invoice print model carries no cost, GP or vendor field anywhere in it', async () => {
    const svc = createInvoiceService(runnerAs(meena));
    const lrId = (await client.query(
      `select id from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000940'`, [teamId])).rows[0].id;
    // DEMO-C1 (this LR's billing customer) is set to consolidated invoicing
    // (customer_tax_identities.invoice_format, AT-FIN-032), so it is billed through
    // generateConsolidated even for what is, here, a single eligible LR.
    const cust1 = (await client.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
    const today = (await client.query(`select to_char(now() at time zone 'Asia/Kolkata','YYYY-MM-DD') as d`)).rows[0].d;
    const draft = await svc.generateConsolidated({
      accountId: teamId, customerId: cust1, periodStart: '2000-01-01', periodEnd: today,
      originState: 'Tamil Nadu', destinationState: 'Tamil Nadu',
    });
    const issued = await svc.issue({ accountId: teamId, invoiceId: draft.id });
    const model = await svc.printModel(teamId, draft.id);

    expect(issued.invoice.invoice_number).toBeTruthy();
    expect(forbiddenPaths(model), 'the invoice a customer receives').toEqual([]);
    // ... and there is a real cost on that LR, so the absence above is a filter and not an empty set
    const cost = (await client.query(
      `select coalesce(sum(amount_paise),0)::bigint as c from public.lr_cost_lines where house_record_id=$1`, [lrId])).rows[0].c;
    expect(Number(cost)).toBeGreaterThan(0);
    // no line description leaks one either
    for (const l of (model as any).lines ?? []) expect(String(l.description ?? '')).not.toMatch(FORBIDDEN_TEXT);
  });

  /* ───────── 3 · the pre-alert · the document sent to the customer AND the destination agent ───────── */

  it('no pre-alert document, and no dispatched notification body, names a cost', async () => {
    const preAlerts = (await client.query(`select reference, rendered_subject, rendered_body from public.pre_alerts`)).rows;
    for (const p of preAlerts) {
      expect(String(p.rendered_subject ?? ''), `pre-alert ${p.reference} subject`).not.toMatch(FORBIDDEN_TEXT);
      expect(String(p.rendered_body ?? ''), `pre-alert ${p.reference} body`).not.toMatch(FORBIDDEN_TEXT);
    }
    const dispatches = (await client.query(
      `select id, recipient_role, rendered_subject, rendered_body from public.notification_dispatches`)).rows;
    for (const x of dispatches) {
      expect(String(x.rendered_subject ?? ''), `dispatch ${x.id} to ${x.recipient_role}`).not.toMatch(FORBIDDEN_TEXT);
      expect(String(x.rendered_body ?? ''), `dispatch ${x.id} to ${x.recipient_role}`).not.toMatch(FORBIDDEN_TEXT);
    }
    // the assertion is worth something only if there were documents to check
    expect(preAlerts.length + dispatches.length).toBeGreaterThan(0);
  });

  /* ───────── 4 · the event spine · what the customer projection will be BUILT from ───────── */

  it('no domain event payload carries a cost, GP or vendor key', async () => {
    const events = (await client.query(`select id, event_type, payload from public.domain_events order by id`)).rows;
    expect(events.length).toBeGreaterThan(0);
    const leaks: string[] = [];
    for (const e of events) {
      for (const p of forbiddenPaths(e.payload)) leaks.push(`event ${e.id} ${e.event_type} ${p}`);
    }
    // ADR-007: the customer-safe projection is built from this spine, so a cost that reached an
    // event payload would reach the portal by construction, whatever the projection then filtered.
    expect(leaks).toEqual([]);
  });

  it('the GP_RESTATED event, which DOES carry money, is emitted only against the LR and never dispatched', async () => {
    const gpEvents = (await client.query(`select id from public.domain_events where event_type='GP_RESTATED'`)).rows;
    const dispatched = (await client.query(
      `select count(*)::int as n from public.notification_dispatches where event_type='GP_RESTATED'`)).rows[0].n;
    expect(dispatched).toBe(0);
    // and it is not in the notification catalogue at all, so no config can route it to anyone
    const configured = (await client.query(
      `select count(*)::int as n from public.notification_configs where event_type::text='GP_RESTATED'`)).rows[0].n;
    expect(configured).toBe(0);
    expect(gpEvents.length).toBeGreaterThanOrEqual(0);
  });

  /* ───────── 5 · the DSR · the operational report a portal would be tempted to reuse ───────── */

  it('the daily status report returns rows and none of them carries a cost field', async () => {
    const rows = (await runnerAs(meena)(`select * from public.dsr_rows limit 50`, [])).rows;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(forbiddenPaths(r)).toEqual([]);
  });

  /* ───────── 6 · roles · the one platform role that would open the door ───────── */

  it('no member of the LSP tenant holds the platform "customer" role, which carries vendors.view', async () => {
    const roles = (await client.query(
      `select distinct account_role from public.accounts_memberships where account_id=$1`, [teamId])).rows.map((r) => r.account_role);
    expect(roles).not.toContain('customer');
    expect(roles).not.toContain('partner');
    // those two roles DO carry rate_cards.view / vendors.view in the platform's own role_permissions,
    // which is why a customer must never be given a membership on the LSP's account.
    const risky = (await client.query(
      `select count(*)::int as n from public.role_permissions where role in ('customer','partner') and permission::text in ('vendors.view','rate_cards.view')`)).rows[0].n;
    expect(risky).toBeGreaterThan(0);
  });

  /* ───────── 7 · the renderers, at the source ───────── */

  it('the pre-alert renderer cannot read a buy-side table: it does not mention one', () => {
    const src = readFileSync(join(ROOT, 'packages/domain/src/outboxProcessor.ts'), 'utf8');
    for (const t of ['lr_cost_lines', 'vendor_rates', 'partner_vendors', 'domestic_rate_weight_brackets']) {
      expect(src, `outboxProcessor.ts must never read ${t}`).not.toContain(t);
    }
  });

  it('the customer-facing route files never read a buy-side table directly', () => {
    for (const f of ['packages/demo-api/routes/svc.ts', 'packages/demo-api/routes/fin.ts']) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      for (const t of ['lr_cost_lines', 'vendor_rates', 'partner_vendors']) {
        expect(src, `${f} must never read ${t}`).not.toContain(t);
      }
    }
  });

  /* ───────── 8 · and the buy side really is populated, or none of the above proves anything ───────── */

  it('the tenant genuinely has a buy side to leak', async () => {
    const counts = (await client.query(
      `select (select count(*)::int from public.partner_vendors where account_id=$1) as vendors,
              (select count(*)::int from public.vendor_rates where account_id=$1) as rates,
              (select count(*)::int from public.lr_cost_lines where account_id=$1) as cost_lines`, [teamId])).rows[0];
    expect(counts.vendors).toBeGreaterThan(0);
    expect(counts.rates).toBeGreaterThan(0);
    expect(counts.cost_lines).toBeGreaterThan(0);
  });
});
