/**
 * TRZ-CUS lane routes · AT-COM-002 and AT-COM-003 · the customer master.
 *
 *   GET    /cus/reference          what the form may offer: the GST states, the registration types,
 *                                  the invoice formats, and every refusal the database can produce
 *   GET    /cus/customers          the list, searchable, filterable by status
 *   POST   /cus/customers          create one (and the counterparty account it needs)
 *   GET    /cus/customers/:id      one customer: GST identity, PAN, state of supply, billing, contacts
 *   PATCH  /cus/customers/:id      correct one
 *   DELETE /cus/customers/:id      ALWAYS refuses, 409, naming what stands in the way
 *   POST   /cus/customers/status   activate / deactivate — the thing that exists instead of deleting
 *
 * WHY A DELETE ROUTE THAT NEVER DELETES. Because "no hard delete" is a rule a person has to be able
 * to discover. A 404 teaches nothing and a missing button invites a support ticket; a 409 that says
 * what exists against the customer and what to do instead is the product explaining itself. The
 * refusal does not depend on this route: dom085's `using (false)` policy and the
 * `trz_customer_no_hard_delete` trigger refuse the same act from any other path, including one that
 * has not been written yet.
 *
 * THE PART THAT MATTERS MOST HERE IS THE ERROR PATH, not the happy one. dom070's constraints are
 * strict on purpose, and until this file the only thing standing between an operations person and
 *
 *     new row for relation "customer_tax_identities" violates check constraint
 *     "customer_tax_identities_gstin_embeds_pan_chk"
 *
 * was nothing at all. Every Postgres refusal from these routes is looked up in
 * `public.trz_customer_field_rules` (dom086) by its CONSTRAINT NAME and answered as
 * `{ field, message, example, constraint }` — so the screen can put the sentence under the box that
 * caused it. The constraint stays the only authority on whether a value is acceptable; this is only
 * the translation, which is why nothing here re-implements a GSTIN grammar.
 *
 * EVERY data access runs through ctx.asUser, as the caller's AUTHENTICATED session, so dom085's
 * policies are in force. The route check and the policy are both present for the reason
 * routes/plt.ts states: a route can be added without its check, and a policy cannot explain itself
 * to a person. Where they disagree the policy wins.
 *
 * TRZ-031 · THE REFERENCE SLICE (ADR-018 Amendment 1 §6 and §10). The routes are a DECLARED TABLE,
 * CUS_ROUTES below: each row names its method, its registry path_key, the permissions it needs and
 * its handler, and ../declaredRoutes.ts runDeclared is the only way a row reaches the database. It
 * checks the transaction is the caller (role `authenticated`, `auth.uid()` the session's user), then
 * asks the declared permission on the verified seat's account, then runs the handler, all in one
 * transaction. So a route cannot be added here without its rule, and this file opens no transaction
 * of its own (cusAccessCensus.test.ts fails if it does). The table is compared with
 * public.trz_write_paths row for row by customerMaster.integration.test.ts.
 */
import type { LaneMount } from '../server';
import { PermissionDeniedError } from '../../domain/src/authz';
import { GST_STATES } from '../../domain/src/gstStateCodes';
import { findRoute, runDeclared, type DeclaredRoute, type RouteQ } from '../declaredRoutes';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CUSTOMER = new RegExp(`^/cus/customers/(${UUID})$`);

const CUSTOMER_READ = ['customers.view', 'customers.manage'] as const;
const CUSTOMER_WRITE = ['customers.manage'] as const;

/** The constraint-to-sentence table (dom086), as the handlers and the error path share it. */
type FieldRule = { field: string; message: string; example: string | null; relation: string };
/** What each handler is given besides the declared route arguments: the per-request rule loader. */
type CusExtra = { loadRules: (q: RouteQ) => Promise<Map<string, FieldRule>> };

/** A Postgres error the operator should read as a sentence, not as a 500. */
function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e?.code === '42501') return 403;   // insufficient_privilege · a policy or a function refused
  if (e?.code === '23514') return 400;   // check_violation · the value is not one the column accepts
  if (e?.code === '23505') return 409;   // unique_violation
  if (e?.code === '23503') return 409;   // foreign_key_violation
  if (e?.code === '2BP01') return 409;   // dependent_objects_still_exist · the no-hard-delete rule
  if (e?.code === '0A000') return 400;   // feature_not_supported · code and status are not patchable
  if (e?.code === 'P0002') return 404;   // no_data_found
  if (e?.code === '22P02') return 400;   // invalid_text_representation
  return null;
}

/**
 * The values an enum-shaped CHECK admits, read OUT OF THE CHECK. Typing them into this file would
 * make it the second authority on what a registration type is, and the form would go on offering
 * `composition` for a wave after a migration removed it. `pg_get_constraintdef` renders the literal
 * list, and the quoted strings in it are exactly the accepted set.
 */
async function checkValues(q: RouteQ, relation: string, constraint: string): Promise<string[]> {
  const { rows } = await q(
    `select pg_get_constraintdef(oid) as def from pg_constraint
      where conrelid = $1::regclass and conname = $2`, [relation, constraint]);
  const def: string | undefined = rows[0]?.def;
  if (!def) return [];
  return [...def.matchAll(/'([^']+)'::text/g)].map((m) => m[1]!);
}

/**
 * THE DECLARED TABLE. One row per route, in the registry's spelling (dom088), and the only list of
 * what this lane serves. The `match` functions are written against `url.pathname` and the CUSTOMER
 * regex so the path census (pltNegativePaths.integration.test.ts) reads the same keys it always has.
 * Order does not matter: `/cus/customers/status` is a fixed path and the CUSTOMER regex only matches
 * a uuid, so no request matches two rows (cusAccessCensus.test.ts checks each sample hits its own).
 */
export const CUS_ROUTES: ReadonlyArray<DeclaredRoute<CusExtra>> = [
  /* ── what the form may offer ───────────────────────────────────────────── */
  {
    method: 'GET', pathKey: '/cus/reference', readsBody: false,
    match: (url) => (url.pathname === '/cus/reference' ? [] : null),
    access: CUSTOMER_READ, what: 'read the customer reference data',
    run: async (q, { loadRules }) => {
      const r = await loadRules(q);
      const out = {
        // ONE list, the same module packages/domain/src/invoiceService.ts renders a place-of-supply
        // code from. The database's own public.gst_state_code is asserted to agree with every entry
        // (packages/domain/tests/cusCustomers.integration.test.ts), which is what makes it safe for
        // the picker to be built here rather than from a third copy.
        states: GST_STATES,
        registration_types: await checkValues(q, 'public.customer_tax_identities', 'customer_tax_identities_registration_type_chk'),
        invoice_formats:    await checkValues(q, 'public.customer_tax_identities', 'customer_tax_identities_invoice_format_chk'),
        statuses:           await checkValues(q, 'public.customer_relationships',  'customer_relationships_customer_status_check'),
        field_rules: [...r.entries()].map(([constraint_name, v]) => ({ constraint_name, ...v })),
      };
      return { status: 200, body: out,
        log: `CUS      reference states=${out.states.length} reg=${out.registration_types.length} rules=${out.field_rules.length}` };
    },
  },

  /* ── the list ──────────────────────────────────────────────────────────── */
  {
    method: 'GET', pathKey: '/cus/customers', readsBody: false,
    match: (url) => (url.pathname === '/cus/customers' ? [] : null),
    access: CUSTOMER_READ, what: 'read the customer list',
    run: async (q, { accountId, url }) => {
      const search = url.searchParams.get('q');
      const status = url.searchParams.get('status');
      const out = (await q(`select public.trz_customer_directory($1::uuid, $2, $3) as r`,
        [accountId, search, status])).rows[0].r;
      return { status: 200, body: out,
        log: `CUS      list q=${search ?? '-'} status=${status ?? '-'} -> ${out.count} can_manage=${out.can_manage}` };
    },
  },

  /* ── create ────────────────────────────────────────────────────────────── */
  {
    method: 'POST', pathKey: '/cus/customers', readsBody: true,
    match: (url) => (url.pathname === '/cus/customers' ? [] : null),
    access: CUSTOMER_WRITE, what: 'create a customer',
    run: async (q, { accountId, body: b, loadRules }) => {
      await loadRules(q);
      const out = (await q(
        `select public.trz_create_customer($1::uuid, $2, $3, $4, $5, $6, $7::jsonb) as r`,
        [accountId, b.customer_code ?? null, b.customer_name ?? null,
         b.primary_contact_name ?? null, b.primary_contact_email ?? null, b.primary_contact_phone ?? null,
         b.tax_identity ? JSON.stringify(b.tax_identity) : null])).rows[0].r;
      return { status: 201, body: out,
        log: `CUS      created ${out.customer.customer_code} ${out.customer.customer_name} gstin=${out.tax_identity?.gstin ?? '-'} invoiceable=${out.invoiceable}` };
    },
  },

  /* ── activate / deactivate ─────────────────────────────────────────────── */
  {
    method: 'POST', pathKey: '/cus/customers/status', readsBody: true,
    match: (url) => (url.pathname === '/cus/customers/status' ? [] : null),
    access: CUSTOMER_WRITE, what: 'activate or deactivate a customer',
    run: async (q, { accountId, body: b, loadRules }) => {
      await loadRules(q);
      const out = (await q(`select public.trz_set_customer_status($1::uuid, $2::uuid, $3) as r`,
        [accountId, b.customer_id ?? null, b.status ?? null])).rows[0].r;
      return { status: 200, body: out, log: `CUS      status ${String(out.customer_id).slice(0, 8)} ${out.from} -> ${out.to}` };
    },
  },

  /* ── one customer ──────────────────────────────────────────────────────── */
  {
    method: 'GET', pathKey: 're:/cus/customers/(', readsBody: false,
    match: (url) => { const m = CUSTOMER.exec(url.pathname); return m ? [m[1]!] : null; },
    access: CUSTOMER_READ, what: 'read a customer',
    run: async (q, { accountId, params: [id] }) => {
      const out = (await q(`select public.trz_customer_detail($1::uuid, $2::uuid) as r`, [accountId, id])).rows[0].r;
      return { status: 200, body: out,
        log: `CUS      detail ${out.customer.customer_code} invoiceable=${out.invoiceable} contacts=${out.contacts.length}` };
    },
  },
  {
    method: 'PATCH', pathKey: 're:/cus/customers/(', readsBody: true,
    match: (url) => { const m = CUSTOMER.exec(url.pathname); return m ? [m[1]!] : null; },
    access: CUSTOMER_WRITE, what: 'change a customer',
    run: async (q, { accountId, params: [id], body: b, loadRules }) => {
      await loadRules(q);
      const out = (await q(`select public.trz_update_customer($1::uuid, $2::uuid, $3::jsonb) as r`,
        [accountId, id, JSON.stringify(b)])).rows[0].r;
      return { status: 200, body: out,
        log: `CUS      updated ${out.customer.customer_code} gstin=${out.tax_identity?.gstin ?? '-'} invoiceable=${out.invoiceable}` };
    },
  },
  {
    // The permission is demanded FIRST (by the runner, before this handler), so a seat that may not
    // manage customers is told that rather than being handed the erasure lecture: "you may not do
    // this" and "this cannot be done" are different answers and conflating them hides one of them.
    method: 'DELETE', pathKey: 're:/cus/customers/(', readsBody: false,
    match: (url) => { const m = CUSTOMER.exec(url.pathname); return m ? [m[1]!] : null; },
    access: CUSTOMER_WRITE, what: 'delete a customer',
    run: async (q, { accountId, params: [id] }) => {
      const out = (await q(`select public.trz_customer_detail($1::uuid, $2::uuid) as r`, [accountId, id])).rows[0].r;
      return {
        status: 409,
        body: {
          error: 'no_hard_delete',
          message: out.erasure_refusal,
          // The action that IS available, named in the refusal so the operator's next move is on the
          // screen rather than in a manual.
          instead: { action: 'deactivate', path: '/cus/customers/status', status: 'inactive' },
          dependents: out.dependents,
          customer: { customer_id: out.customer.customer_id, customer_code: out.customer.customer_code,
                      customer_name: out.customer.customer_name, customer_status: out.customer.customer_status },
        },
        log: `CUS      409 DELETE ${out.customer.customer_code} refused · no hard delete`,
      };
    },
  },
];

export const mountCus: LaneMount = async (ctx) => {
  const { req, res, url, json, rec } = ctx;
  if (!url.pathname.startsWith('/cus/')) return false;
  // Held so the catch can translate a constraint refusal without a second round trip deciding
  // whether it is allowed to look one up.
  //
  // WHY A HOLDER AND NOT A BARE `let`. `loadRules` assigns from inside the asUser callback - a
  // NESTED function - and TypeScript's control-flow analysis does not follow assignments made
  // there. With `let rules: Map | null = null` the compiler therefore still reads `rules` as
  // `null` by the time the catch runs, so `e?.constraint && rules` narrowed to `never` and
  // `rules.get(...)` was "Property 'get' does not exist on type 'never'". That error was not a
  // missing cast: it was the compiler reporting that it had concluded this whole translation
  // branch was unreachable. The holder gives it the declared type back, and it still refuses an
  // unguarded `.get` (proved: removing the `&& held.rules` guard errors TS18047).
  const held: { rules: Map<string, FieldRule> | null } = { rules: null };

  async function loadRules(q: RouteQ): Promise<Map<string, FieldRule>> {
    const { rows } = await q(`select constraint_name, relation, field, message, example from public.trz_customer_field_rules`);
    held.rules = new Map(rows.map((r: any) => [r.constraint_name, { field: r.field, message: r.message, example: r.example, relation: r.relation }]));
    return held.rules;
  }

  // An undeclared method or path under /cus/ is this lane's and answers 404 without a query, as it always has.
  const hit = findRoute(CUS_ROUTES, req.method, url);
  if (!hit) { json(res, 404, { error: 'not_found' }); return true; }

  try {
    const out = await runDeclared(ctx, hit.route, hit.params, { loadRules });
    rec(out.log);
    json(res, out.status, out.body);
    return true;
  } catch (e: any) {
    const status = statusFor(e);
    if (status === null) throw e;
    // THE TRANSLATION. e.constraint is what node-postgres carries from the server's error field of
    // the same name; it is present for a check violation, a unique violation and a foreign-key
    // violation, and it is the only stable handle on WHICH rule refused. An unmapped constraint is
    // returned as itself rather than dressed up, so the gap is visible instead of smoothed over —
    // and the exhaustiveness assertion in migrations/tests/cus_customer_master.test.sql is what
    // stops one existing.
    const rule = e?.constraint && held.rules ? held.rules.get(e.constraint) : undefined;
    rec(`CUS      ${status} ${req.method} ${url.pathname} ${e?.constraint ?? e?.code ?? ''} ${String(e?.message ?? e).slice(0, 120)}`);
    json(res, status, {
      error: status === 403 ? 'forbidden' : status === 404 ? 'not_found' : status === 409 ? 'conflict' : 'bad_request',
      message: rule ? rule.message : String(e?.message ?? e),
      field: rule?.field ?? null,
      example: rule?.example ?? null,
      constraint: e?.constraint ?? null,
      // The database's own words, kept beside the translation rather than replaced by it: when the
      // two disagree the raw one is the evidence.
      detail: rule ? String(e?.message ?? e) : null,
      hint: e?.hint ?? null,
    });
    return true;
  }
};
