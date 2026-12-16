/**
 * FIN-01/02/03 · charge lines (sell) and cost lines (buy) on an LR, and the GP they imply.
 *
 * Same contract as spendAuthService: injected query runner, the caller's authenticated session,
 * RLS in force, never service-role. Money is INTEGER PAISE end to end (migration 012).
 *
 * Rules held here:
 *   - a charge code must exist (active) in charge_tax_attributes for the account; its SAC and
 *     disbursement flag are snapshotted onto the line (docs/01 §13.2)
 *   - amount = round(quantity x rate) unless the caller overrides it, and an override must carry
 *     a reason (docs/01 §9 step 6: "the override must be logged")
 *   - charge lines freeze once the LR is invoiced; cost lines may still arrive (ASM-04: flagged
 *     is_late, GP restated with a GP_RESTATED event; the 'provision' policy is Q-07 and refused)
 *   - GP is derived, never stored (docs/01 §11): grossProfit() computes it from the lines
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';
import { calculateGrossProfit } from './grossProfit';
import { financeConfig, FIN_KEYS } from './finConfig';

/** Ops (shipments.manage) or finance (invoices.create / invoices.admin) may price an LR. */
export const LINE_PERMISSIONS = ['shipments.manage', 'invoices.create', 'invoices.admin'] as const;

export class PermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>) {
    super(`You need one of ${permissions.join(', ')} on this account to change LR charges or costs.`);
    this.name = 'PermissionDeniedError';
  }
}
export class LrNotFoundError extends Error {
  constructor() { super('LR not found or not visible to your account.'); this.name = 'LrNotFoundError'; }
}
export class UnknownChargeCodeError extends Error {
  constructor(public readonly chargeCode: string) {
    super(`Charge code ${chargeCode} is not configured (charge_tax_attributes) for this account.`);
    this.name = 'UnknownChargeCodeError';
  }
}
export class LrAlreadyInvoicedError extends Error {
  constructor(public readonly lrNumber: string, public readonly status: string) {
    super(`LR ${lrNumber} is ${status}; its charge lines are frozen. Raise a credit note / supplementary invoice instead.`);
    this.name = 'LrAlreadyInvoicedError';
  }
}
export class OverrideReasonRequiredError extends Error {
  constructor(expected: number, got: number) {
    super(`Amount ${got} paise differs from quantity x rate = ${expected} paise; an override needs an overrideReason (docs/01 §9 step 6).`);
    this.name = 'OverrideReasonRequiredError';
  }
}
export class UnsupportedConfigError extends Error {
  constructor(key: string, value: string) {
    super(`Config ${key} = "${value}" is not implemented in this build; the demo runs on the docs/14 assumption value.`);
    this.name = 'UnsupportedConfigError';
  }
}

const UNITS = ['KG', 'SHIPMENT', 'PIECE', 'DOC', 'HOUR', 'OTHER'] as const;
const COST_CODES = ['AIR_FREIGHT', 'PICKUP_TRANSPORT', 'DELIVERY_TRANSPORT', 'INTERBRANCH', 'HANDLING', 'OTHER'] as const;

export const AddChargeLineSchema = z.object({
  accountId: z.string().uuid(),
  lrId: z.string().uuid(),
  chargeCode: z.string().trim().toUpperCase().min(2).max(32),
  description: z.string().trim().min(1).optional(),
  quantity: z.number().positive().default(1),
  unit: z.enum(UNITS).default('SHIPMENT'),
  ratePaise: z.number().int().min(0),
  /** Defaults to round(quantity x ratePaise); a different value is an override and needs a reason. */
  amountPaise: z.number().int().min(0).optional(),
  overrideReason: z.string().trim().min(1).optional(),
  isAutoRated: z.boolean().default(false),
  rateSource: z.string().trim().min(1).optional(),
});
export type AddChargeLine = z.input<typeof AddChargeLineSchema>;

export const AddCostLineSchema = z.object({
  accountId: z.string().uuid(),
  lrId: z.string().uuid(),
  costCode: z.enum(COST_CODES),
  description: z.string().trim().min(1),
  quantity: z.number().positive().default(1),
  unit: z.enum(UNITS).default('SHIPMENT'),
  ratePaise: z.number().int().min(0),
  amountPaise: z.number().int().min(0).optional(),
  carrierId: z.string().uuid().optional(),
  vendorName: z.string().trim().min(1).optional(),
  vendorReference: z.string().trim().min(1).optional(),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type AddCostLine = z.input<typeof AddCostLineSchema>;

const INVOICED_STATES = new Set(['invoiced', 'closed']);
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/** pg returns bigint/numeric as strings; normalise the money and quantity columns of a line row. */
export function moneyRow<T extends Record<string, any>>(row: T): T {
  const out: Record<string, any> = { ...row };
  for (const k of Object.keys(out)) {
    if (k.endsWith('_paise') || k === 'quantity' || k === 'gst_rate_pct') out[k] = out[k] === null ? null : Number(out[k]);
  }
  return out as T;
}

export function createChargeLineService(run: QueryRunner) {
  async function assertCanPrice(accountId: string): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`,
      [accountId, [...LINE_PERMISSIONS]],
    );
    if (!r.rows[0]?.ok) throw new PermissionDeniedError(LINE_PERMISSIONS);
  }

  async function loadLr(accountId: string, lrId: string) {
    const r = await run(`select id, lr_number, status::text as status from public.house_records where id = $1 and account_id = $2`, [lrId, accountId]);
    if (!r.rows[0]) throw new LrNotFoundError();
    return r.rows[0] as { id: string; lr_number: string; status: string };
  }

  async function nextLineNo(table: 'lr_charge_lines' | 'lr_cost_lines', lrId: string): Promise<number> {
    const r = await run(`select coalesce(max(line_no), 0) + 1 as n from public.${table} where house_record_id = $1`, [lrId]);
    return Number(r.rows[0].n);
  }

  const svc = {
    /** The account's active charge codes with their tax attributes, keyed by code. */
    async taxAttributes(accountId: string): Promise<Map<string, any>> {
      const r = await run(
        `select charge_code, display_name, sac_code, gst_rate_pct, is_disbursement
           from public.charge_tax_attributes where account_id = $1 and is_active order by sort_order, charge_code`,
        [accountId]);
      return new Map(r.rows.map((a: any) => [a.charge_code, moneyRow(a)]));
    },

    async addChargeLine(input: AddChargeLine) {
      const p = AddChargeLineSchema.parse(input);
      await assertCanPrice(p.accountId);
      const lr = await loadLr(p.accountId, p.lrId);
      if (INVOICED_STATES.has(lr.status)) throw new LrAlreadyInvoicedError(lr.lr_number, lr.status);
      const attr = (await svc.taxAttributes(p.accountId)).get(p.chargeCode);
      if (!attr) throw new UnknownChargeCodeError(p.chargeCode);
      const computed = Math.round(p.quantity * p.ratePaise);
      const amount = p.amountPaise ?? computed;
      if (amount !== computed && !p.overrideReason) throw new OverrideReasonRequiredError(computed, amount);
      const lineNo = await nextLineNo('lr_charge_lines', p.lrId);
      const r = await run(
        `insert into public.lr_charge_lines
           (account_id, house_record_id, line_no, charge_code, description, sac_code, is_disbursement, quantity, unit,
            rate_paise, amount_paise, is_auto_rated, override_reason, rate_source, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,(select auth.uid()))
         returning *`,
        [p.accountId, p.lrId, lineNo, p.chargeCode, p.description ?? attr.display_name, attr.sac_code, attr.is_disbursement,
         p.quantity, p.unit, p.ratePaise, amount, p.isAutoRated, p.overrideReason ?? null, p.rateSource ?? 'manual'],
      );
      return moneyRow(r.rows[0]);
    },

    async addCostLine(input: AddCostLine) {
      const p = AddCostLineSchema.parse(input);
      await assertCanPrice(p.accountId);
      const lr = await loadLr(p.accountId, p.lrId);
      const late = INVOICED_STATES.has(lr.status);
      let policy: string | null = null;
      if (late) {
        policy = await financeConfig(run).getRequired<string>(FIN_KEYS.gpLateCostPolicy, { accountId: p.accountId });
        if (policy !== 'restate') throw new UnsupportedConfigError(FIN_KEYS.gpLateCostPolicy, policy);
      }
      const amount = p.amountPaise ?? Math.round(p.quantity * p.ratePaise);
      // GP before the line lands, so GP_RESTATED can state both figures (event contract).
      const priorGp = late ? await svc.grossProfit(p.accountId, p.lrId) : null;
      const lineNo = await nextLineNo('lr_cost_lines', p.lrId);
      const r = await run(
        `insert into public.lr_cost_lines
           (account_id, house_record_id, line_no, cost_code, description, quantity, unit, rate_paise, amount_paise,
            carrier_id, vendor_name, vendor_reference, incurred_on, is_late, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14,(select auth.uid()))
         returning *`,
        [p.accountId, p.lrId, lineNo, p.costCode, p.description, p.quantity, p.unit, p.ratePaise, amount,
         p.carrierId ?? null, p.vendorName ?? null, p.vendorReference ?? null, p.incurredOn ?? null, late],
      );
      const line = moneyRow(r.rows[0]);
      if (late) {
        // ASM-04 · revenue was final at invoicing; the late cost restates GP on the same LR.
        // Payload per docs/event-contracts.md: previous_gp, restated_gp, cost_line_id, reason.
        const gp = await svc.grossProfit(p.accountId, p.lrId);
        await run(
          `select public.emit_domain_event($1, 'lr', $2, 'GP_RESTATED', $3::jsonb, 'web', null, $4)`,
          [p.accountId, p.lrId, JSON.stringify({
            previous_gp: (priorGp?.gross_profit_paise ?? 0) / 100, restated_gp: gp.gross_profit_paise / 100,
            cost_line_id: line.id, reason: `late ${p.costCode} cost after invoicing (gp.late_cost_policy = ${policy})`,
            currency: 'INR', policy, cost_code: p.costCode, amount_paise: amount,
            previous_gp_paise: priorGp?.gross_profit_paise ?? 0, ...gp,
          }), globalThis.crypto.randomUUID()],
        );
      }
      return line;
    },

    async listChargeLines(accountId: string, lrId: string) {
      const r = await run(`select * from public.lr_charge_lines where account_id = $1 and house_record_id = $2 order by line_no`, [accountId, lrId]);
      return r.rows.map(moneyRow);
    },

    async listCostLines(accountId: string, lrId: string) {
      const r = await run(`select * from public.lr_cost_lines where account_id = $1 and house_record_id = $2 order by line_no`, [accountId, lrId]);
      return r.rows.map(moneyRow);
    },

    /** docs/01 §11 · derived, never stored. Disbursements excluded from revenue. */
    async grossProfit(accountId: string, lrId: string) {
      const [charges, costs] = await Promise.all([svc.listChargeLines(accountId, lrId), svc.listCostLines(accountId, lrId)]);
      const gp = calculateGrossProfit(
        charges.map((l: any) => ({ amount: num(l.amount_paise), isDisbursement: !!l.is_disbursement })),
        costs.map((l: any) => ({ amount: num(l.amount_paise) })),
      );
      return {
        revenue_paise: gp.revenue, cost_paise: gp.cost, gross_profit_paise: gp.grossProfit,
        gp_pct: gp.grossProfitPct === null ? null : Math.round(gp.grossProfitPct * 100) / 100,
      };
    },

    /**
     * Everything invoice generation needs to hold true about an LR's charge lines. Returns the
     * problems instead of throwing so a screen can list them all at once.
     */
    async validateChargeLines(accountId: string, lrId: string): Promise<{ ok: boolean; problems: string[] }> {
      const problems: string[] = [];
      const lines = await svc.listChargeLines(accountId, lrId);
      const attrs = await svc.taxAttributes(accountId);
      if (lines.length === 0) problems.push('no charge lines');
      if (!lines.some((l: any) => !l.is_disbursement)) problems.push('no taxable (non-disbursement) charge line');
      for (const l of lines as any[]) {
        const a = attrs.get(l.charge_code);
        if (!a) { problems.push(`line ${l.line_no}: charge code ${l.charge_code} is not configured or inactive`); continue; }
        if (!!l.is_disbursement !== !!a.is_disbursement) problems.push(`line ${l.line_no}: disbursement flag differs from charge_tax_attributes`);
        if ((l.sac_code ?? null) !== (a.sac_code ?? null)) problems.push(`line ${l.line_no}: SAC ${l.sac_code ?? 'null'} differs from configured ${a.sac_code ?? 'null'}`);
        if (Math.round(num(l.quantity) * num(l.rate_paise)) !== num(l.amount_paise) && !l.override_reason) {
          problems.push(`line ${l.line_no}: amount ${l.amount_paise} is not quantity x rate and carries no override reason`);
        }
      }
      return { ok: problems.length === 0, problems };
    },
  };
  return svc;
}
