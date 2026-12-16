/**
 * AT-CRIT-007 (FIN-03) — Gross profit.
 *
 * Source: docs/01-requirement-baseline.md §11
 *   revenue_per_lr      = SUM(lr_charge_lines.amount) WHERE NOT is_disbursement
 *   total_cost_per_lr   = SUM(lr_cost_lines.amount)
 *   gross_profit_per_lr = revenue_per_lr - total_cost_per_lr
 *   gp_pct_per_lr       = gross_profit_per_lr / revenue_per_lr x 100
 *
 * "GP is derived, never stored" · disbursements (e.g. Mathadi) are pass-through,
 * zero-GST, and deliberately excluded from revenue.
 *
 * BOUNDARY — GP finality and restatement when late cost lines arrive after a
 * period closes is Q-07 (open client question). This module only computes GP
 * for whatever charge/cost lines it is handed; it never decides whether a GP
 * figure is final, whether to restate a prior period, or which lines are
 * "in" for a closed period. That decision belongs elsewhere.
 */

export interface ChargeLine {
  readonly amount: number;
  /** Mathadi and other pass-through, zero-GST charges are disbursements. */
  readonly isDisbursement: boolean;
}

export interface CostLine {
  readonly amount: number;
}

export interface GrossProfitResult {
  /** Sum of charge lines, excluding disbursement lines. */
  readonly revenue: number;
  /** Sum of all cost lines. */
  readonly cost: number;
  /** revenue - cost. */
  readonly grossProfit: number;
  /**
   * (grossProfit / revenue) * 100, or `null` when revenue is zero — GP% is
   * mathematically undefined at zero revenue, never coerced to 0 or Infinity.
   */
  readonly grossProfitPct: number | null;
}

/**
 * Pure gross-profit calculation over one set of charge lines and cost lines
 * (e.g. for a single LR, or any other roll-up the caller has already grouped).
 *
 * Disbursement charge lines (isDisbursement === true) are pass-through and
 * excluded from revenue, per §11. An empty cost-line set costs 0. A
 * zero-revenue set returns grossProfitPct: null instead of dividing by zero.
 */
export function calculateGrossProfit(
  chargeLines: readonly ChargeLine[],
  costLines: readonly CostLine[]
): GrossProfitResult {
  const revenue = chargeLines.reduce(
    (sum, line) => (line.isDisbursement ? sum : sum + line.amount),
    0
  );
  const cost = costLines.reduce((sum, line) => sum + line.amount, 0);
  const grossProfit = revenue - cost;
  const grossProfitPct = revenue === 0 ? null : (grossProfit / revenue) * 100;

  return { revenue, cost, grossProfit, grossProfitPct };
}

/* ───────────────────── who may be handed a cost, and therefore a GP ───────────────────── */

/**
 * The injected query runner, matching `spendAuthService.QueryRunner` exactly (params REQUIRED, not
 * optional) so a service can pass its own `run` straight in. Declared here rather than imported to
 * keep this module free of service imports - `grossProfit.test.ts` runs in the clean-room's pure
 * unit step and must stay database-free at import time.
 */
export type MoneyVisibilityRunner = (sql: string, params: unknown[]) => Promise<{ rows: any[] }>;

/**
 * TRZ-MONEY · AT-FIN-023.
 *
 * The permissions migration `dom084` puts on `public.lr_cost_lines`, restated here so a SERVICE
 * asks the same question the database asks. Not a second opinion: the array is byte-identical to
 * the policy's, and `money_cost_gate_matches_dom084` in
 * packages/domain/tests/opsMoneyPanel.integration.test.ts reads the live policy definition out of
 * `pg_policies` and fails if the two ever drift.
 *
 * WHY A SERVICE HAS TO ASK AT ALL, when RLS already answers. RLS answers with ROWS, and the
 * absence of a row is indistinguishable from the absence of a cost. `calculateGrossProfit` above
 * is honest about the lines it is handed and has no way to know they were filtered: hand it four
 * visible charge lines and zero visible cost lines and it returns a perfectly correct 100% margin
 * on a shipment that actually lost money.
 *
 * Measured on trizel_money_203502, 23 Aug, on LR BLIS/MAA/26/000940: an `lsp_viewer` - an INTERNAL
 * seat, not an outside party - reads revenue 296600 paise and cost 0, where the truth is
 * cost 305800 and GP -9200 (-3.1%). Thirteen of the twenty-five platform roles are in that shape:
 * they pass dom064's sell-side gate on `lr_charge_lines` and fail dom084's cost gate. So the
 * refusal has to be EXPLICIT, and it has to happen above RLS rather than inside it.
 *
 * SCOPE, stated so the next lane does not read silence as coverage. This guard is applied to
 * `rateCardService.grossProfit`, which is the only GP the demo API serves. `chargeLineService`
 * carries a SECOND implementation of the same arithmetic, called from `addCostLine` on the
 * ASM-04 late-cost path; it has the identical hazard and is NOT gated here because no route
 * mounts it, and because it belongs to the finance lane's file. Measured on the same database:
 * four roles pass its `assertCanPrice` and fail this cost gate - customer, invoice_admin,
 * shipper_account_manager, shipper_operations_coordinator - so a GP_RESTATED event raised by one
 * of them would carry a previous_gp computed from cost lines it could not see.
 */
export const COST_VISIBILITY_PERMISSIONS = ['costs.view', 'partners.manage'] as const;

/** Thrown instead of returning a GP computed from cost lines the caller could not see. */
export class CostNotVisibleError extends Error {
  readonly permissions = COST_VISIBILITY_PERMISSIONS;
  constructor() {
    super('This seat may not see cost or gross profit. Requires one of: costs.view, partners.manage.');
    this.name = 'CostNotVisibleError';
  }
}

/**
 * True when the caller's own session may read `lr_cost_lines` for this account. Runs through the
 * SAME `public.trz_may_see` the policy uses, as the caller (`auth.uid()` inside it), so it cannot
 * answer differently from RLS.
 */
export async function costIsVisible(
  run: MoneyVisibilityRunner,
  accountId: string,
): Promise<boolean> {
  const r = await run(`select public.trz_may_see($1::uuid, $2::text[]) as ok`,
    [accountId, [...COST_VISIBILITY_PERMISSIONS]]);
  return r.rows[0]?.ok === true;
}

/** `costIsVisible`, as a guard. Callers that compute GP use this rather than trusting row counts. */
export async function assertCostVisible(
  run: MoneyVisibilityRunner,
  accountId: string,
): Promise<void> {
  if (!(await costIsVisible(run, accountId))) throw new CostNotVisibleError();
}

/**
 * The sell-side twin, from migration `dom064`'s policy on `public.lr_charge_lines`. Broader than
 * the cost gate on purpose: what a customer is billed is not buy-side information, so the invoice
 * seats and the reporting seats hold it too. It is here rather than inferred from a row count for
 * the same reason as above - a field seat reads zero charge lines, and "zero charge lines" is not
 * the same fact as "this LR has not been priced yet".
 */
export const SELL_VISIBILITY_PERMISSIONS = [
  'invoices.view', 'invoices.create', 'invoices.process', 'invoices.admin',
  'costs.view', 'analytics.view', 'reports.view', 'rate_cards.view', 'rate_cards.manage',
] as const;

export async function sellIsVisible(
  run: MoneyVisibilityRunner,
  accountId: string,
): Promise<boolean> {
  const r = await run(`select public.trz_may_see($1::uuid, $2::text[]) as ok`,
    [accountId, [...SELL_VISIBILITY_PERMISSIONS]]);
  return r.rows[0]?.ok === true;
}
