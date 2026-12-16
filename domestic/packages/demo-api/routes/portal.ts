/**
 * TRZ-PORTAL · the customer portal's server half (go-live criterion 4, docs/15 A.3 P1-P3).
 *
 * Mounted into the demo API without editing its request handler: one import line and one name in
 * LANE_MOUNTS (packages/demo-api/routes/README.md).
 *
 *   GET  /portal/me                      who the caller is, and which carriers they are a customer of
 *   GET  /portal/shipments               P2 · every shipment, active or historical, from the projection
 *   GET  /portal/shipments/:id           P2 · one shipment: the journey, and the four documents
 *   GET  /portal/documents/:id/file      P3 · the bytes, through the one door (migration 035)
 *   GET  /portal/bookings                P1 · the customer's own requests
 *   POST /portal/bookings                P1 · submit one, into the carrier's own inbox
 *   GET  /portal/finance                 P4 · invoice history, outstanding, credit notes, PO balance
 *   GET  /portal/reference               the airports pick-list the booking form needs
 *
 * EVERY read here runs through ctx.asUser as the caller's AUTHENTICATED session, exactly like the
 * ops and field routes, and reads ONLY the public.portal_* tables — the four this lane built, plus
 * the three migration 019 added for P4. That is the point of the lane: there is no query in this
 * file that could return a cost, a buy rate, a vendor name or a gross profit, because there is no
 * such column in anything it selects from (ADR-007, ADR-012). P4 added SELL-side money and argued
 * its own case for doing so (ADR-015 §5); it added no buy-side column to anything.
 * The two places that must touch LSP-owned data — submitting a booking, fetching document bytes —
 * go through the security-definer functions in migration 035, which carry the relationship check.
 *
 * Freshness: a portal read refreshes the caller's OWN slice first (public.refresh_portal_projection,
 * which the customer is permitted to call for its own relationships and nobody else's). In
 * production the outbox worker keeps the projection current and this call becomes a fallback; here
 * it means the customer never sees a stale board and the write-then-project latency ADR-007 accepts
 * is invisible to them. `?refresh=0` skips it, which is how the pgTAP-style latency proof is driven.
 */
import type { LaneMount } from '../server';
import { RECEIVABLES_KEY } from '../authMe';
import { shownStatus } from '../submissionStatus';
import type pg from 'pg';

type Q = (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SHIPMENT = new RegExp(`^/portal/shipments/(${UUID})$`);
const DOC_FILE = new RegExp(`^/portal/documents/(${UUID})/file$`);

/** The relationships this session is the customer side of. The definition of the whole surface. */
export async function relationships(q: Q) {
  return (await q(`select customer_relationship_id, lsp_account_id, customer_account_id, customer_code, customer_name, carrier_name
                   from public.portal_carriers() order by carrier_name`)).rows;
}

/**
 * Refresh only what the caller may refresh: its own relationships, never anyone else's.
 *
 * In ASCENDING relationship id, whatever order the caller holds them in. Each refresh keeps a per-customer
 * advisory lock until the request's transaction ends (dom154), so a request that refreshes two customers must
 * take the two locks in the same order as every other request and as the carrier-wide refresh, which goes in
 * id order. The list the routes hold is in carrier-name order, and a seat with a role on two customer accounts
 * of one carrier has two rows under one name, in whatever order the plan returned them; two page reads
 * could then take those locks in opposite orders. uuids print lowercase, so string order is Postgres's order.
 */
export async function refreshOwn(q: Q, rels: Array<{ customer_relationship_id: string }>) {
  const ids = rels.map((r) => r.customer_relationship_id).sort();
  for (const id of ids) await q(`select public.refresh_portal_projection($1)`, [id]);
}

/** A Postgres error the customer should read as a sentence, not as a 500. */
function statusFor(e: any): number | null {
  if (e?.code === '42501') return 403;   // insufficient_privilege · the relationship check refused
  if (e?.code === '23514') return 400;   // check_violation · the request itself is not valid
  if (e?.code === 'P0002') return 404;   // no_data_found
  return null;
}

export const mountPortal: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody, tenantFlag }) => {
  if (!url.pathname.startsWith('/portal/')) return false;
  const wantsRefresh = url.searchParams.get('refresh') !== '0';

  try {
    /* ── who am I ─────────────────────────────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/portal/me') {
      const out = await asUser(sess, async (q) => {
        const rels = await relationships(q);
        if (wantsRefresh) await refreshOwn(q, rels);
        const counts = (await q(
          `select count(*) filter (where is_active)::int as active,
                  count(*)::int as total,
                  (select count(*)::int from public.portal_booking_requests where status = 'requested') as open_requests
             from public.portal_shipments`)).rows[0];
        return { name: sess.name, persona: sess.persona, carriers: rels, counts };
      });
      rec(`PORTAL   me ${sess.name} carriers=${out.carriers.length} active=${out.counts.active} total=${out.counts.total}`);
      json(res, 200, out);
      return true;
    }

    /* ── P2 · every shipment, active and historical ───────────────────────── */
    if (req.method === 'GET' && url.pathname === '/portal/shipments') {
      const scope = url.searchParams.get('scope') ?? 'all';       // all | active | past
      const search = url.searchParams.get('q');
      const rows = await asUser(sess, async (q) => {
        if (wantsRefresh) await refreshOwn(q, await relationships(q));
        return (await q(
          `select ps.*,
                  (select count(*)::int from public.portal_shipment_steps s where s.portal_shipment_id = ps.id and s.is_done) as steps_done,
                  (select count(*)::int from public.portal_shipment_steps s where s.portal_shipment_id = ps.id) as steps_total,
                  (select s.label from public.portal_shipment_steps s where s.portal_shipment_id = ps.id and s.is_done order by s.sequence desc limit 1) as current_step,
                  (select s.label from public.portal_shipment_steps s where s.portal_shipment_id = ps.id and not s.is_done order by s.sequence asc limit 1) as next_step,
                  (select count(*)::int from public.portal_documents d where d.portal_shipment_id = ps.id and d.available) as documents_ready
             from public.portal_shipments ps
            where ($1::text = 'all' or ($1::text = 'active' and ps.is_active) or ($1::text = 'past' and not ps.is_active))
              and ($2::text is null or ps.lr_number ilike '%' || $2 || '%' or ps.consignee_name ilike '%' || $2 || '%'
                   or ps.mawb_number ilike '%' || $2 || '%' or ps.po_number ilike '%' || $2 || '%')
            order by ps.is_active desc, coalesce(ps.last_event_at, ps.created_at) desc, ps.lr_number`,
          [scope, search])).rows;
      });
      rec(`PORTAL   shipments scope=${scope} q=${search ?? '*'} -> ${rows.length}`);
      json(res, 200, { count: rows.length, shipments: rows });
      return true;
    }

    /* ── P2 + P3 · one shipment: the journey, and what can be downloaded ──── */
    const sm = SHIPMENT.exec(url.pathname);
    if (req.method === 'GET' && sm) {
      const out = await asUser(sess, async (q) => {
        if (wantsRefresh) await refreshOwn(q, await relationships(q));
        const shipment = (await q(`select * from public.portal_shipments where id = $1`, [sm[1]!])).rows[0];
        if (!shipment) return null;
        const steps = (await q(
          `select sequence, step, label, occurred_at, is_done from public.portal_shipment_steps
            where portal_shipment_id = $1 order by sequence`, [sm[1]!])).rows;
        const documents = (await q(
          `select id, kind, title, available, unavailable_reason, content_type, byte_size, issued_at
             from public.portal_documents where portal_shipment_id = $1
            order by case kind when 'lr' then 1 when 'mawb' then 2 when 'pod' then 3 else 4 end`, [sm[1]!])).rows;
        const request = shipment.booking_id
          ? (await q(`select reference, status, status_label, submitted_at, po_number, refs
                        from public.portal_booking_requests where source_booking_id = $1`, [shipment.booking_id])).rows[0] ?? null
          : null;
        return { shipment, steps, documents, request };
      });
      // Not visible and does not exist are the same answer on purpose: a 404 that distinguished them
      // would turn the id into an oracle for whether another customer's shipment exists.
      if (!out) { rec(`PORTAL   shipment ${sm[1]!.slice(0, 8)} -> 404 (not this customer's)`); json(res, 404, { error: 'not_found', message: 'That shipment is not on your account.' }); return true; }
      rec(`PORTAL   shipment ${out.shipment.lr_number} steps=${out.steps.filter((s: any) => s.is_done).length}/${out.steps.length} docs_ready=${out.documents.filter((d: any) => d.available).length}`);
      json(res, 200, out);
      return true;
    }

    /* ── P3 · the bytes ──────────────────────────────────────────────────── */
    const dm = DOC_FILE.exec(url.pathname);
    if (req.method === 'GET' && dm) {
      const doc = await asUser(sess, async (q) =>
        (await q(`select kind, title, content_type, byte_size, bytes from public.portal_document_bytes($1)`, [dm[1]!])).rows[0]);
      if (!doc) { json(res, 404, { error: 'not_found', message: 'That document is not available yet.' }); return true; }
      rec(`PORTAL   document ${doc.kind} -> ${doc.byte_size} bytes`);
      res.writeHead(200, { 'content-type': doc.content_type ?? 'application/octet-stream', 'content-length': doc.byte_size });
      res.end(doc.bytes);
      return true;
    }

    /* ── P1 · the customer's own requests ─────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/portal/bookings') {
      const rows = await asUser(sess, async (q) => {
        if (wantsRefresh) await refreshOwn(q, await relationships(q));
        return (await q(`select * from public.portal_booking_requests order by submitted_at desc`)).rows;
      });
      rec(`PORTAL   bookings -> ${rows.length}`);
      json(res, 200, { count: rows.length, requests: rows });
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/portal/bookings') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const out = await asUser(sess, async (q) => {
        const rels = await relationships(q);
        // one carrier: no need to make the customer choose. Several: they must say which.
        const chosen = body.customer_relationship_id
          ? rels.find((r: any) => r.customer_relationship_id === body.customer_relationship_id)
          : (rels.length === 1 ? rels[0] : undefined);
        if (!chosen) {
          return { code: 400, body: { error: 'no_carrier', message: rels.length === 0
            ? 'Your account is not set up with a carrier yet.'
            : 'Choose which carrier this request is for.' } };
        }
        const payload = { ...(body.payload ?? body), correlation_id: body.operation_id ?? body.correlation_id ?? undefined };
        delete (payload as any).customer_relationship_id;
        delete (payload as any).operation_id;
        const r = (await q(`select public.submit_portal_booking($1, $2::jsonb) as result`,
          [chosen.customer_relationship_id, JSON.stringify(payload)])).rows[0].result;
        return { code: r.replayed ? 200 : 201, body: { request: r, carrier: chosen.customer_name } };
      });
      rec(`PORTAL   BOOKING  ${out.code === 201 ? 'accepted' : out.code === 200 ? 'replayed' : 'refused'} ${JSON.stringify(out.body).slice(0, 110)}`);
      json(res, out.code, out.body);
      return true;
    }

    /* ── P4 · the customer's own money ────────────────────────────────────────────────────────
       Invoice history, what is still outstanding on each, the credit notes raised against them and
       the blanket PO's balance. Reads ONLY public.portal_invoices, public.portal_credit_notes and
       public.portal_spend_authorisations (migration 019) — three tables that carry no cost, no buy
       rate, no vendor, no margin and no gross profit, because those columns do not exist in them.
       ADR-015 §5 is the argument for why sell-side money may be here at all; ADR-013 §3 is where
       that argument was demanded. The handler lives in THIS file rather than in routes/fin2.ts,
       where the rest of the AR work is, because AT-COM-014 asserts that every customer-reachable
       endpoint is served from exactly one file — and the reason it gives is the right one. */
    if (req.method === 'GET' && url.pathname === '/portal/finance') {
      /* RECEIVABLES, PER CARRIER ACCOUNT. A carrier that keeps receivables in its own system turns the tenant switch
         `finance.receivables_in_trizel` off, and the customer must then be shown no balance for that carrier's invoices. The customer's
         session is on the CUSTOMER's account and holds no role on the carrier's, so it cannot read the carrier's config; the server reads
         ONE boolean per carrier ACCOUNT (ctx.tenantFlag, a fixed owner-pool query that returns a boolean and nothing else).

         The accounts asked about are every carrier account that appears in the customer's own rows (invoices and credit notes) as well as
         its active relationships. portal_carriers() lists ACTIVE relationships only while the invoice rows are visible by customer account,
         so keying on relationships alone would let the invoices of a deactivated relationship go out unmasked.

         For a switched-off carrier an invoice is rebuilt FROM AN ALLOW-LIST of what the customer may see (number, date, shipments, what
         was invoiced and taxed, documents, the recorded submission step, credit notes, PO). A deny-list would let every receivables column
         added to the projection later (a credit balance, a payment date) leave unmasked; an allow-list masks it by default. Those invoices
         are also left out of the totals and the ageing. Credit notes and the PO balance (a spend authorisation, not receivables) are
         untouched. This hides figures for a client decision; it is not a security control. */
      const out = await asUser(sess, async (q) => {
        const rels = await relationships(q);
        if (wantsRefresh) await refreshOwn(q, rels);
        const invoices = (await q(`select * from public.portal_invoices order by invoice_date desc, invoice_number desc`)).rows;
        const creditNotes = (await q(`select * from public.portal_credit_notes order by credit_note_date desc, credit_note_number desc`)).rows;
        const pos = (await q(`select * from public.portal_spend_authorisations
                               order by (status = 'active') desc, expiry_date desc nulls last, po_number`)).rows;
        return { rels, invoices, creditNotes, pos };
      });
      const accounts = [...new Set<string>([
        ...(out.rels as any[]).map((r) => r.lsp_account_id),
        ...(out.invoices as any[]).map((r) => r.lsp_account_id),
        ...(out.creditNotes as any[]).map((r) => r.lsp_account_id),
      ].filter(Boolean))];
      const flagOf = new Map<string, boolean>();
      for (const a of accounts) flagOf.set(a, await tenantFlag(a, RECEIVABLES_KEY, true));
      const isOff = (account: string) => flagOf.get(account) === false;
      const carriers = (out.rels as any[]).map((r) => ({
        customer_relationship_id: r.customer_relationship_id, carrier_name: r.carrier_name, receivables: !isOff(r.lsp_account_id),
      }));

      /** What a customer may see of an invoice whose carrier keeps receivables elsewhere. Anything not named here is not sent. */
      const INVOICE_ALLOW = ['id', 'lsp_account_id', 'customer_relationship_id', 'source_customer_invoice_id', 'invoice_number', 'invoice_date',
        'financial_year', 'kind', 'period_start', 'period_end', 'lr_numbers', 'po_number', 'place_of_supply', 'currency', 'taxable_paise',
        'disbursement_paise', 'cgst_paise', 'sgst_paise', 'igst_paise', 'tax_total_paise', 'invoice_total_paise', 'credited_paise',
        'status', 'status_label', 'submission_date', 'issued_at'] as const;
      const invoices = (out.invoices as any[]).map((inv) => {
        if (!isOff(inv.lsp_account_id)) return { ...inv, receivables: true };
        const row: Record<string, unknown> = {};
        for (const k of INVOICE_ALLOW) if (k in inv) row[k] = inv[k];
        row.receivables = false;
        // "Paid in full" is a conclusion drawn from receipts, which this carrier does not keep here: say what was recorded instead, by the
        // same rule the finance screen uses (shownStatus). A portal row has no courier date, so it reads Submitted or Issued.
        if (inv.status === 'PAID') {
          const step = shownStatus('PAID', { submission_date: inv.submission_date });
          row.status = step;
          row.status_label = step === 'SUBMITTED' ? 'Submitted to you' : 'Issued';
        }
        return row;
      });
      // each credit note says which carrier's setting applies, so the screen can count only what its tiles count
      const creditNotes = (out.creditNotes as any[]).map((cn) => ({ ...cn, receivables: !isOff(cn.lsp_account_id) }));
      // totals and ageing cover only the invoices of carriers that keep receivables here; what was INVOICED covers all of them (not a receivable)
      const on = (out.invoices as any[]).filter((i) => !isOff(i.lsp_account_id));
      const sum = (rows: any[], k: string) => rows.reduce((t, r) => t + Number(r[k] ?? 0), 0);
      const totals = {
        invoiced_paise: sum(out.invoices as any[], 'invoice_total_paise'),
        credited_paise: sum(on, 'credited_paise'),
        paid_paise: sum(on, 'paid_paise'),
        outstanding_paise: sum(on, 'outstanding_paise'),
        invoice_count: (out.invoices as any[]).length,
        open_invoice_count: on.filter((i) => Number(i.outstanding_paise) > 0).length,
      };
      const ageing = [...new Set(on.filter((i) => Number(i.outstanding_paise) > 0).map((i) => i.ageing_bucket))].sort().map((bucket) => ({
        ageing_bucket: bucket,
        invoice_count: on.filter((i) => Number(i.outstanding_paise) > 0 && i.ageing_bucket === bucket).length,
        outstanding_paise: sum(on.filter((i) => Number(i.outstanding_paise) > 0 && i.ageing_bucket === bucket), 'outstanding_paise'),
      }));
      const result = {
        totals, ageing, invoices, credit_notes: creditNotes, spend_authorisations: out.pos, carriers,
        // true while ANY carrier account in play keeps receivables in Trizel (or there is none to ask about)
        receivables: accounts.length === 0 || accounts.some((a) => !isOff(a)),
      };
      const off = accounts.filter(isOff);
      rec(`PORTAL   finance invoices=${result.invoices.length} credit_notes=${result.credit_notes.length} `
        + `outstanding=${(Number(result.totals.outstanding_paise) / 100).toFixed(2)} po=${result.spend_authorisations.length} carriers_receivables_off=${off.length}`);
      json(res, 200, result);
      return true;
    }

    /* ── the booking form's pick-lists ────────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/portal/reference') {
      const out = await asUser(sess, async (q) => ({
        name: sess.name,
        carriers: await relationships(q),
        // global reference data (locations_select_global, `using (true)`): not tenant data, and the
        // only table outside the projection this file reads directly.
        airports: (await q(`select id, location_code, city_name, state_province from public.locations
                             where is_active order by location_code`)).rows,
        modes: [{ value: 'air_a2a', label: 'Airport to airport' }, { value: 'air_d2d', label: 'Door to door' }],
        payment_modes: [{ value: 'prepaid', label: 'Prepaid' }, { value: 'to_be_billed', label: 'To be billed' }, { value: 'to_pay', label: 'To pay' }],
      }));
      rec(`PORTAL   reference carriers=${out.carriers.length} airports=${out.airports.length}`);
      json(res, 200, out);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`PORTAL   ${req.method} ${url.pathname} -> ${code} ${e.code}: ${String(e.message).slice(0, 90)}`);
    json(res, code, { error: e.code, message: e.message });
    return true;
  }
};
