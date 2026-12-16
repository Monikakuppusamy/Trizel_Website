/**
 * TRZ-COM · the Rate Card module and the Partner Network over HTTP, on the running demo API.
 *
 * This is the black-box half. The service suite (rateCardService.integration.test.ts) proves the
 * rules against the database; this proves the WIRE: that the routes are mounted, that an operator
 * creating a draft LR gets it priced with no further call, that a misconfigured card comes back as
 * a 409 naming what to fix rather than a 500, and that the three permission tiers show up as 403s.
 *
 * It found the defect that mattered most in this lane: an optional-field helper in `com.ts` was
 * spreading a property literally named `v`, so every optional field on every /com request was
 * dropped and an exact-lane rate card silently resolved to its wildcard - a wrong PRICE, arrived
 * at without an error. tsc cannot see that (a spread does no excess-property check) and the
 * service tests could not either, because they never went through the route layer.
 *
 * Needs the demo API on TRIZEL_API_BASE and its database on TRIZEL_TEST_DB, exactly like
 * svcNotifications.integration.test.ts. It runs in its OWN vitest invocation in
 * scripts/cleanroom-verify.sh, after the demo-API and SVC suites, so it never races another
 * suite's fixtures. It creates its own LR (consignor 'COM Route Fixture') and touches no other.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';

const BASE = process.env.TRIZEL_API_BASE;
const DBNAME = process.env.TRIZEL_TEST_DB;
const d = describe.runIf(!!BASE && !!DBNAME);
const V = { 'x-contract-version': '2' };
const H = (tok: string) => ({ ...V, authorization: `Bearer ${tok}`, 'content-type': 'application/json' });

let db: Client;
let kavitha: any, ravi: any, deepa: any, otherOps: any;
let cust1: string, maa: string, del: string;
let lrId: string, lrNumber: string;
let vendors: Record<string, string> = {};

async function login(u: string, p: string) {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) });
  expect(r.status, `login ${u}`).toBe(200);
  return r.json();
}
async function req(tok: string, method: string, path: string, body?: unknown) {
  const r = await fetch(`${BASE}${path}`, { method, headers: H(tok), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, body: await r.json() };
}
const get = (tok: string, p: string) => req(tok, 'GET', p);
const post = (tok: string, p: string, b?: unknown) => req(tok, 'POST', p, b ?? {});

d('COM · rate cards, partner network and auto-rating over the demo API', () => {
  beforeAll(async () => {
    db = new Client({ database: DBNAME }); await db.connect();
    kavitha = await login('kavitha', 'rates');
    ravi = await login('ravi', 'pickup');
    deepa = await login('deepa', 'board');
    otherOps = await login('other_ops', 'control');
    const team = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    cust1 = (await db.query(`select id from public.customer_relationships where lsp_account_id=$1 and customer_code='DEMO-C1'`, [team])).rows[0].id;
    maa = (await db.query(`select id from public.locations where location_code='MAA'`)).rows[0].id;
    del = (await db.query(`select id from public.locations where location_code='DEL'`)).rows[0].id;
    for (const code of ['AIRIND', 'CCM', 'MLM', 'BLISIB']) {
      vendors[code] = (await db.query(`select id from public.partner_vendors where account_id=$1 and vendor_code=$2`, [team, code])).rows[0].id;
    }
    // The clean-room is always fresh, but a re-run on a developer's own database must not inherit
    // the deliberate clash card this suite creates below.
    await db.query(`update public.customer_rate_cards set is_active=false where card_code like 'RC-CLASH-%'`);
  });
  afterAll(async () => { await db.end(); });

  it('serves the seeded rate cards, their lines and their weight slabs', async () => {
    const { status, body } = await get(kavitha.access_token, '/com/rate-cards?active=1');
    expect(status).toBe(200);
    const codes = body.rate_cards.map((c: any) => c.card_code).sort();
    expect(codes).toEqual(['RC-SI-2026-AIR', 'RC-ST-2026-D2D']);
    const card = body.rate_cards.find((c: any) => c.card_code === 'RC-SI-2026-AIR');
    const lines = await get(kavitha.access_token, `/com/rate-cards/${card.id}/lines`);
    expect(lines.status).toBe(200);
    const slab = lines.body.lines.find((l: any) => l.rate_basis === 'slab');
    expect(slab.brackets.map((b: any) => b.bracket_name)).toEqual(['MIN', '+45', '+100', '+250']);
  });

  it('serves the partner network with one vendor of each docs/01 §10 category (the demo seed files the original four of the six)', async () => {
    const { status, body } = await get(kavitha.access_token, '/com/vendors?active=1');
    expect(status).toBe(200);
    expect(body.vendors.map((v: any) => v.category).sort())
      .toEqual(['airline', 'delivery_transport', 'interbranch', 'pickup_transport']);
    const rates = await get(kavitha.access_token, '/com/vendor-rates');
    expect(rates.status).toBe(200);
    expect(rates.body.vendor_rates.length).toBeGreaterThanOrEqual(4);
  });

  it('refuses a vendor category outside the six, at the boundary and not at the storage layer', async () => {
    // AT-COM-004 / migration 078, OQ-043 / migration 187. `other` was a real value until migration 078
    // removed it, so this is the one label whose refusal proves "exactly six" rather than "some validation exists".
    // 400 and not 403: kavitha IS the commercial seat and may create vendors - what is wrong here
    // is the category, and the caller is told which end the problem is at. Creates nothing, so it
    // adds no fixture state (rule 11).
    const gone = await post(kavitha.access_token, '/com/vendors', { vendor_code: 'VENGONE', vendor_name: 'x', category: 'other' });
    expect(gone.status).toBe(400);
    const unknown = await post(kavitha.access_token, '/com/vendors', { vendor_code: 'VENFF', vendor_name: 'x', category: 'freight_forwarder' });
    expect(unknown.status).toBe(400);
    const good = await get(kavitha.access_token, '/com/vendors?category=interbranch');
    expect(good.status).toBe(200);
    expect(good.body.vendors.map((v: any) => v.category)).toEqual(['interbranch']);
  });

  it('previews the exact-lane slab, not the wildcard, when the lane is given', async () => {
    const { status, body } = await post(kavitha.access_token, '/com/resolve-preview', {
      customer_id: cust1, mode: 'air_a2a', origin_location_id: maa, destination_location_id: del, chargeable_weight_kg: 184,
    });
    expect(status).toBe(200);
    const freight = body.lines.find((l: any) => l.charge_code === 'FREIGHT');
    expect(freight.bracket).toBe('+100');
    expect(freight.amount_paise).toBe(184 * 6400);      // NOT the 8,500 paise/kg wildcard
    expect(body.total_paise).toBe(184 * 6400 + 60000 + 35000 + 15000);
  });

  it('drops the lane and the same preview falls back to the wildcard line', async () => {
    const { body } = await post(kavitha.access_token, '/com/resolve-preview', {
      customer_id: cust1, mode: 'air_a2a', chargeable_weight_kg: 184,
    });
    const freight = body.lines.find((l: any) => l.charge_code === 'FREIGHT');
    expect(freight.bracket).toBeNull();
    expect(freight.amount_paise).toBe(184 * 8500);
  });

  it('CREATING a shipment prices it: no second call, no typed amount', async () => {
    const { status, body } = await post(kavitha.access_token, '/ops/commands', {
      operation_id: crypto.randomUUID(), command_type: 'CreateDraftLR', entity_type: 'lr', entity_id: null,
      payload: {
        consignor_name: 'COM Route Fixture', consignee_name: 'COM Route Consignee', billing_customer_id: cust1,
        mode: 'air_a2a', payment_mode: 'to_be_billed', origin_location_id: maa, destination_location_id: del,
        origin_state: 'Tamil Nadu', destination_state: 'Delhi', declared_pieces: 6, gross_weight_declared: 184,
        packages: [{ pieces: 6, length_cm: 60, breadth_cm: 40, height_cm: 40 }],
      },
    });
    expect(status).toBe(200);
    expect(body.result).toBe('ACCEPTED');
    expect(body.rating).toMatchObject({ applied: 4, rate_card: 'RC-SI-2026-AIR', skipped: null, chargeable_weight_kg: 184, weight_basis: 'declared' });
    lrId = body.lr_id; lrNumber = body.lr_number;

    const rating = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    expect(rating.status).toBe(200);
    const byCode = Object.fromEntries(rating.body.charge_lines.map((l: any) => [l.charge_code, l]));
    expect(Number(byCode.FREIGHT.amount_paise)).toBe(184 * 6400);
    for (const l of rating.body.charge_lines) {
      expect(l.is_auto_rated).toBe(true);
      expect(String(l.rate_source)).toMatch(/^rate_line:/);
    }
  });

  it('assigning vendors prices the buy side, and GP then comes from both resolved halves', async () => {
    const applied = await post(kavitha.access_token, `/com/lrs/${lrId}/apply-vendor-rates`, {
      assignments: [
        { cost_code: 'AIR_FREIGHT', vendor_id: vendors.AIRIND },
        { cost_code: 'PICKUP_TRANSPORT', vendor_id: vendors.CCM },
        { cost_code: 'DELIVERY_TRANSPORT', vendor_id: vendors.MLM },
      ],
    });
    expect(applied.status).toBe(200);
    expect(applied.body.costing.applied).toBe(3);
    const { body } = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    expect(body.gross_profit.revenue_paise).toBe(184 * 6400 + 60000 + 35000);  // the disbursement is out
    expect(body.gross_profit.cost_paise).toBe(184 * 4100 + 40000 + 45000);
    expect(body.gross_profit.gross_profit_paise).toBe(body.gross_profit.revenue_paise - body.gross_profit.cost_paise);
    expect(body.gross_profit.sources).toMatchObject({ sell_auto_rated: 4, buy_auto_rated: 3 });
    expect(body.gross_profit.sources.rate_sources.sort()).toEqual(['rate_line', 'vendor_rate']);
  });

  it('re-rating without replace is a 409 that says what to do, not a 500', async () => {
    const { status, body } = await post(kavitha.access_token, `/com/lrs/${lrId}/apply-rate-card`, {});
    expect(status).toBe(409);
    expect(body.error).toBe('AlreadyRatedError');
    expect(body.message).toContain('replace=true');
  });

  it('an ambiguous card is a 409 that names both candidates, and writes nothing', async () => {
    // The clash has to be a REAL tie, not just a second card: same customer, same mode, same lane
    // and the same validity window, so lane specificity, window width and start date all match
    // and the resolver has nothing left to decide with.
    const seeded = (await get(kavitha.access_token, '/com/rate-cards?active=1')).body.rate_cards
      .find((c: any) => c.card_code === 'RC-SI-2026-AIR');
    const card = await post(kavitha.access_token, '/com/rate-cards', {
      customer_id: cust1, card_code: `RC-CLASH-${Date.now()}`, card_name: 'Route clash', mode: 'air_a2a',
      effective_from: String(seeded.effective_from), effective_to: String(seeded.effective_to),
    });
    expect(card.status).toBe(201);
    const clashCode = card.body.rate_card.card_code;
    // ... and the same LANE as the line that would otherwise win. A wildcard clash would lose
    // cleanly to the seeded MAA->DEL slab (rule 1), which is the point of rule 1.
    const line = await post(kavitha.access_token, `/com/rate-cards/${card.body.rate_card.id}/lines`, {
      charge_code: 'FREIGHT', rate_basis: 'per_kg', rate_paise: 9100,
      origin_location_id: maa, destination_location_id: del,
    });
    expect(line.status).toBe(201);

    const { status, body } = await post(kavitha.access_token, `/com/lrs/${lrId}/apply-rate-card`, { replace: true });
    expect(status).toBe(409);
    expect(body.error).toBe('AmbiguousRateError');
    expect(body.candidates).toHaveLength(2);
    expect(body.message).toContain(`${clashCode}/FREIGHT`);
    // nothing changed: the LR still carries its four priced lines
    const after = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    expect(after.body.charge_lines).toHaveLength(4);
    // clean up the clash so a later manual demo on this database is not stuck
    await db.query(`update public.customer_rate_cards set is_active=false where card_code=$1`, [clashCode]);
  });

  it('the three permission tiers are visible as 403s', async () => {
    // The boundary seat is `deepa` (lsp_management) since 23 Aug. This used to run as ravi, on the
    // grounds that "ravi is a driver on a `member` role" - and it asserted that a DRIVER could GET
    // /com/rate-cards and receive 200, i.e. read every customer's sell-side price list. That was
    // true, and it was true only because a field seat was a platform `member`. TRZ-PLT gave the
    // three field seats their real roles, which hold shipments.view and shipments.pickup and
    // nothing else, so the driver is now refused the READ as well - asserted below, because it is
    // the more important half.
    const read = await get(deepa.access_token, '/com/rate-cards');
    expect(read.status).toBe(200);
    const setCard = await post(deepa.access_token, '/com/rate-cards', { customer_id: cust1, card_code: 'RC-HACK', card_name: 'x', mode: 'air_a2a' });
    expect(setCard.status).toBe(403);
    expect(setCard.body.error).toBe('PermissionDeniedError');
    const setVendor = await post(deepa.access_token, '/com/vendors', { vendor_code: 'HACK', vendor_name: 'x', category: 'airline' });
    expect(setVendor.status).toBe(403);
  });

  it('a driver cannot read the sell-side catalogue at all, nor the buy side', async () => {
    // The fact the tier test above used to assert the opposite of. lsp_driver holds shipments.view
    // and shipments.pickup: no rate_cards.*, no vendors.*, so both surfaces refuse him outright.
    const cards = await get(ravi.access_token, '/com/rate-cards');
    expect(cards.status).toBe(403);
    expect(cards.body.error).toBe('PermissionDeniedError');
    const vendors = await get(ravi.access_token, '/com/vendors');
    expect(vendors.status).toBe(403);
    const rates = await get(ravi.access_token, '/com/vendor-rates');
    expect(rates.status).toBe(403);
  });

  it('another tenant sees none of this tenant\'s catalogue and cannot reach its LR', async () => {
    // The other tenant has a card and a vendor of its own, seeded for exactly this assertion: the
    // endpoint works for it and returns ONLY its own row, which is a stronger claim than an empty list.
    const cards = await get(otherOps.access_token, '/com/rate-cards');
    expect(cards.status).toBe(200);
    expect(cards.body.rate_cards.map((c: any) => c.card_code)).toEqual(['RC-OTH-2026']);
    const vend = await get(otherOps.access_token, '/com/vendors');
    expect(vend.body.vendors.map((v: any) => v.vendor_code)).toEqual(['OTHAIR']);
    const rates = await get(otherOps.access_token, '/com/vendor-rates');
    expect(rates.body.vendor_rates.every((r: any) => r.vendor_code === 'OTHAIR')).toBe(true);
    const rating = await get(otherOps.access_token, `/com/lrs/${lrId}/rating`);
    expect(rating.status).toBe(404);
    expect(rating.body.error).toBe('LrNotFoundError');
  });

  /* ── AT-DECA-004 · the override, which had no route until 24 Aug ──────────────────────────── */

  it('OV-01 · an override with a reason is recorded, and the line stops being auto-rated', async () => {
    const before = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const line = before.body.charge_lines.find((l: any) => l.charge_code === 'FREIGHT')!;
    expect(line.is_auto_rated, 'the fixture must START auto-rated or this proves nothing').toBe(true);
    expect(line.override_reason).toBeNull();

    const reason = 'Goodwill credit agreed with the customer on the phone';
    const { status, body } = await post(
      kavitha.access_token, `/com/lrs/${lrId}/charge-lines/${line.id}/override`,
      { override_reason: reason, amount_paise: 1_400_000 });
    expect(status).toBe(200);
    expect(body.charge_line.override_reason).toBe(reason);
    expect(body.charge_line.is_auto_rated).toBe(false);
    expect(body.charge_line.rate_source).toBe('manual-override');
    expect(Number(body.charge_line.amount_paise)).toBe(1_400_000);

    // and it is durable, not merely echoed back by the handler
    const after = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const now = after.body.charge_lines.find((l: any) => l.id === line.id)!;
    expect(now.override_reason).toBe(reason);
    expect(Number(now.amount_paise)).toBe(1_400_000);
  });

  it('OV-02 · an override WITHOUT a reason is refused, and changes nothing', async () => {
    const before = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const line = before.body.charge_lines.find((l: any) => l.charge_code === 'DOCKET')
      ?? before.body.charge_lines[0]!;
    const wasAmount = Number(line.amount_paise);

    const blank = await post(kavitha.access_token,
      `/com/lrs/${lrId}/charge-lines/${line.id}/override`, { amount_paise: 1, override_reason: '   ' });
    expect(blank.status, 'a whitespace reason is not a reason').toBe(409);
    expect(blank.body.error).toBe('MissingOverrideReasonError');

    const missing = await post(kavitha.access_token,
      `/com/lrs/${lrId}/charge-lines/${line.id}/override`, { amount_paise: 1 });
    expect(missing.status).toBe(409);

    // THE POINT: a refused override must not have half-applied. The amount is unchanged.
    const after = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const now = after.body.charge_lines.find((l: any) => l.id === line.id)!;
    expect(Number(now.amount_paise)).toBe(wasAmount);
  });

  it('OV-03 · a field seat cannot override a priced line', async () => {
    const before = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const line = before.body.charge_lines[0]!;
    const { status } = await post(ravi.access_token,
      `/com/lrs/${lrId}/charge-lines/${line.id}/override`,
      { override_reason: 'trying it on', amount_paise: 1 });
    expect(status).toBe(403);
  });

  /* ── AT-FIN-024 · manual charge and cost line entry ──────────────────────────────────────── */

  it('CL-01 · a manual charge line on an un-invoiced LR stamps its SAC from charge_tax_attributes', async () => {
    const team = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    const attr = (await db.query(
      `select sac_code from public.charge_tax_attributes where account_id=$1 and charge_code='FREIGHT'`, [team])).rows[0];
    expect(attr.sac_code, 'the fixture must configure FREIGHT with a SAC or this proves nothing').toBeTruthy();

    const { status, body } = await post(kavitha.access_token, `/com/lrs/${lrId}/charge-lines`, {
      charge_code: 'FREIGHT', quantity: 1, unit: 'SHIPMENT', rate_paise: 50000,
    });
    expect(status).toBe(201);
    expect(body.line.charge_code).toBe('FREIGHT');
    expect(body.line.sac_code).toBe(attr.sac_code);
    expect(Number(body.line.amount_paise)).toBe(50000);
  });

  it('CL-02 · an amount that does not equal quantity x rate, with no override reason, is refused by the database CHECK and inserts nothing', async () => {
    const before = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    const countBefore = before.body.charge_lines.length;

    const { status, body } = await post(kavitha.access_token, `/com/lrs/${lrId}/charge-lines`, {
      charge_code: 'FREIGHT', quantity: 1, unit: 'SHIPMENT', rate_paise: 50000, amount_paise: 99999,
    });
    expect(status).toBe(409);
    expect(body.error).toBe('OverrideReasonRequiredError');

    const after = await get(kavitha.access_token, `/com/lrs/${lrId}/rating`);
    expect(after.body.charge_lines.length, 'a refused line must not have half-inserted').toBe(countBefore);
  });

  it('CL-03 · a cost line added to an already-invoiced LR is accepted, flagged late, and restates GP exactly once', async () => {
    const team = (await db.query(`select id from public.accounts where slug='broekman-demo'`)).rows[0].id;
    // 000979, not 000974: 000974 is also seeded 'invoiced' but opsDesktop.integration.test.ts's
    // CloseLR test (step 8b, ahead of this suite) advances it to 'closed'. 000979 is untouched
    // by any other suite, so it stays 'invoiced' for this test regardless of run order.
    const invoiced = (await db.query(
      `select id, status from public.house_records where account_id=$1 and lr_number='BLIS/MAA/26/000979'`, [team])).rows[0];
    expect(invoiced.status, 'the fixture must already be invoiced or the late-cost path proves nothing').toBe('invoiced');

    const before = (await db.query(
      `select count(*)::int as n from public.domain_events where entity_id=$1 and event_type='GP_RESTATED'`, [invoiced.id])).rows[0].n;

    const { status, body } = await post(kavitha.access_token, `/com/lrs/${invoiced.id}/cost-lines`, {
      cost_code: 'AIR_FREIGHT', description: 'Late airline invoice adjustment', quantity: 1, unit: 'SHIPMENT', rate_paise: 12000,
    });
    expect(status).toBe(201);
    expect(body.line.cost_code).toBe('AIR_FREIGHT');
    expect(body.line.is_late).toBe(true);

    const after = (await db.query(
      `select count(*)::int as n from public.domain_events where entity_id=$1 and event_type='GP_RESTATED'`, [invoiced.id])).rows[0].n;
    expect(after).toBe(before + 1);
  });

  it('an unknown /com path is a 404, not a fall-through to another lane', async () => {
    const { status } = await get(kavitha.access_token, '/com/nothing-here');
    expect(status).toBe(404);
  });
});
