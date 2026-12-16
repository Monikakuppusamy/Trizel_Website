/**
 * TRZ-FIN lane routes · customer invoices over the demo API.
 *   GET  /fin/invoices?customer=<uuid>&status=<draft|issued|cancelled>
 *   GET  /fin/invoices/:id/print-model
 *   GET  /fin/billable-lrs?q=<text>&customer=<uuid>   LRs that could be billed individually right now (the raise-invoice picker)
 *   POST /fin/invoices            { kind: 'individual', lr_id }  |  { kind: 'consolidated', customer_id, period_start, period_end, origin_state?, destination_state? }
 *   POST /fin/invoices/:id/issue  { invoice_date? }
 *   POST /fin/invoices/:id/cancel { reason }      AT-FIN-017 · discard a DRAFT
 * EVERY ENDPOINT HERE IS STAFF — the invoice desk. A customer principal is refused at the door
 * (see DESK_PERSONAS below), the same way routes/fin2.ts refuses one from the AR register.
 *
 * Every access runs inside asUser(sess, ...) as the caller's authenticated session: RLS and
 * has_permission apply exactly as on the platform. Typed domain errors map to 4xx; anything
 * else stays a 500 from the server's handler.
 */
import type { LaneMount } from '../server';
import {
  createInvoiceService, PermissionDeniedError, InvoiceNotFoundError, LrNotFoundError, LrNotEligibleError, LrAlreadyInvoicedError,
  NoBillingCustomerError, MissingRouteStateError, NoChargeLinesError, NoEligibleLrsError, MixedRouteError, DuplicateConsolidatedInvoiceError,
  InvalidInvoiceStateError, BillingHeldError, UnknownChargeCodeError, UnsupportedConfigError, IndividualInvoiceNotAllowedError,
  CREATE_PERMISSIONS, eligibleStates,
} from '../../domain/src/invoiceService';
import { UnmappedChargeCodesError } from '../../domain/src/cw1Mapping';
import { financeConfig, FIN_KEYS } from '../../domain/src/finConfig';
import { createChargeLineService } from '../../domain/src/chargeLineService';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// A bare id, as a plain pattern: the AT-COM-014 endpoint census scans for `new RegExp(` + backtick to find ROUTES, and this is a parameter check, not one.
const UUID_ONLY = new RegExp('^' + UUID + '$');
const PRINT = new RegExp(`^/fin/invoices/(${UUID})/print-model$`);
const ISSUE = new RegExp(`^/fin/invoices/(${UUID})/issue$`);
/**
 * AT-FIN-017 · the DRAFT discard. `invoiceService.cancelDraft()` was written in wave 1 and had no
 * route, no screen and no test — measured before this was added: zero callers anywhere in the tree.
 * Its credit-note twin has had both since wave 5 (routes/fin2.ts, `POST /fin/credit-notes/:id/cancel`),
 * so this is that pattern applied to the instrument it was missing from, not a new idea.
 *
 * A DRAFT and an ISSUED invoice are two different objects wearing one word. A draft is scratch: it
 * has no number, no tax has been charged on it, and discarding it releases the LRs it was holding
 * so they can be billed again. An issued invoice cannot be cancelled at all — `issued → cancelled`
 * raises FN006 in the DATABASE (migration dom017's `customer_invoices_lifecycle_guard`), not in this
 * file, and the instrument for it is a credit note (CGST Act s.34). This route therefore does not
 * decide anything about an issued invoice; it forwards what the service and then Postgres say.
 *
 * The path_key the AT-PLT-015 census derives from this line is `re:/fin/invoices/(` — the same key
 * PRINT and ISSUE produce, already registered in migration dom063 for both GET and POST with
 * `{invoices.create, invoices.admin}`. `cancelDraft` asserts exactly those two permissions
 * (invoiceService CREATE_PERMISSIONS), so the registry row stays true; dom100 updates its note so
 * the registry describes both acts rather than only the issue.
 */
const CANCEL = new RegExp(`^/fin/invoices/(${UUID})/cancel$`);

/**
 * The desk roles. TRZ-FIN2 made this decision for the AR register and the credit notes and wrote
 * down why (routes/fin2.ts): a customer principal's session carries its OWN account_id, so
 * `has_permission` and RLS answer honestly and return nothing — with a 200 and an empty list, which
 * is the wrong answer to the wrong question. "No rows on your side of a tenant boundary" reads
 * exactly like "you have no invoices".
 *
 * That gate was added to fin2.ts only, because that is the file the lane owned. This file is the
 * same surface and was left open: measured on the running demo API, `nilgiri` — the DEMO-C7 portal
 * login — got **200 {"invoices":[]}** from GET /fin/invoices, and POST /fin/invoices walked THROUGH
 * the permission check indistinguishably from the finance seat, stopped only by RLS finding no LR.
 * It stopped on data absence, not on authorisation, and `customer` really does hold
 * `invoices.create` in role_permissions — checked against the grant list, not the name
 * (nerv/SESSIONS.md rule 16).
 *
 * Nothing leaked: RLS held throughout. What was wrong was the answer.
 */
export const DESK_PERSONAS = new Set(['operations', 'supervisor', 'finance', 'management']);
const forbidden = (persona: string, what: string) => ({
  error: 'forbidden',
  message: `Your role (${persona}) cannot ${what}. This was decided by the server, not the app.`,
});

export function statusFor(e: any): number | null {
  if (e?.name === 'ZodError') return 400;
  // A number that would exceed the 16-character GST limit is refused BEFORE anything is issued (the transaction rolls back).
  // Matched by name, like ZodError, because the class lives in the domain package; the message is the refusal sentence the desk shows.
  if (e?.name === 'NonCompliantDocumentNumberError') return 409;
  if (e instanceof PermissionDeniedError) return 403;
  if (e instanceof InvoiceNotFoundError || e instanceof LrNotFoundError) return 404;
  if (e instanceof LrNotEligibleError || e instanceof LrAlreadyInvoicedError || e instanceof NoBillingCustomerError || e instanceof MissingRouteStateError
    || e instanceof NoChargeLinesError || e instanceof NoEligibleLrsError || e instanceof MixedRouteError || e instanceof DuplicateConsolidatedInvoiceError
    || e instanceof InvalidInvoiceStateError || e instanceof BillingHeldError || e instanceof UnknownChargeCodeError || e instanceof UnsupportedConfigError
    || e instanceof IndividualInvoiceNotAllowedError
    // TRZ-213: the tenant enforces the CW1 mapping and a line's charge code is not mapped
    || e instanceof UnmappedChargeCodesError) return 409;
  // dom183's trigger, if a path reaches it without the service's check
  if (e?.code === 'FN019') return 409;
  return null;
}

export const mountFin: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/fin/')) return false;

  if (!DESK_PERSONAS.has(sess.persona)) {
    rec(`REJECT   ${url.pathname} persona=${sess.persona}`);
    json(res, 403, forbidden(sess.persona, 'open the invoice desk'));
    return true;
  }

  const svcIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) => createInvoiceService((sql, params) => q(sql, params));
  try {
    if (req.method === 'GET' && url.pathname === '/fin/invoices') {
      const customerId = url.searchParams.get('customer') ?? undefined;
      const status = url.searchParams.get('status') ?? undefined;
      const invoices = await asUser(sess, (q) => svcIn(q).list(sess.account_id, { ...(customerId ? { customerId } : {}), ...(status ? { status } : {}) }));
      rec(`FIN      list customer=${customerId ?? '*'} status=${status ?? '*'} -> ${invoices.length}`);
      json(res, 200, { invoices });
      return true;
    }
    /**
     * The raise-invoice picker. A finance clerk cannot be asked to type a house-record UUID, so this
     * lists the LRs that `generateIndividual` would accept right now, by LR number or customer name.
     *
     * READ ONLY, and it applies the SAME rules generateIndividual applies, in the same order, using
     * the domain's own helpers rather than a second copy of them:
     *   · the caller holds one of CREATE_PERMISSIONS (the check the service makes before it raises);
     *   · the LR has a billing customer and both route states (NoBillingCustomerError, MissingRouteStateError);
     *   · the customer is not on consolidated invoicing (IndividualInvoiceNotAllowedError);
     *   · the status is one eligibleStates() admits for THAT customer's configured invoice trigger;
     *   · no live invoice link holds it (LrAlreadyInvoicedError, assertNotLinked);
     *   · its charge lines validate (validateChargeLines, which sourceLines runs).
     * The tenant is the SESSION's account. A `tenant` or `account` query parameter is not read at all.
     * `customer` only narrows within that tenant. Billing holds on a customer's PO (BillingHeldError) are
     * decided at issue time against the drawdown, not here, so an LR listed can still be refused with the
     * server's sentence when raised or issued.
     */
    if (req.method === 'GET' && url.pathname === '/fin/billable-lrs') {
      const text = (url.searchParams.get('q') ?? '').trim().slice(0, 60);
      const customerParam = url.searchParams.get('customer');
      if (customerParam !== null && !UUID_ONLY.test(customerParam)) {
        json(res, 400, { error: 'invalid_customer', message: 'The customer filter is not a valid customer id.' });
        return true;
      }
      const LIMIT = 25;
      // The most candidate rows one request will examine. The eligibility filters run in TypeScript (the trigger is
      // per-customer configuration and the charge lines are validated by the domain), so they cannot sit in the
      // SQL; what CAN be said honestly is whether this ceiling was reached (`scan_truncated`).
      const SCAN_CAP = 2000;
      const out = await asUser(sess, async (q) => {
        const run = (sql: string, params?: unknown[]) => q(sql, params);
        const may = (await run(
          `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
             from unnest($2::text[]) as p`, [sess.account_id, [...CREATE_PERMISSIONS]])).rows[0]?.ok === true;
        if (!may) return null;
        // The widest set any trigger admits; each customer's own trigger narrows it below.
        const allStates = [...new Set([...eligibleStates('delivered'), ...eligibleStates('pod_received')])];
        const rows = (await run(
          `select hr.id, hr.lr_number, hr.status::text as status, hr.billing_customer_id,
                  cr.customer_name, cr.customer_code, hr.consignee_name, hr.origin_state, hr.destination_state,
                  coalesce(hr.pod_received_at, hr.delivered_at) as delivered_on
             from public.house_records hr
             join public.customer_relationships cr on cr.id = hr.billing_customer_id
            where hr.account_id = $1
              and hr.origin_state is not null and hr.destination_state is not null
              and hr.status::text = any($2::text[])
              and coalesce((select cti.invoice_format::text from public.customer_tax_identities cti
                             where cti.account_id = hr.account_id and cti.customer_id = hr.billing_customer_id limit 1), '') <> 'consolidated'
              and not exists (select 1 from public.invoice_lr_links l where l.house_record_id = hr.id and l.released_at is null)
              and ($3::uuid is null or hr.billing_customer_id = $3::uuid)
              and ($4::text = '' or strpos(lower(hr.lr_number), lower($4)) > 0
                                 or strpos(lower(cr.customer_name), lower($4)) > 0
                                 or strpos(lower(coalesce(hr.consignee_name, '')), lower($4)) > 0)
            order by coalesce(hr.pod_received_at, hr.delivered_at) desc nulls last, hr.lr_number
            limit ${SCAN_CAP + 1}`,
          [sess.account_id, allStates, customerParam, text])).rows as any[];
        const scanTruncated = rows.length > SCAN_CAP;
        if (scanTruncated) rows.length = SCAN_CAP;

        const cfg = financeConfig(run);
        const triggerOf = new Map<string, string | null>();
        const charges = createChargeLineService(run);
        const lrs: any[] = [];
        let withheld = 0, examined = 0, more = false;
        for (const r of rows) {
          // The filters run BEFORE the page is cut, and the scan goes one eligible LR past the page, so `more` is a
          // fact ("there is at least one more you cannot see") rather than a guess from how many rows the SQL returned.
          if (lrs.length > LIMIT) break;
          examined++;
          if (!triggerOf.has(r.billing_customer_id)) {
            try { triggerOf.set(r.billing_customer_id, await cfg.getRequired<string>(FIN_KEYS.invoiceTrigger, { accountId: sess.account_id, customerId: r.billing_customer_id })); }
            catch { triggerOf.set(r.billing_customer_id, null); }
          }
          const trigger = triggerOf.get(r.billing_customer_id);
          // One customer's unknown or unsupported trigger withholds THAT customer's LRs; it must not fail the whole picker.
          let admitted = false;
          if (trigger) { try { admitted = eligibleStates(trigger).includes(r.status); } catch { admitted = false; } }
          if (!admitted) { withheld++; continue; }
          const v = await charges.validateChargeLines(sess.account_id, r.id);
          if (!v.ok) { withheld++; continue; }
          lrs.push({
            id: r.id, lr_number: r.lr_number, status: r.status, customer_id: r.billing_customer_id,
            customer_name: r.customer_name, customer_code: r.customer_code, consignee_name: r.consignee_name,
            origin_state: r.origin_state, destination_state: r.destination_state, delivered_on: r.delivered_on,
          });
        }
        if (lrs.length > LIMIT) { lrs.length = LIMIT; more = true; }
        // `withheld` counts the delivered LRs examined while filling this page that cannot be billed yet; it is not a
        // census of the whole account (that would mean validating every LR on every keystroke).
        return { lrs, withheld, examined, more, scan_truncated: scanTruncated, limit: LIMIT };
      });
      if (out === null) {
        rec(`REJECT   /fin/billable-lrs persona=${sess.persona} lacks ${CREATE_PERMISSIONS.join(' / ')}`);
        json(res, 403, { error: 'PermissionDeniedError', message: `Your role (${sess.persona}) cannot raise invoices, so there is nothing to pick from. This was decided by the server, not the app.` });
        return true;
      }
      rec(`FIN      billable-lrs q="${text}" -> ${out.lrs.length} listed${out.more ? ' (+more)' : ''}, ${out.withheld} withheld of ${out.examined} examined`);
      json(res, 200, out);
      return true;
    }
    const pm = PRINT.exec(url.pathname);
    if (req.method === 'GET' && pm) {
      const model = await asUser(sess, (q) => svcIn(q).printModel(sess.account_id, pm[1]!));
      rec(`FIN      print-model ${pm[1]!.slice(0, 8)} -> ${model.invoice.number ?? 'draft'} ${model.totals.display.grand_total} warnings=${model.warnings.length}`);
      json(res, 200, model);
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/fin/invoices') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const correlationId = typeof b.correlation_id === 'string' ? b.correlation_id : undefined;
      const invoice = await asUser(sess, (q) => {
        const svc = svcIn(q);
        if (b.kind === 'consolidated') {
          return svc.generateConsolidated({ accountId: sess.account_id, customerId: String(b.customer_id), periodStart: String(b.period_start), periodEnd: String(b.period_end),
            ...(b.origin_state ? { originState: String(b.origin_state) } : {}), ...(b.destination_state ? { destinationState: String(b.destination_state) } : {}),
            ...(correlationId ? { correlationId } : {}) });
        }
        return svc.generateIndividual({ accountId: sess.account_id, lrId: String(b.lr_id), ...(correlationId ? { correlationId } : {}) });
      });
      rec(`FIN      GENERATE ${invoice.kind} ${String(invoice.id).slice(0, 8)} lrs=${invoice.lrs.map((l: any) => l.lr_number).join(',')} ${invoice.gst_type} grand=${invoice.grand_total_paise}p`);
      json(res, 201, { invoice });
      return true;
    }
    const is = ISSUE.exec(url.pathname);
    if (req.method === 'POST' && is) {
      const b = JSON.parse((await readBody(req)) || '{}');
      const out = await asUser(sess, (q) => svcIn(q).issue({ accountId: sess.account_id, invoiceId: is[1]!,
        ...(typeof b.invoice_date === 'string' ? { invoiceDate: b.invoice_date } : {}), ...(typeof b.correlation_id === 'string' ? { correlationId: b.correlation_id } : {}) }));
      rec(`FIN      ISSUE    ${out.invoice.invoice_number} grand=${out.invoice.grand_total_paise}p po=${out.invoice.po_reference ?? '-'}${out.drawdown ? ` balance_after=${out.drawdown.balance_after_paise}p status=${out.drawdown.status_after}` : ''}`);
      json(res, 200, out);
      return true;
    }
    const ca = CANCEL.exec(url.pathname);
    if (req.method === 'POST' && ca) {
      const b = JSON.parse((await readBody(req)) || '{}');
      // REQUIRED, and refused here rather than defaulted to a placeholder: `cancel_reason` is the
      // only record of why a draft stopped existing, and 'no reason given' written by the server is
      // indistinguishable from a reason nobody typed.
      const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
      if (reason === '') {
        rec(`FIN      CANCEL   ${ca[1]!.slice(0, 8)} -> 400 no reason`);
        json(res, 400, { error: 'reason_required',
          message: 'Say why this draft is being discarded. It is the only record of why it stopped existing.' });
        return true;
      }
      const invoice = await asUser(sess, (q) => svcIn(q).cancelDraft(sess.account_id, ca[1]!, reason));
      rec(`FIN      CANCEL   ${ca[1]!.slice(0, 8)} -> ${invoice.status} lrs_released=${invoice.lrs.length}`);
      json(res, 200, { invoice });
      return true;
    }
    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`FIN      ${req.method} ${url.pathname} -> ${code} ${e.name}: ${String(e.message).slice(0, 90)}`);
    json(res, code, { error: e.name, message: e.message, ...(e.issues ? { issues: e.issues } : {}) });
    return true;
  }
};
