/**
 * The ISSUE-time half of the GST 16-character rule (CGST Rule 46(b), e-invoice portal). A stored format can be old and longer than
 * the limit (reads must still load it), and a sequence can outgrow its zero pad; either way a number that could not be filed must
 * never be ISSUED. The services (invoiceService.issue, creditNoteService.issue) assign the number inside the issuing transaction
 * and refuse a non-compliant one with NonCompliantDocumentNumberError, so nothing is issued and nothing is half done.
 *
 * One transaction, rolled back, as a real finance seat. Requires TRIZEL_TEST_DB and the seeded demo tenant.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import type { QueryRunner } from '../src/spendAuthService.js';
import { createInvoiceService } from '../src/invoiceService.js';
import { createCreditNoteService } from '../src/creditNoteService.js';
import { NonCompliantDocumentNumberError } from '../src/invoiceNumber.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId = '', meena = '';
let seq = 0;

function runnerAs(uid: string): QueryRunner {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try { const r = await client.query(sql, params as any[]); await client.query(`release savepoint stmt`); return r; }
    catch (e) { await client.query(`rollback to savepoint stmt`); throw e; }
    finally { await client.query(`reset role`); }
  };
}
const asMeena: QueryRunner = (sql, params) => runnerAs(meena)(sql, params);
const invoices = () => createInvoiceService(asMeena);
const credits = () => createCreditNoteService(asMeena);
const setFormat = (key: string, format: string) => client.query(
  `insert into public.tenant_config (account_id, key, value) values ($1, $2, to_jsonb($3::text)) on conflict (account_id, key) do update set value = excluded.value`, [teamId, key, format]);
const setCounter = (table: 'invoice_number_counters' | 'credit_note_number_counters', last: number) => client.query(
  `insert into public.${table} (account_id, financial_year, last_seq) values ($1, '2026-27', $2) on conflict (account_id, financial_year) do update set last_seq = excluded.last_seq`, [teamId, last]);

/** A fresh customer and one delivered LR with a freight charge line; returns a DRAFT individual invoice. */
async function draftInvoice(withPo = false) {
  seq += 1;
  const acct = (await client.query(`select tests.create_supabase_user($1, $2) as id`, [`dni_${seq}`, `dni.${seq}@svaan.local`])).rows[0].id;
  const cust = (await client.query(
    `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values ($1,$2,$3,$4) returning id`,
    [teamId, acct, `DNI ${seq}`, `DNI-${seq}`])).rows[0].id as string;
  await client.query(`insert into public.tenant_config (account_id, key, value) values ($1, $2, '"delivered"'::jsonb) on conflict (account_id, key) do update set value = excluded.value`,
    [teamId, `customer:${cust}:invoice.trigger`]);
  const lr = (await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode, status,
       origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at)
     values ($1,$2,$3,'X','Y','air_d2d','to_be_billed','delivered','Tamil Nadu','Karnataka',1,10,10,'2026-08-10 10:00+05:30') returning id`,
    [teamId, `BLIS/MAA/26/9955${String(seq).padStart(2, '0')}`, cust])).rows[0].id as string;
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
     values ($1,$2,1,'FREIGHT','Air freight','996531',false,1,'SHIPMENT',100000,100000)`, [teamId, lr]);
  if (withPo) {
    // a blanket PO, so that issuing DRAWS DOWN before the number is assigned: that draw is what a refused issue must not leave behind
    await client.query(
      `insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
       values ($1,$2,$3,5000.00,'2026-01-01','2027-12-31',80)`, [teamId, cust, `PO-DNI-${seq}`]);
  }
  return invoices().generateIndividual({ accountId: teamId, lrId: lr });
}
const statusOf = async (id: string) => (await client.query(`select status::text as s from public.customer_invoices where id = $1`, [id])).rows[0].s as string;

d('the GST 16-character rule at ISSUE time', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    teamId = (await client.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username = 'meena'`)).rows[0].user_id;
  }, 60_000);
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  it('an invoice is refused when the stored format (an older, 20-character one) would render too long; nothing is issued', async () => {
    await setFormat('invoice.number_format', 'BLIS/INV/{fy}/{seq5}');
    const draft = await draftInvoice();
    await expect(invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' }))
      .rejects.toThrow(NonCompliantDocumentNumberError);
    await expect(invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' })).rejects.toThrow(/at most 16/);
    expect(await statusOf(draft.id)).toBe('draft');
  });

  it('a {seq5} pad that has outgrown its width is refused at 100000, and the last legal number (99999) is issued', async () => {
    await setFormat('invoice.number_format', 'BLIS/{fy}/{seq5}');           // 16 characters at 99999
    await setCounter('invoice_number_counters', 99997);
    const ok = await invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice()).id, invoiceDate: '2026-08-22' });
    expect(ok.invoice.invoice_number).toBe('BLIS/26-27/99998');
    const last = await invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice()).id, invoiceDate: '2026-08-22' });
    expect(last.invoice.invoice_number).toBe('BLIS/26-27/99999');
    expect(last.invoice.invoice_number.length).toBe(16);

    const over = await draftInvoice();
    await expect(invoices().issue({ accountId: teamId, invoiceId: over.id, invoiceDate: '2026-08-22' })).rejects.toThrow(/17 characters/);
    expect(await statusOf(over.id)).toBe('draft');
  });

  it('a format whose rendering has a character GST does not allow is refused at issue', async () => {
    await setFormat('invoice.number_format', 'BLI {fy} {seq6}');
    await setCounter('invoice_number_counters', 10);
    await expect(invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice()).id, invoiceDate: '2026-08-22' }))
      .rejects.toThrow(/letters, digits/);
  });

  it('a credit note is held to the same rule: too long is refused and the credit note stays a draft', async () => {
    await setFormat('invoice.number_format', 'BLI/{fy}/{seq6}');
    await setCounter('invoice_number_counters', 20);
    const inv = (await invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice()).id, invoiceDate: '2026-08-22' })).invoice;
    expect(inv.invoice_number).toBe('BLI/26-27/000021');

    await setFormat('credit_note.number_format', 'BLIS/CRN/{fy}/{seq5}');
    const cn = await credits().generateFull({ accountId: teamId, customerInvoiceId: inv.id, reasonCode: 'other' });
    await expect(credits().issue({ accountId: teamId, creditNoteId: cn.id })).rejects.toThrow(NonCompliantDocumentNumberError);
    expect((await client.query(`select status::text as s from public.credit_notes where id = $1`, [cn.id])).rows[0].s).toBe('draft');

    await setFormat('credit_note.number_format', 'BLC/{fy}/{seq6}');
    await setCounter('credit_note_number_counters', 50);
    const issued = await credits().issue({ accountId: teamId, creditNoteId: cn.id });
    expect(issued.credit_note.credit_note_number).toBe('BLC/26-27/000051');
    expect(issued.credit_note.credit_note_number.length).toBe(16);
  });

  /* ───── a refused issue leaves NOTHING behind ─────
   * The API runs a request as one transaction: begin, the service, commit, or rollback on any error (routes/fin.ts through asUser). The runner
   * above takes a savepoint per STATEMENT, so a refusal there leaves every earlier statement of the issue (the PO draw, the number drawn from the
   * counter) standing until the outer transaction ends, which is not how the API behaves and hid the question. TXN below is the request's own
   * transaction: a savepoint opened before the service and rolled back on the error, exactly what `rollback` does for the API. The assertions
   * are on the things a half-finished issue would change: both counters, the invoice and credit note status, the PO ledger and balance. */
  const snapshot = async (poNumber?: string) => ({
    invoiceCounter: (await client.query(`select last_seq from public.invoice_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0]?.last_seq ?? null,
    creditCounter: (await client.query(`select last_seq from public.credit_note_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0]?.last_seq ?? null,
    ledgerRows: Number((await client.query(`select count(*)::int as c from public.spend_drawdown_ledger where account_id=$1`, [teamId])).rows[0].c),
    poBalance: poNumber
      ? Number((await client.query(`select public.spend_authorisation_balance_paise(id) as b from public.spend_authorisations where account_id=$1 and po_number=$2`, [teamId, poNumber])).rows[0].b)
      : null,
    issuedInvoices: Number((await client.query(`select count(*)::int as c from public.customer_invoices where account_id=$1 and status='issued'`, [teamId])).rows[0].c),
    issuedCreditNotes: Number((await client.query(`select count(*)::int as c from public.credit_notes where account_id=$1 and status='issued'`, [teamId])).rows[0].c),
  });
  const inRequestTransaction = async (work: () => Promise<unknown>, outcome: { rollback: boolean }) => {
    await client.query('savepoint request_txn');
    try { await work(); } catch (e) { if (outcome.rollback) await client.query('rollback to savepoint request_txn'); throw e; }
  };

  it('a refused INVOICE issue, in a request transaction that rolls back, changes no counter, no status and no PO figure', async () => {
    await setFormat('invoice.number_format', 'BLIS/INV/{fy}/{seq5}');
    await setCounter('invoice_number_counters', 41);
    const draft = await draftInvoice(true);
    const po = `PO-DNI-${seq}`;
    const before = await snapshot(po);
    expect(before.invoiceCounter).toBe(41);

    await expect(inRequestTransaction(() => invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' }), { rollback: true }))
      .rejects.toThrow(NonCompliantDocumentNumberError);

    expect(await snapshot(po)).toEqual(before);                  // counters, ledger, PO balance, issued counts: all as they were
    expect(await statusOf(draft.id)).toBe('draft');
  });

  it('and the same refusal WITHOUT the rollback does leave the counter bumped and the PO drawn: the test above is not vacuous', async () => {
    await setFormat('invoice.number_format', 'BLIS/INV/{fy}/{seq5}');
    await setCounter('invoice_number_counters', 41);
    const draft = await draftInvoice(true);
    const po = `PO-DNI-${seq}`;
    const before = await snapshot(po);
    await expect(inRequestTransaction(() => invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' }), { rollback: false }))
      .rejects.toThrow(NonCompliantDocumentNumberError);
    const after = await snapshot(po);
    expect(after.invoiceCounter, 'the number was drawn before it was refused').toBe(42);
    expect(after.ledgerRows).toBe(before.ledgerRows + 1);
    expect(after.poBalance).toBeLessThan(before.poBalance!);
    await client.query('rollback to savepoint request_txn');      // clean up for the tests that follow
  });

  it('a refused CREDIT NOTE issue, rolled back, changes no counter, no status and no PO figure', async () => {
    await setFormat('invoice.number_format', 'BLI/{fy}/{seq6}');
    await setCounter('invoice_number_counters', 60);
    const inv = (await invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice(true)).id, invoiceDate: '2026-08-22' })).invoice;
    const po = `PO-DNI-${seq}`;
    await setFormat('credit_note.number_format', 'BLIS/CRN/{fy}/{seq5}');
    await setCounter('credit_note_number_counters', 7);
    const cn = await credits().generateFull({ accountId: teamId, customerInvoiceId: inv.id, reasonCode: 'other' });
    const before = await snapshot(po);
    expect(before.creditCounter).toBe(7);

    await expect(inRequestTransaction(() => credits().issue({ accountId: teamId, creditNoteId: cn.id }), { rollback: true }))
      .rejects.toThrow(NonCompliantDocumentNumberError);

    expect(await snapshot(po)).toEqual(before);                  // the credit-note counter, the PO reversal (ledger and balance), the status counts
    expect((await client.query(`select status::text as s from public.credit_notes where id = $1`, [cn.id])).rows[0].s).toBe('draft');
  });
});
