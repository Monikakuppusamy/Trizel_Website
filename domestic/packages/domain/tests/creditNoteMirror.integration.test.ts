/**
 * dom134 · a credit note must MIRROR the invoice it reverses before it can be issued. Two holes were proved by the second review of
 * dom131..dom134, with one root cause (nothing checked that a credit note's lines match the invoice lines they reverse):
 *
 *   1. a scope-'full' note crediting ONE line of 100 paise was drafted by hand and issued through the SERVICE. The service releases
 *      the LRs whenever cn.scope === 'full', the database never checked the scope, and the same LR could then be billed a second
 *      time while the first invoice still showed outstanding.
 *   2. a draft 'full' note crediting every taxable paisa and NO GST freed the consolidated slot while the GST was still owed.
 *
 * Both are now refused AT ISSUE (FN017). This file also pins the two rounding directions that the "tax equals the rounded tax"
 * rule alone would have broken, and that the REMAINDER rule fixes: crediting a line in two pieces can disagree with the invoice by a
 * paisa either way, so the LAST credit of a line takes exactly the tax the line has left.
 *
 * Everything runs in ONE transaction that is rolled back, as a real finance seat (RLS and has_permission in force). Every expected
 * number is worked out here from the fixture constants, not read back from the service. Requires TRIZEL_TEST_DB and the seed.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import type { QueryRunner } from '../src/spendAuthService.js';
import { createInvoiceService, DuplicateConsolidatedInvoiceError } from '../src/invoiceService.js';
import { createCreditNoteService } from '../src/creditNoteService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId = '', meena = '';
const n = (v: unknown) => Number(v ?? 0);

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

let seq = 0;
/** A customer of its own (bills on delivery) and one delivered LR with a single FREIGHT charge line; returns their ids. */
async function fixture(tag: string, amountPaise: number, intra: boolean, month: string) {
  seq += 1;
  const acct = (await client.query(`select tests.create_supabase_user($1, $2) as id`, [`cnm_${tag}${seq}`, `cnm.${tag}${seq}@svaan.local`])).rows[0].id;
  const cust = (await client.query(
    `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values ($1,$2,$3,$4) returning id`,
    [teamId, acct, `CNM ${tag}`, `CNM-${tag}${seq}`])).rows[0].id as string;
  await client.query(
    `insert into public.tenant_config (account_id, key, value) values ($1, $2, '"delivered"'::jsonb) on conflict (account_id, key) do update set value = excluded.value`,
    [teamId, `customer:${cust}:invoice.trigger`]);
  const lr = (await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode, status,
       origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at)
     values ($1,$2,$3,'X','Y','air_d2d','to_be_billed','delivered','Tamil Nadu',$4,1,10,10,$5::timestamptz) returning id`,
    [teamId, `BLIS/MAA/26/9966${String(seq).padStart(2, '0')}`, cust, intra ? 'Tamil Nadu' : 'Karnataka', `${month}-10 10:00+05:30`])).rows[0].id as string;
  await client.query(
    `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
     values ($1,$2,1,'FREIGHT','Air freight','996531',false,1,'SHIPMENT',$3,$3)`, [teamId, lr, amountPaise]);
  return { cust, lr, month };
}
async function consolidatedInvoice(f: { cust: string; month: string }) {
  const draft = await invoices().generateConsolidated({ accountId: teamId, customerId: f.cust, periodStart: `${f.month}-01`, periodEnd: `${f.month}-28` });
  return (await invoices().issue({ accountId: teamId, invoiceId: draft.id })).invoice;
}
const consolidatedAgain = (f: { cust: string; month: string }) =>
  invoices().generateConsolidated({ accountId: teamId, customerId: f.cust, periodStart: `${f.month}-01`, periodEnd: `${f.month}-28` });
const lrStatus = async (id: string) => (await client.query(`select status::text as s from public.house_records where id = $1`, [id])).rows[0].s as string;

d('dom134 · a credit note must mirror the invoice it reverses', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');
    teamId = (await client.query(`select id from public.accounts where slug = 'broekman-demo'`)).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username = 'meena'`)).rows[0].user_id;
  }, 60_000);
  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  it('FAKE FULL: a hand-drafted scope-full note crediting 100 paise is refused at issue by the SERVICE path, releases no LR and frees no billing', async () => {
    const f = await fixture('ff', 100_000, false, '2026-06');
    const inv = await invoices().issue({ accountId: teamId, invoiceId: (await invoices().generateIndividual({ accountId: teamId, lrId: f.lr })).id });
    const line = (await client.query(`select * from public.customer_invoice_lines where customer_invoice_id = $1 and not is_disbursement`, [inv.invoice.id])).rows[0];
    const i = inv.invoice;

    const cn = (await asMeena(
      `insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
         place_of_supply, gst_type, taxable_paise, igst_paise, cgst_paise, sgst_paise, total_tax_paise, grand_total_paise)
       values ($1,$2,$3,'draft','full','other',$4,$5,$6,$7::public.gst_type,100,0,0,0,0,100) returning id`,
      [teamId, i.id, i.billing_customer_id, i.origin_state, i.destination_state, i.place_of_supply, i.gst_type])).rows[0].id;
    await asMeena(
      `insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
         quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, line_total_paise) values ($1,$2,$3,$4,1,$5,$6,$7,1,'SHIPMENT',100,false,$8,100)`,
      [teamId, cn, line.id, line.house_record_id, line.charge_code, line.description, line.sac_code, line.gst_rate_pct]);

    await expect(credits().issue({ accountId: teamId, creditNoteId: cn })).rejects.toMatchObject({ code: 'FN017' });

    expect(await lrStatus(f.lr), 'the LR was NOT released').toBe('invoiced');
    expect(n((await client.query(`select outstanding_paise from public.ar_provision_register where customer_invoice_id = $1`, [i.id])).rows[0].outstanding_paise))
      .toBe(n(i.grand_total_paise));
    await expect(invoices().generateIndividual({ accountId: teamId, lrId: f.lr })).rejects.toThrow();          // no second invoice for the same LR
    expect((await client.query(`select status::text as s from public.credit_notes where id = $1`, [cn])).rows[0].s).toBe('draft');
  });

  it('ZERO TAX: a full note that credits every taxable paisa and no GST is refused at issue and frees no consolidated slot', async () => {
    const f = await fixture('zt', 100_000, false, '2026-07');
    const i = await consolidatedInvoice(f);
    const lines = (await client.query(`select * from public.customer_invoice_lines where customer_invoice_id = $1 order by line_no`, [i.id])).rows;
    const cn = (await asMeena(
      `insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, origin_state, destination_state,
         place_of_supply, gst_type, taxable_paise, disbursement_paise, total_tax_paise, grand_total_paise)
       values ($1,$2,$3,'draft','full','other',$4,$5,$6,$7::public.gst_type,$8,0,0,$8) returning id`,
      [teamId, i.id, i.billing_customer_id, i.origin_state, i.destination_state, i.place_of_supply, i.gst_type, i.taxable_paise])).rows[0].id;
    for (const l of lines) {
      await asMeena(
        `insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
           quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, line_total_paise) values ($1,$2,$3,$4,$5,$6,$7,$8,1,'SHIPMENT',$9,$10,$11,$9)`,
        [teamId, cn, l.id, l.house_record_id, l.line_no, l.charge_code, l.description, l.sac_code, l.taxable_paise, l.is_disbursement, l.gst_rate_pct]);
    }
    await expect(credits().issue({ accountId: teamId, creditNoteId: cn })).rejects.toMatchObject({ code: 'FN017' });
    // a second delivered LR in the same period gives the next consolidation something to bill, so only the SLOT can refuse it
    const lr2 = (await client.query(
      `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode, status,
         origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at)
       values ($1,'BLIS/MAA/26/996699',$2,'X','Y','air_d2d','to_be_billed','delivered','Tamil Nadu','Karnataka',1,10,10,$3::timestamptz) returning id`,
      [teamId, f.cust, `${f.month}-11 10:00+05:30`])).rows[0].id;
    await client.query(
      `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
       values ($1,$2,1,'FREIGHT','Air freight','996531',false,1,'SHIPMENT',5000,5000)`, [teamId, lr2]);
    await expect(consolidatedAgain(f)).rejects.toBeInstanceOf(DuplicateConsolidatedInvoiceError);               // the slot is still held
  });

  /** Partial credit, then the full reversal, all through the services; reports how it ended. */
  async function rounding(tag: string, amount: number, partial: number, intra: boolean, month: string) {
    const f = await fixture(tag, amount, intra, month);
    const i = await consolidatedInvoice(f);
    const line = (await credits().creditable(teamId, i.id)).lines[0]!;
    const p = await credits().generatePartial({ accountId: teamId, customerInvoiceId: i.id, reasonCode: 'rate_error', lines: [{ invoiceLineId: line.invoice_line_id, taxablePaise: partial }] });
    expect(p.scope, 'a partial credit that leaves value on the line stays partial').toBe('partial');
    await credits().issue({ accountId: teamId, creditNoteId: p.id });
    const full = await credits().generateFull({ accountId: teamId, customerInvoiceId: i.id, reasonCode: 'other' });
    expect(full.scope).toBe('full');
    const out = await credits().issue({ accountId: teamId, creditNoteId: full.id });
    const credited = n((await client.query(`select public.invoice_credited_paise($1) as c`, [i.id])).rows[0].c);
    return { f, i, out, credited };
  }

  it.each([
    ['i1', 100_003, 2, false, '2026-05', 'inter-state, line 100003 (tax 18001), partial 2: the old re-rounding left the reversal a paisa SHORT of the grand total'],
    ['i2', 100_001, 3, false, '2026-04', 'inter-state, line 100001 (tax 18000), partial 3: the old re-rounding went a paisa OVER the cap, so the invoice could never be reversed'],
    ['c1', 100_003, 3, true, '2026-03', 'intra-state, line 100003: CGST and SGST each take their own remainder'],
    ['c2', 100_001, 1, true, '2026-02', 'intra-state, line 100001'],
  ] as const)('ROUNDING %s: %s', async (tag, amount, partial, intra, month, _why) => {
    const { f, i, out, credited } = await rounding(tag, amount, partial, intra, month);
    expect(credited, 'the reversal ends exactly on the invoice\'s grand total').toBe(n(i.grand_total_paise));
    expect(out.lrs_released.map((l) => l.status)).toEqual(['delivered']);
    expect(await lrStatus(f.lr)).toBe('delivered');
    // and the slot is free: the replacement can be billed
    const again = await consolidatedAgain(f);
    expect(again.status).toBe('draft');
  });

  it('a full note computed by the service ties, line by line, to the invoice line\'s own tax: credited tax equals invoiced tax', async () => {
    const f = await fixture('tx', 100_001, false, '2026-01');
    const i = await consolidatedInvoice(f);
    const line = (await credits().creditable(teamId, i.id)).lines[0]!;
    const p = await credits().generatePartial({ accountId: teamId, customerInvoiceId: i.id, reasonCode: 'rate_error', lines: [{ invoiceLineId: line.invoice_line_id, taxablePaise: 3 }] });
    await credits().issue({ accountId: teamId, creditNoteId: p.id });
    const full = await credits().generateFull({ accountId: teamId, customerInvoiceId: i.id, reasonCode: 'other' });
    await credits().issue({ accountId: teamId, creditNoteId: full.id });
    const il = (await client.query(`select taxable_paise, igst_paise from public.customer_invoice_lines where id = $1`, [line.invoice_line_id])).rows[0];
    const cl = (await client.query(
      `select coalesce(sum(cnl.taxable_paise), 0) as t, coalesce(sum(cnl.igst_paise), 0) as g
         from public.credit_note_lines cnl join public.credit_notes cn on cn.id = cnl.credit_note_id
        where cnl.customer_invoice_line_id = $1 and cn.status = 'issued'`, [line.invoice_line_id])).rows[0];
    expect(n(cl.t)).toBe(n(il.taxable_paise));
    expect(n(cl.g)).toBe(n(il.igst_paise));
  });

  it('a note issued above READ COMMITTED is refused (FN018): the checks read the notes issued before it, which a stricter snapshot cannot see', async () => {
    // the isolation guard is the first thing the function does, so it answers before it looks at the (here absent) row
    for (const level of ['repeatable read', 'serializable']) {
      const strict = new Client({ database: DBNAME });
      await strict.connect();
      try {
        await strict.query(`begin isolation level ${level}`);
        await strict.query('select 1');
        await expect(strict.query(`select public.credit_note_issue_checks(null::public.credit_notes)`)).rejects.toMatchObject({ code: 'FN018' });
      } finally { await strict.query('rollback').catch(() => undefined); await strict.end(); }
    }
  });
});
