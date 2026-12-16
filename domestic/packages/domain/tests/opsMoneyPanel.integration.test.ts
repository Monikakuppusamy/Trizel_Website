/**
 * TRZ-MONEY · AT-FIN-023 + AT-DECA-004 · the ops desk's money panel, and the refusal under it.
 *
 * THE CLAIM. A seat that may not see cost is REFUSED cost and gross profit — at the API and by
 * RLS — rather than being handed a figure computed from the rows RLS filtered away.
 *
 * WHY THAT NEEDED SAYING. `GET /com/lrs/:id/rating` used to select both tables and pass whatever
 * came back to `grossProfit()`. RLS answers with ROWS, and the absence of a row is
 * indistinguishable from the absence of a cost, so the arithmetic was perfectly correct about the
 * wrong thing: revenue minus zero. Measured on trizel_money_203502 before the guard existed, on
 * the seeded LR BLIS/MAA/26/000940:
 *
 *     seat                       charge rows   cost rows   GP reported     GP truth
 *     lsp_operations_manager           4           3       -9200 (-3.1%)   -9200 (-3.1%)
 *     lsp_viewer                       4           0      +296600 (100%)   -9200 (-3.1%)
 *     lsp_driver                       0           0            0 (null)   -9200 (-3.1%)
 *
 * `lsp_viewer` is an INTERNAL seat, not an outside party, and thirteen of the twenty-five platform
 * roles are in the same shape: they pass migration dom064's sell-side gate on `lr_charge_lines`
 * and fail dom084's cost gate on `lr_cost_lines`. So the refusal has to be explicit and it has to
 * live above RLS.
 *
 * FIXTURES ARE THIS FILE'S OWN, and one of them exists purely to make a zero mean something
 * (nerv/SESSIONS.md: "reads 0" is true of an empty table). The suite mints its own two seats,
 * PLANTS a cost line of its own on the LR, and then asserts the privileged seat's count rises by
 * exactly that one while the unprivileged seat's stays at zero. Everything runs inside one
 * transaction which is rolled back, so it owns nothing another suite owns and gives the same
 * result in any run order.
 *
 * ── RULE 12 · WHAT WAS MADE TO GO RED ON PURPOSE ────────────────────────────────────────────────
 * Recorded in domestic/docs/evidence/2026-08-23-ops-money/deliberate-breaks.txt with the captured output. Four
 * mutants, each applied alone, the demo API restarted on each so the HTTP half saw the mutant too,
 * control run 9/9 after every restore:
 *
 *   mutant                                                          went red
 *   `assertCostVisible` deleted from rateCardService.grossProfit     MP-04
 *   `ratingFor` sends `cost_lines: []` instead of omitting the key   MP-05, MP-08
 *   COST_VISIBILITY_PERMISSIONS gains 'reports.view'                 MP-01, MP-04, MP-05, MP-07
 *   the planted cost line lands under a different description        MP-02, MP-03
 *
 * The third is the one worth reading twice. Widening the gate by ONE permission is exactly the
 * change that would hand `lsp_viewer` the fabricated 100% margin, and four assertions caught it -
 * including MP-01, which noticed only that the service and the policy had stopped agreeing.
 *
 * ── 24 AUG · THE FOUR NAMED SEATS (MP-10/11) ────────────────────────────────────────────────────
 * AT-FIN-023 names four seats - driver, airport, delivery, customer. Until today this suite proved
 * ONE representative unprivileged seat, `lsp_viewer`, and the other three were being taken on the
 * strength of a resemblance. `delivery` in particular had zero assertions anywhere on the money
 * surface. Three more mutants, each applied alone and restored, control 12/12 after each:
 *
 *   mutant                                                    went red
 *   grant costs.view to lsp_delivery_staff                    MP-10[delivery] ONLY, and MP-11
 *   grant costs.view to lsp_airport_staff                     pgTAP GRANT-05 + GRANT-06
 *   `assertCostVisible` deleted from grossProfit()            MP-04 and all four of MP-10
 *
 * The first is the one that matters for this fix: ONLY the delivery case failed, while driver,
 * airport and customer stayed green. That is what proves the four cases are bound to their own
 * roles rather than passing together for a shared reason.
 *
 * One thing checked and found already shut: `lsp_delivery_staff` holds `documents.view`, and a tax
 * invoice is a document, so the money could have leaked through that door instead. It does not -
 * `lr_documents_money_visibility` gates tax_invoice and credit_note on a seven-permission list and
 * the field seats hold none of them. `customer` holds `analytics.view` and so does reach its own
 * tax invoice, which is the intended behaviour DOC10's GP-01b records.
 *
 * Requires TRIZEL_TEST_DB (a seeded clean-room). The HTTP half additionally requires
 * TRIZEL_API_BASE; it skips loudly rather than passing vacuously.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { createRateCardService, LrNotFoundError } from '../src/rateCardService.js';
import {
  calculateGrossProfit, CostNotVisibleError, COST_VISIBILITY_PERMISSIONS,
} from '../src/grossProfit.js';

const DBNAME = process.env.TRIZEL_TEST_DB;
const API = process.env.TRIZEL_API_BASE;
const d = describe.runIf(!!DBNAME);

/** The seeded LR the numbers above were measured on: four sell lines, three buy lines. */
const LR_NUMBER = 'BLIS/MAA/26/000940';
/** The description of the cost line this suite plants, so a zero elsewhere means something. */
const PLANTED = 'Planted by opsMoneyPanel.integration.test.ts';

let client: Client;
let teamId: string;
let lrId: string;
const uid: Record<string, string> = {};

/** One caller's session, RLS in force, savepointed so an expected error does not poison the tx. */
function runnerAs(userId: string) {
  return async (sql: string, params: unknown[]) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`,
      [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
    await client.query(`set role authenticated`);
    await client.query(`savepoint stmt`);
    try {
      const r = await client.query(sql, params as any[]);
      await client.query(`release savepoint stmt`);
      return r;
    } catch (e) {
      await client.query(`rollback to savepoint stmt`);
      throw e;
    } finally {
      await client.query(`reset role`);
    }
  };
}

/**
 * The row counts RLS lets a seat see. Uses `makerkit.authenticate_as`, never
 * `tests.authenticate_as`: the latter leaves `auth.uid()` null, every policy resolves to false and
 * every "reads 0" assertion in this file would pass for entirely the wrong reason. Wave 7 lost a
 * suite from 69/69 to 40/69 to exactly that swap.
 */
async function rlsCounts(identifier: string) {
  await client.query(`savepoint rls`);
  try {
    await client.query(`select makerkit.authenticate_as($1)`, [identifier]);
    const charge = await client.query(
      `select count(*)::int n, coalesce(sum(amount_paise) filter (where not is_disbursement), 0)::bigint revenue
         from public.lr_charge_lines where house_record_id = $1`, [lrId]);
    const cost = await client.query(
      `select count(*)::int n, coalesce(sum(amount_paise), 0)::bigint total
         from public.lr_cost_lines where house_record_id = $1`, [lrId]);
    const who = await client.query(`select (select auth.uid())::text uid`);
    const planted = await client.query(
      `select count(*)::int n from public.lr_cost_lines
        where house_record_id = $1 and description = $2`, [lrId, PLANTED]);
    return {
      uid: who.rows[0].uid as string | null,
      chargeRows: charge.rows[0].n as number, revenue: Number(charge.rows[0].revenue),
      costRows: cost.rows[0].n as number, cost: Number(cost.rows[0].total),
      plantedVisible: planted.rows[0].n as number,
    };
  } finally {
    await client.query(`reset role`);
    await client.query(`select set_config('request.jwt.claims', '{}', false)`);
    await client.query(`release savepoint rls`);
  }
}

async function login(username: string, password: string) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(r.status, `sign-in for ${username}`).toBe(200);
  return (await r.json()).access_token as string;
}
async function rating(token: string, id: string) {
  const r = await fetch(`${API}/com/lrs/${id}/rating`, {
    headers: { authorization: `Bearer ${token}`, 'x-contract-version': '2' },
  });
  return { status: r.status, body: await r.json() as any };
}

d('TRZ-MONEY · the LR money panel refuses rather than fabricating a margin', () => {
  beforeAll(async () => {
    client = new Client({ database: DBNAME });
    await client.connect();
    await client.query('begin');

    teamId = (await client.query(`select id from public.accounts where name = 'Broekman Demo'`)).rows[0].id;
    lrId = (await client.query(
      `select id from public.house_records where account_id = $1 and lr_number = $2`, [teamId, LR_NUMBER])).rows[0].id;

    await client.query(`set local role postgres`);
    for (const [name, role] of [
      ['money_mgr', 'lsp_operations_manager'],
      ['money_viewer', 'lsp_viewer'],
      // AT-FIN-023 names four seats by hand. They are minted here rather than represented by
      // `lsp_viewer`, because "an unprivileged seat is refused" and "these four seats are refused"
      // are different claims and only the second is the acceptance.
      ['money_driver', 'lsp_driver'],
      ['money_airport', 'lsp_airport_staff'],
      ['money_delivery', 'lsp_delivery_staff'],
      ['money_customer', 'customer'],
    ] as const) {
      uid[name] = (await client.query(`select tests.create_supabase_user($1, $1 || '@money.test') as id`, [name])).rows[0].id;
      await client.query(
        `insert into public.accounts_memberships (user_id, account_id, account_role) values ($1, $2, $3)`,
        [uid[name], teamId, role]);
    }

    // THE PLANTED ROW. Everything below asserts about `lr_cost_lines`, and an assertion that a
    // seat reads zero of them is worth nothing unless another seat demonstrably reads a row this
    // suite put there itself. line_no is taken above the LR's own maximum so the unique constraint
    // is not the thing under test.
    await client.query(
      `insert into public.lr_cost_lines
         (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise,
          vendor_name, is_auto_rated, rate_source)
       select $1, $2, coalesce(max(line_no), 0) + 1, 'HANDLING', $3,
              1, 'SHIPMENT', 4500, 4500, 'Test Handling Co', false, 'manual'
         from public.lr_cost_lines where house_record_id = $2`, [teamId, lrId, PLANTED]);
    await client.query(`reset role`);
  });

  afterAll(async () => {
    if (!client) return;
    await client.query('rollback');
    await client.end();
  });

  /* ─────────────────────── MP-01 · the service asks the database's own question ─────────────── */

  it('MP-01 · the service\'s cost gate is the array dom084 put on the policy, not a second opinion', async () => {
    const { rows } = await client.query(
      `select qual from pg_policies
        where schemaname = 'public' and tablename = 'lr_cost_lines' and policyname = 'lr_cost_lines_cost_visibility'`);
    expect(rows.length, 'dom084 must have created lr_cost_lines_cost_visibility').toBe(1);

    // The policy body reads: ... trz_may_see(account_id, ARRAY['costs.view'::text, 'partners.manage'::text])
    const inPolicy = [...String(rows[0].qual).matchAll(/'([a-z_]+\.[a-z_]+)'::text/g)].map((m) => m[1]!);
    expect(inPolicy.length, 'the policy must name at least one permission').toBeGreaterThan(0);
    expect(inPolicy.sort()).toEqual([...COST_VISIBILITY_PERMISSIONS].sort());
  });

  /* ─────────────────────── MP-02/03 · what RLS itself does, per seat ────────────────────────── */

  it('MP-02 · the privileged seat reads both sides, INCLUDING the row this suite planted', async () => {
    const m = await rlsCounts('money_mgr');
    expect(m.uid, 'auth.uid() must not be null, or every count below is meaningless').toBe(uid.money_mgr);
    expect(m.chargeRows).toBeGreaterThan(0);
    // The planted line is one of them, BY NAME. A count or a sum would be satisfied by the seed
    // alone, which is how an assertion ends up true of a table nobody wrote to.
    expect(m.plantedVisible, 'the row this suite planted must be visible to the seat that may see cost').toBe(1);
    expect(m.costRows).toBeGreaterThan(1);
  });

  it('MP-03 · the unprivileged seat reads the sell side and zero cost rows, on the same LR', async () => {
    const v = await rlsCounts('money_viewer');
    const m = await rlsCounts('money_mgr');
    expect(v.uid, 'auth.uid() must not be null').toBe(uid.money_viewer);

    // Not an empty table, and not an LR without costs: the same LR yields cost rows to the seat
    // that may see them, including the one this suite planted a moment ago.
    expect(m.costRows).toBeGreaterThan(0);
    expect(m.plantedVisible).toBe(1);
    expect(v.plantedVisible, 'the planted row exists and is still invisible to this seat').toBe(0);
    expect(v.costRows).toBe(0);
    expect(v.cost).toBe(0);

    // And this is why a row count cannot be trusted as the answer: the sell side is IDENTICAL.
    expect(v.chargeRows).toBe(m.chargeRows);
    expect(v.revenue).toBe(m.revenue);
  });

  /* ─────────────────────── MP-04..06 · the service refuses ──────────────────────────────────── */

  it('MP-04 · grossProfit() refuses the seat that cannot see cost, rather than answering', async () => {
    const svc = createRateCardService(runnerAs(uid.money_viewer!));
    await expect(svc.grossProfit(teamId, lrId)).rejects.toBeInstanceOf(CostNotVisibleError);
    await expect(svc.grossProfit(teamId, lrId)).rejects.toThrow(/costs\.view/);
  });

  it('MP-05 · ratingFor() OMITS cost_lines and gross_profit for that seat; the keys are absent, not empty', async () => {
    const out = await createRateCardService(runnerAs(uid.money_viewer!)).ratingFor(teamId, lrId);
    expect(out.lr_number).toBe(LR_NUMBER);
    expect(out.cost_visible).toBe(false);
    expect(out.sell_visible).toBe(true);
    expect('cost_lines' in out, 'an empty array reads as "no costs"; the key must be absent').toBe(false);
    expect('gross_profit' in out, 'a zero GP reads as "broke even"; the key must be absent').toBe(false);
    expect(out.charge_lines!.length).toBeGreaterThan(0);
    expect(out.cost_permissions).toEqual([...COST_VISIBILITY_PERMISSIONS]);
  });

  it('MP-06 · the privileged seat gets the real GP, and it equals the arithmetic done independently', async () => {
    const out = await createRateCardService(runnerAs(uid.money_mgr!)).ratingFor(teamId, lrId);
    expect(out.cost_visible).toBe(true);
    expect(out.cost_lines!.length).toBeGreaterThan(0);

    const expected = calculateGrossProfit(
      out.charge_lines!.map((l: any) => ({ amount: Number(l.amount_paise), isDisbursement: !!l.is_disbursement })),
      out.cost_lines!.map((l: any) => ({ amount: Number(l.amount_paise) })),
    );
    expect(out.gross_profit!.revenue_paise).toBe(expected.revenue);
    expect(out.gross_profit!.cost_paise).toBe(expected.cost);
    expect(out.gross_profit!.gross_profit_paise).toBe(expected.grossProfit);
  });

  /* ─────────────────────── MP-07 · the number the guard exists to prevent ────────────────────── */

  it('MP-07 · the fabricated margin is reproducible from the viewer\'s own rows, and is NOT what it is served', async () => {
    const v = await rlsCounts('money_viewer');
    const m = await rlsCounts('money_mgr');

    // Exactly what the old handler computed: the arithmetic over the rows RLS left standing.
    const fabricated = calculateGrossProfit([{ amount: v.revenue, isDisbursement: false }], []);
    const truth = calculateGrossProfit([{ amount: m.revenue, isDisbursement: false }], [{ amount: m.cost }]);
    expect(fabricated.grossProfitPct, 'the defect: cost invisible therefore margin perfect').toBe(100);
    expect(truth.grossProfit).toBeLessThan(fabricated.grossProfit);

    // And the service serves neither the fabricated figure nor any figure at all.
    const out = await createRateCardService(runnerAs(uid.money_viewer!)).ratingFor(teamId, lrId);
    expect(out.gross_profit).toBeUndefined();
  });

  /* ─────────────────────── MP-10 · the four seats the acceptance names, one at a time ───────── */

  /**
   * The named seats, with the role each one actually sits in. `delivery` was the gap: until this
   * ran, the suite proved ONE representative unprivileged seat and the acceptance names four, so
   * three of them were being taken on the strength of a resemblance.
   */
  const FIELD_SEATS = [
    { seat: 'driver', ident: 'money_driver', role: 'lsp_driver' },
    { seat: 'airport', ident: 'money_airport', role: 'lsp_airport_staff' },
    { seat: 'delivery', ident: 'money_delivery', role: 'lsp_delivery_staff' },
    { seat: 'customer', ident: 'money_customer', role: 'customer' },
  ] as const;

  it.each(FIELD_SEATS)(
    'MP-10 · the $seat seat ($role) holds no cost permission, reads no cost row, and is refused a GP',
    async ({ ident, role }) => {
      // (a) THE GRANT LIST, NOT THE NAME. rule 16. A seat called `lsp_delivery_staff` tells you
      // nothing; six instances in three waves were permissions whose name implied a boundary their
      // grant list did not enforce. So the premise of this whole case is asserted, not assumed.
      const held = await client.query(
        `select permission::text p from public.role_permissions
          where role::text = $1 and permission::text = any($2::text[]) order by 1`,
        [role, [...COST_VISIBILITY_PERMISSIONS]]);
      expect(held.rows.map((r: any) => r.p),
        `${role} must hold none of the cost permissions, or this case proves nothing`).toEqual([]);

      // (b) RLS hands it no cost row - INCLUDING the one this suite planted, so the zero is a
      // refusal and not an empty table.
      const c = await rlsCounts(ident);
      expect(c.uid, 'auth.uid() must not be null, or every zero below is the wrong zero').toBe(uid[ident]);
      expect(c.costRows, `${role} must read zero cost rows`).toBe(0);
      expect(c.plantedVisible, 'the planted row exists and must stay invisible to this seat').toBe(0);

      // (c) the SERVER refuses, which is the word the acceptance uses. Not "returns zero".
      const svc = createRateCardService(runnerAs(uid[ident]!));
      await expect(svc.grossProfit(teamId, lrId)).rejects.toBeInstanceOf(CostNotVisibleError);

      // (d) and the panel payload omits both keys rather than sending falsy ones. The `customer` seat is the exception since dom150:
      // an outside party seated on the LSP account no longer reads the lorry receipt at all, so the panel has no LR to rate and the
      // service says so (a stronger refusal than a payload without the cost keys).
      if (role === 'customer') {
        await expect(svc.ratingFor(teamId, lrId)).rejects.toBeInstanceOf(LrNotFoundError);
        return;
      }
      const out = await svc.ratingFor(teamId, lrId);
      expect(out.cost_visible).toBe(false);
      expect('cost_lines' in out, 'an empty array reads as "no costs"').toBe(false);
      expect('gross_profit' in out, 'a zero GP reads as "broke even"').toBe(false);
    });

  it('MP-11 · the cost-permission holders are a closed set, so a new seat cannot join it unnoticed', async () => {
    // MP-10 asserts about four roles it names. This asserts about every role there is, so a role
    // added later that quietly gains cost visibility fails HERE rather than in production. The
    // expected set is the six the platform grants today, listed so that widening it is a decision
    // somebody writes down.
    const { rows } = await client.query(
      `select distinct role::text r from public.role_permissions
        where permission::text = any($1::text[]) order by 1`, [[...COST_VISIBILITY_PERMISSIONS]]);
    expect(rows.map((x: any) => x.r)).toEqual([
      'lsp_account_manager', 'lsp_accounts', 'lsp_billing_specialist',
      'lsp_management', 'lsp_operations_manager', 'lsp_owner', 'owner',
    ]);
  });

  /* ─────────────────────── MP-08/09 · the same refusal over HTTP ─────────────────────────────── */

  it.runIf(!!API)('MP-08 · over HTTP, a field seat gets 200 with no charge, no cost and no GP key', async () => {
    const { status, body } = await rating(await login('ravi', 'pickup'), lrId);
    expect(status).toBe(200);
    expect(body.lr_number).toBe(LR_NUMBER);
    expect(body.sell_visible).toBe(false);
    expect(body.cost_visible).toBe(false);
    expect(Object.keys(body).sort())
      .toEqual(['cost_permissions', 'cost_visible', 'lr_number', 'sell_visible', 'status']);
  });

  it.runIf(!!API)('MP-09 · over HTTP, the ops desk gets both sides, provenance, and a GP that matches SQL', async () => {
    const { status, body } = await rating(await login('priya', 'ops'), lrId);
    expect(status).toBe(200);
    expect(body.sell_visible).toBe(true);
    expect(body.cost_visible).toBe(true);
    expect(body.charge_lines.length).toBeGreaterThan(0);
    expect(body.cost_lines.length).toBeGreaterThan(0);

    // AT-DECA-004 · every sell line carries the columns the panel renders provenance from.
    for (const l of body.charge_lines) {
      expect(l).toHaveProperty('is_auto_rated');
      expect(l).toHaveProperty('rate_source');
      expect(l).toHaveProperty('rate_card_code');
    }

    // The HTTP answer reads COMMITTED state, so it must be reconciled against committed state:
    // this suite's planted cost line is inside an open transaction and is deliberately not there.
    const committed = await client.query(
      `select (select coalesce(sum(amount_paise) filter (where not is_disbursement), 0) from public.lr_charge_lines
                where house_record_id = $1 and rate_source is distinct from 'planted')::bigint revenue`, [lrId]);
    expect(Number(body.gross_profit.revenue_paise)).toBe(Number(committed.rows[0].revenue));
    expect(body.gross_profit.gross_profit_paise)
      .toBe(body.gross_profit.revenue_paise - body.gross_profit.cost_paise);
  });
});
