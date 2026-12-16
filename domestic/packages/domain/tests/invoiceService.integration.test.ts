/**
 * FIN-07 / FIN-08 / FIN-05 · the invoice chain against the real schema, as real authenticated
 * sessions (RLS + has_permission in force, never service-role), over the SEEDED demo tenant.
 *
 * Requires a clean-room database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB); skips
 * loudly otherwise. Everything runs inside one transaction that is rolled back, so the database
 * is unchanged afterwards and the demo-API suite's fixtures are untouched.
 *
 * The four LRs used here (000940, 000941, 000942, 000985) are seeded with explicit chargeable
 * weights and are never advanced by the demo-API suite, so the money below is deterministic
 * whichever order the two suites run in.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createInvoiceService, PermissionDeniedError, LrNotEligibleError, InvalidInvoiceStateError,
  BillingHeldError, MixedRouteError, IndividualInvoiceNotAllowedError,
} from '../src/invoiceService.js';
import { financialYearFor } from '../src/invoiceNumber.js';
import { createChargeLineService, LrAlreadyInvoicedError, OverrideReasonRequiredError, UnknownChargeCodeError } from '../src/chargeLineService.js';

/**
 * AT-FIN-033 · a minimal JSON-Schema (draft-07) subset validator, covering exactly what
 * nic-einvoice-v1.1.schema.json uses (type/const/enum/pattern/min-max/required/properties/
 * items/minItems). No schema-validation library (ajv or otherwise) is present in
 * domestic/node_modules and this suite must not run `npm install` to add one, so the schema
 * is walked by hand rather than left unvalidated.
 */
function schemaErrors(schema: any, data: unknown, path = '$'): string[] {
  const errors: string[] = [];
  if (schema.const !== undefined && data !== schema.const) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(data)}`);
  }
  if (schema.enum && !schema.enum.includes(data)) {
    errors.push(`${path}: expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(data)}`);
  }
  if (schema.type) {
    const types: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = data === null ? 'null' : Array.isArray(data) ? 'array' : typeof data;
    const matches = types.some((t) => (t === 'integer' ? typeof data === 'number' && Number.isInteger(data) : t === actual));
    if (!matches) errors.push(`${path}: expected type ${types.join('|')}, got ${actual}`);
  }
  if (schema.pattern && typeof data === 'string' && !new RegExp(schema.pattern).test(data)) {
    errors.push(`${path}: "${data}" does not match pattern ${schema.pattern}`);
  }
  if (typeof schema.minimum === 'number' && typeof data === 'number' && data < schema.minimum) {
    errors.push(`${path}: ${data} < minimum ${schema.minimum}`);
  }
  if (typeof schema.maximum === 'number' && typeof data === 'number' && data > schema.maximum) {
    errors.push(`${path}: ${data} > maximum ${schema.maximum}`);
  }
  if (schema.type === 'object' && typeof data === 'object' && data !== null && !Array.isArray(data)) {
    for (const key of schema.required ?? []) {
      if (!(key in (data as Record<string, unknown>))) errors.push(`${path}.${key}: required property missing`);
    }
    for (const [key, subschema] of Object.entries<any>(schema.properties ?? {})) {
      if (key in (data as Record<string, unknown>)) {
        errors.push(...schemaErrors(subschema, (data as Record<string, unknown>)[key], `${path}.${key}`));
      }
    }
  }
  if (schema.type === 'array' && Array.isArray(data)) {
    if (typeof schema.minItems === 'number' && data.length < schema.minItems) {
      errors.push(`${path}: array length ${data.length} < minItems ${schema.minItems}`);
    }
    if (schema.items) data.forEach((item, i) => errors.push(...schemaErrors(schema.items, item, `${path}[${i}]`)));
  }
  return errors;
}

const nicEinvoiceSchema = JSON.parse(
  readFileSync(fileURLToPath(new URL('../schemas/nic-einvoice-v1.1.schema.json', import.meta.url)), 'utf8'),
);

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, otherId: string, cust1: string, cust2: string;
/**
 * The demo tenant's invoice series is BLI/{fy}/{seq6} (16 characters, the GST limit), and a FRESH SEED leaves its 2026-27 counter at the
 * highest seeded number, 9010 (seed-demo-fin2.sql), so the first invoice anyone issues next is BLI/26-27/009011. This is an ABSOLUTE
 * contract on purpose: an earlier version derived the expected number from the live counter, which stayed green when the counter block
 * was deleted from the seed. Now deleting it fails here (the counter reads 0), and so does a seed that moves the counter.
 */
const SEEDED_COUNTER = 9010;
let seededSeq = SEEDED_COUNTER;
// The invoices below are issued on today's IST day (the seeded PO window is relative to the day the seed ran, so no fixed date stays
// inside it). The financial year in the number, and which counter it draws from, follow that day: the seed only ever raised the 2026-27
// counter, so from 1 April 2027 the first number this suite issues is BLI/27-28/000001, not a continuation of 9010.
let fyOfIssue = '2026-27';
const issuedNo = (nth: number): string => `BLI/${fyOfIssue.slice(2)}/${String((fyOfIssue === '2026-27' ? SEEDED_COUNTER : 0) + nth).padStart(6, '0')}`;
let meena: string, ravi: string, otherOwner: string;
let lr: Record<string, string> = {};
let periodStart: string, periodEnd: string, istDay: string;
let individualInvoiceId: string;

/** One statement as an authenticated user: claims + role, savepoint so an expected error is observable. */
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
const asMeena = () => createInvoiceService(runnerAs(meena));
const linesAsMeena = () => createChargeLineService(runnerAs(meena));
const num = (v: any) => Number(v);

/** Events emitted for one entity since the transaction began. */
async function events(entityId: string, type?: string) {
  const r = await client.query(
    `select event_type, payload from public.domain_events where entity_id = $1 and ($2::text is null or event_type = $2) order by id`,
    [entityId, type ?? null]);
  return r.rows;
}

d('FIN · customer invoices from LR data, on the seeded demo tenant', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    seededSeq = Number((await client.query(`select coalesce(max(last_seq), 0) as s from public.invoice_number_counters where account_id=$1 and financial_year='2026-27'`, [teamId])).rows[0].s);
    expect(seededSeq, 'the seed must leave the 2026-27 invoice counter at the highest seeded number (seed-demo-fin2.sql)').toBe(SEEDED_COUNTER);
    otherId = (await client.query(`select id from public.accounts where slug='other-lsp-demo'`)).rows[0].id;
    cust1 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
    cust2 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C2'`, [teamId])).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;
    ravi = (await client.query(`select user_id from public.field_personas where demo_username='ravi'`)).rows[0].user_id;
    otherOwner = (await client.query(`select id from auth.users where email='other.owner@svaan.local'`)).rows[0].id;

    for (const n of ['000940', '000941', '000942', '000985']) {
      lr[n] = (await client.query(`select id from public.house_records where account_id=$1 and lr_number=$2`, [teamId, `BLIS/MAA/26/${n}`])).rows[0].id;
    }
    // ONE read of the IST calendar for the whole suite: the consolidation period (all of last
    // month) and `istDay`, the IST date the fixtures below are dated into and that the ASM-07 case
    // bills. Eligibility is decided on `(delivered_at at time zone 'Asia/Kolkata')::date`
    // (invoiceService.generateConsolidated), so every date this suite states has to come from the
    // same IST day boundary as the timestamps it stores. Reading the clock once is what makes that
    // true; two reads can straddle IST midnight and disagree.
    const p = (await client.query(
      `select to_char(date_trunc('month', ist) - interval '1 month', 'YYYY-MM-DD') as s,
              to_char(date_trunc('month', ist) - interval '1 day', 'YYYY-MM-DD') as e,
              to_char(ist, 'YYYY-MM-DD') as d
         from (select now() at time zone 'Asia/Kolkata' as ist) t`)).rows[0];
    periodStart = p.s; periodEnd = p.e; istDay = p.d; fyOfIssue = financialYearFor(istDay);

    // Two extra fixtures, created inside this transaction (rolled back with everything else).
    // Both are dated by an IST anchor passed in as $5 rather than by an offset from now(), so the
    // hour of day the suite runs at cannot move them across an IST date:
    //   990001 · same customer and period as the consolidated pair but a DIFFERENT route -> the
    //            "one invoice, one place of supply" rule has something to refuse. Ten days into
    //            `periodStart`, so it is inside the very window it has to be refused within.
    //   990002 · on `istDay`, so it is outside the consolidation period and available for the
    //            post-exhaustion refusal. Delivered two hours ago as before, but never earlier
    //            than the start of `istDay`: between 00:00 and 02:00 IST a plain
    //            `now() - interval '2 hours'` is YESTERDAY in IST, so the period of exactly
    //            `istDay` that bills it could not see it and the ASM-07 refusal below failed for
    //            those two hours every night while passing the other twenty-two.
    for (const [n, dest, anchor, when] of [
      ['990001', 'Telangana', periodStart, `($5::date + interval '10 days') at time zone 'Asia/Kolkata'`],
      ['990002', 'Karnataka', istDay, `greatest(now() - interval '2 hours', $5::timestamp at time zone 'Asia/Kolkata')`],
    ] as const) {
      const id = (await client.query(
        `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode,
           status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at, pod_received_at)
         values ($1,$2,$3,'Fixture Consignor','Fixture Consignee','air_d2d','to_be_billed','pod_received','Tamil Nadu',$4,1,50,50, ${when}, ${when})
         returning id`, [teamId, `BLIS/MAA/26/${n}`, cust1, dest, anchor])).rows[0].id;
      await client.query(
        `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
         values ($1,$2,1,'FREIGHT','Air freight','996531',false,50,'KG',7200,360000),
                ($1,$2,2,'MATHADI','Mathadi',null,true,1,'SHIPMENT',15000,15000)`, [teamId, id]);
      lr[n] = id;
    }
  });

  afterAll(async () => { await client.query('rollback'); await client.end(); });

  /* ─────────────────────────── eligibility (ASM-06) ─────────────────────────── */

  it('refuses an LR that has not reached the configured invoice.trigger state', async () => {
    // 000985 is DELIVERED; the tenant's seeded trigger is pod_received
    await expect(asMeena().generateIndividual({ accountId: teamId, lrId: lr['000985']! }))
      .rejects.toBeInstanceOf(LrNotEligibleError);
  });

  it('a customer-scoped invoice.trigger changes eligibility without a code change (ASM-06 swap point)', async () => {
    await client.query(
      `insert into public.tenant_config (account_id, key, value) values ($1, $2, '"delivered"'::jsonb)
       on conflict (account_id, key) do update set value = excluded.value`,
      [teamId, `customer:${cust2}:invoice.trigger`]);
    const inv = await asMeena().generateIndividual({ accountId: teamId, lrId: lr['000985']! });
    expect(inv.status).toBe('draft');
    expect(inv.invoice_number).toBeNull();
    individualInvoiceId = inv.id;
  });

  /* ─────────────────────────── individual · IGST (docs/01 §13.1) ─────────────────────────── */

  it('BLIS/MAA/26/000985 (Tamil Nadu -> Karnataka) is taxed as IGST, with the disbursement line at zero', async () => {
    const inv = await asMeena().get(teamId, individualInvoiceId);
    expect(inv.kind).toBe('individual');
    expect(inv.gst_type).toBe('igst');
    expect(inv.place_of_supply).toBe('Karnataka');
    expect(inv.lrs.map((l: any) => l.lr_number)).toEqual(['BLIS/MAA/26/000985']);

    const byCode = Object.fromEntries(inv.lines.map((l: any) => [l.charge_code, l]));
    expect(num(byCode.FREIGHT.taxable_paise)).toBe(460800);       // 64 kg x 72.00
    expect(num(byCode.FREIGHT.igst_paise)).toBe(82944);           // 18% of 460800
    expect(num(byCode.FREIGHT.cgst_paise) + num(byCode.FREIGHT.sgst_paise)).toBe(0);
    expect(byCode.FREIGHT.sac_code).toBe('996531');
    expect(byCode.PICKUP.sac_code).toBe('996532');
    expect(num(byCode.PICKUP.igst_paise)).toBe(10800);
    expect(num(byCode.HANDLING.igst_paise)).toBe(6300);

    // the Mathadi disbursement: 0%, no tax, no SAC, and outside the taxable value
    expect(byCode.MATHADI.is_disbursement).toBe(true);
    expect(num(byCode.MATHADI.gst_rate_pct)).toBe(0);
    expect(num(byCode.MATHADI.igst_paise) + num(byCode.MATHADI.cgst_paise) + num(byCode.MATHADI.sgst_paise)).toBe(0);
    expect(byCode.MATHADI.sac_code).toBeNull();

    expect(num(inv.taxable_paise)).toBe(555800);
    expect(num(inv.disbursement_paise)).toBe(15000);
    expect(num(inv.igst_paise)).toBe(100044);
    expect(num(inv.grand_total_paise)).toBe(670844);              // 5,558.00 + 150.00 + 1,000.44
  });

  it('the LR is not billable twice: a second draft over the same LR is refused', async () => {
    await expect(asMeena().generateIndividual({ accountId: teamId, lrId: lr['000985']! }))
      .rejects.toMatchObject({ name: 'LrAlreadyInvoicedError' });
  });

  /* ─────────────────────────── issue · number, PO drawdown, events ─────────────────────────── */

  it('issuing numbers the invoice, prints the PO, draws it down and crosses the alert threshold', async () => {
    const before = (await client.query(`select public.spend_authorisation_balance_paise(id) as b, id from public.spend_authorisations where account_id=$1 and po_number='PO-ST-2026-009'`, [teamId])).rows[0];
    expect(num(before.b)).toBe(800000);

    const { invoice, drawdown } = await asMeena().issue({ accountId: teamId, invoiceId: individualInvoiceId, invoiceDate: istDay });

    expect(invoice.status).toBe('issued');
    expect(invoice.invoice_number).toBe(issuedNo(1));   // invoice.number_format, per account + FY
    expect(invoice.financial_year).toBe(fyOfIssue);
    expect(invoice.po_reference).toBe('PO-ST-2026-009');           // docs/01 §12: the PO prints on the invoice
    expect(invoice.total_in_words).toBe('Rupees Six Thousand Seven Hundred Eight and Paise Forty Four Only');

    // the ledger row (append-only) and the derived balance agree
    expect(num(drawdown.balance_after_paise)).toBe(800000 - 670844);
    const ledger = (await client.query(`select * from public.spend_drawdown_ledger where customer_invoice_id=$1`, [individualInvoiceId])).rows;
    expect(ledger.length).toBe(1);
    expect(num(ledger[0].amount_paise)).toBe(670844);
    expect(num(ledger[0].balance_after_paise)).toBe(129156);
    expect(num((await client.query(`select public.spend_authorisation_balance_paise($1) as b`, [before.id])).rows[0].b)).toBe(129156);

    // 83.86% consumed crosses the configured 80%: exactly one alert, and no exhaustion
    const th = await events(before.id, 'SPEND_THRESHOLD_REACHED');
    expect(th.length).toBe(1);
    expect(Number(th[0].payload.consumed_pct)).toBeCloseTo(83.86, 1);
    expect(th[0].payload.threshold_pct).toBe(80);
    expect((await events(before.id, 'SPEND_EXHAUSTED')).length).toBe(0);
    expect((await client.query(`select status::text as s from public.spend_authorisations where id=$1`, [before.id])).rows[0].s).toBe('active');

    // the LR moved to invoiced and the events were written in the same transaction
    expect((await client.query(`select status::text as s from public.house_records where id=$1`, [lr['000985']])).rows[0].s).toBe('invoiced');
    expect((await events(lr['000985']!, 'LR_INVOICED')).length).toBe(1);
    const issued = await events(individualInvoiceId, 'INVOICE_ISSUED');
    expect(issued.length).toBe(1);
    expect(issued[0].payload.invoice_number).toBe(issuedNo(1));
    expect(Number(issued[0].payload.grand_total_paise)).toBe(670844);
  });

  /* ─────────────────── docs/event-contracts.md · what SVC consumes ─────────────────── */

  it('publishes the wave-1 event contract: customer_id on every FIN event, money in INR', async () => {
    const inv = await asMeena().get(teamId, individualInvoiceId);
    const sa = (await client.query(`select id, customer_id from public.spend_authorisations where account_id=$1 and po_number='PO-ST-2026-009'`, [teamId])).rows[0];

    // INVOICE_ISSUED · the invoice notice is routed to this customer's finance contact
    const issued = (await events(individualInvoiceId, 'INVOICE_ISSUED'))[0]!.payload;
    expect(issued.customer_id).toBe(cust2);
    expect(issued.invoice_id).toBe(individualInvoiceId);
    expect(issued.invoice_type).toBe('individual');
    expect(issued.lr_numbers).toEqual(['BLIS/MAA/26/000985']);
    expect(issued.mawb_numbers.length).toBeGreaterThan(0);
    expect(issued.po_number).toBe('PO-ST-2026-009');
    expect(issued.spend_authorisation_id).toBe(sa.id);
    expect(issued.currency).toBe('INR');
    expect(issued.irn_status).toBe('pending_gsp');
    expect(typeof issued.issued_at).toBe('string');
    // contract money is INR, and subtotal + tax_total = grand_total exactly
    expect(issued.subtotal).toBe(5708);            // 5,558.00 taxable + 150.00 disbursement
    expect(issued.tax_total).toBe(1000.44);
    expect(issued.grand_total).toBe(6708.44);
    // ...but only in paise: 5708 + 1000.44 is 6708.4400000000005 in binary floating point. The
    // contract states money as INR numbers, which is fine to transmit and wrong to add up. That is
    // why this chain stores integer paise and converts once, at the edge.
    expect(Math.round((issued.subtotal + issued.tax_total) * 100)).toBe(issued.grand_total_paise);
    expect(issued.grand_total_paise).toBe(670844);

    // PO_CONSUMED · the drawdown event, named as the catalogue names it
    const consumed = (await events(sa.id, 'PO_CONSUMED'))[0]!.payload;
    expect(consumed.customer_id).toBe(cust2);
    expect(consumed.po_number).toBe('PO-ST-2026-009');
    expect(consumed.invoice_id).toBe(individualInvoiceId);
    expect(Number(consumed.amount)).toBe(6708.44);
    expect(Number(consumed.remaining)).toBe(1291.56);
    expect(Number(consumed.consumed_total)).toBe(6708.44);
    expect(consumed.currency).toBe('INR');

    // SPEND_THRESHOLD_REACHED · both recipients are resolved by customer
    const th = (await events(sa.id, 'SPEND_THRESHOLD_REACHED'))[0]!.payload;
    expect(th.customer_id).toBe(cust2);
    expect(th.spend_authorisation_id).toBe(sa.id);
    expect(Number(th.authorised_amount)).toBe(8000);
    expect(Number(th.consumed_amount)).toBe(6708.44);
    expect(th.threshold_pct).toBe(80);
    expect(th.triggered_by).toEqual({ invoice_id: individualInvoiceId });

    // the DRAFT is NOT published as INVOICE_GENERATED: the catalogue normalises that name to
    // INVOICE_ISSUED, which would email the customer an invoice notice for a draft.
    expect((await events(individualInvoiceId, 'INVOICE_GENERATED')).length).toBe(0);
    const drafted = (await events(individualInvoiceId, 'INVOICE_DRAFTED'))[0]!.payload;
    expect(drafted.customer_id).toBe(cust2);
    expect(drafted.status).toBe('draft');

    // rule 2 · correlation_id on every event of the chain, and it is the same one throughout
    const chain = (await client.query(
      `select event_type, correlation_id from public.domain_events
        where entity_id in ($1, $2, $3) and event_type in ('INVOICE_DRAFTED','INVOICE_ISSUED','LR_INVOICED','PO_CONSUMED','SPEND_THRESHOLD_REACHED')`,
      [individualInvoiceId, lr['000985'], sa.id])).rows;
    expect(chain.length).toBe(5);
    expect(chain.every((e: any) => !!e.correlation_id)).toBe(true);
    expect(new Set(chain.map((e: any) => e.correlation_id)).size).toBe(1);
    expect(inv.correlation_id).toBe(chain[0]!.correlation_id);
  });

  it('issuing the same invoice twice is refused', async () => {
    await expect(asMeena().issue({ accountId: teamId, invoiceId: individualInvoiceId }))
      .rejects.toBeInstanceOf(InvalidInvoiceStateError);
  });

  /* ─────────────────────────── the print model ─────────────────────────── */

  it('the print model carries every mandatory tax-invoice field and an IRN-ready payload', async () => {
    const m = await asMeena().printModel(teamId, individualInvoiceId);

    expect(m.invoice.number).toBe(issuedNo(1));
    expect(m.invoice.place_of_supply).toEqual({ name: 'Karnataka', code: '29' });
    expect(m.invoice.po_reference).toBe('PO-ST-2026-009');
    expect(m.invoice.total_in_words).toMatch(/^Rupees .* Only$/);
    // supplier block (docs/01 §14): GSTIN, PAN, CIN
    expect(m.supplier.gstin).toBe('33AAACB0000B1Z9');
    expect(m.supplier.pan).toBe('AAACB0000B');
    expect(m.supplier.cin).toBeTruthy();
    expect(m.supplier.state_code).toBe('33');
    // recipient block
    expect(m.recipient.gstin).toBe('33AAAFS2222T1Z1');
    expect(m.recipient.pan).toBeTruthy();
    // the shipment block: MAWB, LR number, E-Way Bill, chargeable weight
    expect(m.shipments.length).toBe(1);
    expect(m.shipments[0]!.lr_number).toBe('BLIS/MAA/26/000985');
    expect(m.shipments[0]!.mawb_number).toBeTruthy();
    expect(m.shipments[0]!.chargeable_weight_kg).toBe(64);
    // SAC per line, and money rendered in Indian digit grouping
    expect(m.lines.every((l: any) => l.is_disbursement || !!l.sac_code)).toBe(true);
    expect(m.totals.display.grand_total).toBe('6,708.44');

    // IRN-ready payload (docs/01 §13.3, ASM-08): shape only, no GSP
    expect(m.invoice.irn).toEqual({ value: null, status: 'pending_gsp', label: 'IRN pending GSP', gsp: 'none' });
    expect(m.warnings).toContain('IRN not yet obtained: the invoice is ready for the GST e-invoice portal, but no GST Suvidha Provider is connected yet');
    // printed to the finance desk as-is, so no config key or assumption id leaks into it
    expect(m.warnings.join('\n')).not.toMatch(/ASM-\d|gst\.gsp|supplier\.|public\./);
    const p = m.irn_payload;
    expect(p.Version).toBe('1.1');
    expect(p.DocDtls).toMatchObject({ Typ: 'INV', No: issuedNo(1), Dt: istDay.split('-').reverse().join('/') });
    expect(p.SellerDtls.Stcd).toBe('33');
    expect(p.BuyerDtls.Pos).toBe('29');
    expect(p.ItemList.length).toBe(3);                       // the disbursement is not an ItemList line
    expect(p.ItemList.every((i: any) => !!i.HsnCd)).toBe(true);
    // TotInvVal is now the whole-rupee figure with the difference against the paise-exact
    // totals carried in RndOffAmt (6708.44 rounds to 6708, RndOffAmt -0.44) - see ASM-12.
    expect(p.ValDtls).toMatchObject({ AssVal: 5558, IgstVal: 1000.44, CgstVal: 0, SgstVal: 0, OthChrg: 150, TotInvVal: 6708, RndOffAmt: -0.44 });
    // this LR has no E-Way Bill captured (seed-demo.sql), so EwbDtls is correctly absent rather
    // than present-but-empty; the consolidated-invoice test below covers the populated case.
    expect(p.EwbDtls).toBeUndefined();

    // AT-FIN-033 · validate the actual payload against the NIC e-invoice v1.1 schema artefact,
    // instead of the ten hand-written expectations above standing in for it.
    expect(schemaErrors(nicEinvoiceSchema, p)).toEqual([]);

    // go red on purpose (nerv/SESSIONS.md rule 12): a payload missing a required field must fail.
    const broken = structuredClone(p) as any;
    delete broken.SellerDtls.Gstin;
    const brokenErrors = schemaErrors(nicEinvoiceSchema, broken);
    expect(brokenErrors.length).toBeGreaterThan(0);
    expect(brokenErrors).toContain('$.SellerDtls.Gstin: required property missing');
  });

  /* ─────────────────────────── ASM-04 · late cost restates GP ─────────────────────────── */

  it('an invoiced LR freezes its charge lines but still accepts a late cost, restating GP (ASM-04)', async () => {
    const svc = linesAsMeena();
    await expect(svc.addChargeLine({ accountId: teamId, lrId: lr['000985']!, chargeCode: 'HALTING', ratePaise: 10000 }))
      .rejects.toBeInstanceOf(LrAlreadyInvoicedError);

    const before = await svc.grossProfit(teamId, lr['000985']!);
    const late = await svc.addCostLine({ accountId: teamId, lrId: lr['000985']!, costCode: 'HANDLING',
      description: 'Airline handling billed late', ratePaise: 22000, vendorName: 'Airline', vendorReference: 'INV-LATE-1' });
    expect(late.is_late).toBe(true);
    const after = await svc.grossProfit(teamId, lr['000985']!);
    expect(after.gross_profit_paise).toBe(before.gross_profit_paise - 22000);
    const restated = await events(lr['000985']!, 'GP_RESTATED');
    expect(restated.length).toBe(1);
    expect(restated[0].payload.policy).toBe('restate');       // gp.late_cost_policy, not a provision
    expect(Number(restated[0].payload.gross_profit_paise)).toBe(after.gross_profit_paise);
    // contract payload: previous_gp, restated_gp, cost_line_id, reason (money in INR)
    expect(Number(restated[0].payload.previous_gp)).toBe(before.gross_profit_paise / 100);
    expect(Number(restated[0].payload.restated_gp)).toBe(after.gross_profit_paise / 100);
    expect(restated[0].payload.cost_line_id).toBe(late.id);
    expect(restated[0].payload.reason).toMatch(/late HANDLING cost after invoicing/);
  });

  /* ─────────────────────────── intra-state · CGST + SGST ─────────────────────────── */

  it('BLIS/MAA/26/000940 (Tamil Nadu -> Tamil Nadu) splits CGST + SGST exactly per determineGst', async () => {
    // DEMO-C1 (cust1, this LR's billing customer) is set to consolidated invoicing
    // (customer_tax_identities.invoice_format, AT-FIN-032): generateIndividual now refuses it, so
    // this LR is billed through generateConsolidated even though only one LR is eligible on its route.
    const inv = await asMeena().generateConsolidated({
      accountId: teamId, customerId: cust1, periodStart: '2000-01-01', periodEnd: istDay,
      originState: 'Tamil Nadu', destinationState: 'Tamil Nadu' });
    expect(inv.gst_type).toBe('cgst_sgst');
    expect(inv.place_of_supply).toBe('Tamil Nadu');
    expect(num(inv.igst_paise)).toBe(0);

    const byCode = Object.fromEntries(inv.lines.map((l: any) => [l.charge_code, l]));
    expect(num(byCode.FREIGHT.taxable_paise)).toBe(201600);        // 48 kg x 42.00
    expect(num(byCode.FREIGHT.cgst_paise)).toBe(18144);            // 9%
    expect(num(byCode.FREIGHT.sgst_paise)).toBe(18144);            // 9%
    expect(num(byCode.MATHADI.cgst_paise) + num(byCode.MATHADI.sgst_paise)).toBe(0);

    expect(num(inv.taxable_paise)).toBe(296600);
    expect(num(inv.cgst_paise)).toBe(26694);
    expect(num(inv.sgst_paise)).toBe(26694);
    expect(num(inv.cgst_paise) + num(inv.sgst_paise)).toBe(Math.round(296600 * 0.18));   // the halves lose nothing
    expect(num(inv.grand_total_paise)).toBe(364988);

    const { invoice, drawdown } = await asMeena().issue({ accountId: teamId, invoiceId: inv.id, invoiceDate: istDay });
    expect(invoice.invoice_number).toBe(issuedNo(2));   // the sequence continues per account + FY
    expect(invoice.po_reference).toBe('PO-SI-2026-014');
    expect(num(drawdown.balance_after_paise)).toBe(2000000 - 364988);
    expect(drawdown.status_after).toBe('active');
  });

  /* ─────────────────────────── consolidated (FIN-08) ─────────────────────────── */

  it('one invoice carries one place of supply: a period spanning two routes is refused, naming both', async () => {
    await expect(asMeena().generateConsolidated({ accountId: teamId, customerId: cust1, periodStart, periodEnd }))
      .rejects.toBeInstanceOf(MixedRouteError);
  });

  it('a consolidated invoice spans both LRs of the period, sums them, and links both', async () => {
    const inv = await asMeena().generateConsolidated({
      accountId: teamId, customerId: cust1, periodStart, periodEnd, originState: 'Tamil Nadu', destinationState: 'Karnataka' });

    expect(inv.kind).toBe('consolidated');
    expect(inv.period_start).toBe(periodStart);
    expect(inv.period_end).toBe(periodEnd);
    expect(inv.lrs.map((l: any) => l.lr_number).sort()).toEqual(['BLIS/MAA/26/000941', 'BLIS/MAA/26/000942']);
    expect(inv.lines.length).toBe(8);                              // 4 charge lines per LR, kept line by line
    expect(new Set(inv.lines.map((l: any) => l.house_record_id)).size).toBe(2);

    // 120 kg + 80 kg at 72.00, plus pickup and handling on each; two Mathadi disbursements
    expect(num(inv.taxable_paise)).toBe(959000 + 671000);
    expect(num(inv.disbursement_paise)).toBe(30000);
    expect(num(inv.igst_paise)).toBe(293400);
    expect(num(inv.grand_total_paise)).toBe(1953400);

    const { invoice, drawdown } = await asMeena().issue({ accountId: teamId, invoiceId: inv.id, invoiceDate: istDay });
    expect(invoice.invoice_number).toBe(issuedNo(3));
    expect((await client.query(
      `select count(*)::int as n from public.house_records where id = any($1::uuid[]) and status = 'invoiced'`,
      [[lr['000941'], lr['000942']]])).rows[0].n).toBe(2);
    const links = (await client.query(`select count(*)::int as n from public.invoice_lr_links where customer_invoice_id=$1`, [inv.id])).rows[0].n;
    expect(links).toBe(2);

    // AT-FIN-033 · ASM-12: a consolidated invoice carries an EwbDtls per distinct shipment E-Way
    // Bill, not just one - both 000941 and 000942 have one captured (seed-demo-fin.sql), and
    // grand_total_paise (1953400) is already a whole number of rupees, so RndOffAmt is 0.
    const consolidatedModel = await asMeena().printModel(teamId, inv.id);
    const cp = consolidatedModel.irn_payload;
    expect(cp.EwbDtls?.EwbNo.sort()).toEqual(['409418812345', '409428812345']);
    expect(cp.ValDtls).toMatchObject({ TotInvVal: 19534, RndOffAmt: 0 });
    expect(schemaErrors(nicEinvoiceSchema, cp)).toEqual([]);

    // this draw takes PO-SI-2026-014 past both the threshold and zero
    expect(drawdown.status_after).toBe('exhausted');
    const sa = (await client.query(`select id, status::text as s from public.spend_authorisations where account_id=$1 and po_number='PO-SI-2026-014'`, [teamId])).rows[0];
    expect(sa.s).toBe('exhausted');
    const exhausted = (await events(sa.id, 'SPEND_EXHAUSTED'));
    expect(exhausted.length).toBe(1);
    expect(exhausted[0]!.payload.customer_id).toBe(cust1);          // routed to this customer's finance contact
    expect(exhausted[0]!.payload.behaviour).toBe('continue_hold_billing');   // ASM-07 label for the alert copy
    expect(exhausted[0]!.payload.threshold_pct).toBeUndefined();    // the contract drops it on this event
    expect((await events(sa.id, 'SPEND_THRESHOLD_REACHED')).length).toBe(1);
    expect(num(drawdown.balance_after_paise)).toBe(2000000 - 364988 - 1953400);
  });

  it('an exhausted authorisation holds billing: the next invoice for that customer is refused (ASM-07)', async () => {
    // DEMO-C1 (cust1, this LR's billing customer) is set to consolidated invoicing
    // (customer_tax_identities.invoice_format, AT-FIN-032): generateIndividual now refuses it. 990002
    // was dated into `istDay` by the fixture above, so a period of exactly that one day isolates it
    // from the already-invoiced 000941/000942 pair. Both sides come from the same single read of the
    // IST calendar, so this holds at every hour of the day.
    const inv = await asMeena().generateConsolidated({
      accountId: teamId, customerId: cust1, periodStart: istDay, periodEnd: istDay, originState: 'Tamil Nadu', destinationState: 'Karnataka' });
    expect(inv.status).toBe('draft');                              // generation is allowed; only the issue is held
    await expect(asMeena().issue({ accountId: teamId, invoiceId: inv.id })).rejects.toBeInstanceOf(BillingHeldError);
    expect((await asMeena().get(teamId, inv.id)).status).toBe('draft');
    expect((await client.query(`select count(*)::int as n from public.spend_drawdown_ledger where customer_invoice_id=$1`, [inv.id])).rows[0].n).toBe(0);
  });

  it('a customer set to consolidated invoicing (customer_tax_identities.invoice_format) refuses generateIndividual (AT-FIN-032)', async () => {
    await expect(asMeena().generateIndividual({ accountId: teamId, lrId: lr['990001']! }))
      .rejects.toBeInstanceOf(IndividualInvoiceNotAllowedError);
  });

  /* ─────────────────────────── charge-line rules ─────────────────────────── */

  it('charge lines: unknown code refused, override needs a reason, validation lists the problems', async () => {
    const svc = linesAsMeena();
    await expect(svc.addChargeLine({ accountId: teamId, lrId: lr['990001']!, chargeCode: 'BOGUS_CODE', ratePaise: 1 }))
      .rejects.toBeInstanceOf(UnknownChargeCodeError);
    await expect(svc.addChargeLine({ accountId: teamId, lrId: lr['990001']!, chargeCode: 'HALTING', quantity: 2, ratePaise: 10000, amountPaise: 15000 }))
      .rejects.toBeInstanceOf(OverrideReasonRequiredError);
    const line = await svc.addChargeLine({ accountId: teamId, lrId: lr['990001']!, chargeCode: 'HALTING', quantity: 2, ratePaise: 10000,
      amountPaise: 15000, overrideReason: 'Agreed goodwill reduction, ops approval OPS-114' });
    expect(line.amount_paise).toBe(15000);
    expect(line.sac_code).toBe('996532');                          // snapshotted from charge_tax_attributes
    expect((await svc.validateChargeLines(teamId, lr['990001']!)).ok).toBe(true);
  });

  /* ─────────────────────────── permissions and isolation ─────────────────────────── */

  it('a member without invoices.create is denied with the typed error, not a 500', async () => {
    const svc = createInvoiceService(runnerAs(ravi));
    await expect(svc.generateIndividual({ accountId: teamId, lrId: lr['990001']! })).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('another tenant sees no invoices, and this tenant\'s LRs and money are unreachable from it', async () => {
    const svc = createInvoiceService(runnerAs(otherOwner));
    expect(await svc.list(otherId)).toEqual([]);
    // The permission check comes before the lookup, so a foreign account is refused without
    // revealing whether the LR exists (no existence oracle).
    await expect(svc.generateIndividual({ accountId: teamId, lrId: lr['000941']! })).rejects.toBeInstanceOf(PermissionDeniedError);
    // and under that session RLS shows NONE of this tenant's rows (it sees only its own)
    const asOther = runnerAs(otherOwner);
    for (const table of ['house_records', 'lr_charge_lines', 'lr_cost_lines', 'customer_invoices', 'customer_invoice_lines', 'invoice_lr_links', 'spend_drawdown_ledger', 'charge_tax_attributes']) {
      const seen = await asOther(`select count(*)::int as n from public.${table} where account_id = $1`, [teamId]);
      expect({ table, n: seen.rows[0].n }).toEqual({ table, n: 0 });
    }
  });

  it('the register lists this tenant\'s invoices with their totals', async () => {
    // Scoped to the two customers THIS suite bills. The register is tenant-wide and other lanes seed
    // invoices on the same tenant (TRZ-RPT bills DEMO-C5/C6), so an absolute count here would assert
    // that this suite is the only creator of invoices - which was true when it was written and is
    // not a property of the system. What the test is actually about is unchanged.
    const all = (await asMeena().list(teamId))
      .filter((i: any) => i.billing_customer_id === cust1 || i.billing_customer_id === cust2);
    expect(all.length).toBe(4);                                    // 3 issued + 1 draft held on the exhausted PO
    expect(all.filter((i: any) => i.status === 'issued').length).toBe(3);
    // AT-FIN-032 made cust1 consolidated-only, so more than one consolidated invoice now exists on
    // this customer (000940 alone, 990002 alone, and this one); pick the one this assertion is about.
    const consolidated = all.find((i: any) => i.kind === 'consolidated' && i.lr_count === 2);
    expect(consolidated.lr_count).toBe(2);
    expect(num(consolidated.grand_total_paise)).toBe(1953400);
    expect((await asMeena().list(teamId, { customerId: cust2 })).length).toBe(1);
  });
});

if (!DBNAME) {
  describe('FIN invoice integration', () => {
    it.skip('SKIPPED: set TRIZEL_TEST_DB to a clean-room db with scripts/seed-demo.sql applied', () => {});
  });
}
