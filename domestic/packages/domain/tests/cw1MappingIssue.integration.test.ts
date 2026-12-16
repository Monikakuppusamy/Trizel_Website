/**
 * TRZ-213 · an unmapped CargoWise One charge code is refused BEFORE the PO is drawn or a number is taken
 * (Vishnu's review point 6).
 *
 * With the tenant's cw1.mapping_enforced switched on, invoiceService.issue and creditNoteService.issue call
 * assertChargeCodesMapped right after the row lock, ahead of the PO draw-down and the number. So the refusal must
 * leave nothing behind EVEN WITHOUT the request's rollback: the runner below takes a savepoint per statement and keeps
 * every statement that ran before the error, so a draw or a number taken before the check would still show here.
 * Mapping the code then lets the same document issue, which shows the refusal was the mapping and nothing else.
 *
 * One transaction, rolled back, as a real finance seat. Requires TRIZEL_TEST_DB and the seeded demo tenant.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import type { QueryRunner } from '../src/spendAuthService.js';
import { createInvoiceService } from '../src/invoiceService.js';
import { createCreditNoteService } from '../src/creditNoteService.js';
import { UnmappedChargeCodesError } from '../src/cw1Mapping.js';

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

const setConfig = (key: string, value: unknown) => client.query(
  `insert into public.tenant_config (account_id, key, value) values ($1, $2, $3::jsonb) on conflict (account_id, key) do update set value = excluded.value`,
  [teamId, key, JSON.stringify(value)]);
const mapFreight = () => client.query(
  `insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
   values ($1, 'sell', 'FREIGHT', 'FRT', '4100', 'GST18-L', 'IGST18-L')
   on conflict (account_id, side, trizel_code) do update set cw1_charge_code = excluded.cw1_charge_code, cw1_ledger = excluded.cw1_ledger,
     cw1_tax_code_cgst_sgst = excluded.cw1_tax_code_cgst_sgst, cw1_tax_code_igst = excluded.cw1_tax_code_igst`, [teamId]);
const unmapFreight = () => client.query(`delete from public.cw1_charge_mappings where account_id = $1 and side = 'sell' and trizel_code = 'FREIGHT'`, [teamId]);

/** A fresh customer with a blanket PO and one delivered LR carrying a FREIGHT line; returns a DRAFT individual invoice. */
async function draftInvoice() {
  seq += 1;
  const acct = (await client.query(`select tests.create_supabase_user($1, $2) as id`, [`cw1i_${seq}`, `cw1i.${seq}@svaan.local`])).rows[0].id;
  const cust = (await client.query(
    `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values ($1,$2,$3,$4) returning id`,
    [teamId, acct, `CW1I ${seq}`, `CW1I-${seq}`])).rows[0].id as string;
  await setConfig(`customer:${cust}:invoice.trigger`, 'delivered');
  const lr = (await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode, status,
       origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at)
     values ($1,$2,$3,'X','Y','air_d2d','to_be_billed','delivered','Tamil Nadu','Karnataka',1,10,10,'2026-08-10 10:00+05:30') returning id`,
    [teamId, `BLIS/MAA/26/9921${String(seq).padStart(2, '0')}`, cust])).rows[0].id as string;
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
     values ($1,$2,1,'FREIGHT','Air freight','996531',false,1,'SHIPMENT',100000,100000)`, [teamId, lr]);
  // a blanket PO, so that a successful issue DRAWS DOWN: the draw a refused issue must not have made
  await client.query(
    `insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
     values ($1,$2,$3,5000.00,'2026-01-01','2027-12-31',80)`, [teamId, cust, `PO-CW1I-${seq}`]);
  return invoices().generateIndividual({ accountId: teamId, lrId: lr });
}

const snapshot = async (poNumber: string) => ({
  invoiceCounter: (await client.query(`select last_seq from public.invoice_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0]?.last_seq ?? null,
  creditCounter: (await client.query(`select last_seq from public.credit_note_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0]?.last_seq ?? null,
  ledgerRows: Number((await client.query(`select count(*)::int as c from public.spend_drawdown_ledger where account_id=$1`, [teamId])).rows[0].c),
  poBalance: Number((await client.query(`select public.spend_authorisation_balance_paise(id) as b from public.spend_authorisations where account_id=$1 and po_number=$2`, [teamId, poNumber])).rows[0].b),
  issuedInvoices: Number((await client.query(`select count(*)::int as c from public.customer_invoices where account_id=$1 and status='issued'`, [teamId])).rows[0].c),
  issuedCreditNotes: Number((await client.query(`select count(*)::int as c from public.credit_notes where account_id=$1 and status='issued'`, [teamId])).rows[0].c),
});
const invoiceStatus = async (id: string) => (await client.query(`select status::text as s from public.customer_invoices where id = $1`, [id])).rows[0].s as string;
const creditStatus = async (id: string) => (await client.query(`select status::text as s from public.credit_notes where id = $1`, [id])).rows[0].s as string;

d('TRZ-213 · an unmapped CW1 code is refused before the PO draw and the number', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    teamId = (await client.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username = 'meena'`)).rows[0].user_id;
    await setConfig('invoice.number_format', 'BLI/{fy}/{seq6}');
    await setConfig('credit_note.number_format', 'BLC/{fy}/{seq6}');
    await unmapFreight();
  }, 60_000);
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  it('an INVOICE is refused with UnmappedChargeCodesError, and no number, PO draw or status change is left, even unrolled-back', async () => {
    await setConfig('cw1.mapping_enforced', true);
    const draft = await draftInvoice();
    const po = `PO-CW1I-${seq}`;
    const before = await snapshot(po);

    const refusal = invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' });
    await expect(refusal).rejects.toBeInstanceOf(UnmappedChargeCodesError);
    await expect(invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' })).rejects.toThrow(/FREIGHT/);

    expect(await snapshot(po)).toEqual(before);
    expect(await invoiceStatus(draft.id)).toBe('draft');

    // not vacuous: with FREIGHT mapped, the same invoice issues and the number and the draw happen
    await mapFreight();
    const issued = await invoices().issue({ accountId: teamId, invoiceId: draft.id, invoiceDate: '2026-08-22' });
    const after = await snapshot(po);
    expect(issued.invoice.status).toBe('issued');
    expect(after.invoiceCounter).toBe((before.invoiceCounter ?? 0) + 1);
    expect(after.ledgerRows).toBe(before.ledgerRows + 1);
    expect(after.poBalance).toBeLessThan(before.poBalance);
  });

  it('a CREDIT NOTE is refused the same way: no credit-note number, no PO reversal, still a draft', async () => {
    await setConfig('cw1.mapping_enforced', false);
    const inv = (await invoices().issue({ accountId: teamId, invoiceId: (await draftInvoice()).id, invoiceDate: '2026-08-22' })).invoice;
    const po = `PO-CW1I-${seq}`;
    const cn = await credits().generateFull({ accountId: teamId, customerInvoiceId: inv.id, reasonCode: 'other' });

    await unmapFreight();
    await setConfig('cw1.mapping_enforced', true);
    const before = await snapshot(po);

    await expect(credits().issue({ accountId: teamId, creditNoteId: cn.id })).rejects.toBeInstanceOf(UnmappedChargeCodesError);

    expect(await snapshot(po)).toEqual(before);
    expect(await creditStatus(cn.id)).toBe('draft');

    await mapFreight();
    const issued = await credits().issue({ accountId: teamId, creditNoteId: cn.id });
    expect(issued.credit_note.status).toBe('issued');
    expect((await snapshot(po)).creditCounter).toBe((before.creditCounter ?? 0) + 1);
  });
});
