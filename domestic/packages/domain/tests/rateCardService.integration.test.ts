/**
 * AT-COM-008/009/010/012/013 · rate cards and auto-application against the REAL schema, as real
 * authenticated sessions (RLS + has_permission in force, never service-role), over the SEEDED
 * demo tenant.
 *
 * The claim under test is the proposal's own sentence: "When a shipment is created, charges
 * auto-populate from the rate card. No manual calculation." Every LR below is created and priced
 * without a single amount being typed.
 *
 * Requires a clean-room database with scripts/seed-demo.sql applied (TRIZEL_TEST_DB); skips
 * loudly otherwise. Everything runs inside one transaction that is rolled back, so the database
 * is unchanged afterwards and no other suite's fixtures move. The house records created here use
 * the 000960-000969 block this lane claims in seed-demo.sql's registry; no seed file creates them.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import {
  createRateCardService, PermissionDeniedError, AlreadyRatedError, LrAlreadyInvoicedError,
  MissingOverrideReasonError, NoBillingCustomerError, UnknownChargeCodeError, LrNotFoundError,
} from '../src/rateCardService.js';
import { AmbiguousRateError } from '../src/rateResolver.js';
import { createChargeLineService } from '../src/chargeLineService.js';
import { OVERRIDE_PERMISSIONS } from '../src/rateCardService.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!DBNAME);

let client: Client;
let teamId: string, otherId: string, cust1: string, cust2: string;
let owner: string, kavitha: string, priya: string, meena: string, deepa: string, otherOwner: string;
let MAA: string, DEL: string, BOM: string;
let card1: string, card2: string;
let vAir: string, vPickup: string, vDelivery: string, vInterbranch: string;
const lr: Record<string, string> = {};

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
const asOwner = () => createRateCardService(runnerAs(owner));
const asKavitha = () => createRateCardService(runnerAs(kavitha));
const asPriya = () => createRateCardService(runnerAs(priya));
const asDeepa = () => createRateCardService(runnerAs(deepa));
const asOtherTenant = () => createRateCardService(runnerAs(otherOwner));
const num = (v: any) => Number(v);

/** Creates a house record inside the open transaction and returns its id. */
async function makeLr(n: string, over: {
  customer: string; mode: string; origin: string; destination: string | null;
  destinationState: string; pieces: number; declaredKg: number | null; chargeableKg?: number | null;
  status?: string; packages?: Array<{ pieces: number; l: number; b: number; h: number }>;
}): Promise<string> {
  const id = (await client.query(
    `insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
       mode, payment_mode, status, origin_state, destination_state, origin_location_id, destination_location_id,
       declared_pieces, gross_weight_declared, chargeable_weight, lr_date)
     values ($1,$2,$3,'COM Fixture Consignor','COM Fixture Consignee',$4::public.transport_mode,'to_be_billed',
             $5::public.lr_status,'Tamil Nadu',$6,$7,$8,$9,$10,$11,current_date)
     returning id`,
    [teamId, `BLIS/MAA/26/${n}`, over.customer, over.mode, over.status ?? 'draft', over.destinationState,
     over.origin, over.destination, over.pieces, over.declaredKg, over.chargeableKg ?? null])).rows[0].id;
  for (const p of over.packages ?? [{ pieces: over.pieces, l: 60, b: 40, h: 40 }]) {
    await client.query(
      `insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm, packaging)
       values ($1,$2,$3,$4,$5,$6,'Carton')`, [teamId, id, p.pieces, p.l, p.b, p.h]);
  }
  lr[n] = id;
  return id;
}

/** A raw (superuser) statement inside its own savepoint, so an EXPECTED failure does not abort the transaction. */
async function raw(sql: string, params: unknown[] = []) {
  await client.query('savepoint raw');
  try { const r = await client.query(sql, params as any[]); await client.query('release savepoint raw'); return r; }
  catch (e) { await client.query('rollback to savepoint raw'); throw e; }
}

const lines = async (lrId: string) =>
  (await client.query(`select * from public.lr_charge_lines where house_record_id=$1 order by line_no`, [lrId])).rows;
const costs = async (lrId: string) =>
  (await client.query(`select * from public.lr_cost_lines where house_record_id=$1 order by line_no`, [lrId])).rows;

d('COM · rate cards, auto-application and GP from resolved rates, on the seeded demo tenant', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    otherId = (await client.query(`select id from public.accounts where slug='other-lsp-demo'`)).rows[0].id;
    cust1 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [teamId])).rows[0].id;
    cust2 = (await client.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C2'`, [teamId])).rows[0].id;
    owner = (await client.query(`select primary_owner_user_id from public.accounts where id=$1`, [teamId])).rows[0].primary_owner_user_id;
    kavitha = (await client.query(`select user_id from public.field_personas where demo_username='kavitha'`)).rows[0].user_id;
    priya = (await client.query(`select user_id from public.field_personas where demo_username='priya'`)).rows[0].user_id;
    meena = (await client.query(`select user_id from public.field_personas where demo_username='meena'`)).rows[0].user_id;
    deepa = (await client.query(`select user_id from public.field_personas where demo_username='deepa'`)).rows[0].user_id;
    otherOwner = (await client.query(`select id from auth.users where email='other.owner@svaan.local'`)).rows[0].id;
    for (const [k, code] of [['MAA', 'MAA'], ['DEL', 'DEL'], ['BOM', 'BOM']] as const) {
      const id = (await client.query(`select id from public.locations where location_code=$1`, [code])).rows[0].id;
      if (k === 'MAA') MAA = id; else if (k === 'DEL') DEL = id; else BOM = id;
    }
    card1 = (await client.query(`select id from public.customer_rate_cards where account_id=$1 and card_code='RC-SI-2026-AIR'`, [teamId])).rows[0].id;
    card2 = (await client.query(`select id from public.customer_rate_cards where account_id=$1 and card_code='RC-ST-2026-D2D'`, [teamId])).rows[0].id;
    for (const [k, code] of [['air', 'AIRIND'], ['pickup', 'CCM'], ['delivery', 'MLM'], ['ib', 'BLISIB']] as const) {
      const id = (await client.query(`select id from public.partner_vendors where account_id=$1 and vendor_code=$2`, [teamId, code])).rows[0].id;
      if (k === 'air') vAir = id; else if (k === 'pickup') vPickup = id; else if (k === 'delivery') vDelivery = id; else vInterbranch = id;
    }

    // 000960 · the headline case: MAA -> DEL, 184 kg declared, nothing weighed yet.
    await makeLr('000960', { customer: cust1, mode: 'air_a2a', origin: MAA, destination: DEL, destinationState: 'Delhi', pieces: 6, declaredKg: 184 });
    // 000961 · same card, a lane the exact line does not cover -> the wildcard fallback, and dense
    //          enough (volumetric 2 kg against 20 declared) that the minimum charge decides.
    await makeLr('000961', { customer: cust1, mode: 'air_a2a', origin: MAA, destination: BOM, destinationState: 'Maharashtra', pieces: 2, declaredKg: 20,
      packages: [{ pieces: 1, l: 30, b: 20, h: 20 }] });
    // 000962 · a volumetric shipment: light but bulky, so the tenant's configured divisor decides.
    await makeLr('000962', { customer: cust1, mode: 'air_a2a', origin: MAA, destination: DEL, destinationState: 'Delhi', pieces: 4, declaredKg: 30,
      packages: [{ pieces: 4, l: 100, b: 80, h: 60 }] });
  });

  afterAll(async () => { await client.query('rollback'); await client.end(); });

  /* ───────────────────── the headline claim ───────────────────── */

  it('an LR prices itself from the customer rate card with no human input', async () => {
    const out = await asPriya().applyRateCard({ accountId: teamId, lrId: lr['000960']! });
    expect(out.skipped).toBeNull();
    expect(out.rateCardCode).toBe('RC-SI-2026-AIR');
    expect(out.applied).toBe(4);
    expect(out.weight).toMatchObject({ weightKg: 184, basis: 'declared' });

    const l = await lines(lr['000960']!);
    expect(l.map((x) => x.charge_code)).toEqual(['FREIGHT', 'PICKUP', 'HANDLING', 'MATHADI']);
    for (const x of l) {
      expect(x.is_auto_rated).toBe(true);
      expect(String(x.rate_source)).toMatch(/^rate_line:[0-9a-f-]{36}$/);
      expect(x.override_reason).toBeNull();
      // every auto-rated line multiplies out, or migration 016's CHECK would have refused it
      expect(Math.round(num(x.quantity) * num(x.rate_paise))).toBe(num(x.amount_paise));
    }
    const byCode = Object.fromEntries(l.map((x) => [x.charge_code, x]));
    // 184 kg lands in the +100 slab (100-250) of the MAA->DEL line: Rs 64.00/kg
    expect(num(byCode.FREIGHT.amount_paise)).toBe(184 * 6400);
    expect(byCode.FREIGHT.description).toContain('slab +100');
    expect(num(byCode.PICKUP.amount_paise)).toBe(60000);
    // handling is Rs 1.50/kg = 27,600 paise, below the Rs 350.00 minimum, so the minimum wins
    expect(num(byCode.HANDLING.amount_paise)).toBe(35000);
    expect(byCode.HANDLING.description).toContain('minimum charge');
    expect(num(byCode.MATHADI.amount_paise)).toBe(15000);
  });

  it('the SAC code and disbursement flag are snapshotted from the charge catalogue, not invented', async () => {
    const l = await lines(lr['000960']!);
    const attrs = Object.fromEntries((await client.query(
      `select charge_code, sac_code, is_disbursement from public.charge_tax_attributes where account_id=$1`, [teamId])).rows
      .map((a: any) => [a.charge_code, a]));
    for (const x of l) {
      expect(x.sac_code).toBe(attrs[x.charge_code].sac_code);
      expect(x.is_disbursement).toBe(attrs[x.charge_code].is_disbursement);
    }
    expect(l.find((x) => x.charge_code === 'MATHADI')!.is_disbursement).toBe(true);
    expect(l.find((x) => x.charge_code === 'MATHADI')!.sac_code).toBeNull();
  });

  it('an exact lane beats the wildcard on the same card; another lane falls back to it', async () => {
    const out = await asPriya().applyRateCard({ accountId: teamId, lrId: lr['000961']! });
    expect(out.applied).toBe(4);
    const byCode = Object.fromEntries((await lines(lr['000961']!)).map((x) => [x.charge_code, x]));
    // 20 kg x Rs 85.00 = 170,000 paise, below the wildcard line's Rs 2,000.00 minimum
    expect(num(byCode.FREIGHT.amount_paise)).toBe(200000);
    expect(byCode.FREIGHT.description).toContain('minimum charge');
    // ... and the slab line, which is MAA->DEL only, did not price this MAA->BOM shipment
    expect(byCode.FREIGHT.description).not.toContain('slab');
  });

  /* ───────────────────── the weight the server resolves ───────────────────── */

  it('chargeable weight is the tenant-configured volumetric weight when it beats the declared one', async () => {
    // 4 pieces of 100x80x60 cm = 1,920,000 cm3; at the seeded AIR_A2A divisor of 6,000 that is
    // 320 kg volumetric against 30 kg declared.
    const divisor = num((await client.query(
      `select value #>> '{}' as v from public.tenant_config where account_id=$1 and key='volumetric_divisor.AIR_A2A'`, [teamId])).rows[0].v);
    expect(divisor).toBe(6000);
    const out = await asPriya().applyRateCard({ accountId: teamId, lrId: lr['000962']! });
    expect(out.weight).toMatchObject({ basis: 'declared', divisor: 6000 });
    expect(out.weight!.weightKg).toBe((4 * 100 * 80 * 60) / divisor);
    const freight = (await lines(lr['000962']!)).find((x) => x.charge_code === 'FREIGHT')!;
    expect(num(freight.quantity)).toBe(320);
    expect(num(freight.amount_paise)).toBe(320 * 5900);   // the +250 slab
  });

  it('the divisor is read from tenant_config, so changing it changes the price without a release', async () => {
    await client.query(
      `update public.tenant_config set value='5000'::jsonb where account_id=$1 and key='volumetric_divisor.AIR_A2A'`, [teamId]);
    const preview = await asPriya().resolvePreview({
      accountId: teamId, customerId: cust1, mode: 'air_a2a', originLocationId: MAA, destinationLocationId: DEL,
      chargeableWeightKg: (await asPriya().resolveWeight(teamId, await asPriya().loadLr(teamId, lr['000962']!))).weightKg,
    });
    expect(preview.chargeable_weight_kg).toBe((4 * 100 * 80 * 60) / 5000);   // 384 kg
    await client.query(
      `update public.tenant_config set value='6000'::jsonb where account_id=$1 and key='volumetric_divisor.AIR_A2A'`, [teamId]);
  });

  it('an already-weighed LR keeps the weight the server wrote; nothing is recomputed', async () => {
    await client.query(`update public.house_records set chargeable_weight=97.5 where id=$1`, [lr['000962']!]);
    const w = await asPriya().resolveWeight(teamId, await asPriya().loadLr(teamId, lr['000962']!));
    expect(w).toMatchObject({ weightKg: 97.5, basis: 'chargeable_weight', divisor: null });
    await client.query(`update public.house_records set chargeable_weight=null where id=$1`, [lr['000962']!]);
  });

  /* ───────────────────── re-rating and overrides ───────────────────── */

  it('re-rating a priced LR is refused unless replace is asked for, and then it keeps manual lines', async () => {
    const svc = asKavitha();
    await expect(svc.applyRateCard({ accountId: teamId, lrId: lr['000960']! })).rejects.toBeInstanceOf(AlreadyRatedError);

    // a hand-typed line an operator added, through FIN's own service
    await createChargeLineService(runnerAs(kavitha)).addChargeLine({
      accountId: teamId, lrId: lr['000960']!, chargeCode: 'DOCKET', description: 'Docket typed by the desk',
      quantity: 1, unit: 'SHIPMENT', ratePaise: 5000,
    });
    // the airline confirms a heavier weight; the LR is re-rated
    await client.query(`update public.house_records set chargeable_weight=260 where id=$1`, [lr['000960']!]);
    const out = await svc.applyRateCard({ accountId: teamId, lrId: lr['000960']!, replace: true });
    expect(out.replaced).toBe(4);
    expect(out.applied).toBe(4);
    expect(out.weight).toMatchObject({ weightKg: 260, basis: 'chargeable_weight' });

    const l = await lines(lr['000960']!);
    expect(l.map((x) => x.charge_code).sort()).toEqual(['DOCKET', 'FREIGHT', 'HANDLING', 'MATHADI', 'PICKUP']);
    const byCode = Object.fromEntries(l.map((x) => [x.charge_code, x]));
    expect(num(byCode.FREIGHT.amount_paise)).toBe(260 * 5900);   // now the +250 slab
    expect(byCode.DOCKET.is_auto_rated).toBe(false);             // the hand-typed line survived
    expect(num(byCode.DOCKET.amount_paise)).toBe(5000);
  });

  it('an override needs a reason: the service refuses without one and clears is_auto_rated with one', async () => {
    const svc = asKavitha();
    const freight = (await lines(lr['000960']!)).find((x) => x.charge_code === 'FREIGHT')!;
    await expect(svc.overrideChargeLine({
      accountId: teamId, chargeLineId: freight.id, overrideReason: '  ', amountPaise: 1,
    })).rejects.toBeInstanceOf(MissingOverrideReasonError);

    const after = await svc.overrideChargeLine({
      accountId: teamId, chargeLineId: freight.id, overrideReason: 'Goodwill credit agreed with the customer on the phone',
      amountPaise: 1_400_000,
    });
    expect(after.is_auto_rated).toBe(false);
    expect(after.override_reason).toContain('Goodwill');
    expect(after.rate_source).toBe('manual-override');
    expect(num(after.amount_paise)).toBe(1_400_000);
  });

  it('an override is refused by the DATABASE too, not only by the service (migration 016)', async () => {
    const pickup = (await lines(lr['000960']!)).find((x) => x.charge_code === 'PICKUP')!;
    await expect(raw(`update public.lr_charge_lines set amount_paise = 999999 where id=$1`, [pickup.id]))
      .rejects.toThrow(/lr_charge_lines_override_logged/);
    await expect(raw(`update public.lr_charge_lines set amount_paise = 999999, override_reason='logged' where id=$1`, [pickup.id]))
      .resolves.toBeTruthy();
    await raw(`update public.lr_charge_lines set amount_paise=$2, override_reason=null where id=$1`,
      [pickup.id, pickup.amount_paise]);
    // the same rule holds on the buy side
    const cost = (await client.query(
      `insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise)
       values ($1,$2,90,'OTHER','check fixture',1,'SHIPMENT',1000,1000) returning id`, [teamId, lr['000960']!])).rows[0].id;
    await expect(raw(`update public.lr_cost_lines set amount_paise = 5 where id=$1`, [cost]))
      .rejects.toThrow(/lr_cost_lines_override_logged/);
    await raw(`delete from public.lr_cost_lines where id=$1`, [cost]);
  });

  it('an overridden line survives the next re-rating, and is not duplicated by it', async () => {
    const out = await asKavitha().applyRateCard({ accountId: teamId, lrId: lr['000960']!, replace: true });
    expect(out.replaced).toBe(3);          // FREIGHT is no longer auto-rated, so it is not replaced
    expect(out.applied).toBe(3);           // ... and not re-created either
    expect(out.preserved).toEqual(['FREIGHT']);
    const l = await lines(lr['000960']!);
    const freight = l.filter((x) => x.charge_code === 'FREIGHT');
    expect(freight).toHaveLength(1);       // ONE freight line, not the overridden one plus a fresh one
    expect(num(freight[0]!.amount_paise)).toBe(1_400_000);
    expect(freight[0]!.override_reason).toContain('Goodwill');
    // the hand-typed docket line is likewise left alone
    expect(l.filter((x) => x.charge_code === 'DOCKET')).toHaveLength(1);
  });

  /* ───────────────────── ambiguity ───────────────────── */

  it('two equally good rate lines are an error naming both, never a silent pick', async () => {
    // a second card for the same customer and mode whose FREIGHT line is exactly as specific,
    // exactly as wide and starts on the same day as the first card's wildcard line
    const clash = (await client.query(
      `insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode, effective_from, effective_to)
       values ($1,$2,'RC-SI-CLASH','Clashing card','air_a2a', current_date - 200, current_date + 165) returning id`,
      [teamId, cust1])).rows[0].id;
    await client.query(
      `insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise, effective_from)
       values ($1,$2,'FREIGHT','per_kg', 9100, current_date - 200)`, [teamId, clash]);

    let thrown: AmbiguousRateError | null = null;
    try { await asPriya().applyRateCard({ accountId: teamId, lrId: lr['000961']!, replace: true }); }
    catch (e) { thrown = e as AmbiguousRateError; }
    expect(thrown).toBeInstanceOf(AmbiguousRateError);
    expect(thrown!.candidates).toHaveLength(2);
    expect(thrown!.message).toContain('RC-SI-CLASH/FREIGHT');
    expect(thrown!.message).toContain('RC-SI-2026-AIR/FREIGHT');
    // and nothing was written: the LR still carries what it had
    expect((await lines(lr['000961']!)).length).toBe(4);

    await client.query(`update public.customer_rate_cards set is_active=false where id=$1`, [clash]);
    // with the clash deactivated the same call succeeds again
    await expect(asPriya().applyRateCard({ accountId: teamId, lrId: lr['000961']!, replace: true })).resolves.toMatchObject({ applied: 4 });
  });

  /* ───────────────────── the buy side ───────────────────── */

  it('assigning vendors auto-applies their contracted buy rates to the cost lines', async () => {
    const out = await asPriya().applyVendorRates({
      accountId: teamId, lrId: lr['000960']!, replace: true,
      assignments: [
        { costCode: 'AIR_FREIGHT', vendorId: vAir },
        { costCode: 'PICKUP_TRANSPORT', vendorId: vPickup },
        { costCode: 'DELIVERY_TRANSPORT', vendorId: vDelivery },
      ],
    });
    expect(out.applied).toBe(3);
    expect(out.skipped).toEqual([]);
    const c = await costs(lr['000960']!);
    for (const x of c) {
      expect(x.is_auto_rated).toBe(true);
      expect(String(x.rate_source)).toMatch(/^vendor_rate:[0-9a-f-]{36}$/);
      expect(x.vendor_id).not.toBeNull();
      expect(Math.round(num(x.quantity) * num(x.rate_paise))).toBe(num(x.amount_paise));
    }
    const byCode = Object.fromEntries(c.map((x) => [x.cost_code, x]));
    expect(num(byCode.AIR_FREIGHT.amount_paise)).toBe(260 * 3700);   // the +250 buy slab
    expect(num(byCode.PICKUP_TRANSPORT.amount_paise)).toBe(40000);
    expect(num(byCode.DELIVERY_TRANSPORT.amount_paise)).toBe(45000);
    expect(byCode.AIR_FREIGHT.carrier_id).not.toBeNull();            // the airline vendor carries the platform carrier
  });

  it('a vendor with no rate for that cost code is reported, not silently priced at zero', async () => {
    const out = await asPriya().applyVendorRates({
      accountId: teamId, lrId: lr['000961']!,
      assignments: [{ costCode: 'HANDLING', vendorId: vInterbranch }],
    });
    expect(out.applied).toBe(0);
    expect(out.skipped).toEqual([{ cost_code: 'HANDLING', vendor_id: vInterbranch, reason: 'no_vendor_rate' }]);
  });

  it('all four docs/01 §10 vendor categories are in the seeded partner network (four of the six OQ-043 names)', async () => {
    const cats = (await asPriya().listVendors(teamId, { activeOnly: true })).map((v: any) => v.category).sort();
    expect(cats).toEqual(['airline', 'delivery_transport', 'interbranch', 'pickup_transport']);
  });

  /* ───────────────────── GP, from resolved numbers ───────────────────── */

  it('GP on that LR is computed from resolved buy and sell rates, not from seeded ones', async () => {
    const gp = await asPriya().grossProfit(teamId, lr['000960']!);
    const sell = await lines(lr['000960']!);
    const buy = await costs(lr['000960']!);
    const revenue = sell.filter((x) => !x.is_disbursement).reduce((s, x) => s + num(x.amount_paise), 0);
    const cost = buy.reduce((s, x) => s + num(x.amount_paise), 0);
    expect(gp.revenue_paise).toBe(revenue);
    expect(gp.cost_paise).toBe(cost);
    expect(gp.gross_profit_paise).toBe(revenue - cost);
    expect(gp.gp_pct).toBe(Math.round(((revenue - cost) / revenue) * 100 * 100) / 100);
    // the disbursement is out of revenue but on the invoice (docs/01 §11)
    expect(revenue).toBe(sell.reduce((s, x) => s + num(x.amount_paise), 0) - 15000);
    // and the provenance says where both halves came from
    expect(gp.sources.buy_auto_rated).toBe(gp.sources.buy_lines);
    expect(gp.sources.rate_sources).toContain('rate_line');
    expect(gp.sources.rate_sources).toContain('vendor_rate');
  });

  it('a fully auto-rated LR yields GP with no manual line anywhere in it', async () => {
    await asPriya().applyRateCard({ accountId: teamId, lrId: lr['000962']!, replace: true });
    await asPriya().applyVendorRates({
      accountId: teamId, lrId: lr['000962']!, replace: true,
      assignments: [{ costCode: 'AIR_FREIGHT', vendorId: vAir }, { costCode: 'PICKUP_TRANSPORT', vendorId: vPickup }],
    });
    const gp = await asPriya().grossProfit(teamId, lr['000962']!);
    expect(gp.sources.sell_auto_rated).toBe(gp.sources.sell_lines);
    expect(gp.sources.buy_auto_rated).toBe(gp.sources.buy_lines);
    expect(gp.sources.rate_sources.sort()).toEqual(['rate_line', 'vendor_rate']);
    // 320 kg: sell +250 slab at Rs 59.00, buy +250 slab at Rs 37.00. Handling is Rs 1.50/kg =
    // 48,000 paise here, ABOVE its Rs 350.00 minimum, so the minimum does not bite on this one.
    expect(gp.revenue_paise).toBe(320 * 5900 + 60000 + 320 * 150);
    expect(gp.cost_paise).toBe(320 * 3700 + 40000);
    expect(gp.gross_profit_paise).toBeGreaterThan(0);
  });

  /* ───────────────────── the three permission tiers ───────────────────── */

  it('applying a rate, setting a rate and overriding a line are three different permissions', async () => {
    // THE BOUNDARY SEAT IS `deepa` (lsp_management), NOT priya, SINCE 23 AUG. This assertion used to
    // run as priya, described in its own comment as "member: shipments.view, rate_cards.view,
    // vendors.view" - which was true of her PLATFORM DEFAULT, not of her job. When TRZ-PLT gave the
    // ops desk its real role (lsp_operations_manager), priya gained rate_cards.create/edit and
    // shipments.manage from the platform's own 20250708232000 migration, and every refusal below
    // became an acceptance. The test had been asserting against a person who happened to be
    // under-privileged rather than against a role chosen for the boundary.
    //
    // lsp_management is that role: it APPROVES rate cards (rate_cards.approve) and does not author
    // them, so it reads and previews but cannot apply, set, add a vendor, or override. It could APPLY
    // until CR-36 (18 Oct, TRZ-195): applying writes money lines, and shipments.view no longer does.
    await expect(asDeepa().listRateCards(teamId)).resolves.toBeInstanceOf(Array);
    await expect(asDeepa().resolvePreview({
      accountId: teamId, customerId: cust1, mode: 'air_a2a', originLocationId: MAA, destinationLocationId: DEL, chargeableWeightKg: 100,
    })).resolves.toMatchObject({ candidates_considered: expect.any(Number) });
    // ... but may NOT apply one (CR-36)
    await expect(asDeepa().applyRateCard({ accountId: teamId, lrId: lr['000961']!, replace: true }))
      .rejects.toBeInstanceOf(PermissionDeniedError);
    // ... but may NOT set a rate card
    await expect(asDeepa().createRateCard({
      accountId: teamId, customerId: cust1, cardCode: 'RC-NOPE', cardName: 'nope', mode: 'air_a2a',
    })).rejects.toBeInstanceOf(PermissionDeniedError);
    // ... nor add a vendor
    await expect(asDeepa().createVendor({
      accountId: teamId, vendorCode: 'NOPE', vendorName: 'nope', category: 'airline',
    })).rejects.toBeInstanceOf(PermissionDeniedError);
    // ... nor override a priced line
    const anyLine = (await lines(lr['000961']!))[0]!;
    await expect(asDeepa().overrideChargeLine({
      accountId: teamId, chargeLineId: anyLine.id, overrideReason: 'trying it on', amountPaise: 1,
    })).rejects.toBeInstanceOf(PermissionDeniedError);
    // ... and the tier is real in BOTH directions: the ops desk, one rung along, may set a card
    // (the platform grants lsp_operations_manager rate_cards.create) but still may not add a vendor,
    // which is the buy side and belongs to the commercial seat.
    const opsCard = await asPriya().createRateCard({
      accountId: teamId, customerId: cust1, cardCode: 'RC-OPS-TIER', cardName: 'ops may author', mode: 'air_a2a',
    });
    expect(opsCard.card_code).toBe('RC-OPS-TIER');
    await expect(asPriya().createVendor({
      accountId: teamId, vendorCode: 'OPSNOPE', vendorName: 'nope', category: 'airline',
    })).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('the commercial seat can maintain the catalogue, and a card can only price configured charge codes', async () => {
    const card = await asKavitha().createRateCard({
      accountId: teamId, customerId: cust2, cardCode: 'RC-ST-TEST', cardName: 'test card', mode: 'air_d2d',
    });
    await expect(asKavitha().addRateLine({
      accountId: teamId, rateCardId: card.id, chargeCode: 'NOTACODE', rateBasis: 'per_shipment', ratePaise: 100,
    })).rejects.toBeInstanceOf(UnknownChargeCodeError);
    const line = await asKavitha().addRateLine({
      accountId: teamId, rateCardId: card.id, chargeCode: 'FREIGHT', rateBasis: 'slab',
      brackets: [{ name: 'MIN', weightFromKg: 0, weightToKg: 45, ratePaise: 8800, minimumChargePaise: 120000 },
                 { name: '+45', weightFromKg: 45, weightToKg: null, ratePaise: 6600 }],
    });
    const fetched = await asKavitha().listRateLines(teamId, card.id);
    expect(fetched).toHaveLength(1);
    expect(fetched[0]!.id).toBe(line.id);
    expect(fetched[0]!.brackets).toHaveLength(2);
  });

  /* ───────────────────── refusals and isolation ───────────────────── */

  it('an invoiced LR cannot be re-rated: its charge lines are frozen', async () => {
    await client.query(`update public.house_records set status='invoiced' where id=$1`, [lr['000961']!]);
    await expect(asKavitha().applyRateCard({ accountId: teamId, lrId: lr['000961']!, replace: true }))
      .rejects.toBeInstanceOf(LrAlreadyInvoicedError);
    await client.query(`update public.house_records set status='draft' where id=$1`, [lr['000961']!]);
  });

  it('an LR with no billing customer is reported, not priced from someone else\'s card', async () => {
    const orphan = (await client.query(
      `insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared)
       values ($1,'BLIS/MAA/26/000969','Orphan','Orphan','air_a2a','prepaid','draft','Tamil Nadu','Delhi',1,10) returning id`,
      [teamId])).rows[0].id;
    const out = await asPriya().applyRateCard({ accountId: teamId, lrId: orphan });
    expect(out).toMatchObject({ applied: 0, skipped: 'no_billing_customer' });
  });

  it('a customer with no card at all is reported as no_rate_card, and nothing is written', async () => {
    // customer_relationships is UNIQUE(lsp_account_id, customer_account_id), so a new customer
    // needs its own account id - the trap that cost the shared seed its second demo customer.
    const acct = (await client.query(`select tests.create_supabase_user('com_nocard','com.nocard@svaan.local') as id`)).rows[0].id;
    const noCard = (await client.query(
      `insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
       values ($1,$2,'No Card Co','COM-NOCARD') returning id`, [teamId, acct])).rows[0].id;
    const id = await makeLr('000968', { customer: noCard, mode: 'air_a2a', origin: MAA, destination: DEL, destinationState: 'Delhi', pieces: 1, declaredKg: 10 });
    const out = await asPriya().applyRateCard({ accountId: teamId, lrId: id });
    expect(out).toMatchObject({ applied: 0, skipped: 'no_rate_card' });
    expect(await lines(id)).toHaveLength(0);
  });

  it('another tenant sees no rate cards, no vendors and no buy rates, and cannot rate this tenant\'s LR', async () => {
    const other = asOtherTenant();
    await expect(other.applyRateCard({ accountId: teamId, lrId: lr['000960']! })).rejects.toBeInstanceOf(PermissionDeniedError);
    await expect(other.listRateCards(teamId)).rejects.toBeInstanceOf(PermissionDeniedError);
    // within its OWN account it sees only its own row, seeded for exactly this assertion
    const own = await other.listRateCards(otherId);
    expect(own).toHaveLength(1);
    expect(own[0]!.card_code).toBe('RC-OTH-2026');
    const vendors = await other.listVendors(otherId);
    expect(vendors.map((v: any) => v.vendor_code)).toEqual(['OTHAIR']);
    const rows = await runnerAs(otherOwner)(`select count(*)::int as n from public.customer_rate_lines`, []);
    expect(rows.rows[0].n).toBe(1);   // its own single line; this tenant's 8+ are invisible
  });

  it('an LR of another tenant is not found rather than leaking its existence', async () => {
    const theirs = (await client.query(`select id from public.house_records where account_id=$1 limit 1`, [otherId])).rows[0].id;
    await expect(asKavitha().applyRateCard({ accountId: teamId, lrId: theirs })).rejects.toBeInstanceOf(LrNotFoundError);
  });

  it('OV-EXT · no outside party holds an override permission, in any of the four names', async () => {
    // THE ASSERTION THAT WAS MISSING. Until 24-Aug OVERRIDE_PERMISSIONS read
    // ['shipments.manage', 'invoices.create', 'invoices.admin'] and THREE outside parties held one:
    // `customer` (invoices.create) and two shipper_* seats (shipments.manage). A customer could have
    // repriced what the customer is billed. It was unreachable only because overrideChargeLine had
    // no HTTP caller, and adding that caller is exactly what this wave did.
    //
    // So the claim is not "the current four names are safe" - it is that WHATEVER is in
    // OVERRIDE_PERMISSIONS is held by internal seats only. Rewriting the list to something an
    // outside party holds fails here, which is the failure that did not happen the first time.
    const { rows } = await client.query(
      `select distinct role::text r from public.role_permissions
        where permission::text = any($1::text[])
          and (role::text in ('customer','member','partner','vendor','subcontractor')
               or role::text like 'shipper\\_%')
        order by 1`, [[...OVERRIDE_PERMISSIONS]]);
    expect(rows.map((x: any) => x.r),
      'an outside party can reprice a line the LSP sells').toEqual([]);

    // CONTROL: the same query without the outside-party filter must return rows, or the assertion
    // above is true of a permission nobody holds - which is how a gate passes for the wrong reason.
    const any = await client.query(
      `select count(*)::int n from public.role_permissions where permission::text = any($1::text[])`,
      [[...OVERRIDE_PERMISSIONS]]);
    expect(any.rows[0].n, 'the override permissions must be held by somebody').toBeGreaterThan(0);
  });

  it('resolvePreview writes nothing', async () => {
    const before = (await client.query(`select count(*)::int as n from public.lr_charge_lines`)).rows[0].n;
    const p = await asPriya().resolvePreview({
      accountId: teamId, customerId: cust1, mode: 'air_a2a', originLocationId: MAA, destinationLocationId: DEL, chargeableWeightKg: 50,
    });
    expect(p.lines.find((x: any) => x.charge_code === 'FREIGHT')!.amount_paise).toBe(50 * 7200);   // the +45 slab
    expect(p.total_paise).toBe(50 * 7200 + 60000 + 35000 + 15000);
    expect((await client.query(`select count(*)::int as n from public.lr_charge_lines`)).rows[0].n).toBe(before);
  });
});
