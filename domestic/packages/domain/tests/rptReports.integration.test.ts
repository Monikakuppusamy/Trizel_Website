/**
 * TRZ-RPT · the thirteen reports over HTTP, against a running demo API (TRIZEL_API_BASE) on a
 * clean-room database with scripts/seed-demo.sql applied.
 *
 * THE RULE THIS SUITE FOLLOWS. Every number is checked against a figure this test computed ITSELF,
 * from the operational tables, in TypeScript — never by running the report query a second time. A
 * test that asks the same question twice and compares the answers proves only that the database is
 * deterministic. So the Gross Profit report is reconciled against packages/domain/src/grossProfit.ts
 * fed with raw charge and cost rows; PO Utilisation against a sum over spend_drawdown_ledger done in
 * JavaScript; ageing against Date arithmetic here; and the DSR against SVC's live operational view,
 * which is a completely different query over completely different tables.
 *
 * It is also written to survive the suites that run before it: it reads the CURRENT operational
 * tables at assertion time rather than hard-coded fixture numbers, so an LR the mobile suite
 * advanced does not turn this suite red for the wrong reason.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { calculateGrossProfit } from '../src/grossProfit';
import { createInvoiceService } from '../src/invoiceService';
import { createCreditNoteService } from '../src/creditNoteService';
import { createProvisionService } from '../src/provisionService';
import { assertProjectionOnly, ProjectionOnlyViolation } from '../src/reportQuery';

const BASE = process.env.TRIZEL_API_BASE;
const DB = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DB);
const V = { 'x-contract-version': '2' };

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }),
  });
  expect(r.status, `login ${u}`).toBe(200);
  return (await r.json()) as { access_token: string; persona: string };
}
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });

async function report(tok: string, key: string, qs = '') {
  const r = await fetch(`${BASE}/rpt/reports/${key}${qs}`, { headers: H(tok) });
  expect(r.status, `${key}${qs}`).toBe(200);
  return (await r.json()) as {
    report: { key: string; title: string; category: string; filters: string[]; total_columns: string[] };
    count: number; columns: string[]; totals: Record<string, number>; rows: Record<string, any>[];
    filters_applied: Record<string, unknown>; grouped: boolean;
  };
}

/** For the AT-FIN-029 refusals: the route must answer 403, not throw or hang. */
async function reportStatus(tok: string, key: string, qs = '') {
  const r = await fetch(`${BASE}/rpt/reports/${key}${qs}`, { headers: H(tok) });
  return { status: r.status, body: await r.json() };
}

/** Superuser connection: the auditor seat, deliberately NOT the API's own session. */
async function withDb<T>(fn: (pg: any) => Promise<T>): Promise<T> {
  const { Client } = await import('pg');
  const pg = new Client({ database: DB });
  await pg.connect();
  try { return await fn(pg); } finally { await pg.end(); }
}

const n = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0));
const TEAM_SLUG = 'broekman-demo';

/**
 * The revenue figure an LR reports, worked out HERE from raw rows (dom133). An LR no ISSUED credit note
 * has touched reports its non-disbursement charge lines, as it always did. Once one has, revenue is what
 * ISSUED invoices charged for it less what ISSUED credit notes took back (non-disbursement, taxable), so a
 * re-billed shipment counts once. Raw rows in, number out: it never reads a report or a projection table.
 */
function netRevenue(
  chargeRevenue: number,
  invoiceLines: ReadonlyArray<{ taxable_paise: unknown; is_disbursement: boolean }>,
  creditLines: ReadonlyArray<{ taxable_paise: unknown; is_disbursement: boolean }>,
): number {
  if (creditLines.length === 0) return chargeRevenue;
  const sum = (ls: ReadonlyArray<{ taxable_paise: unknown; is_disbursement: boolean }>) =>
    ls.filter((l) => !l.is_disbursement).reduce((a, l) => a + n(l.taxable_paise), 0);
  return sum(invoiceLines) - sum(creditLines);
}

d('TRZ-RPT · the thirteen reports (go-live criterion 5)', () => {
  let ops = '', driver = '', customer = '', mgmt = '', fin = '', teamId = '';

  beforeAll(async () => {
    ops = (await login('ops', 'control')).access_token;
    driver = (await login('ravi', 'pickup')).access_token;
    customer = (await login('coastal', 'portal')).access_token;
    mgmt = (await login('deepa', 'board')).access_token;
    fin = (await login('raghav', 'ledger')).access_token;
    teamId = await withDb(async (pg) =>
      (await pg.query(`select id from public.accounts where slug=$1`, [TEAM_SLUG])).rows[0].id);
    // rebuild first: the suites that ran before this one advanced LRs, and a report of stale rows is
    // a wrong report even when every row in it was once true
    const r = await fetch(`${BASE}/rpt/projection/refresh`, { method: 'POST', headers: H(ops) });
    expect(r.status).toBe(200);
  });

  /* ─────────────────────────── the catalogue ─────────────────────────── */

  it('offers exactly the thirteen reports the proposal names, in three categories', async () => {
    const r = await fetch(`${BASE}/rpt/reports`, { headers: H(ops) });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.reports).toHaveLength(13);
    expect(body.reports.map((x: any) => x.report_key)).toEqual([
      'booking', 'dsr', 'shipment', 'pod_pending', 'invoice_submission',
      'outstanding', 'customer_billing', 'consolidated_invoice',
      'shipment_profile', 'gross_profit', 'customer_revenue', 'transporter_cost', 'po_utilisation',
    ]);
    expect(body.reports.filter((x: any) => x.category === 'operational')).toHaveLength(5);
    expect(body.reports.filter((x: any) => x.category === 'financial')).toHaveLength(3);
    expect(body.reports.filter((x: any) => x.category === 'management')).toHaveLength(5);
    expect(body.guard_violations, 'AT-WEBQ-010: no report reads an operational table').toEqual([]);
    expect(body.projection.shipment_rows).toBeGreaterThan(0);
  });

  it('every one of the thirteen returns rows from the live data', async () => {
    const empty: string[] = [];
    for (const key of ['booking', 'dsr', 'shipment', 'pod_pending', 'invoice_submission', 'outstanding',
      'customer_billing', 'consolidated_invoice', 'shipment_profile', 'gross_profit',
      'customer_revenue', 'transporter_cost', 'po_utilisation']) {
      const out = await report(ops, key, '?limit=1000');
      if (out.count === 0) empty.push(key);
    }
    expect(empty, 'go-live criterion 5 is "generating correctly from live data": an empty report is not evidence').toEqual([]);
  });

  /* ─────────────── the numbers, each against an independent computation ─────────────── */

  it('Gross Profit reconciles to grossProfit.ts on every RPT-fixture LR, not to itself', async () => {
    const out = await report(ops, 'gross_profit', '?limit=1000');
    const raw = await withDb(async (pg) => ({
      charges: (await pg.query(
        `select hr.lr_number, cl.amount_paise, cl.is_disbursement
           from public.lr_charge_lines cl join public.house_records hr on hr.id = cl.house_record_id
          where hr.account_id = $1`, [teamId])).rows,
      costs: (await pg.query(
        `select hr.lr_number, cl.amount_paise
           from public.lr_cost_lines cl join public.house_records hr on hr.id = cl.house_record_id
          where hr.account_id = $1`, [teamId])).rows,
      invoiced: (await pg.query(
        `select hr.lr_number, il.taxable_paise, il.is_disbursement
           from public.customer_invoice_lines il
           join public.customer_invoices ci on ci.id = il.customer_invoice_id and ci.status = 'issued'
           join public.house_records hr on hr.id = il.house_record_id
          where ci.account_id = $1`, [teamId])).rows,
      credited: (await pg.query(
        `select hr.lr_number, cnl.taxable_paise, cnl.is_disbursement
           from public.credit_note_lines cnl
           join public.credit_notes cn on cn.id = cnl.credit_note_id and cn.status = 'issued'
           join public.house_records hr on hr.id = cnl.house_record_id
          where cn.account_id = $1`, [teamId])).rows,
    }));

    let checked = 0;
    for (const row of out.rows) {
      // the independent computation: raw lines -> the pure domain function, in this process
      const charges = raw.charges.filter((c: any) => c.lr_number === row.lr_number)
        .map((c: any) => ({ amount: n(c.amount_paise), isDisbursement: c.is_disbursement }));
      const chargeRevenue = charges.filter((c: any) => !c.isDisbursement).reduce((a: number, c: any) => a + c.amount, 0);
      const net = netRevenue(chargeRevenue,
        raw.invoiced.filter((l: any) => l.lr_number === row.lr_number),
        raw.credited.filter((l: any) => l.lr_number === row.lr_number));
      // a credit note replaces the LR's non-disbursement revenue with the net figure; disbursements still never count
      const expectedGp = calculateGrossProfit(
        [...charges.filter((c: any) => c.isDisbursement), { amount: net, isDisbursement: false }],
        raw.costs.filter((c: any) => c.lr_number === row.lr_number)
          .map((c: any) => ({ amount: n(c.amount_paise) })),
      );
      expect(n(row.revenue_paise), `${row.lr_number} revenue`).toBe(expectedGp.revenue);
      expect(n(row.cost_paise), `${row.lr_number} cost`).toBe(expectedGp.cost);
      expect(n(row.gross_profit_paise), `${row.lr_number} GP`).toBe(expectedGp.grossProfit);
      if (expectedGp.grossProfitPct === null) {
        expect(row.gross_profit_pct, `${row.lr_number} GP% at zero revenue is null, never 0`).toBeNull();
      } else {
        expect(Number(row.gross_profit_pct)).toBeCloseTo(expectedGp.grossProfitPct, 3);
      }
      checked += 1;
    }
    expect(checked, 'the reconciliation must actually have run on real rows').toBeGreaterThan(20);
  });

  it('the Gross Profit per-period roll-up (finance grain, AT-FIN-029) recomputes GP% from the summed halves, it does not average the rows', async () => {
    const byPeriod = await report(fin, 'gross_profit', '?group_by=period');
    expect(byPeriod.grouped).toBe(true);
    expect(byPeriod.count).toBeGreaterThan(0);
    for (const row of byPeriod.rows) {
      const rev = n(row.revenue_paise), cost = n(row.cost_paise);
      expect(n(row.gross_profit_paise)).toBe(rev - cost);
      if (rev === 0) expect(row.gross_profit_pct).toBeNull();
      else expect(Number(row.gross_profit_pct)).toBeCloseTo(((rev - cost) * 100) / rev, 3);
    }
    // and the roll-up totals the same money as the LR-grain report it rolls up — fetched via ops,
    // the persona still holding the ungrouped per-job grain
    const flat = await report(ops, 'gross_profit', '?limit=1000');
    const flatRevenue = flat.rows.reduce((s, r) => s + n(r.revenue_paise), 0);
    expect(byPeriod.rows.reduce((s, r) => s + n(r.revenue_paise), 0)).toBe(flatRevenue);
  });

  it('the Gross Profit aggregate roll-up (management grain, AT-FIN-029) is the whole book as one row, summing to the LR-grain report', async () => {
    const flat = await report(ops, 'gross_profit', '?limit=1000');
    expect(flat.rows.length).toBeGreaterThan(20);
    const flatRevenue = flat.rows.reduce((s, r) => s + n(r.revenue_paise), 0);
    const flatCost = flat.rows.reduce((s, r) => s + n(r.cost_paise), 0);

    const agg = await report(mgmt, 'gross_profit', '?group_by=aggregate');
    expect(agg.grouped).toBe(true);
    expect(agg.rows).toHaveLength(1);
    const row = agg.rows[0]!;
    expect(Object.keys(row)).not.toContain('lr_number');
    expect(Object.keys(row)).not.toContain('customer_code');
    expect(n(row.revenue_paise)).toBe(flatRevenue);
    expect(n(row.cost_paise)).toBe(flatCost);
    expect(n(row.gross_profit_paise)).toBe(flatRevenue - flatCost);
  });

  it('AT-FIN-029 · each desk is refused every Gross Profit grain except the one its role owns', async () => {
    // management: aggregate only
    for (const qs of ['', '?group_by=period', '?group_by=customer', '?group_by=day']) {
      const r = await reportStatus(mgmt, 'gross_profit', qs);
      expect(r.status, `management gross_profit${qs}`).toBe(403);
    }
    // finance: period only
    for (const qs of ['', '?group_by=aggregate', '?group_by=customer', '?group_by=year']) {
      const r = await reportStatus(fin, 'gross_profit', qs);
      expect(r.status, `finance gross_profit${qs}`).toBe(403);
    }
    // operations: the ungrouped per-job grain only — every roll-up dimension is now out of reach
    for (const groupBy of ['aggregate', 'period', 'customer', 'mode', 'route', 'day', 'week', 'quarter', 'year', 'lr']) {
      const r = await reportStatus(ops, 'gross_profit', `?group_by=${groupBy}`);
      expect(r.status, `operations gross_profit?group_by=${groupBy}`).toBe(403);
    }
    // and the positive path for each, once more, alongside the refusals above
    expect((await reportStatus(mgmt, 'gross_profit', '?group_by=aggregate')).status).toBe(200);
    expect((await reportStatus(fin, 'gross_profit', '?group_by=period')).status).toBe(200);
    expect((await reportStatus(ops, 'gross_profit', '')).status).toBe(200);
  });

  it('AT-FIN-026 · the Gross Profit roll-up by master shipment reconciles to raw charge/cost lines, not the view', async () => {
    const byMaster = await report(ops, 'gross_profit', '?group_by=master');
    expect(byMaster.grouped).toBe(true);
    expect(byMaster.count).toBeGreaterThan(0);
    expect(byMaster.rows.every((r) => 'master_shipment_id' in r && 'mawb_number' in r)).toBe(true);

    // raw tables, never the view under test: house_records -> its master, and its own charge/cost lines
    const raw = await withDb(async (pg) => ({
      hr: (await pg.query(
        `select id, master_shipment_id from public.house_records where account_id = $1`, [teamId])).rows,
      masters: (await pg.query(
        `select id, mawb_number from public.master_shipments where account_id = $1`, [teamId])).rows,
      charges: (await pg.query(
        `select hr.id as house_record_id, cl.amount_paise, cl.is_disbursement
           from public.lr_charge_lines cl join public.house_records hr on hr.id = cl.house_record_id
          where hr.account_id = $1`, [teamId])).rows,
      costs: (await pg.query(
        `select hr.id as house_record_id, cl.amount_paise
           from public.lr_cost_lines cl join public.house_records hr on hr.id = cl.house_record_id
          where hr.account_id = $1`, [teamId])).rows,
      invoiced: (await pg.query(
        `select il.house_record_id, il.taxable_paise, il.is_disbursement
           from public.customer_invoice_lines il
           join public.customer_invoices ci on ci.id = il.customer_invoice_id and ci.status = 'issued'
          where ci.account_id = $1`, [teamId])).rows,
      credited: (await pg.query(
        `select cnl.house_record_id, cnl.taxable_paise, cnl.is_disbursement
           from public.credit_note_lines cnl
           join public.credit_notes cn on cn.id = cnl.credit_note_id and cn.status = 'issued'
          where cn.account_id = $1`, [teamId])).rows,
    }));

    const masterMawb = new Map<string, string | null>(raw.masters.map((m: any) => [m.id, m.mawb_number]));
    // an LR not yet assigned to a flight buckets into an explicit 'unassigned' key, never dropped
    const expectedGp = new Map<string, number>();
    for (const h of raw.hr) {
      const chargeRevenue = raw.charges
        .filter((c: any) => c.house_record_id === h.id && !c.is_disbursement)
        .reduce((s: number, c: any) => s + n(c.amount_paise), 0);
      const revenue = netRevenue(chargeRevenue,
        raw.invoiced.filter((l: any) => l.house_record_id === h.id),
        raw.credited.filter((l: any) => l.house_record_id === h.id));
      const cost = raw.costs
        .filter((c: any) => c.house_record_id === h.id)
        .reduce((s: number, c: any) => s + n(c.amount_paise), 0);
      const key = h.master_shipment_id ?? 'unassigned';
      expectedGp.set(key, (expectedGp.get(key) ?? 0) + (revenue - cost));
    }

    let checked = 0;
    for (const row of byMaster.rows) {
      const key = row.master_shipment_id ?? 'unassigned';
      expect(n(row.gross_profit_paise), `master ${key}`).toBe(expectedGp.get(key));
      if (row.master_shipment_id) {
        expect(row.mawb_number, `mawb for master ${key}`).toBe(masterMawb.get(row.master_shipment_id));
      }
      checked += 1;
    }
    expect(checked, 'the reconciliation must actually have run on real rows').toBeGreaterThan(0);

    // and the roll-up as a whole reconciles to the sum of its LRs in the flat per-LR report
    const flat = await report(ops, 'gross_profit', '?limit=1000');
    const flatGp = flat.rows.reduce((s, r) => s + n(r.gross_profit_paise), 0);
    expect(byMaster.rows.reduce((s, r) => s + n(r.gross_profit_paise), 0)).toBe(flatGp);
  });

  it('PO Utilisation reconciles to the append-only spend_drawdown_ledger, summed here', async () => {
    const out = await report(ops, 'po_utilisation');
    const ledger = await withDb(async (pg) => (await pg.query(
      `select sa.po_number, sa.authorised_amount, l.direction, l.amount_paise
         from public.spend_authorisations sa
         left join public.spend_drawdown_ledger l on l.spend_authorisation_id = sa.id
        where sa.account_id = $1`, [teamId])).rows);
    expect(out.count).toBeGreaterThan(0);
    for (const row of out.rows) {
      const mine = ledger.filter((l: any) => l.po_number === row.po_number);
      const authorised = Math.round(Number(mine[0].authorised_amount) * 100);
      // draw adds, reverse subtracts (migration 014) - done in JavaScript, not in SQL
      const consumed = mine.reduce(
        (s: number, l: any) => s + (l.direction === 'draw' ? n(l.amount_paise) : l.direction === 'reverse' ? -n(l.amount_paise) : 0), 0);
      expect(n(row.authorised_paise), `${row.po_number} authorised`).toBe(authorised);
      expect(n(row.consumed_paise), `${row.po_number} consumed`).toBe(consumed);
      expect(n(row.remaining_paise), `${row.po_number} remaining`).toBe(authorised - consumed);
      expect(row.threshold_reached).toBe((consumed * 100) / authorised >= Number(row.alert_threshold_pct));
    }
    // the fixtures deliberately put one PO over its threshold and one under, or the flag proves nothing
    expect(out.rows.some((r) => r.threshold_reached === true)).toBe(true);
    expect(out.rows.some((r) => r.threshold_reached === false)).toBe(true);
  });

  it('Outstanding ages every issued invoice by Date arithmetic done here, and buckets it', async () => {
    const out = await report(ops, 'outstanding', '?limit=1000');
    // What is OWED is the face value less credit notes (017) less receipts (018), both summed here
    // rather than read back from the projection. Until FIN-10 landed this query could stop at
    // customer_invoices, because nothing else could change what was owed.
    const invoices = await withDb(async (pg) => (await pg.query(
      `select ci.invoice_number, ci.invoice_date, ci.grand_total_paise, ci.status::text as status,
              coalesce((select sum(cn.grand_total_paise) from public.credit_notes cn
                         where cn.customer_invoice_id = ci.id and cn.status = 'issued'), 0) as credited_paise,
              coalesce((select sum(case r.direction when 'receipt' then r.amount_paise else -r.amount_paise end)
                          from public.invoice_receipts r where r.customer_invoice_id = ci.id), 0) as paid_paise
         from public.customer_invoices ci where ci.account_id = $1 and ci.status = 'issued'`, [teamId])).rows
      .map((i: any) => ({ ...i, owed: n(i.grand_total_paise) - n(i.credited_paise) - n(i.paid_paise) })));
    // 'en-CA' renders a date as YYYY-MM-DD; node-pg hands a DATE back as a local-midnight Date, so
    // reading it any other way shifts it a day west of IST - the defect the FIN lane already paid for
    const istToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const isoDate = (v: unknown) => (v instanceof Date ? v.toLocaleDateString('en-CA') : String(v).slice(0, 10));
    const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;
    // an invoice settled or reversed in full LEAVES the report rather than sitting in it at zero
    const stillOwed = invoices.filter((i: any) => i.owed > 0);
    expect(out.count).toBe(stillOwed.length);
    expect(invoices.length, 'the tenant carries invoices that are NOT outstanding, or this filter proves nothing')
      .toBeGreaterThan(stillOwed.length);
    for (const row of out.rows) {
      const src = invoices.find((i: any) => i.invoice_number === row.invoice_number);
      expect(src, `${row.invoice_number} must exist in customer_invoices`).toBeTruthy();
      const days = Math.max(0, dayNumber(istToday) - dayNumber(isoDate(src.invoice_date)));
      expect(n(row.age_days), `${row.invoice_number} age`).toBe(days);
      const expectedBucket = days <= 30 ? '0-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
      expect(row.ageing_bucket, `${row.invoice_number} bucket`).toBe(expectedBucket);
      expect(n(row.credited_paise), `${row.invoice_number} credited`).toBe(n(src.credited_paise));
      expect(n(row.paid_paise), `${row.invoice_number} paid`).toBe(n(src.paid_paise));
      expect(n(row.outstanding_paise), `${row.invoice_number} outstanding`).toBe(src.owed);
    }
    // and at least one row is PART paid, or "ages on what is still owed" is an untested sentence
    expect(out.rows.some((r: any) => n(r.paid_paise) > 0 && n(r.outstanding_paise) > 0)).toBe(true);
    // the seed spreads the invoices across all four brackets on purpose
    expect(new Set(out.rows.map((r) => r.ageing_bucket)).size).toBeGreaterThanOrEqual(3);
  });

  it('the ageing filter selects exactly the bucket asked for', async () => {
    const all = await report(ops, 'outstanding', '?limit=1000');
    const bucket = all.rows[0]!.ageing_bucket as string;
    const filtered = await report(ops, 'outstanding', `?ageing=${encodeURIComponent(bucket)}`);
    expect(filtered.count).toBe(all.rows.filter((r) => r.ageing_bucket === bucket).length);
    expect(filtered.rows.every((r) => r.ageing_bucket === bucket)).toBe(true);
  });

  it('Customer Billing totals each customer-month from customer_invoices, summed here', async () => {
    const out = await report(ops, 'customer_billing', '?limit=1000');
    const invoices = await withDb(async (pg) => (await pg.query(
      `select cr.customer_code,
              to_char(date_trunc('month', coalesce(ci.invoice_date, (ci.created_at at time zone 'Asia/Kolkata')::date)), 'YYYY-MM-DD') as month,
              ci.status, ci.grand_total_paise, ci.taxable_paise
         from public.customer_invoices ci
         join public.customer_relationships cr on cr.id = ci.billing_customer_id
        where ci.account_id = $1`, [teamId])).rows);
    for (const row of out.rows) {
      const mine = invoices.filter((i: any) => i.customer_code === row.customer_code
        && i.month === String(row.period_month) && i.status !== 'cancelled');
      expect(n(row.invoice_count), `${row.customer_code} ${row.period_month} count`).toBe(mine.length);
      expect(n(row.total_billed_paise), `${row.customer_code} ${row.period_month} billed`)
        .toBe(mine.reduce((s: number, i: any) => s + n(i.grand_total_paise), 0));
      expect(n(row.taxable_paise)).toBe(mine.reduce((s: number, i: any) => s + n(i.taxable_paise), 0));
    }
    // a cancelled invoice must not be billed to anyone
    const cancelled = invoices.filter((i: any) => i.status === 'cancelled');
    expect(cancelled.length, 'the seed carries a cancelled invoice so this assertion is not vacuous').toBeGreaterThan(0);
    const cancelledValue = cancelled.reduce((s: number, i: any) => s + n(i.grand_total_paise), 0);
    const billedTotal = out.rows.reduce((s, r) => s + n(r.total_billed_paise), 0);
    const allValue = invoices.reduce((s: number, i: any) => s + n(i.grand_total_paise), 0);
    expect(billedTotal).toBe(allValue - cancelledValue);
  });

  it('the DSR reconciles to SVC’s live dsr_rows view — a different query over different tables', async () => {
    const out = await report(ops, 'dsr', '?limit=1000');
    const live = await withDb(async (pg) => (await pg.query(
      `select lr_number, status, mode, mawb_number, chargeable_weight from public.dsr_rows where account_id = $1`,
      [teamId])).rows);
    expect(out.count, 'the projection must carry every LR the operational view sees').toBe(live.length);
    const byLr = new Map<string, any>(live.map((r: any) => [r.lr_number as string, r]));
    for (const row of out.rows) {
      const src = byLr.get(row.lr_number);
      expect(src, `${row.lr_number} is in dsr_rows`).toBeTruthy();
      expect(row.status, `${row.lr_number} status`).toBe(src.status);
      expect(row.mode).toBe(src.mode);
      expect(row.mawb_number ?? null).toBe(src.mawb_number ?? null);
    }
  });

  it('POD Pending is exactly the delivered LRs with no POD, and none of them is waiting negative hours', async () => {
    const out = await report(ops, 'pod_pending', '?limit=1000');
    const pending = await withDb(async (pg) => (await pg.query(
      `select lr_number from public.house_records
        where account_id = $1 and delivered_at is not null and pod_received_at is null
        order by lr_number`, [teamId])).rows.map((r: any) => r.lr_number));
    expect(out.rows.map((r) => r.lr_number).sort()).toEqual(pending.sort());
    expect(out.rows.every((r) => Number(r.hours_pending) >= 0),
      'a delivery in the future once produced -6 hours pending').toBe(true);
  });

  it('Transporter Cost totals each vendor from lr_cost_lines, summed here', async () => {
    const out = await report(ops, 'transporter_cost', '?limit=1000');
    const costs = await withDb(async (pg) => (await pg.query(
      `select coalesce(pv.vendor_name, cl.vendor_name, 'Unattributed') as vendor_name, cl.amount_paise
         from public.lr_cost_lines cl
         left join public.partner_vendors pv on pv.id = cl.vendor_id
        where cl.account_id = $1`, [teamId])).rows);
    const expected = new Map<string, number>();
    for (const c of costs) expected.set(c.vendor_name, (expected.get(c.vendor_name) ?? 0) + n(c.amount_paise));
    const actual = new Map<string, number>();
    for (const r of out.rows) actual.set(r.vendor_name, (actual.get(r.vendor_name) ?? 0) + n(r.cost_paise));
    for (const [vendor, total] of expected) expect(actual.get(vendor), `spend with ${vendor}`).toBe(total);
    expect(out.totals.cost_paise).toBe([...expected.values()].reduce((a, b) => a + b, 0));
  });

  it('the Consolidated Invoice breakdown adds back up to the invoice it breaks down', async () => {
    const out = await report(ops, 'consolidated_invoice', '?limit=1000');
    expect(out.count).toBeGreaterThan(0);
    const byInvoice = new Map<string, Record<string, any>[]>();
    for (const r of out.rows) byInvoice.set(r.invoice_number, [...(byInvoice.get(r.invoice_number) ?? []), r]);
    const headers = await withDb(async (pg) => (await pg.query(
      `select invoice_number, grand_total_paise, taxable_paise, disbursement_paise, total_tax_paise
         from public.customer_invoices where account_id = $1 and kind = 'consolidated'`, [teamId])).rows);
    for (const [number, lines] of byInvoice) {
      const head = headers.find((h: any) => h.invoice_number === number);
      expect(head, `${number} header`).toBeTruthy();
      expect(lines.reduce((s, l) => s + n(l.taxable_paise), 0)).toBe(n(head.taxable_paise));
      expect(lines.reduce((s, l) => s + n(l.disbursement_paise), 0)).toBe(n(head.disbursement_paise));
      expect(lines.reduce((s, l) => s + n(l.tax_paise), 0)).toBe(n(head.total_tax_paise));
      expect(lines.reduce((s, l) => s + n(l.line_total_paise), 0))
        .toBe(n(head.taxable_paise) + n(head.disbursement_paise) + n(head.total_tax_paise));
      expect(lines.length).toBeGreaterThan(1);   // "multi-LR invoice", client scope §19.2
    }
  });

  it('the Booking register counts the LRs created in the window, counted here', async () => {
    const from = '2026-01-01';
    const out = await report(ops, 'booking', `?from=${from}&limit=1000`);
    const created = await withDb(async (pg) => n((await pg.query(
      `select count(*)::int as n from public.house_records
        where account_id = $1 and (created_at at time zone 'Asia/Kolkata')::date >= $2::date`,
      [teamId, from])).rows[0].n));
    expect(out.count).toBe(created);
    expect(out.filters_applied).toEqual({ from });
  });

  it('Invoice Submission computes its status from the tracker, the credits and the receipts', async () => {
    const out = await report(ops, 'invoice_submission', '?limit=1000');
    // The five inputs, read from the operational tables. The status rule is written out HERE, in
    // JavaScript, rather than by calling public.provision_submission_status(): a report checked
    // against the function it uses proves the function is deterministic, which nobody doubted.
    const invoices = await withDb(async (pg) => (await pg.query(
      `select ci.invoice_number, ci.status::text as status, ci.grand_total_paise, ci.created_at,
              coalesce(pe.submission_state, 'pending') as submission_state,
              coalesce((select sum(cn.grand_total_paise) from public.credit_notes cn
                         where cn.customer_invoice_id = ci.id and cn.status = 'issued'), 0) as credited_paise,
              coalesce((select sum(case r.direction when 'receipt' then r.amount_paise else -r.amount_paise end)
                          from public.invoice_receipts r where r.customer_invoice_id = ci.id), 0) as paid_paise
         from public.customer_invoices ci
         left join public.provision_entries pe on pe.customer_invoice_id = ci.id
        where ci.account_id = $1`, [teamId])).rows);
    const expected = (i: any): string => {
      const face = n(i.grand_total_paise), credited = n(i.credited_paise), paid = n(i.paid_paise);
      if (i.status === 'cancelled') return 'CANCELLED';
      if (i.status !== 'issued') return 'PENDING';
      if (credited >= face) return 'CREDITED';
      if (credited + paid >= face) return 'PAID';
      if (i.submission_state === 'couriered') return 'COURIERED';
      if (i.submission_state === 'submitted') return 'SUBMITTED';
      return 'PENDING';
    };
    expect(out.count).toBe(invoices.length);
    for (const row of out.rows) {
      const src = invoices.find((i: any) => (i.invoice_number ?? null) === (row.invoice_number ?? null)
        && i.status === row.invoice_status);
      expect(src, `a source invoice for ${row.invoice_number ?? '(draft)'}`).toBeTruthy();
      expect(row.submission_status, `${row.invoice_number ?? '(draft)'}`).toBe(expected(src));
      // a draft has no tracker row at all: the trigger creates one when the invoice is ISSUED
      if (row.invoice_status === 'draft') expect(row.submission_state).toBe('pending');
    }
    // every value of the client scope §15.1 vocabulary is reachable, plus the one it had no word for
    for (const s of ['PENDING', 'SUBMITTED', 'COURIERED', 'PAID', 'CREDITED', 'CANCELLED']) {
      expect(out.rows.some((r) => r.submission_status === s), `${s} must be reachable`).toBe(true);
    }
    // and the two dates that were structurally always null now carry values
    expect(out.rows.some((r) => r.courier_date !== null), 'a couriered invoice carries a courier date').toBe(true);
    expect(out.rows.some((r) => r.payment_date !== null), 'a settled invoice carries the date the balance reached zero').toBe(true);
  });

  it('Shipment Profile buckets by customer, mode and month, counted here', async () => {
    const out = await report(ops, 'shipment_profile', '?limit=1000');
    const lrs = await withDb(async (pg) => (await pg.query(
      `select cr.customer_code, hr.mode::text as mode,
              to_char(date_trunc('month', coalesce(hr.lr_date, (hr.created_at at time zone 'Asia/Kolkata')::date)), 'YYYY-MM-DD') as month,
              hr.declared_pieces
         from public.house_records hr
         left join public.customer_relationships cr on cr.id = hr.billing_customer_id
        where hr.account_id = $1`, [teamId])).rows);
    expect(out.rows.reduce((s, r) => s + n(r.shipment_count), 0)).toBe(lrs.length);
    for (const row of out.rows) {
      const mine = lrs.filter((l: any) => (l.customer_code ?? null) === (row.customer_code ?? null)
        && l.mode === row.mode && l.month === String(row.period_month));
      expect(n(row.shipment_count), `${row.customer_code}/${row.mode}/${row.period_month}`).toBe(mine.length);
      expect(n(row.pieces)).toBe(mine.reduce((s: number, l: any) => s + n(l.declared_pieces), 0));
    }
  });

  it('Customer Revenue compares a month against the previous month that customer had revenue in', async () => {
    const out = await report(ops, 'customer_revenue', '?limit=1000');
    const byCustomer = new Map<string, Record<string, any>[]>();
    for (const r of out.rows) byCustomer.set(r.customer_code, [...(byCustomer.get(r.customer_code) ?? []), r]);
    for (const [, rows] of byCustomer) {
      const ordered = [...rows].sort((a, b) => String(a.period_month).localeCompare(String(b.period_month)));
      expect(ordered[0]!.prev_period_month, 'the first month has nothing to compare against').toBeNull();
      for (let i = 1; i < ordered.length; i += 1) {
        expect(ordered[i]!.prev_period_month).toBe(ordered[i - 1]!.period_month);
        expect(n(ordered[i]!.prev_revenue_paise)).toBe(n(ordered[i - 1]!.revenue_paise));
        expect(n(ordered[i]!.revenue_delta_paise)).toBe(n(ordered[i]!.revenue_paise) - n(ordered[i - 1]!.revenue_paise));
      }
    }
  });

  it('the Shipment report carries every field the client scope calls a full LR detail view', async () => {
    const out = await report(ops, 'shipment', '?limit=5');
    for (const col of ['lr_number', 'consignor_name', 'consignee_name', 'route', 'mode', 'status',
      'chargeable_weight', 'e_way_bill_numbers', 'customer_invoice_refs', 'delivered_at',
      'pod_received_at', 'revenue_paise', 'cost_paise', 'gross_profit_paise', 'invoice_number']) {
      expect(out.columns, `the Shipment report must expose ${col}`).toContain(col);
    }
  });

  /* ─────────────────────────── filters, guard, roles ─────────────────────────── */

  it('the customer filter narrows to that customer and nothing else', async () => {
    const all = await report(ops, 'dsr', '?limit=1000');
    const code = all.rows.find((r) => r.customer_code)!.customer_code as string;
    const one = await report(ops, 'dsr', `?customer=${code}&limit=1000`);
    expect(one.count).toBe(all.rows.filter((r) => r.customer_code === code).length);
    expect(one.rows.every((r) => r.customer_code === code)).toBe(true);
    expect(one.count).toBeLessThan(all.count);
  });

  it('a filter a report does not support is a 400 naming what it does support', async () => {
    const r = await fetch(`${BASE}/rpt/reports/dsr?vendor=CCM`, { headers: H(ops) });
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.error).toBe('unsupported_filter');
    expect(body.message).toContain('does not filter by vendor');
    expect(body.supported).toContain('mode');
  });

  it('an unknown report key is a 404 that points at the index', async () => {
    const r = await fetch(`${BASE}/rpt/reports/profitability`, { headers: H(ops) });
    expect(r.status).toBe(404);
    expect((await r.json()).message).toContain('GET /rpt/reports');
  });

  it('AT-WEBQ-010 · the guard is clean, and it refuses an operational query when it is asked one', async () => {
    const r = await fetch(`${BASE}/rpt/guard`, { headers: H(ops) });
    expect(r.status).toBe(200);
    expect((await r.json())).toEqual({ ok: true, violations: [] });

    // layer 3, in this process
    expect(() => assertProjectionOnly('select * from public.house_records')).toThrow(ProjectionOnlyViolation);

    // layer 2, in the database, on the same statement — and on a join that only reaches an
    // operational table through a view, which is the way this rule actually gets broken
    await withDb(async (pg) => {
      await expect(pg.query(`select public.rpt_assert_projection_only('select * from public.rpt_dsr_report')`))
        .resolves.toBeTruthy();
      await expect(pg.query(`select public.rpt_assert_projection_only('select * from public.house_records')`))
        .rejects.toThrow(/may not read an operational table/);
      await expect(pg.query(
        `select public.rpt_assert_projection_only('select r.lr_number from public.rpt_dsr_report r join public.dsr_rows d on d.lr_number = r.lr_number')`))
        .rejects.toThrow(/dsr_rows/);
    });
  });

  it('a driver and a customer cannot read reports at all', async () => {
    for (const [who, tok] of [['driver', driver], ['customer', customer]] as const) {
      const r = await fetch(`${BASE}/rpt/reports`, { headers: H(tok) });
      expect(r.status, `${who} must not reach the report surface`).toBe(403);
      expect((await r.json()).message).toContain('decided by the server');
      const one = await fetch(`${BASE}/rpt/reports/gross_profit`, { headers: H(tok) });
      expect(one.status, `${who} must not reach gross profit`).toBe(403);
    }
  });

  it('a driver cannot rebuild the projection either', async () => {
    const r = await fetch(`${BASE}/rpt/projection/refresh`, { method: 'POST', headers: H(driver) });
    expect(r.status).toBe(403);
  });

  /* ─────────────────────────── AT-WEBQ-009 · the incremental pass ─────────────────────────── */

  it('consumes domain_events from the cursor and updates the report, without a full rebuild', async () => {
    const marker = `Reprojected ${Date.now()}`;
    const lr = await withDb(async (pg) => {
      const row = (await pg.query(
        `select id, lr_number from public.house_records
          where account_id = $1 and sfr_number like 'SFR/RPT/%' order by lr_number limit 1`, [teamId])).rows[0];
      await pg.query(`update public.house_records set commodity = $2, last_modified = now() where id = $1`, [row.id, marker]);
      // The event is written WITHOUT an outbox row, on purpose: rpt_consume_events reads
      // domain_events, and this test has no business handing SVC's notification processor a
      // synthetic event to dispatch. emit_domain_event() would have written both.
      await pg.query(
        `insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
         values ($1, 'lr', $2, 'LR_UPDATED', 'system', '{"test":"rptReports"}'::jsonb)`, [teamId, row.id]);
      return row;
    });

    const before = await report(ops, 'shipment', `?limit=1000`);
    expect(before.rows.find((r) => r.lr_number === lr.lr_number)!.commodity,
      'the projection is still on the old value, which is what makes this test meaningful').not.toBe(marker);

    const r = await fetch(`${BASE}/rpt/projection/consume`, { method: 'POST', headers: H(ops) });
    expect(r.status).toBe(200);
    const summary = await r.json();
    expect(summary.mode).toBe('incremental');
    expect(summary.events).toBeGreaterThanOrEqual(1);
    expect(summary.shipments).toBeGreaterThanOrEqual(1);

    const after = await report(ops, 'shipment', `?limit=1000`);
    expect(after.rows.find((r) => r.lr_number === lr.lr_number)!.commodity).toBe(marker);

    const again = await fetch(`${BASE}/rpt/projection/consume`, { method: 'POST', headers: H(ops) });
    expect((await again.json()).events, 'the cursor advanced, so nothing is replayed').toBe(0);
  });

  it('the index reports how far behind the projection is, rather than pretending it is current', async () => {
    await withDb(async (pg) => {
      const row = (await pg.query(
        `select id from public.house_records where account_id = $1 and sfr_number like 'SFR/RPT/%' limit 1`, [teamId])).rows[0];
      await pg.query(
        `insert into public.domain_events (account_id, entity_type, entity_id, event_type, source, payload)
         values ($1, 'lr', $2, 'LR_UPDATED', 'system', '{"test":"lag"}'::jsonb)`, [teamId, row.id]);
    });
    const r = await fetch(`${BASE}/rpt/reports`, { headers: H(ops) });
    expect((await r.json()).events_behind).toBeGreaterThanOrEqual(1);
    await fetch(`${BASE}/rpt/projection/consume`, { method: 'POST', headers: H(ops) });
    const r2 = await fetch(`${BASE}/rpt/reports`, { headers: H(ops) });
    expect((await r2.json()).events_behind).toBe(0);
  });
});


/* ═══════════════════════════════════════════════════════════════════════════════════════════════
 * FINANCE AUDIT A2 · P0-3 and P0-4 · credit notes in Customer Revenue, Gross Profit and Customer Billing
 *
 * Needs only the database (no API): everything runs in ONE transaction that is rolled back, with the
 * services acting as a real finance seat (RLS and has_permission in force) and the projection driven
 * the way the product drives it, rpt_refresh_reporting_projection() to BUILD it and
 * rpt_consume_events() to CATCH UP from the cursor. The reports are read through their own views.
 *
 * THE RULE THIS BLOCK FOLLOWS (the file's own): every expected number is arithmetic done here from the
 * fixture constants below, never read back from the report it is checking.
 *
 *   FREIGHT   100000 paise, taxable, 18% GST (intra-state only when origin = destination; these LRs
 *             run Tamil Nadu -> Karnataka, so IGST)
 *   MATHADI    15000 paise, a disbursement: no GST, never revenue
 *   invoice grand total = 100000 + 15000 + 18000 = 133000 · taxable (revenue) = 100000
 *
 * THE DATING RULE UNDER TEST: a credit note is netted into the period, the customer and the LR of the
 * invoice it reverses, not into the period it was issued in, so an invoice's month is restated when a
 * credit note lands on it later. That is what makes "invoice 100, credit 40 => 60" true in the month the
 * invoice belongs to, and it is written into the catalogue text the report screen shows.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════ */
const dbOnly = describe.runIf(!!DB);
dbOnly('RPT · credit notes are netted in Customer Revenue and Gross Profit, and credit balances show in Customer Billing', () => {
  let client: Client;
  let teamId = '', meena = '';
  const FREIGHT = 100_000, MATHADI = 15_000, GST = 18_000, GRAND = FREIGHT + MATHADI + GST;
  const cust: Record<string, string> = {};
  const lr: Record<string, string> = {};
  const LRN = { A: 'BLIS/MAA/26/995301', B: 'BLIS/MAA/26/995302', C: 'BLIS/MAA/26/995303', D: 'BLIS/MAA/26/995304' } as const;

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
  const invoices = () => createInvoiceService(runnerAs(meena));
  const credits = () => createCreditNoteService(runnerAs(meena));
  const provision = () => createProvisionService(runnerAs(meena));

  /** Bring the reporting projection up to date from its cursor, exactly as POST /rpt/projection/consume does. */
  async function catchUp() {
    const r = (await client.query(`select public.rpt_consume_events($1, 100000) as r`, [teamId])).rows[0].r;
    return r as { events: number; invoices: number; shipments: number };
  }
  const revenueRow = async (customerId: string) =>
    (await client.query(`select * from public.rpt_customer_revenue_report where account_id = $1 and customer_id = $2`, [teamId, customerId])).rows;
  const gpRow = async (lrNumber: string) =>
    (await client.query(`select * from public.rpt_gross_profit_report where account_id = $1 and lr_number = $2`, [teamId, lrNumber])).rows[0];
  const billingRow = async (customerId: string) =>
    (await client.query(`select * from public.rpt_customer_billing_report where account_id = $1 and customer_id = $2`, [teamId, customerId])).rows;

  async function insertLr(key: keyof typeof LRN, customerId: string) {
    const id = (await client.query(
      `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name, mode, payment_mode,
         status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight, delivered_at, pod_received_at)
       values ($1,$2,$3,'RPT Credit Consignor','RPT Credit Consignee','air_d2d','to_be_billed','pod_received','Tamil Nadu','Karnataka',1,50,50,
               now() - interval '2 days', now() - interval '1 day') returning id`, [teamId, LRN[key], customerId])).rows[0].id as string;
    await client.query(
      `insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise)
       values ($1,$2,1,'FREIGHT','Air freight','996531',false,1,'SHIPMENT',$3,$3),
              ($1,$2,2,'MATHADI','Mathadi',null,true,1,'SHIPMENT',$4,$4)`, [teamId, id, FREIGHT, MATHADI]);
    lr[key] = id;
  }
  async function bill(key: keyof typeof LRN) {
    const draft = await invoices().generateIndividual({ accountId: teamId, lrId: lr[key]! });
    return (await invoices().issue({ accountId: teamId, invoiceId: draft.id })).invoice;
  }
  async function credit(invoiceId: string, scope: 'partial' | 'full', taxablePaise = 0) {
    if (scope === 'full') {
      const cn = await credits().generateFull({ accountId: teamId, customerInvoiceId: invoiceId, reasonCode: 'rate_error', reason: 'RPT credit fixture' });
      return credits().issue({ accountId: teamId, creditNoteId: cn.id });
    }
    const freight = (await credits().creditable(teamId, invoiceId)).lines.find((l: any) => l.charge_code === 'FREIGHT')!;
    const cn = await credits().generatePartial({ accountId: teamId, customerInvoiceId: invoiceId, reasonCode: 'rate_error', reason: 'RPT credit fixture',
      lines: [{ invoiceLineId: freight.invoice_line_id, taxablePaise }] });
    return credits().issue({ accountId: teamId, creditNoteId: cn.id });
  }

  beforeAll(async () => {
    client = new Client({ database: DB });
    await client.connect();
    await client.query('begin');
    teamId = (await client.query(`select id from public.accounts where slug = $1`, [TEAM_SLUG])).rows[0].id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username = 'meena'`)).rows[0].user_id;
    for (const [key, code] of [['A', 'RPTCR-A'], ['B', 'RPTCR-B'], ['C', 'RPTCR-C']] as const) {
      const acct = (await client.query(`select tests.create_supabase_user($1, $2) as id`, [`rptcr_${key}`, `rptcr.${key}@svaan.local`])).rows[0].id;
      cust[key] = (await client.query(
        `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
         values ($1,$2,$3,$4) returning id`, [teamId, acct, `RPT Credit Customer ${key}`, code])).rows[0].id as string;
    }
    await insertLr('A', cust.A!);
    await insertLr('B', cust.B!);
    await insertLr('C', cust.C!);
    await insertLr('D', cust.C!);
    // the projection is BUILT now, before any of this suite's invoices exist: everything below must reach it by catching up
    await client.query(`select public.rpt_refresh_reporting_projection($1)`, [teamId]);
  }, 60_000);

  afterAll(async () => { if (client) { await client.query('rollback'); await client.end(); } });

  it('invoice 100, credit 40 => revenue and gross profit show 60; the gross figures beside them do not move', async () => {
    const inv = await bill('A');
    const first = await catchUp();
    expect(first.events, 'the invoice reached the report by catching up from the cursor').toBeGreaterThan(0);

    let rev = await revenueRow(cust.A!);
    expect(rev).toHaveLength(1);
    expect(n(rev[0].revenue_paise)).toBe(FREIGHT);
    expect(n(rev[0].billed_paise)).toBe(GRAND);
    expect(n((await gpRow(LRN.A)).revenue_paise)).toBe(FREIGHT);

    await credit(inv.id, 'partial', 40_000);             // 40000 taxable (+ 7200 GST on it)
    const second = await catchUp();
    expect(second.events, 'a credit note issued AFTER the projection was built is picked up by the next catch-up').toBeGreaterThan(0);
    expect(second.invoices, 'and it re-projects the invoice it reverses').toBeGreaterThanOrEqual(1);

    rev = await revenueRow(cust.A!);
    expect(n(rev[0].revenue_paise), 'Customer Revenue nets the credit note by taxable value').toBe(FREIGHT - 40_000);
    expect(n(rev[0].credited_revenue_paise), 'and shows what it netted, so the correction is not hidden').toBe(40_000);
    expect(n(rev[0].billed_paise), 'the BILLED figure is what left the building and does not change').toBe(GRAND);
    const gp = await gpRow(LRN.A);
    expect(n(gp.revenue_paise), 'Gross Profit revenue is net of the same credit').toBe(FREIGHT - 40_000);
    expect(n(gp.gross_profit_paise)).toBe(FREIGHT - 40_000);          // no cost lines on this LR
    expect(n(gp.disbursement_paise), 'the pass-through is still not revenue and is untouched').toBe(MATHADI);
    expect(Number(gp.gross_profit_pct), 'GP% on net revenue, 100% with no cost').toBeCloseTo(100, 3);
  });

  it('a FULL credit note takes revenue and gross profit to zero, and a zero-revenue LR has a NULL GP%, not 0', async () => {
    const inv = (await client.query(
      `select id from public.customer_invoices where billing_customer_id = $1 and status = 'issued'`, [cust.A])).rows[0];
    await credit(inv.id, 'full');                          // credits what is left: 60000 taxable
    await catchUp();

    const rev = await revenueRow(cust.A!);
    expect(n(rev[0].revenue_paise)).toBe(0);
    expect(n(rev[0].credited_revenue_paise)).toBe(FREIGHT);
    expect(n(rev[0].invoice_count), 'a fully credited invoice is not counted as billing activity').toBe(0);
    expect(n(rev[0].lr_count)).toBe(0);
    const gp = await gpRow(LRN.A);
    expect(n(gp.revenue_paise)).toBe(0);
    expect(n(gp.gross_profit_paise)).toBe(0);
    expect(gp.gross_profit_pct).toBeNull();
  });

  it('then a re-bill counts ONCE: the reversed invoice is not added back and not left subtracted', async () => {
    const again = await bill('A');                          // the LR was released by the full credit note
    await catchUp();

    let rev = await revenueRow(cust.A!);
    expect(n(rev[0].revenue_paise)).toBe(FREIGHT);
    expect(n(rev[0].invoice_count)).toBe(1);
    expect(n(rev[0].lr_count)).toBe(1);
    expect(n(rev[0].billed_paise), 'billed counts what was raised: the original and the replacement').toBe(2 * GRAND);
    expect(n((await gpRow(LRN.A)).revenue_paise)).toBe(FREIGHT);

    // a credit note on the REPLACEMENT is netted too, and only once
    await credit(again.id, 'partial', 25_000);
    await catchUp();
    rev = await revenueRow(cust.A!);
    expect(n(rev[0].revenue_paise)).toBe(FREIGHT - 25_000);
    expect(n((await gpRow(LRN.A)).revenue_paise)).toBe(FREIGHT - 25_000);

    // a full rebuild lands on exactly the same numbers as the incremental path did
    await client.query(`select public.rpt_refresh_reporting_projection($1)`, [teamId]);
    rev = await revenueRow(cust.A!);
    expect(n(rev[0].revenue_paise)).toBe(FREIGHT - 25_000);
    expect(n((await gpRow(LRN.A)).revenue_paise)).toBe(FREIGHT - 25_000);
  });

  it('a customer who paid and was then credited in full is in credit: Customer Billing shows it, outstanding keeps its meaning', async () => {
    const inv = await bill('B');
    await provision().recordReceipt({ accountId: teamId, invoiceId: inv.id, amountPaise: GRAND, method: 'neft', reference: 'UTR/RPT-CB' });
    await credit(inv.id, 'full');
    await catchUp();

    const rows = await billingRow(cust.B!);
    expect(rows).toHaveLength(1);
    expect(n(rows[0].paid_paise)).toBe(GRAND);
    expect(n(rows[0].credited_paise)).toBe(GRAND);
    expect(n(rows[0].outstanding_paise), 'nothing is owed BY the customer').toBe(0);
    expect(n(rows[0].credit_balance_paise), 'and the GRAND it paid is owed TO the customer').toBe(GRAND);
    // the Outstanding report is about what is owed by customers: the invoice is not in it, and nothing was widened to put it there
    const out = (await client.query(
      `select count(*)::int as c from public.rpt_outstanding_report where account_id = $1 and customer_id = $2`, [teamId, cust.B])).rows[0].c;
    expect(out).toBe(0);
    const facts = (await client.query(
      `select outstanding_paise, credit_balance_paise from public.rpt_invoice_facts where source_customer_invoice_id = $1`, [inv.id])).rows[0];
    expect(n(facts.outstanding_paise)).toBe(0);
    expect(n(facts.credit_balance_paise)).toBe(GRAND);
  });

  it('facts left stale by the very bug dom133 fixes (a credit note issued BEFORE the migration) are repaired by the migration\'s own backfill', async () => {
    // Reproduce the state the old projector left: invoices projected, then credit notes and a receipt issued whose events nothing
    // consumed (CREDIT_NOTE_ISSUED was skipped by rpt_consume_events before dom133). The cursor is deliberately NOT advanced.
    const c1 = await bill('C');
    const c2 = await bill('D');
    await catchUp();                                                         // the facts are current as of both invoices
    await provision().recordReceipt({ accountId: teamId, invoiceId: c1.id, amountPaise: GRAND, method: 'neft', reference: 'UTR/RPT-STALE' });
    await credit(c1.id, 'partial', 30_000);                                  // paid in full, then 30000 + 5400 GST credited: 35400 owed back
    await credit(c2.id, 'full');                                             // reversed in full
    const stale = async (id: string) => (await client.query(
      `select credited_paise::text as credited, paid_paise::text as paid, outstanding_paise::text as outstanding, credit_balance_paise::text as cb,
              credited_taxable_paise::text as ctx, submission_status from public.rpt_invoice_facts where source_customer_invoice_id = $1`, [id])).rows[0];
    const live = async (id: string) => (await client.query(
      `select credited_paise::text as credited, paid_paise::text as paid, outstanding_paise::text as outstanding, credit_balance_paise::text as cb,
              submission_status from public.ar_provision_register where customer_invoice_id = $1`, [id])).rows[0];

    // guard against a vacuous test: the facts really are stale, and the register (live) really does differ
    expect(await stale(c1.id)).toMatchObject({ credited: '0', cb: '0', ctx: '0' });
    expect(await live(c1.id)).toMatchObject({ credited: '35400', cb: '35400', outstanding: '0' });
    expect((await stale(c2.id)).submission_status).not.toBe('CREDITED');
    const before = (await revenueRow(cust.C!))[0];
    expect(n(before.invoice_count), 'stale: the fully credited invoice is still counted').toBe(2);

    // run the migration's own backfill block, exactly as written
    const file = readFileSync(new URL('../../../../apps/web/supabase/migrations/20260823200025_dom133_reports_net_credit_notes.sql', import.meta.url), 'utf8');
    const block = file.slice(file.indexOf('-- BACKFILL-BEGIN'), file.indexOf('-- BACKFILL-END'));
    expect(block, 'the backfill markers must be found, or this test runs nothing').toContain('rpt_project_invoice');
    await client.query(block);

    const c1fact = await stale(c1.id), c1live = await live(c1.id);
    expect(c1fact).toMatchObject({ credited: c1live.credited, paid: c1live.paid, outstanding: c1live.outstanding, cb: c1live.cb, submission_status: c1live.submission_status });
    expect(c1fact).toMatchObject({ credited: '35400', cb: '35400', ctx: '30000' });
    const c2fact = await stale(c2.id);
    expect(c2fact.submission_status).toBe('CREDITED');
    expect(c2fact.credited).toBe((await live(c2.id)).credited);

    const bill_ = (await billingRow(cust.C!))[0];
    expect(n(bill_.credit_balance_paise), 'Customer Billing shows what the customer is owed back').toBe(35_400);
    const rev = (await revenueRow(cust.C!))[0];
    expect(n(rev.invoice_count), 'and the fully credited invoice no longer counts as billing activity').toBe(1);
    expect(n(rev.lr_count)).toBe(1);
    expect(n(rev.revenue_paise)).toBe(FREIGHT - 30_000);                      // c1 net 70000; c2 reversed to 0
    expect(n((await gpRow(LRN.D)).revenue_paise)).toBe(0);
  });

  it('the catalogue text the report screen shows states the dating rule', async () => {
    const cat = (await client.query(
      `select report_key, summary, source_note from public.rpt_report_catalogue where report_key in ('customer_revenue','gross_profit')`)).rows;
    expect(cat).toHaveLength(2);
    for (const c of cat) {
      expect(`${c.summary} ${c.source_note}`, `${c.report_key} must say credit notes are netted and against which period`)
        .toMatch(/credit note/i);
      expect(`${c.summary} ${c.source_note}`).toMatch(/period of the invoice|the invoice it reverses/i);
    }
  });
});
