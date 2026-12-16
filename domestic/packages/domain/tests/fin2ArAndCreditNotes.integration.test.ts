/**
 * FIN-10 / FIN-1B / P4 · the AR tracker, credit notes and the customer's finance view against the
 * real schema, as real authenticated sessions (RLS + has_permission in force, never service-role),
 * over the SEEDED demo tenant.
 *
 * Requires a clean-room database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB); skips loudly
 * otherwise. Everything runs inside one transaction that is rolled back, so the database is
 * unchanged afterwards and no other suite's fixtures move (nerv/SESSIONS.md rule 11).
 *
 * ── HOW THE ARITHMETIC IS CHECKED, AND WHY IT IS NOT CHECKED THE EASY WAY ───────────────────────
 * Every money figure asserted here is recomputed IN THIS FILE, in TypeScript, from the invoice
 * lines, the credit note lines and the receipt rows — never by running the same query the service
 * runs and comparing it to itself. Concretely:
 *   · ageing comes from Date arithmetic here, not from public.ar_ageing_bucket()
 *   · outstanding is face - credits - receipts summed here, not from invoice_outstanding_paise()
 *   · the submission status comes from the TypeScript twin in provisionService, whose inputs are
 *     five numbers this file already holds
 *   · the credit note's GST is recomputed with creditTaxedLines(), a pure function, and compared to
 *     what the service actually stored
 * A test that calls the same function twice proves the function is deterministic, which nobody
 * doubted. (rpt's suite makes the same argument in its own header; this is the same discipline.)
 *
 * FIXTURES · this file creates its OWN LRs, its OWN customer and its OWN PO inside the transaction.
 * It reads the seeded 001004-001009 states (its lane's block) and mutates none of them.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import {
  createProvisionService, ageingBucket, submissionStatus, ReceiptRefusedError,
  ProvisionPermissionDeniedError,
} from '../src/provisionService.js';
import {
  createCreditNoteService, creditTaxedLines, InvoiceNotCreditableError, NothingLeftToCreditError,
  CreditExceedsInvoiceError, InvalidCreditNoteStateError,
} from '../src/creditNoteService.js';
import { createInvoiceService } from '../src/invoiceService.js';
import { createDocumentService } from '../src/documentService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, meena: string, ravi: string;
let cust7: string, saId: string;
let lrA: string, lrB: string;
let invA: string, invB: string;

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
const provisionAsMeena = () => createProvisionService(runnerAs(meena));
const creditAsMeena = () => createCreditNoteService(runnerAs(meena));
const invoiceAsMeena = () => createInvoiceService(runnerAs(meena));
const docsAsMeena = () => createDocumentService(runnerAs(meena));
const n = (v: any) => Number(v ?? 0);

/** 'YYYY-MM-DD' for a DATE column, however node-pg hands it back. */
const iso = (v: unknown): string =>
  v instanceof Date ? v.toLocaleDateString('en-CA') : String(v).slice(0, 10);
const dayNumber = (isoDate: string) =>
  Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10)) / 86_400_000;

/**
 * Build an issued invoice for one LR, entirely inside the transaction. It is built the way the service
 * builds one: a DRAFT that takes its lines and its link, then ONE update that issues it. An issued invoice
 * is sealed in the database (TRZ-179, dom121), so inserting the header already issued and adding the lines
 * afterwards is the edit the seal refuses. The number, date and issued_at ride on the draft, which the
 * issued-shape check does not forbid.
 */
async function seedInvoice(lrId: string, number: string, daysAgo: number, freightPaise: number, mathadiPaise: number) {
  const dest = (await client.query(`select destination_state from public.house_records where id=$1`, [lrId])).rows[0].destination_state;
  const intra = dest === 'Tamil Nadu';
  const taxable = freightPaise;
  const tax = Math.round((freightPaise * 18) / 100);
  const cgst = intra ? Math.floor(tax / 2) : 0;
  const sgst = intra ? tax - Math.floor(tax / 2) : 0;
  const igst = intra ? 0 : tax;
  const grand = taxable + mathadiPaise + tax;
  const inv = (await client.query(
    `insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date,
       billing_customer_id, origin_state, destination_state, place_of_supply, gst_type,
       taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise,
       spend_authorisation_id, po_reference, issued_at)
     values ($1,'individual','draft',$2,'2026-27',(now() at time zone 'Asia/Kolkata')::date - $3::int,$4,'Tamil Nadu',$5,$5,$6,
             $7,$8,$9,$10,$11,$12,$13,$14,'PO-FIN2-TEST', now() - ($3::int || ' days')::interval)
     returning id`,
    [teamId, number, daysAgo, cust7, dest, intra ? 'cgst_sgst' : 'igst',
     taxable, mathadiPaise, cgst, sgst, igst, tax, grand, saId])).rows[0].id;
  // the SELL-SIDE charge lines the invoice is built from. Without them the LR could be reversed and
  // then not re-billed, and the re-bill is half of what a full credit note is for.
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
       quantity, unit, rate_paise, amount_paise, sac_code, is_disbursement)
     values ($1,$2,1,'FREIGHT','Air freight',1,'SHIPMENT',$3,$3,'996531',false)
     on conflict do nothing`, [teamId, lrId, freightPaise]);
  if (mathadiPaise > 0) {
    await client.query(
      `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description,
         quantity, unit, rate_paise, amount_paise, sac_code, is_disbursement)
       values ($1,$2,2,'MATHADI','Mathadi levy',1,'SHIPMENT',$3,$3,null,true)
       on conflict do nothing`, [teamId, lrId, mathadiPaise]);
  }
  await client.query(
    `insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, lr_charge_line_id, line_no, charge_code,
       description, sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct,
       cgst_paise, sgst_paise, igst_paise, line_total_paise)
     select $1,$2,$3,cl.id,1,'FREIGHT','Air freight','996531',1,'SHIPMENT',$4,$4,false,18,$5,$6,$7,$8
       from public.lr_charge_lines cl where cl.house_record_id = $3 and cl.charge_code = 'FREIGHT'`,
    [teamId, inv, lrId, freightPaise, cgst, sgst, igst, freightPaise + tax]);
  if (mathadiPaise > 0) {
    await client.query(
      `insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, lr_charge_line_id, line_no, charge_code,
         description, sac_code, quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct,
         cgst_paise, sgst_paise, igst_paise, line_total_paise)
       select $1,$2,$3,cl.id,2,'MATHADI','Mathadi levy',null,1,'SHIPMENT',$4,$4,true,0,0,0,0,$4
         from public.lr_charge_lines cl where cl.house_record_id = $3 and cl.charge_code = 'MATHADI'`,
      [teamId, inv, lrId, mathadiPaise]);
  }
  await client.query(`insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) values ($1,$2,$3)`,
    [teamId, inv, lrId]);
  // draw first, then issue: an invoice draws as it is issued (dom186 refuses a draw on an invoice that is already issued)
  await client.query(`select public.draw_down_spend_authorisation($1,$2,$3,$4,null,'system')`, [teamId, saId, inv, grand]);
  await client.query(`update public.customer_invoices set status='issued' where id=$1`, [inv]);
  await client.query(`update public.house_records set status='invoiced' where id=$1`, [lrId]);
  return inv;
}

d('FIN2 · provision and AR tracking, credit notes, and the customer finance view', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;
    ravi = (await client.query(`select user_id from public.field_personas where demo_username='ravi'`)).rows[0].user_id;
    cust7 = (await client.query(
      `select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C7'`, [teamId])).rows[0].id;

    // This suite's OWN blanket PO, so nothing it draws or reverses touches the balance the seed
    // established on PO-NP-2026-031 (which its own assertions below read). The seeded one has to
    // step aside FIRST: spend_authorisations_one_active_per_customer is a unique index, not a
    // preference, and inserting a second active PO for one customer is refused — which is exactly
    // the rule migration 017's reversal logic has to respect when it decides whether an exhausted
    // authorisation may come back. Rolled back with everything else.
    await client.query(`update public.spend_authorisations set status='superseded' where account_id=$1 and po_number='PO-NP-2026-031'`, [teamId]);
    saId = (await client.query(
      `insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
       values ($1,$2,'PO-FIN2-TEST',5000.00,(now() at time zone 'Asia/Kolkata')::date - 60,(now() at time zone 'Asia/Kolkata')::date + 300, 80)
       returning id`, [teamId, cust7])).rows[0].id;

    for (const [key, dest] of [['A', 'Karnataka'], ['B', 'Tamil Nadu']] as const) {
      const id = (await client.query(
        `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
           mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared,
           chargeable_weight, delivered_at, pod_received_at)
         values ($1,$2,$3,'Fin2 Fixture Consignor','Fin2 Fixture Consignee','air_d2d','to_be_billed','pod_received',
                 'Tamil Nadu',$4,2,80,80, now() - interval '9 days', now() - interval '8 days')
         returning id`, [teamId, `BLIS/MAA/26/99${key === 'A' ? '5001' : '5002'}`, cust7, dest])).rows[0].id;
      if (key === 'A') lrA = id; else lrB = id;
    }
    // A · inter-state, 40 days old, with a disbursement line · B · intra-state, 5 days old
    invA = await seedInvoice(lrA, 'FIN2/TEST/26-27/00001', 40, 200000, 10000);
    invB = await seedInvoice(lrB, 'FIN2/TEST/26-27/00002', 5, 150000, 0);
  }, 60_000);

  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  /* ═══════════════════════════════════ the route, over HTTP, as two different people */
  it('the AR register and the credit notes are a DESK surface: a customer principal gets 403, not an empty list', async () => {
    const base = process.env.TRIZEL_API_BASE;
    if (!base) return;                                  // no server in this invocation; the DB half above stands alone
    const H = { 'content-type': 'application/json', 'x-contract-version': '2' };
    const login = async (username: string, password: string) => {
      const r = await fetch(`${base}/auth/login`, { method: 'POST', headers: H, body: JSON.stringify({ username, password }) });
      return (await r.json() as any).access_token as string;
    };
    const financeToken = await login('meena', 'invoice');
    const customerToken = await login('nilgiri', 'nilgiri');
    const get = (path: string, token: string) =>
      fetch(`${base}${path}`, { headers: { ...H, authorization: `Bearer ${token}` } });

    // Measured before the gate existed: the customer got 200 and an empty list, because its session's
    // account_id is its OWN account and RLS quite correctly returned nothing from it. Empty is not
    // the same answer as refused: "no rows on your side of a tenant boundary" reads exactly like
    // "you have no outstanding invoices".
    // /fin/invoices is TRZ-FIN's file, not this lane's, and was left open when this gate was added
    // here: measured, a customer got 200 {"invoices":[]} from it. The claim this test makes is about
    // the SURFACE — every staff finance door — not about one lane's file, so it is asserted here
    // rather than left to the file that happens to own each route.
    for (const path of ['/fin/provision', '/fin/provision/summary', '/fin/credit-notes', '/fin/invoices']) {
      expect((await get(path, customerToken)).status, `${path} as a customer principal`).toBe(403);
      expect((await get(path, financeToken)).status, `${path} as the finance seat`).toBe(200);
    }
    // The write path walked THROUGH the permission check as a customer — `customer` holds
    // invoices.create — and stopped only because RLS found no LR, which is data absence standing in
    // for authorisation. A 404 here would mean the gate is off and the tenant boundary is the only
    // thing left.
    const postInvoice = (token: string) =>
      fetch(`${base}/fin/invoices`, {
        method: 'POST', headers: { ...H, authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind: 'individual', lr_id: '00000000-0000-4000-8000-000000000000' }),
      });
    expect((await postInvoice(customerToken)).status, 'POST /fin/invoices as a customer principal').toBe(403);
    expect((await postInvoice(financeToken)).status, 'the same probe as the finance seat: refused by RLS, not by the door').toBe(404);
    // and the customer's own door is open to the customer, which is the other half of the claim
    expect((await get('/portal/finance', customerToken)).status).toBe(200);
    // This test is declared FIRST on purpose. /portal/finance refreshes the caller's projection, and
    // the tests below write portal_* rows for the same customer inside this suite's open, uncommitted
    // transaction. Run this afterwards and the HTTP request blocks on those row locks until vitest's
    // timeout — which is what happened the first time it was written at the bottom of the file.
  }, 30_000);

  /* ═══════════════════════════════════════════════ the tracker appears by itself */
  it('every issued invoice has a tracker row, opened PENDING, created by nothing this test wrote', async () => {
    const svc = provisionAsMeena();
    const a = await svc.get(teamId, invA);
    expect(a.submission_state).toBe('pending');
    expect(a.submission_status).toBe('PENDING');
    expect(a.submission_date).toBeNull();
    expect(a.payment_date).toBeNull();
    // due_date is the configured term, resolved once at issue. DEMO-C7 carries ar.credit_days = 45.
    expect(dayNumber(iso(a.due_date)) - dayNumber(iso(a.invoice_date))).toBe(45);
    expect(a.credit_days).toBe(45);
  });

  it('ageing and outstanding are computed in this test from the invoice, the credits and the receipts', async () => {
    const svc = provisionAsMeena();
    const istToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    for (const invoiceId of [invA, invB]) {
      const row = await svc.get(teamId, invoiceId);

      // recomputed HERE, from the rows, without calling anything the service calls
      const lines = (await client.query(
        `select taxable_paise, cgst_paise, sgst_paise, igst_paise from public.customer_invoice_lines where customer_invoice_id=$1`,
        [invoiceId])).rows;
      const face = lines.reduce((s, l) => s + n(l.taxable_paise) + n(l.cgst_paise) + n(l.sgst_paise) + n(l.igst_paise), 0);
      const credits = (await client.query(
        `select grand_total_paise from public.credit_notes where customer_invoice_id=$1 and status='issued'`, [invoiceId])).rows
        .reduce((s, c) => s + n(c.grand_total_paise), 0);
      const receipts = (await client.query(
        `select direction, amount_paise from public.invoice_receipts where customer_invoice_id=$1`, [invoiceId])).rows
        .reduce((s, r) => s + (r.direction === 'receipt' ? n(r.amount_paise) : -n(r.amount_paise)), 0);
      const days = Math.max(0, dayNumber(istToday) - dayNumber(iso(row.invoice_date)));

      expect(n(row.grand_total_paise), 'the invoice header ties to the sum of its lines').toBe(face);
      expect(n(row.outstanding_paise)).toBe(Math.max(0, face - credits - receipts));
      expect(row.days_outstanding).toBe(days);
      expect(row.ageing_bucket).toBe(ageingBucket(days));
      expect(row.submission_status).toBe(submissionStatus({
        invoiceStatus: row.invoice_status, submissionState: row.submission_state,
        grandTotalPaise: face, creditedPaise: credits, paidPaise: receipts,
      }));
    }
  });

  it('the PO figures beside each invoice are the ledger\'s, summed here, not a second balance', async () => {
    const svc = provisionAsMeena();
    const row = await svc.get(teamId, invA);
    const ledger = (await client.query(
      `select direction, amount_paise from public.spend_drawdown_ledger where spend_authorisation_id=$1`, [saId])).rows;
    const drawn = ledger.reduce((s, l) => s + (l.direction === 'draw' ? n(l.amount_paise) : -n(l.amount_paise)), 0);
    const authorised = n((await client.query(
      `select round(authorised_amount*100)::bigint as p from public.spend_authorisations where id=$1`, [saId])).rows[0].p);
    expect(n(row.po_authorised_paise)).toBe(authorised);
    expect(n(row.po_consumed_paise)).toBe(drawn);
    expect(n(row.po_remaining_paise)).toBe(authorised - drawn);
  });

  /* ═══════════════════════════════════════════════ submission and courier */
  it('recording submission moves the status; recording courier moves it again; neither can be typed in', async () => {
    const svc = provisionAsMeena();
    expect(Object.keys(svc)).not.toContain('setStatus');

    const after = await svc.recordSubmission({ accountId: teamId, invoiceId: invA, reference: 'AP/2026/9001' });
    expect(after.submission_state).toBe('submitted');
    expect(after.submission_status).toBe('SUBMITTED');
    expect(after.submission_reference).toBe('AP/2026/9001');

    const couriered = await svc.recordCourier({ accountId: teamId, invoiceId: invA, vendor: 'Blue Dart', reference: 'BD/998877' });
    expect(couriered.submission_state).toBe('couriered');
    expect(couriered.submission_status).toBe('COURIERED');
    expect(couriered.courier_reference).toBe('BD/998877');
    // and the earlier submission date survives: couriering does not overwrite the act before it
    expect(couriered.submission_date).toBe(after.submission_date);
  });

  it('an act cannot be dated before the invoice it is an act on', async () => {
    const svc = provisionAsMeena();
    const row = await svc.get(teamId, invB);
    const before = new Date(dayNumber(iso(row.invoice_date)) * 86_400_000 - 86_400_000).toISOString().slice(0, 10);
    await expect(svc.recordSubmission({ accountId: teamId, invoiceId: invB, submissionDate: before }))
      .rejects.toThrow(/cannot have been submitted/);
  });

  /* ═══════════════════════════════════════════════ receipts */
  it('partial payment is representable, and the invoice ages on what is still owed', async () => {
    const svc = provisionAsMeena();
    const face = n((await svc.get(teamId, invA)).grand_total_paise);
    const first = Math.floor(face / 4);

    const r1 = await svc.recordReceipt({ accountId: teamId, invoiceId: invA, amountPaise: first, method: 'neft', reference: 'UTR/1' });
    expect(n(r1.entry.paid_paise)).toBe(first);
    expect(n(r1.entry.outstanding_paise)).toBe(face - first);
    expect(r1.entry.submission_status).toBe('COURIERED');   // part paid is NOT paid
    expect(r1.entry.payment_date).toBeNull();

    const r2 = await svc.recordReceipt({ accountId: teamId, invoiceId: invA, amountPaise: first, method: 'rtgs', reference: 'UTR/2' });
    expect(n(r2.entry.paid_paise)).toBe(2 * first);
    expect(n(r2.entry.outstanding_paise)).toBe(face - 2 * first);
    expect((await svc.receipts(teamId, invA)).length).toBe(2);
  });

  it('a receipt larger than what is owed is refused by the database, not rounded away', async () => {
    const svc = provisionAsMeena();
    const owed = n((await svc.get(teamId, invA)).outstanding_paise);
    await expect(svc.recordReceipt({ accountId: teamId, invoiceId: invA, amountPaise: owed + 1, method: 'neft' }))
      .rejects.toBeInstanceOf(ReceiptRefusedError);
    // and the balance is exactly as it was: the refusal changed nothing
    expect(n((await svc.get(teamId, invA)).outstanding_paise)).toBe(owed);
  });

  it('a bounced cheque is a reversal row; the receipt it reverses is untouched', async () => {
    const svc = provisionAsMeena();
    const before = await svc.get(teamId, invA);
    const rev = await svc.reverseReceipt({ accountId: teamId, invoiceId: invA, amountPaise: 1000, method: 'cheque', reference: 'CHQ/BOUNCE' });
    expect(n(rev.entry.paid_paise)).toBe(n(before.paid_paise) - 1000);
    expect(n(rev.entry.outstanding_paise)).toBe(n(before.outstanding_paise) + 1000);
    const rows = await svc.receipts(teamId, invA);
    expect(rows.filter((r: any) => r.direction === 'reversal').length).toBe(1);
    expect(rows.filter((r: any) => r.direction === 'receipt').length).toBe(2);   // both originals still there
  });

  it('paying the balance settles it, and PAID appears without anyone setting it', async () => {
    const svc = provisionAsMeena();
    const owed = n((await svc.get(teamId, invA)).outstanding_paise);
    const out = await svc.recordReceipt({ accountId: teamId, invoiceId: invA, amountPaise: owed, method: 'neft', reference: 'UTR/FINAL' });
    expect(n(out.entry.outstanding_paise)).toBe(0);
    expect(out.entry.submission_status).toBe('PAID');
    expect(out.entry.payment_date).not.toBeNull();
    const settled = (await client.query(
      `select count(*)::int as c from public.domain_events where entity_id=$1 and event_type='INVOICE_SETTLED'`, [invA])).rows[0].c;
    expect(settled).toBe(1);
  });

  it('a driver cannot read the AR register or record a receipt', async () => {
    const asRavi = createProvisionService(runnerAs(ravi));
    await expect(asRavi.register(teamId)).rejects.toBeInstanceOf(ProvisionPermissionDeniedError);
    await expect(asRavi.recordReceipt({ accountId: teamId, invoiceId: invB, amountPaise: 1, method: 'cash' }))
      .rejects.toBeInstanceOf(ProvisionPermissionDeniedError);
  });

  /* ═══════════════════════════════════════════════ credit notes */
  it('a partial credit note reverses GST at the rate the invoice line carried, recomputed here', async () => {
    const svc = creditAsMeena();
    const invoice = (await client.query(
      `select origin_state, destination_state, gst_type::text as gst_type from public.customer_invoices where id=$1`, [invB])).rows[0];
    const creditable = await svc.creditable(teamId, invB);
    const freight = creditable.lines.find((l: any) => l.charge_code === 'FREIGHT')!;
    const amount = 50000;

    const expected = creditTaxedLines(
      [{ invoice_line_id: freight.invoice_line_id, house_record_id: freight.house_record_id, line_no: freight.line_no,
         charge_code: freight.charge_code, description: freight.description, sac_code: freight.sac_code,
         quantity: freight.quantity, unit: freight.unit, is_disbursement: freight.is_disbursement,
         gst_rate_pct: freight.gst_rate_pct, taxable_paise: amount }],
      invoice.origin_state, invoice.destination_state);

    const cn = await svc.generatePartial({
      accountId: teamId, customerInvoiceId: invB, reasonCode: 'rate_error', reason: 'Freight re-rated after audit',
      lines: [{ invoiceLineId: freight.invoice_line_id, taxablePaise: amount }],
    });

    expect(cn.scope).toBe('partial');
    expect(cn.gst_type, 'the credit note mirrors the invoice, it does not re-decide').toBe(invoice.gst_type);
    expect(cn.taxable_paise).toBe(expected.totals.taxable_paise);
    expect(cn.cgst_paise).toBe(expected.totals.cgst_paise);
    expect(cn.sgst_paise).toBe(expected.totals.sgst_paise);
    expect(cn.igst_paise).toBe(expected.totals.igst_paise);
    expect(cn.grand_total_paise).toBe(expected.totals.grand_total_paise);
    // B is intra-state, so the reversal must be CGST+SGST and not a paisa of IGST
    expect(invoice.gst_type).toBe('cgst_sgst');
    expect(cn.cgst_paise + cn.sgst_paise).toBe(Math.round((amount * 18) / 100));
    expect(cn.igst_paise).toBe(0);

    const issued = await svc.issue({ accountId: teamId, creditNoteId: cn.id });
    expect(issued.credit_note.credit_note_number).toMatch(/^BLC\/26-27\/\d{6}$/);
    expect(issued.credit_note.credit_note_number).not.toMatch(/INV/);
  });

  it('the credit note takes a number from its OWN series, leaving the invoice series untouched', async () => {
    const before = (await client.query(
      `select last_seq from public.invoice_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0];
    const seq = (await client.query(
      `select last_seq from public.credit_note_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0];
    expect(n(seq.last_seq)).toBeGreaterThan(0);
    const after = (await client.query(
      `select last_seq from public.invoice_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0];
    expect(after?.last_seq ?? null).toEqual(before?.last_seq ?? null);
  });

  it('crediting more than a line was invoiced for is refused, cumulatively', async () => {
    const svc = creditAsMeena();
    const creditable = await svc.creditable(teamId, invB);
    const freight = creditable.lines.find((l: any) => l.charge_code === 'FREIGHT')!;
    expect(freight.credited_paise).toBe(50000);
    expect(freight.remaining_paise).toBe(freight.invoiced_paise - 50000);
    await expect(svc.generatePartial({
      accountId: teamId, customerInvoiceId: invB, reasonCode: 'rate_error',
      lines: [{ invoiceLineId: freight.invoice_line_id, taxablePaise: freight.remaining_paise + 1 }],
    })).rejects.toBeInstanceOf(CreditExceedsInvoiceError);
  });

  it('a full credit note restores the PO balance, capped at what the invoice drew, and reactivates nothing it should not', async () => {
    const svc = creditAsMeena();
    const balanceBefore = n((await client.query(
      `select public.spend_authorisation_balance_paise($1) as b`, [saId])).rows[0].b);
    const drawnByA = n((await client.query(`select public.invoice_net_drawn_paise($1) as d`, [invA])).rows[0].d);

    const cn = await svc.generateFull({
      accountId: teamId, customerInvoiceId: invA, reasonCode: 'service_not_rendered',
      reason: 'Consignment returned undelivered',
    });
    expect(cn.scope).toBe('full');
    const out = await svc.issue({ accountId: teamId, creditNoteId: cn.id });

    const balanceAfter = n((await client.query(
      `select public.spend_authorisation_balance_paise($1) as b`, [saId])).rows[0].b);
    // computed here: the reversal is the credit note's grand total (drawdown_basis = grand_total),
    // capped by what this invoice actually drew
    const expectedReversal = Math.min(cn.grand_total_paise, drawnByA);
    expect(n(out.credit_note.drawdown_reversed_paise)).toBe(expectedReversal);
    expect(balanceAfter).toBe(balanceBefore + expectedReversal);
    expect(out.drawdown_reversal.direction ?? 'reverse').toBe('reverse');

    // the ledger row is an APPEND, not an edit: the original draw is still there, unchanged
    const ledger = (await client.query(
      `select direction, amount_paise from public.spend_drawdown_ledger where customer_invoice_id=$1 order by created_at`, [invA])).rows;
    expect(ledger.map((l: any) => l.direction)).toEqual(['draw', 'reverse']);
    expect(n(ledger[0].amount_paise)).toBe(drawnByA);
  });

  it('and it leaves the invoice CREDITED, owing nothing, with its shipment list intact and the LR billable again', async () => {
    const provision = provisionAsMeena();
    const row = await provision.get(teamId, invA);
    expect(row.submission_status).toBe('CREDITED');
    expect(n(row.outstanding_paise)).toBe(0);
    // A full reversal credits the whole SUPPLY, not the unpaid part of it. This invoice had already
    // been settled in the test above, so it is now credited in full AND paid in full: the customer
    // is in credit and is owed a refund, which is a payment question and not an invoice status. The
    // tracker says CREDITED and owes nothing, which is exactly right, and it does not invent a word
    // for the refund it has no business tracking.
    expect(n(row.credited_paise)).toBe(n(row.grand_total_paise));
    expect(n(row.paid_paise)).toBe(n(row.grand_total_paise));

    // the invoice still knows which shipment it billed — a six-year record has to
    expect(row.lr_numbers).toContain('BLIS/MAA/26/995001');
    const links = (await client.query(
      `select released_at is not null as released from public.invoice_lr_links where customer_invoice_id=$1`, [invA])).rows;
    expect(links.length).toBe(1);
    expect(links[0].released).toBe(true);

    // and the LR is out of `invoiced` and can be billed again
    const lr = (await client.query(`select status::text as status from public.house_records where id=$1`, [lrA])).rows[0];
    expect(lr.status).toBe('pod_received');
    const draft = await invoiceAsMeena().generateIndividual({ accountId: teamId, lrId: lrA });
    expect(draft.status).toBe('draft');
    expect(draft.lrs.map((l: any) => l.lr_number)).toEqual(['BLIS/MAA/26/995001']);
  });

  /* ═══════════════════════════════════════════════ the customer's credit balance (finance audit A2 P0-4) */
  /**
   * Outstanding is floored at zero (dom018) and keeps that meaning. Money the customer has paid
   * beyond what stands owed is therefore invisible in it: a credit note on a paid invoice shows the
   * invoice as settled and nothing records that the customer is OWED. invoice_credit_balance_paise()
   * is that figure, derived (paid + credited - face, never below zero, issued invoices only). There is
   * no refund document, so it is information, not a payable. Every figure below is recomputed here
   * from the receipt and credit note rows, not by calling the function being tested.
   */
  const owedBack = async (invoiceId: string) => {
    const face = n((await client.query(`select grand_total_paise from public.customer_invoices where id=$1`, [invoiceId])).rows[0].grand_total_paise);
    const credits = (await client.query(
      `select grand_total_paise from public.credit_notes where customer_invoice_id=$1 and status='issued'`, [invoiceId])).rows
      .reduce((a, c) => a + n(c.grand_total_paise), 0);
    const paid = (await client.query(
      `select direction, amount_paise from public.invoice_receipts where customer_invoice_id=$1`, [invoiceId])).rows
      .reduce((a, r) => a + (r.direction === 'receipt' ? n(r.amount_paise) : -n(r.amount_paise)), 0);
    return { face, credits, paid, balance: Math.max(0, paid + credits - face), outstanding: Math.max(0, face - credits - paid) };
  };
  // behind a savepoint: a failing call (the function not existing yet) must fail THIS test and not poison the transaction every later test shares
  const creditBalanceFn = async (invoiceId: string) => {
    await client.query('savepoint credit_balance_fn');
    try {
      const r = await client.query(`select public.invoice_credit_balance_paise($1) as b`, [invoiceId]);
      await client.query('release savepoint credit_balance_fn');
      return n(r.rows[0].b);
    } catch (e) { await client.query('rollback to savepoint credit_balance_fn'); throw e; }
  };

  it('a PAID invoice that is then credited in full owes nothing, and the customer is in credit by exactly what was paid', async () => {
    // invA was settled by the receipts above and reversed in full by the credit note two tests up
    const row = await provisionAsMeena().get(teamId, invA);
    const m = await owedBack(invA);
    expect(m.paid, 'the fixture really was paid').toBeGreaterThan(0);
    expect(n(row.outstanding_paise), 'outstanding keeps its meaning: nothing is owed BY the customer').toBe(0);
    expect(m.outstanding).toBe(0);
    expect(n(row.credit_balance_paise), 'the AR register carries what is owed TO the customer').toBe(m.balance);
    expect(n(row.credit_balance_paise)).toBe(m.paid);
    expect(await creditBalanceFn(invA)).toBe(m.paid);
  });

  it('paid, then credited in part: outstanding stays 0 and the balance is paid + credited - face, and it moves with a reversed receipt', async () => {
    const lrD = (await client.query(
      `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
         mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared,
         chargeable_weight, delivered_at, pod_received_at)
       values ($1,'BLIS/MAA/26/995004',$2,'C','C','air_d2d','to_be_billed','pod_received','Tamil Nadu','Karnataka',1,10,10,
               now() - interval '3 days', now() - interval '2 days') returning id`, [teamId, cust7])).rows[0].id;
    const invD = await seedInvoice(lrD, 'FIN2/TEST/26-27/00004', 2, 60000, 0);
    const provision = provisionAsMeena();
    const face = n((await provision.get(teamId, invD)).grand_total_paise);
    expect(await creditBalanceFn(invD), 'a fresh unpaid invoice is nobody\'s credit').toBe(0);

    await provision.recordReceipt({ accountId: teamId, invoiceId: invD, amountPaise: face, method: 'neft', reference: 'UTR/CB1' });
    let m = await owedBack(invD);
    expect(m.balance, 'paid exactly the face value: nothing over').toBe(0);

    const credit = creditAsMeena();
    const freight = (await credit.creditable(teamId, invD)).lines.find((l: any) => l.charge_code === 'FREIGHT')!;
    const cn = await credit.generatePartial({ accountId: teamId, customerInvoiceId: invD, reasonCode: 'rate_error', reason: 'credit balance fixture',
      lines: [{ invoiceLineId: freight.invoice_line_id, taxablePaise: 20000 }] });
    await credit.issue({ accountId: teamId, creditNoteId: cn.id });

    m = await owedBack(invD);
    expect(m.credits).toBe(23600);                                   // 20000 + 18% GST, worked out here
    expect(m.balance).toBe(23600);                                   // paid the full face, credited 23600
    const row = await provision.get(teamId, invD);
    expect(n(row.outstanding_paise)).toBe(0);
    expect(n(row.credit_balance_paise)).toBe(23600);
    expect(await creditBalanceFn(invD)).toBe(23600);

    // a bounced cheque takes 10000 of the payment back: the customer is in credit by 10000 less
    await provision.reverseReceipt({ accountId: teamId, invoiceId: invD, amountPaise: 10000, method: 'cheque', reference: 'CHQ/CB' });
    m = await owedBack(invD);
    expect(m.balance).toBe(13600);
    expect(n((await provision.get(teamId, invD)).credit_balance_paise)).toBe(13600);
    expect(n((await provision.get(teamId, invD)).outstanding_paise)).toBe(0);

    // the balance is not a second cap on the receipt guard: the service still refuses an overpayment
    await expect(provision.recordReceipt({ accountId: teamId, invoiceId: invD, amountPaise: 20000, method: 'neft' }))
      .rejects.toBeInstanceOf(ReceiptRefusedError);
  });

  it('credit without payment is not a balance: an unpaid invoice reversed in full owes nothing and is owed nothing, and a draft or cancelled one has none', async () => {
    const lrE = (await client.query(
      `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
         mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared,
         chargeable_weight, delivered_at, pod_received_at)
       values ($1,'BLIS/MAA/26/995005',$2,'C','C','air_d2d','to_be_billed','pod_received','Tamil Nadu','Karnataka',1,10,10,
               now() - interval '3 days', now() - interval '2 days') returning id`, [teamId, cust7])).rows[0].id;
    const invE = await seedInvoice(lrE, 'FIN2/TEST/26-27/00005', 2, 40000, 0);
    const credit = creditAsMeena();
    await credit.issue({ accountId: teamId, creditNoteId: (await credit.generateFull({ accountId: teamId, customerInvoiceId: invE, reasonCode: 'other' })).id });

    const row = await provisionAsMeena().get(teamId, invE);
    expect(row.submission_status).toBe('CREDITED');
    expect(n(row.outstanding_paise)).toBe(0);
    expect(n(row.credit_balance_paise)).toBe(0);
    expect(await creditBalanceFn(invE)).toBe(0);

    const draft = (await client.query(
      `insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type)
       values ($1,'individual','draft',$2,'Tamil Nadu','Karnataka','Karnataka','igst') returning id`, [teamId, cust7])).rows[0].id;
    expect(await creditBalanceFn(draft)).toBe(0);
  });

  it('the register summary totals the credit balances it shows, without touching the outstanding total', async () => {
    const provision = provisionAsMeena();
    const all = await provision.register(teamId);
    const owing = all.filter((r: any) => n(r.credit_balance_paise) > 0);
    expect(owing.length, 'invA and the part-credited invoice').toBeGreaterThanOrEqual(2);
    for (const r of all) {
      // every row obeys the identity, and the two figures are never both non-zero
      expect(n(r.credit_balance_paise)).toBe(r.invoice_status === 'issued' ? Math.max(0, n(r.paid_paise) + n(r.credited_paise) - n(r.grand_total_paise)) : 0);
      expect(n(r.credit_balance_paise) > 0 && n(r.outstanding_paise) > 0).toBe(false);
    }
    const summary = await provision.summary(teamId);
    expect(summary.totals.credit_balance_paise).toBe(owing.reduce((a: number, r: any) => a + n(r.credit_balance_paise), 0));
    expect(summary.totals.credit_balance_invoice_count).toBe(owing.length);
    // outstanding is untouched by any of this: still the sum of what the customer owes
    const outstandingRows = await provision.register(teamId, { outstandingOnly: true });
    expect(summary.totals.outstanding_paise).toBe(outstandingRows.reduce((a: number, r: any) => a + n(r.outstanding_paise), 0));
  });

  it('a stored tax-invoice copy stops being downloadable the moment the invoice is reversed in full', async () => {
    // a copy exists for the OTHER invoice's LR, so the assertion has something to withdraw
    const docs = docsAsMeena();
    const stored = await docs.generateTaxInvoice(teamId, invB);
    expect(stored.length).toBe(1);
    const before = (await client.query(
      `select withdrawn_at from public.lr_documents where id=$1`, [stored[0]!.id])).rows[0];
    expect(before.withdrawn_at).toBeNull();

    const svc = creditAsMeena();
    const cn = await svc.generateFull({ accountId: teamId, customerInvoiceId: invB, reasonCode: 'duplicate_invoice' });
    const out = await svc.issue({ accountId: teamId, creditNoteId: cn.id });
    expect(out.documents_withdrawn).toBe(1);

    const after = (await client.query(
      `select withdrawn_at, withdrawn_reason, byte_size from public.lr_documents where id=$1`, [stored[0]!.id])).rows[0];
    expect(after.withdrawn_at).not.toBeNull();
    expect(after.withdrawn_reason).toContain(out.credit_note.credit_note_number);
    // WITHDRAWN, NOT DELETED: the statutory record survives, only its reachability ends
    expect(n(after.byte_size)).toBeGreaterThan(0);
  });

  it('an issued invoice cannot be cancelled, and the refusal names the credit note', async () => {
    // through the savepoint runner, because an unguarded raw statement that raises would abort the
    // whole transaction and take every later test with it — which is what happened the first time
    const asMeena = runnerAs(meena);
    await expect(asMeena(`update public.customer_invoices set status='cancelled' where id=$1`, [invB]))
      .rejects.toMatchObject({ code: 'FN006' });
    await expect(creditAsMeena().generateFull({ accountId: teamId, customerInvoiceId: invB, reasonCode: 'other' }))
      .rejects.toBeInstanceOf(NothingLeftToCreditError);
  });

  it('a draft invoice cannot be credited, and a draft credit note can be discarded', async () => {
    const svc = creditAsMeena();
    const draft = (await client.query(
      `insert into public.customer_invoices (account_id, kind, status, billing_customer_id, origin_state, destination_state, place_of_supply, gst_type)
       values ($1,'individual','draft',$2,'Tamil Nadu','Karnataka','Karnataka','igst') returning id`, [teamId, cust7])).rows[0].id;
    await expect(svc.generateFull({ accountId: teamId, customerInvoiceId: draft, reasonCode: 'other' }))
      .rejects.toBeInstanceOf(InvoiceNotCreditableError);

    // a fresh invoice to draft a credit note against, then discard
    const lrC = (await client.query(
      `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
         mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared,
         chargeable_weight, delivered_at, pod_received_at)
       values ($1,'BLIS/MAA/26/995003',$2,'C','C','air_d2d','to_be_billed','pod_received','Tamil Nadu','Karnataka',1,10,10,
               now() - interval '3 days', now() - interval '2 days') returning id`, [teamId, cust7])).rows[0].id;
    const invC = await seedInvoice(lrC, 'FIN2/TEST/26-27/00003', 2, 40000, 0);
    const cn = await svc.generateFull({ accountId: teamId, customerInvoiceId: invC, reasonCode: 'other' });
    const cancelled = await svc.cancelDraft(teamId, cn.id, 'raised in error');
    expect(cancelled.status).toBe('cancelled');
    await expect(svc.issue({ accountId: teamId, creditNoteId: cn.id })).rejects.toBeInstanceOf(InvalidCreditNoteStateError);
    // and a cancelled credit note credits nothing
    expect(n((await client.query(`select public.invoice_credited_paise($1) as c`, [invC])).rows[0].c)).toBe(0);
  });

  /* ═══════════════════════════════════════════════ the register, and its summary */
  it('the register totals describe exactly the rows beneath them', async () => {
    const svc = provisionAsMeena();
    const rows = await svc.register(teamId, { outstandingOnly: true });
    const summary = await svc.summary(teamId);
    const computedHere = rows.reduce((s: number, r: any) => s + n(r.outstanding_paise), 0);
    expect(summary.totals.outstanding_paise).toBe(computedHere);
    expect(summary.totals.invoice_count).toBe(rows.length);
    for (const bucket of summary.ageing) {
      const mine = rows.filter((r: any) => r.ageing_bucket === bucket.ageing_bucket);
      expect(bucket.invoice_count).toBe(mine.length);
      expect(bucket.outstanding_paise).toBe(mine.reduce((s: number, r: any) => s + n(r.outstanding_paise), 0));
    }
  });

  it('the seeded demo reaches every state of the client\'s own vocabulary', async () => {
    const svc = provisionAsMeena();
    const seeded = (await svc.register(teamId, { customerId: cust7 }))
      .filter((r: any) => String(r.invoice_number).startsWith('BLI/26-27/0090'));
    const states = new Set(seeded.map((r: any) => r.submission_status));
    // client scope §15.1 named four; CREDITED is the fifth, which its tracker had no word for
    for (const s of ['SUBMITTED', 'COURIERED', 'PAID', 'CREDITED']) {
      expect(states, `${s} must be reachable in the demo`).toContain(s);
    }
    const partPaid = seeded.find((r: any) => r.invoice_number === 'BLI/26-27/009009')!;
    expect(n(partPaid.paid_paise)).toBeGreaterThan(0);
    expect(n(partPaid.outstanding_paise)).toBeGreaterThan(0);
    expect(partPaid.submission_status).toBe('SUBMITTED');
  });

  /* ═══════════════════════════════════════════════ P4 · the customer's own view */
  it('the customer reads its own money and cannot reach a cost', async () => {
    const nilgiri = (await client.query(`select user_id from public.field_personas where demo_username='nilgiri'`)).rows[0].user_id;
    const asCustomer = runnerAs(nilgiri);
    const rel = (await client.query(`select id from public.customer_relationships where id=$1`, [cust7])).rows[0].id;
    await asCustomer(`select public.refresh_portal_projection($1)`, [rel]);

    const invoices = (await asCustomer(`select * from public.portal_invoices order by invoice_number`, [])).rows;
    expect(invoices.length).toBeGreaterThan(0);

    // every figure matches the carrier's own invoice row, read here as the carrier
    for (const pi of invoices) {
      const src = (await client.query(
        `select grand_total_paise, invoice_number from public.customer_invoices where id=$1`, [pi.source_customer_invoice_id])).rows[0];
      expect(n(pi.invoice_total_paise)).toBe(n(src.grand_total_paise));
      expect(pi.invoice_number).toBe(src.invoice_number);
      expect(n(pi.outstanding_paise)).toBe(Math.max(0, n(pi.invoice_total_paise) - n(pi.credited_paise) - n(pi.paid_paise)));
      // what the customer has paid beyond what stands owed is the customer's money, and the portal says so
      expect(n(pi.credit_balance_paise), `${pi.invoice_number} credit balance`)
        .toBe(Math.max(0, n(pi.paid_paise) + n(pi.credited_paise) - n(pi.invoice_total_paise)));
    }
    expect(invoices.some((pi: any) => n(pi.credit_balance_paise) > 0), 'the fixture must include an invoice the customer is in credit on').toBe(true);

    // and none of the carrier's own tables answers
    for (const rel2 of ['lr_cost_lines', 'lr_charge_lines', 'customer_invoices', 'credit_notes',
      'invoice_receipts', 'provision_entries', 'ar_provision_register']) {
      const c = (await asCustomer(`select count(*)::int as c from public.${rel2}`, [])).rows[0].c;
      expect(c, `${rel2} must be empty for a customer session`).toBe(0);
    }
    // the control: the same probe as the carrier's own finance seat DOES find rows
    const asMeenaProbe = runnerAs(meena);
    expect((await asMeenaProbe(`select count(*)::int as c from public.lr_cost_lines`, [])).rows[0].c).toBeGreaterThan(0);
    expect((await asMeenaProbe(`select count(*)::int as c from public.ar_provision_register`, [])).rows[0].c).toBeGreaterThan(0);
  });

  it('the customer sees the credit note beside the invoice, and the PO balance the ledger says', async () => {
    const nilgiri = (await client.query(`select user_id from public.field_personas where demo_username='nilgiri'`)).rows[0].user_id;
    const asCustomer = runnerAs(nilgiri);
    const notes = (await asCustomer(`select * from public.portal_credit_notes`, [])).rows;
    expect(notes.length).toBeGreaterThan(0);
    for (const cn of notes) {
      const src = (await client.query(
        `select grand_total_paise, credit_note_number, customer_invoice_id from public.credit_notes where id=$1`,
        [cn.source_credit_note_id])).rows[0];
      expect(n(cn.credit_total_paise)).toBe(n(src.grand_total_paise));
      expect(cn.credit_note_number).toBe(src.credit_note_number);
    }
    const pos = (await asCustomer(`select * from public.portal_spend_authorisations`, [])).rows;
    for (const po of pos) {
      const remaining = n((await client.query(
        `select public.spend_authorisation_balance_paise($1) as b`, [po.source_spend_authorisation_id])).rows[0].b);
      expect(n(po.remaining_paise), `${po.po_number} remaining is the LEDGER's number`).toBe(remaining);
      expect(n(po.consumed_paise)).toBe(n(po.authorised_paise) - remaining);
    }
  });

  it('a credit note renders through the invoice template and carries the placeholder banner', async () => {
    const svc = creditAsMeena();
    const cn = (await svc.list(teamId, { status: 'issued' }))[0]!;
    const preview = await docsAsMeena().previewCreditNote(teamId, cn.id);
    expect(preview.html).toContain('CREDIT NOTE');
    expect(preview.html).toContain('Issued against');
    expect(preview.html).toContain(cn.against_invoice_number);
    expect(preview.html).toContain('section 34');
    // the footer is for the customer's finance team: no assumption id, config key or migration number
    for (const code of [/ASM-\d/, /gst\.gsp/, /migration \d/i, /FN0\d\d/, /docs\/\d/]) {
      expect(preview.html, String(code)).not.toMatch(code);
    }
    // supplier.identifiers_verified is false on the demo tenant, so the same banner the tax invoice
    // carries must be on this page too — it is the same page() call, and this asserts that it is
    expect(preview.identifiers_verified).toBe(false);
    expect(preview.html).toContain('placeholder-strip');
    expect(preview.html).toContain('demonstration credit note');
  });
});
