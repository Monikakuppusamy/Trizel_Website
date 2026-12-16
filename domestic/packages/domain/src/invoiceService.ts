/**
 * FIN-07 / FIN-08 / FIN-05 · customer invoices from LR charge data.
 *
 *   generateIndividual(lrId)                      one LR -> one DRAFT invoice
 *   generateConsolidated(customer, period)        the customer's eligible LRs of the period -> one DRAFT
 *   issue(invoiceId)                              number it, draw the PO down (ASM-05), LRs -> invoiced (through the LR guard), events
 *   printModel(invoiceId)                         every mandatory field of an Indian tax invoice + IRN-ready payload
 *
 * Contract as spendAuthService: injected query runner, the caller's authenticated session, RLS
 * in force, never service-role. Money is INTEGER PAISE (migration 012); tax is computed per line
 * with determineGst (gst.ts) from the LR's origin/destination state (docs/01 §13.1), in integer
 * basis points, rounded half-up per line.
 *
 * Demo assumptions held here, each a tenant_config value (docs/14): ASM-05 po.consumption_trigger,
 * ASM-06 invoice.trigger, ASM-07 po.exhaustion_behaviour, ASM-08 gst.gsp.
 *
 * EVENTS · published against docs/event-contracts.md (TRZ-SVC, the wave-1 catalogue):
 *   INVOICE_ISSUED   entity invoice · carries customer_id, so the notification engine can route
 *                    the invoice notice to that customer's finance contact. Contract money fields
 *                    are INR numbers with currency stated; the exact *_paise integers ride along.
 *   INVOICE_DRAFTED  NOT the catalogue's INVOICE_GENERATED. That name is a normalised ALIAS of
 *                    INVOICE_ISSUED, so publishing a draft under it would store an INVOICE_ISSUED
 *                    row and email the customer an invoice notice for a draft nobody has issued.
 *                    A draft is a different fact and gets a different name.
 *   INVOICE_CANCELLED / LR_INVOICED are extensions beyond the catalogue: no config routes them,
 *                    so they notify nobody today; they exist for the LR timeline and the audit.
 *                    LR_INVOICED also says how the LR moved (from, to, note, transition_reason,
 *                    invoice_trigger), because the status column is a projection and the events
 *                    are where its history lives (TRZ-178).
 * The PO events (PO_CONSUMED, SPEND_THRESHOLD_REACHED, SPEND_EXHAUSTED) are emitted inside
 * public.draw_down_spend_authorisation (migration 014), in the same transaction.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';
import { determineGst } from './gst';
import { rupeesInWords } from './amountInWords';
import { assertIssuableNumber, financialYearFor, formatInvoiceNumber } from './invoiceNumber';
import { gstStateCode } from './gstStateCodes';
import { financeConfig, FIN_KEYS } from './finConfig';
import { createChargeLineService, moneyRow, UnknownChargeCodeError, UnsupportedConfigError } from './chargeLineService';
import { assertChargeCodesMapped } from './cw1Mapping';
import { isLrInvoiceTrigger } from './lrStateMachine';
import { transitionLrStatus } from './lrStatusWriter';

export const CREATE_PERMISSIONS = ['invoices.create', 'invoices.admin'] as const;
export const VIEW_PERMISSIONS = ['invoices.view', 'invoices.create', 'invoices.admin'] as const;

/* ------------------------------------------------------------------ errors */
export class PermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>) {
    super(`You need one of ${permissions.join(', ')} on this account to do this with customer invoices.`);
    this.name = 'PermissionDeniedError';
  }
}
export class InvoiceNotFoundError extends Error {
  constructor() { super('Invoice not found or not visible to your account.'); this.name = 'InvoiceNotFoundError'; }
}
export class LrNotFoundError extends Error {
  constructor() { super('LR not found or not visible to your account.'); this.name = 'LrNotFoundError'; }
}
export class LrNotEligibleError extends Error {
  constructor(public readonly lrNumber: string, public readonly status: string, public readonly trigger: string) {
    super(`LR ${lrNumber} is ${status}; invoicing needs ${trigger} (invoice.trigger, ASM-06).`);
    this.name = 'LrNotEligibleError';
  }
}
export class LrAlreadyInvoicedError extends Error {
  constructor(public readonly lrNumber: string) {
    super(`LR ${lrNumber} is already on an invoice.`);
    this.name = 'LrAlreadyInvoicedError';
  }
}
export class NoBillingCustomerError extends Error {
  constructor(lrNumber: string) { super(`LR ${lrNumber} has no billing customer.`); this.name = 'NoBillingCustomerError'; }
}
export class IndividualInvoiceNotAllowedError extends Error {
  constructor(public readonly customerId: string) {
    super(`This customer is set to consolidated invoicing (customer_tax_identities.invoice_format): generate a consolidated invoice for the period instead.`);
    this.name = 'IndividualInvoiceNotAllowedError';
  }
}
export class MissingRouteStateError extends Error {
  constructor(lrNumber: string) {
    super(`LR ${lrNumber} has no origin/destination state; GST cannot be determined (docs/01 §13.1).`);
    this.name = 'MissingRouteStateError';
  }
}
export class NoChargeLinesError extends Error {
  constructor(lrNumber: string, problems: string[]) {
    super(`LR ${lrNumber} cannot be invoiced: ${problems.join('; ')}.`);
    this.name = 'NoChargeLinesError';
  }
}
export class NoEligibleLrsError extends Error {
  constructor(periodStart: string, periodEnd: string) {
    super(`No eligible, un-invoiced LRs for this customer between ${periodStart} and ${periodEnd}.`);
    this.name = 'NoEligibleLrsError';
  }
}
export class MixedRouteError extends Error {
  constructor(public readonly groups: ReadonlyArray<{ origin_state: string; destination_state: string; lr_numbers: string[] }>) {
    super(`One invoice carries one place of supply. The period spans ${groups.length} routes: ` +
      groups.map((g) => `${g.origin_state} -> ${g.destination_state} (${g.lr_numbers.join(', ')})`).join('; ') +
      '. Pass originState/destinationState to consolidate one of them.');
    this.name = 'MixedRouteError';
  }
}
export class DuplicateConsolidatedInvoiceError extends Error {
  constructor() {
    super('A live consolidated invoice already exists for this customer, period and route.');
    this.name = 'DuplicateConsolidatedInvoiceError';
  }
}
export class InvalidInvoiceStateError extends Error {
  constructor(public readonly status: string, action: string) {
    super(`This invoice is ${status}; it cannot be ${action}.`);
    this.name = 'InvalidInvoiceStateError';
  }
}
export class BillingHeldError extends Error {
  constructor(public readonly poNumber: string, public readonly poStatus: string, behaviour: string) {
    super(`Billing held: spend authorisation ${poNumber} is ${poStatus} (po.exhaustion_behaviour = ${behaviour}, ASM-07). Enter a new authorisation to release the invoice.`);
    this.name = 'BillingHeldError';
  }
}
export { UnknownChargeCodeError, UnsupportedConfigError };

/** The IRN warning in words (ASM-08: IRN-ready, not IRN-issued). Every variant starts with
 *  IRN_PENDING_PREFIX so the credit note, which states its own IRN line, can drop the invoice's. */
export const IRN_PENDING_PREFIX = 'IRN not yet obtained';
export const irnPendingWarning = (gsp: string): string => gsp === 'none'
  ? `${IRN_PENDING_PREFIX}: the invoice is ready for the GST e-invoice portal, but no GST Suvidha Provider is connected yet`
  : `${IRN_PENDING_PREFIX} from the GST Suvidha Provider (${gsp})`;

/* ----------------------------------------------------------------- schemas */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Rule 2 of the event contract: correlation_id is required on every event. A generate/issue
 *  chain that the caller did not correlate gets its own id here, so the invoice, its LRs and the
 *  PO drawdown are always answerable as one operation. */
const newCorrelationId = (): string => globalThis.crypto.randomUUID();
export const GenerateIndividualSchema = z.object({
  accountId: z.string().uuid(),
  lrId: z.string().uuid(),
  correlationId: z.string().uuid().optional(),
});
export const GenerateConsolidatedSchema = z.object({
  accountId: z.string().uuid(),
  customerId: z.string().uuid(),
  periodStart: z.string().regex(ISO_DATE),
  periodEnd: z.string().regex(ISO_DATE),
  originState: z.string().trim().min(1).optional(),
  destinationState: z.string().trim().min(1).optional(),
  correlationId: z.string().uuid().optional(),
});
export const IssueSchema = z.object({
  accountId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  /** IST calendar date; defaults to today in Asia/Kolkata as the database sees it. */
  invoiceDate: z.string().regex(ISO_DATE).optional(),
  correlationId: z.string().uuid().optional(),
});

/* ------------------------------------------------------------ pure pieces */
const ELIGIBLE: Record<string, string[]> = { delivered: ['delivered', 'pod_received'], pod_received: ['pod_received'] };
const TRIGGER_COLUMN: Record<string, string> = { delivered: 'delivered_at', pod_received: 'pod_received_at' };
export function eligibleStates(trigger: string): string[] {
  const s = ELIGIBLE[trigger];
  if (!s) throw new UnsupportedConfigError(FIN_KEYS.invoiceTrigger, trigger);
  return s;
}

export interface SourceChargeLine {
  readonly id?: string;
  readonly house_record_id: string;
  readonly charge_code: string;
  readonly description: string;
  readonly sac_code: string | null;
  readonly is_disbursement: boolean;
  readonly quantity: number;
  readonly unit: string;
  readonly rate_paise: number;
  readonly amount_paise: number;
}
export interface TaxAttribute { readonly gst_rate_pct: number; readonly is_disbursement: boolean; readonly sac_code: string | null }
export interface TaxedLine extends SourceChargeLine {
  readonly taxable_paise: number;
  readonly gst_rate_pct: number;
  readonly cgst_paise: number;
  readonly sgst_paise: number;
  readonly igst_paise: number;
  readonly line_total_paise: number;
}
export interface InvoiceTotals {
  taxable_paise: number; disbursement_paise: number; cgst_paise: number; sgst_paise: number; igst_paise: number;
  total_tax_paise: number; grand_total_paise: number;
}

/** Half-up rounding of taxable x basis points / 10,000 on integers. */
const taxOf = (taxablePaise: number, bp: number): number => Math.round((taxablePaise * bp) / 10_000);

/**
 * Tax every charge line through determineGst on the invoice's route. Pure: the rate of each
 * line is the charge code's configured rate (0 for a disbursement); nothing here knows "18".
 */
export function taxChargeLines(
  lines: ReadonlyArray<SourceChargeLine>,
  attrs: ReadonlyMap<string, TaxAttribute>,
  originState: string,
  destinationState: string,
): { gstType: 'cgst_sgst' | 'igst'; lines: TaxedLine[]; totals: InvoiceTotals } {
  const gstType = determineGst(originState, destinationState, 0).kind === 'CGST_SGST' ? 'cgst_sgst' : 'igst';
  const totals: InvoiceTotals = { taxable_paise: 0, disbursement_paise: 0, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, total_tax_paise: 0, grand_total_paise: 0 };
  const out: TaxedLine[] = [];
  for (const l of lines) {
    const a = attrs.get(l.charge_code);
    if (!a) throw new UnknownChargeCodeError(l.charge_code);
    const disb = !!a.is_disbursement;
    const rate = disb ? 0 : Number(a.gst_rate_pct);
    const g = determineGst(originState, destinationState, rate);
    const taxable = Number(l.amount_paise);
    const cgst = g.kind === 'CGST_SGST' ? taxOf(taxable, g.cgstBp) : 0;
    const sgst = g.kind === 'CGST_SGST' ? taxOf(taxable, g.sgstBp) : 0;
    const igst = g.kind === 'IGST' ? taxOf(taxable, g.igstBp) : 0;
    out.push({ ...l, sac_code: disb ? null : (l.sac_code ?? a.sac_code), is_disbursement: disb, taxable_paise: taxable, gst_rate_pct: rate,
      cgst_paise: cgst, sgst_paise: sgst, igst_paise: igst, line_total_paise: taxable + cgst + sgst + igst });
    if (disb) totals.disbursement_paise += taxable; else totals.taxable_paise += taxable;
    totals.cgst_paise += cgst; totals.sgst_paise += sgst; totals.igst_paise += igst;
  }
  totals.total_tax_paise = totals.cgst_paise + totals.sgst_paise + totals.igst_paise;
  totals.grand_total_paise = totals.taxable_paise + totals.disbursement_paise + totals.total_tax_paise;
  return { gstType, lines: out, totals };
}

const rupees = (paise: number): number => Math.round(paise) / 100;
const rupeesText = (paise: number): string => {
  const neg = paise < 0; const abs = Math.abs(paise);
  const r = Math.floor(abs / 100), p = abs % 100;
  return `${neg ? '-' : ''}${r.toLocaleString('en-IN')}.${String(p).padStart(2, '0')}`;
};
const ddmmyyyy = (iso: string | null): string | null => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const pin6 = (v: unknown): number | null => (typeof v === 'string' && /^\d{6}$/.test(v.trim()) ? Number(v.trim()) : null);
/**
 * A DATE column back as 'YYYY-MM-DD'. node-postgres builds a Date at LOCAL midnight for a date
 * column, so toISOString() would shift it a day west of Greenwich: 2026-07-01 IST prints as
 * 2026-06-30. Read the local components instead. (The demo API dodges this with a type parser;
 * a plain pg Client has none, and an invoice date must not depend on who configured the driver.)
 */
const isoDate = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  return String(v).slice(0, 10);
};

/* ----------------------------------------------------------------- service */
export function createInvoiceService(run: QueryRunner) {
  const charges = createChargeLineService(run);

  async function assertPermission(accountId: string, perms: ReadonlyArray<string>): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`,
      [accountId, [...perms]],
    );
    if (!r.rows[0]?.ok) throw new PermissionDeniedError(perms);
  }
  const assertCanCreate = (accountId: string) => assertPermission(accountId, CREATE_PERMISSIONS);
  const assertCanView = (accountId: string) => assertPermission(accountId, VIEW_PERMISSIONS);

  async function emit(accountId: string, entityType: string, entityId: string, eventType: string, payload: unknown, correlationId: string | null): Promise<number> {
    const r = await run(`select public.emit_domain_event($1,$2,$3,$4,$5::jsonb,'web',null,$6) as id`,
      [accountId, entityType, entityId, eventType, JSON.stringify(payload ?? {}), correlationId]);
    return Number(r.rows[0].id);
  }

  async function loadLr(accountId: string, lrId: string) {
    const r = await run(
      `select hr.id, hr.lr_number, hr.status::text as status, hr.billing_customer_id, hr.origin_state, hr.destination_state
         from public.house_records hr where hr.id = $1 and hr.account_id = $2`, [lrId, accountId]);
    if (!r.rows[0]) throw new LrNotFoundError();
    return r.rows[0] as { id: string; lr_number: string; status: string; billing_customer_id: string | null; origin_state: string | null; destination_state: string | null };
  }

  async function sourceLines(accountId: string, lr: { id: string; lr_number: string }): Promise<SourceChargeLine[]> {
    const v = await charges.validateChargeLines(accountId, lr.id);
    if (!v.ok) throw new NoChargeLinesError(lr.lr_number, v.problems);
    return (await charges.listChargeLines(accountId, lr.id)).map((l: any) => ({
      id: l.id, house_record_id: l.house_record_id, charge_code: l.charge_code, description: l.description, sac_code: l.sac_code,
      is_disbursement: !!l.is_disbursement, quantity: Number(l.quantity), unit: l.unit, rate_paise: Number(l.rate_paise), amount_paise: Number(l.amount_paise),
    }));
  }

  async function assertNotLinked(lr: { id: string; lr_number: string }) {
    // released links (017) do not block a re-bill: a full credit note reversed the invoice that held
    // them, and the whole point of releasing rather than deleting is that the LR becomes billable
    // again without the old invoice losing its record of what it covered
    const r = await run(`select 1 from public.invoice_lr_links where house_record_id = $1 and released_at is null`, [lr.id]);
    if (r.rows[0]) throw new LrAlreadyInvoicedError(lr.lr_number);
  }

  async function insertDraft(args: {
    accountId: string; kind: 'individual' | 'consolidated'; customerId: string; originState: string; destinationState: string;
    periodStart: string | null; periodEnd: string | null; correlationId: string | null;
    taxed: ReturnType<typeof taxChargeLines>; lrs: ReadonlyArray<{ id: string; lr_number: string }>;
  }) {
    const t = args.taxed.totals;
    let inv: any;
    try {
      inv = (await run(
        `insert into public.customer_invoices
           (account_id, kind, status, billing_customer_id, period_start, period_end, origin_state, destination_state, place_of_supply, gst_type,
            taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise, correlation_id, created_by)
         values ($1,$2::public.invoice_type,'draft',$3,$4::date,$5::date,$6,$7,$7,$8::public.gst_type,$9,$10,$11,$12,$13,$14,$15,$16,(select auth.uid()))
         returning id`,
        [args.accountId, args.kind, args.customerId, args.periodStart, args.periodEnd, args.originState, args.destinationState, args.taxed.gstType,
         t.taxable_paise, t.disbursement_paise, t.cgst_paise, t.sgst_paise, t.igst_paise, t.total_tax_paise, t.grand_total_paise, args.correlationId],
      )).rows[0];
    } catch (e: any) {
      if (e?.code === '23505' && String(e?.constraint ?? e?.message).includes('customer_invoices_one_consolidated_per_period')) throw new DuplicateConsolidatedInvoiceError();
      throw e;
    }
    let n = 0;
    for (const l of args.taxed.lines) {
      n += 1;
      await run(
        `insert into public.customer_invoice_lines
           (account_id, customer_invoice_id, house_record_id, lr_charge_line_id, line_no, charge_code, description, sac_code, quantity, unit,
            rate_paise, taxable_paise, is_disbursement, gst_rate_pct, cgst_paise, sgst_paise, igst_paise, line_total_paise)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [args.accountId, inv.id, l.house_record_id, l.id ?? null, n, l.charge_code, l.description, l.sac_code, l.quantity, l.unit,
         l.rate_paise, l.taxable_paise, l.is_disbursement, l.gst_rate_pct, l.cgst_paise, l.sgst_paise, l.igst_paise, l.line_total_paise],
      );
    }
    for (const lr of args.lrs) {
      await run(`insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id) values ($1,$2,$3)`, [args.accountId, inv.id, lr.id]);
    }
    await emit(args.accountId, 'invoice', inv.id, 'INVOICE_DRAFTED', {
      invoice_id: inv.id, invoice_type: args.kind, customer_id: args.customerId, status: 'draft',
      lr_ids: args.lrs.map((l) => l.id), lr_numbers: args.lrs.map((l) => l.lr_number),
      gst_type: args.taxed.gstType, origin_state: args.originState, destination_state: args.destinationState,
      currency: 'INR', grand_total: t.grand_total_paise / 100, ...t,
    }, args.correlationId);
    return svc.get(args.accountId, inv.id);
  }

  const svc = {
    async get(accountId: string, invoiceId: string) {
      const r = await run(
        `select i.*, cr.customer_name, cr.customer_code
           from public.customer_invoices i join public.customer_relationships cr on cr.id = i.billing_customer_id
          where i.id = $1 and i.account_id = $2`, [invoiceId, accountId]);
      if (!r.rows[0]) throw new InvoiceNotFoundError();
      const inv = moneyRow(r.rows[0]);
      const lines = (await run(`select * from public.customer_invoice_lines where customer_invoice_id = $1 order by line_no`, [invoiceId])).rows.map(moneyRow);
      const lrs = (await run(
        `select l.house_record_id as id, hr.lr_number, hr.status::text as status
           from public.invoice_lr_links l join public.house_records hr on hr.id = l.house_record_id
          where l.customer_invoice_id = $1 order by hr.lr_number`, [invoiceId])).rows;
      for (const k of ['invoice_date', 'period_start', 'period_end'] as const) inv[k] = isoDate(inv[k]);
      return { ...inv, lines, lrs };
    },

    async list(accountId: string, opts: { customerId?: string; status?: string } = {}) {
      await assertCanView(accountId);
      const r = await run(
        `select i.id, i.kind::text as kind, i.status::text as status, i.invoice_number, i.financial_year, i.invoice_date, i.billing_customer_id,
                cr.customer_name, cr.customer_code, i.period_start, i.period_end, i.origin_state, i.destination_state, i.place_of_supply,
                i.gst_type::text as gst_type, i.po_reference, i.taxable_paise, i.disbursement_paise, i.cgst_paise, i.sgst_paise, i.igst_paise,
                i.total_tax_paise, i.grand_total_paise, i.issued_at, i.created_at,
                (select count(*) from public.invoice_lr_links l where l.customer_invoice_id = i.id) as lr_count
           from public.customer_invoices i join public.customer_relationships cr on cr.id = i.billing_customer_id
          where i.account_id = $1
            and ($2::uuid is null or i.billing_customer_id = $2::uuid)
            and ($3::text is null or i.status::text = $3::text)
          order by i.created_at desc`,
        [accountId, opts.customerId ?? null, opts.status ?? null]);
      return r.rows.map((x: any) => { const m = moneyRow(x); m.lr_count = Number(m.lr_count); for (const k of ['invoice_date', 'period_start', 'period_end'] as const) m[k] = isoDate(m[k]); return m; });
    },

    async generateIndividual(input: z.input<typeof GenerateIndividualSchema>) {
      const p = GenerateIndividualSchema.parse(input);
      await assertCanCreate(p.accountId);
      const lr = await loadLr(p.accountId, p.lrId);
      if (!lr.billing_customer_id) throw new NoBillingCustomerError(lr.lr_number);
      if (!lr.origin_state || !lr.destination_state) throw new MissingRouteStateError(lr.lr_number);
      const format = (await run(
        `select invoice_format from public.customer_tax_identities where account_id = $1 and customer_id = $2`,
        [p.accountId, lr.billing_customer_id])).rows[0]?.invoice_format;
      if (format === 'consolidated') throw new IndividualInvoiceNotAllowedError(lr.billing_customer_id);
      const cfg = financeConfig(run);
      const trigger = await cfg.getRequired<string>(FIN_KEYS.invoiceTrigger, { accountId: p.accountId, customerId: lr.billing_customer_id });
      if (!eligibleStates(trigger).includes(lr.status)) throw new LrNotEligibleError(lr.lr_number, lr.status, trigger);
      await assertNotLinked(lr);
      const lines = await sourceLines(p.accountId, lr);
      const taxed = taxChargeLines(lines, await charges.taxAttributes(p.accountId), lr.origin_state, lr.destination_state);
      return insertDraft({ accountId: p.accountId, kind: 'individual', customerId: lr.billing_customer_id, originState: lr.origin_state,
        destinationState: lr.destination_state, periodStart: null, periodEnd: null, correlationId: p.correlationId ?? newCorrelationId(), taxed, lrs: [lr] });
    },

    async generateConsolidated(input: z.input<typeof GenerateConsolidatedSchema>) {
      const p = GenerateConsolidatedSchema.parse(input);
      await assertCanCreate(p.accountId);
      const cfg = financeConfig(run);
      const trigger = await cfg.getRequired<string>(FIN_KEYS.invoiceTrigger, { accountId: p.accountId, customerId: p.customerId });
      const states = eligibleStates(trigger);
      const col = TRIGGER_COLUMN[trigger]!;
      const r = await run(
        `select hr.id, hr.lr_number, hr.status::text as status, hr.origin_state, hr.destination_state
           from public.house_records hr
          where hr.account_id = $1 and hr.billing_customer_id = $2
            and hr.status::text = any($3::text[])
            and (hr.${col} at time zone 'Asia/Kolkata')::date between $4::date and $5::date
            -- released links (017 §6b) do not count: a full credit note reversed the invoice that held them,
            -- and assertNotLinked() above reads the same rule for the individual path
            and not exists (select 1 from public.invoice_lr_links l where l.house_record_id = hr.id and l.released_at is null)
          order by hr.${col}, hr.lr_number`,
        [p.accountId, p.customerId, states, p.periodStart, p.periodEnd]);
      let lrs = r.rows as Array<{ id: string; lr_number: string; status: string; origin_state: string | null; destination_state: string | null }>;
      if (p.originState) lrs = lrs.filter((l) => l.origin_state === p.originState);
      if (p.destinationState) lrs = lrs.filter((l) => l.destination_state === p.destinationState);
      if (lrs.length === 0) throw new NoEligibleLrsError(p.periodStart, p.periodEnd);
      for (const l of lrs) if (!l.origin_state || !l.destination_state) throw new MissingRouteStateError(l.lr_number);
      const groups = new Map<string, { origin_state: string; destination_state: string; lr_numbers: string[] }>();
      for (const l of lrs) {
        const k = `${l.origin_state}|${l.destination_state}`;
        if (!groups.has(k)) groups.set(k, { origin_state: l.origin_state!, destination_state: l.destination_state!, lr_numbers: [] });
        groups.get(k)!.lr_numbers.push(l.lr_number);
      }
      if (groups.size > 1) throw new MixedRouteError([...groups.values()]);
      const route = [...groups.values()][0]!;
      const attrs = await charges.taxAttributes(p.accountId);
      const all: SourceChargeLine[] = [];
      for (const l of lrs) all.push(...(await sourceLines(p.accountId, l)));
      const taxed = taxChargeLines(all, attrs, route.origin_state, route.destination_state);
      return insertDraft({ accountId: p.accountId, kind: 'consolidated', customerId: p.customerId, originState: route.origin_state,
        destinationState: route.destination_state, periodStart: p.periodStart, periodEnd: p.periodEnd, correlationId: p.correlationId ?? newCorrelationId(), taxed, lrs });
    },

    /** A DRAFT may be discarded; its LR links are released. Cancelling an ISSUED invoice is a credit note (not built). */
    async cancelDraft(accountId: string, invoiceId: string, reason: string) {
      await assertCanCreate(accountId);
      const inv = await svc.get(accountId, invoiceId);
      if (inv.status !== 'draft') throw new InvalidInvoiceStateError(inv.status, 'cancelled here (an issued invoice needs a credit note)');
      await run(`delete from public.invoice_lr_links where customer_invoice_id = $1`, [invoiceId]);
      await run(`update public.customer_invoices set status = 'cancelled', cancelled_at = now(), cancel_reason = $2, last_modified = now() where id = $1`, [invoiceId, reason]);
      await emit(accountId, 'invoice', invoiceId, 'INVOICE_CANCELLED',
        { invoice_id: invoiceId, customer_id: inv.billing_customer_id, reason, lr_ids: inv.lrs.map((l: any) => l.id) },
        inv.correlation_id ?? newCorrelationId());
      return svc.get(accountId, invoiceId);
    },

    async issue(input: z.input<typeof IssueSchema>) {
      const p = IssueSchema.parse(input);
      await assertCanCreate(p.accountId);
      const cfg = financeConfig(run);
      const scope = { accountId: p.accountId };
      const poTrigger = await cfg.getRequired<string>(FIN_KEYS.poConsumptionTrigger, scope);
      if (poTrigger !== 'invoice_issued') throw new UnsupportedConfigError(FIN_KEYS.poConsumptionTrigger, poTrigger);
      const basis = await cfg.getRequired<string>(FIN_KEYS.invoiceDrawdownBasis, scope);
      const format = await cfg.getRequired<string>(FIN_KEYS.invoiceNumberFormat, scope);
      const behaviour = await cfg.getRequired<string>(FIN_KEYS.poExhaustionBehaviour, scope);

      const locked = (await run(`select id, status::text as status, correlation_id from public.customer_invoices where id = $1 and account_id = $2 for update`, [p.invoiceId, p.accountId])).rows[0];
      if (!locked) throw new InvoiceNotFoundError();
      if (locked.status !== 'draft') throw new InvalidInvoiceStateError(locked.status, 'issued again');
      // TRZ-213 · a tenant that enforces the CW1 mapping refuses an unmapped invoice before the PO is drawn or a number is taken.
      await assertChargeCodesMapped(run, p.accountId, 'invoice', p.invoiceId);
      const inv = await svc.get(p.accountId, p.invoiceId);
      const correlationId = p.correlationId ?? inv.correlation_id ?? newCorrelationId();

      // the LRs must still be where the trigger needs them (nothing moved them back meanwhile)
      const trigger = await cfg.getRequired<string>(FIN_KEYS.invoiceTrigger, { accountId: p.accountId, customerId: inv.billing_customer_id });
      if (!isLrInvoiceTrigger(trigger)) throw new UnsupportedConfigError(FIN_KEYS.invoiceTrigger, trigger);
      const ok = eligibleStates(trigger);
      for (const l of inv.lrs as any[]) if (!ok.includes(l.status)) throw new LrNotEligibleError(l.lr_number, l.status, trigger);

      const invoiceDate = p.invoiceDate ?? (await run(`select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as d`, [])).rows[0].d as string;

      // ASM-05 · the ACTIVE authorisation of the billing customer, if any, is drawn down now
      const sa = (await run(
        `select id, po_number, status::text as status, (effective_date <= $3::date and expiry_date >= $3::date) as in_window
           from public.spend_authorisations where account_id = $1 and customer_id = $2
          order by (status = 'active') desc, created_at desc limit 1`,
        [p.accountId, inv.billing_customer_id, invoiceDate])).rows[0];
      let drawdown: any = null;
      let spendAuthorisationId: string | null = null;
      let poReference: string | null = null;
      if (sa) {
        if (sa.status !== 'active') throw new BillingHeldError(sa.po_number, sa.status, behaviour);
        if (!sa.in_window) throw new BillingHeldError(sa.po_number, 'outside its effective/expiry window', behaviour);
        const amount = basis === 'taxable_value' ? Number(inv.taxable_paise) : Number(inv.grand_total_paise);
        try {
          drawdown = (await run(`select public.draw_down_spend_authorisation($1,$2,$3,$4,$5,'web') as r`,
            [p.accountId, sa.id, p.invoiceId, amount, correlationId])).rows[0].r;
        } catch (e: any) {
          if (e?.code === 'FN001') throw new BillingHeldError(sa.po_number, 'exhausted', behaviour);
          throw e;
        }
        spendAuthorisationId = sa.id; poReference = sa.po_number;
      }

      const fy = financialYearFor(invoiceDate);
      const seq = Number((await run(`select public.next_invoice_seq($1, $2) as seq`, [p.accountId, fy])).rows[0].seq);
      const number = assertIssuableNumber(formatInvoiceNumber(format, { invoiceDate, seq }), 'invoice', { format, invoiceDate, seq });
      const words = rupeesInWords(Number(inv.grand_total_paise));

      await run(
        `update public.customer_invoices
            set status = 'issued', invoice_number = $3, financial_year = $4, invoice_date = $5::date, spend_authorisation_id = $6,
                po_reference = $7, total_in_words = $8, issued_at = now(), issued_by = (select auth.uid()), correlation_id = $9, last_modified = now()
          where id = $1 and account_id = $2`,
        [p.invoiceId, p.accountId, number, fy, invoiceDate, spendAuthorisationId, poReference, words, correlationId]);

      for (const l of inv.lrs as any[]) {
        // TRZ-178 · through the guard, on the billing path. pod_received -> invoiced is a chain edge;
        // delivered -> invoiced skips a state and is legal only because this tenant's invoice.trigger
        // is "delivered", which the guard checks again here and eligibleStates() already checked above.
        const moved = await transitionLrStatus(run, {
          accountId: p.accountId, lrId: l.id, to: 'invoiced',
          note: `Invoice ${number} issued (invoice.trigger ${trigger}).`,
          billing: { reason: 'invoice_issued', invoiceTrigger: trigger },
        });
        await emit(p.accountId, 'lr', l.id, 'LR_INVOICED',
          { invoice_id: p.invoiceId, invoice_number: number, customer_id: inv.billing_customer_id, invoice_type: inv.kind,
            currency: 'INR', grand_total: Number(inv.grand_total_paise) / 100, grand_total_paise: Number(inv.grand_total_paise),
            lr_number: moved.lrNumber, from: moved.fromStatus, to: moved.toStatus, note: moved.note,
            transition_reason: 'invoice_issued', invoice_trigger: trigger },
          correlationId);
      }
      // The MAWBs this invoice covers: the contract lists mawb_numbers[] and docs/01 §14 prints them.
      const mawbs = (await run(
        `select distinct ms.mawb_number from public.invoice_lr_links l
           join public.house_records hr on hr.id = l.house_record_id
           join public.master_shipments ms on ms.id = hr.master_shipment_id
          where l.customer_invoice_id = $1 and ms.mawb_number is not null order by 1`, [p.invoiceId])).rows.map((r: any) => r.mawb_number);
      const paise = { taxable_paise: Number(inv.taxable_paise), disbursement_paise: Number(inv.disbursement_paise),
        total_tax_paise: Number(inv.total_tax_paise), grand_total_paise: Number(inv.grand_total_paise) };
      await emit(p.accountId, 'invoice', p.invoiceId, 'INVOICE_ISSUED', {
        // docs/event-contracts.md · minimum payload. customer_id is REQUIRED: the engine resolves
        // the finance contact by customer. Money here is INR (contract); paise ride alongside.
        invoice_id: p.invoiceId, invoice_number: number, invoice_type: inv.kind, customer_id: inv.billing_customer_id,
        lr_numbers: inv.lrs.map((l: any) => l.lr_number), mawb_numbers: mawbs,
        po_number: poReference, spend_authorisation_id: spendAuthorisationId,
        // subtotal is everything before tax (taxable value plus pass-through disbursements), so
        // subtotal + tax_total = grand_total exactly. taxable_paise is the GST base on its own.
        subtotal: (paise.taxable_paise + paise.disbursement_paise) / 100,
        tax_total: paise.total_tax_paise / 100, grand_total: paise.grand_total_paise / 100, currency: 'INR',
        issued_at: new Date().toISOString(), irn_status: inv.irn ? 'issued' : 'pending_gsp',
        // beyond the minimum, for reports and the audit trail
        financial_year: fy, invoice_date: invoiceDate, gst_type: inv.gst_type, lr_ids: inv.lrs.map((l: any) => l.id),
        drawdown_basis: sa ? basis : null, drawdown, ...paise,
      }, correlationId);
      return { invoice: await svc.get(p.accountId, p.invoiceId), drawdown };
    },

    /**
     * The print model: every mandatory field of docs/01 §14 plus an IRN-ready payload in the
     * NIC e-invoice (v1.1) shape. Missing data is reported in `warnings`, never invented.
     */
    async printModel(accountId: string, invoiceId: string) {
      await assertCanView(accountId);
      const inv = await svc.get(accountId, invoiceId);
      const cfg = financeConfig(run);
      const s = async (key: string) => cfg.get<string | null>(key, { accountId });
      const supplier = {
        legal_name: await s(FIN_KEYS.supplierLegalName), gstin: await s(FIN_KEYS.supplierGstin), pan: await s(FIN_KEYS.supplierPan),
        cin: await s(FIN_KEYS.supplierCin), lut_number: await s(FIN_KEYS.supplierLut), address: await s(FIN_KEYS.supplierAddress),
        city: await s(FIN_KEYS.supplierCity), pin: await s(FIN_KEYS.supplierPin), state: await s(FIN_KEYS.supplierState),
        state_code: null as string | null, email: await s(FIN_KEYS.supplierEmail), bank_details: await s(FIN_KEYS.supplierBankDetails),
      };
      supplier.state_code = gstStateCode(supplier.state);
      const gsp = await cfg.get<string>(FIN_KEYS.gstGsp, { accountId });

      // AT-COM-001 · THE RECIPIENT BLOCK COMES FROM COLUMNS, NOT FROM A JSONB BLOB.
      // Until wave 7 these seven fields were read out of `customer_relationships.customer_data`,
      // written by a seed script and constrained by nothing: any fifteen characters passed for a
      // GSTIN, and a PAN that contradicted the GSTIN embedding it was invisible. They now live on
      // `public.customer_tax_identities` (migration dom070) behind format CHECKs, so a value that
      // reaches this query has already been refused if it is not a GSTIN. The join is LEFT: a
      // customer with no tax identity on file yields nulls here and a warning below, and the
      // DOCUMENT generator refuses to render — see documentService.generateTaxInvoice.
      // The finance contact is resolved from `public.customer_contacts` (dom020), the structure that
      // already owns "who at this customer receives what", rather than from a loose string.
      const cr = (await run(
        `select cr.customer_name, cr.customer_code,
                t.legal_name, t.gstin, t.pan, t.billing_address, t.billing_city, t.billing_pin,
                t.state_of_supply, t.state_code, t.registration_type, t.invoice_format,
                (select c.email from public.customer_contacts c
                  where c.account_id = $2 and c.customer_id = cr.id and c.kind = 'finance'
                    and c.is_active and c.email is not null
                  order by c.is_default desc, c.created_at limit 1) as finance_contact_email
           from public.customer_relationships cr
           left join public.customer_tax_identities t on t.customer_id = cr.id and t.account_id = $2
          where cr.id = $1`, [inv.billing_customer_id, accountId])).rows[0] ?? {};
      const recipient = {
        name: (cr.legal_name as string) ?? cr.customer_name ?? null, customer_code: cr.customer_code ?? null,
        gstin: (cr.gstin as string) ?? null, pan: (cr.pan as string) ?? null,
        billing_address: (cr.billing_address as string) ?? null, city: (cr.billing_city as string) ?? null,
        pin: (cr.billing_pin as string) ?? null,
        state: (cr.state_of_supply as string) ?? null, state_code: (cr.state_code as string) ?? null,
        registration_type: (cr.registration_type as string) ?? null, invoice_format: (cr.invoice_format as string) ?? null,
        finance_contact_email: (cr.finance_contact_email as string) ?? null,
      };

      const shipments = (await run(
        `select hr.id, hr.lr_number, hr.mode::text as mode, hr.origin_state, hr.destination_state,
                hr.consignor_name, hr.consignor_address, hr.consignor_gstin, hr.consignee_name, hr.consignee_address, hr.consignee_gstin,
                hr.chargeable_weight, hr.gross_weight_actual, hr.airline_confirmed_weight, hr.sfr_number, hr.delivered_at, hr.pod_received_at, hr.picked_up_at,
                ms.mawb_number, ms.flight_number,
                (select coalesce(array_agg(distinct r.customer_invoice_number) filter (where r.customer_invoice_number is not null), '{}')
                   from public.lr_customer_refs r where r.house_record_id = hr.id) as customer_invoice_numbers,
                (select coalesce(array_agg(distinct r.e_way_bill_number) filter (where r.e_way_bill_number is not null), '{}')
                   from public.lr_customer_refs r where r.house_record_id = hr.id) as e_way_bill_numbers
           from public.invoice_lr_links l
           join public.house_records hr on hr.id = l.house_record_id
           left join public.master_shipments ms on ms.id = hr.master_shipment_id
          where l.customer_invoice_id = $1 order by hr.lr_number`, [invoiceId])).rows.map((x: any) => ({
        ...x, chargeable_weight_kg: x.chargeable_weight === null ? null : Number(x.chargeable_weight),
      }));
      const lrNumberOf = new Map<string, string>(shipments.map((x: any) => [x.id, x.lr_number]));

      const lines = (inv.lines as any[]).map((l) => ({
        line_no: l.line_no, lr_number: lrNumberOf.get(l.house_record_id) ?? null, charge_code: l.charge_code, description: l.description,
        sac_code: l.sac_code, quantity: Number(l.quantity), unit: l.unit, rate_paise: Number(l.rate_paise), taxable_paise: Number(l.taxable_paise),
        is_disbursement: !!l.is_disbursement, gst_rate_pct: Number(l.gst_rate_pct),
        cgst_paise: Number(l.cgst_paise), sgst_paise: Number(l.sgst_paise), igst_paise: Number(l.igst_paise), line_total_paise: Number(l.line_total_paise),
        display: { rate: rupeesText(Number(l.rate_paise)), taxable: rupeesText(Number(l.taxable_paise)), cgst: rupeesText(Number(l.cgst_paise)),
          sgst: rupeesText(Number(l.sgst_paise)), igst: rupeesText(Number(l.igst_paise)), total: rupeesText(Number(l.line_total_paise)) },
      }));

      const summary = new Map<string, any>();
      for (const l of lines) {
        const k = `${l.sac_code ?? 'DISBURSEMENT'}|${l.gst_rate_pct}`;
        const row = summary.get(k) ?? { sac_code: l.sac_code, is_disbursement: l.is_disbursement, gst_rate_pct: l.gst_rate_pct, taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, igst_paise: 0 };
        row.taxable_paise += l.taxable_paise; row.cgst_paise += l.cgst_paise; row.sgst_paise += l.sgst_paise; row.igst_paise += l.igst_paise;
        summary.set(k, row);
      }

      const grand = Number(inv.grand_total_paise);
      const totals = {
        taxable_paise: Number(inv.taxable_paise), disbursement_paise: Number(inv.disbursement_paise), cgst_paise: Number(inv.cgst_paise),
        sgst_paise: Number(inv.sgst_paise), igst_paise: Number(inv.igst_paise), total_tax_paise: Number(inv.total_tax_paise), grand_total_paise: grand,
        display: { taxable: rupeesText(Number(inv.taxable_paise)), disbursement: rupeesText(Number(inv.disbursement_paise)), cgst: rupeesText(Number(inv.cgst_paise)),
          sgst: rupeesText(Number(inv.sgst_paise)), igst: rupeesText(Number(inv.igst_paise)), total_tax: rupeesText(Number(inv.total_tax_paise)), grand_total: rupeesText(grand) },
        in_words: inv.total_in_words ?? rupeesInWords(grand),
      };

      // Every warning is read by the finance desk as printed, so it names the field in words and
      // where to set it (Admin · Settings · Supplier identity, or the customer record), never a
      // config key, a table name or an assumption id.
      const warnings: string[] = [];
      if (inv.status === 'draft') warnings.push('DRAFT: no invoice number until issued');
      if (!supplier.legal_name) warnings.push('Supplier legal name is not set in Settings');
      if (!supplier.gstin) warnings.push('Supplier GSTIN is not set in Settings');
      if (!supplier.pan) warnings.push('Supplier PAN is not set in Settings');
      if (!supplier.cin) warnings.push('Supplier CIN is not set in Settings');
      if (!supplier.lut_number) warnings.push('Supplier LUT number is not set in Settings (a domestic supply may not need one)');
      if (!supplier.state_code) warnings.push('Supplier state is not set in Settings, so there is no GST state code');
      if (!recipient.gstin) warnings.push('Customer GSTIN is missing from the customer record: this cannot be issued as a tax invoice');
      if (!recipient.pan) warnings.push('Customer PAN is missing from the customer record');
      if (!recipient.state) warnings.push('Customer state of supply is missing from the customer record');
      // docs/01 §13.1 decides CGST/SGST vs IGST from the LR's ROUTE (origin vs destination state).
      // The recipient's registered state is what the IGST Act s.12(8)(a) makes the place of supply
      // for transport to a registered person, so the two can disagree — and when they do, the split
      // on this invoice follows the client's stated requirement, not the statute. Reported, never
      // silently reconciled: changing a tax basis is a founder decision, not a lane's.
      if (recipient.state && recipient.state !== inv.place_of_supply) {
        warnings.push(`Place of supply on this invoice is "${inv.place_of_supply}", taken from the route, but the customer is registered in "${recipient.state}": under IGST Act s.12(8)(a) the place of supply for a registered customer is its own state`);
      }
      const posCode = gstStateCode(inv.place_of_supply);
      if (!posCode) warnings.push(`Place of supply "${inv.place_of_supply}" has no GST state code`);
      for (const x of shipments as any[]) {
        if (!x.mawb_number) warnings.push(`LR ${x.lr_number}: no MAWB assigned`);
        if (x.e_way_bill_numbers.length === 0) warnings.push(`LR ${x.lr_number}: no E-Way Bill number captured`);
      }
      if (!inv.irn) warnings.push(irnPendingWarning(gsp));
      if (!inv.po_reference) warnings.push(inv.spend_authorisation_id ? 'PO reference is blank' : 'No spend authorisation on file for this customer: invoice issued without a PO reference');

      // ASM-12 · the NIC schema ties EwbDtls.Ewbno to a single number for one invoice, but a
      // CONSOLIDATED invoice here spans several shipments (docs/01 §14), each captured with its
      // own E-Way Bill in lr_customer_refs.e_way_bill_number. We flatten and dedupe them into a
      // plural EwbNo array rather than pick one and drop the rest — a documented divergence from
      // the literal spec, not a silent choice (see nic-einvoice-v1.1.schema.json).
      const ewbNumbers = Array.from(new Set(
        (shipments as any[]).flatMap((x: any) => x.e_way_bill_numbers as string[]),
      ));

      // e-invoicing rounds the invoice value to the nearest whole rupee (TotInvVal) and carries
      // the difference against the paise-exact totals (which continue to sum precisely to
      // grand_total_paise, per the DB invariant) in RndOffAmt.
      const grandRupees = rupees(grand);
      const roundedGrand = Math.round(grandRupees);
      const rndOffAmt = Math.round((roundedGrand - grandRupees) * 100) / 100;

      const irnPayload = {
        Version: '1.1',
        TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
        DocDtls: { Typ: 'INV', No: inv.invoice_number, Dt: ddmmyyyy(inv.invoice_date) },
        SellerDtls: { Gstin: supplier.gstin, LglNm: supplier.legal_name, Addr1: supplier.address, Loc: supplier.city, Pin: pin6(supplier.pin), Stcd: supplier.state_code },
        BuyerDtls: { Gstin: recipient.gstin, LglNm: recipient.name, Pos: posCode, Addr1: recipient.billing_address, Loc: recipient.city, Pin: pin6(recipient.pin), Stcd: recipient.state_code },
        ItemList: lines.filter((l) => !l.is_disbursement).map((l, i) => ({
          SlNo: String(i + 1), PrdDesc: `${l.description} · LR ${l.lr_number ?? ''}`.trim(), IsServc: 'Y', HsnCd: l.sac_code,
          Qty: l.quantity, Unit: l.unit === 'KG' ? 'KGS' : 'OTH', UnitPrice: rupees(l.rate_paise), TotAmt: rupees(l.taxable_paise), Discount: 0,
          AssAmt: rupees(l.taxable_paise), GstRt: l.gst_rate_pct, IgstAmt: rupees(l.igst_paise), CgstAmt: rupees(l.cgst_paise), SgstAmt: rupees(l.sgst_paise),
          TotItemVal: rupees(l.line_total_paise),
        })),
        ValDtls: { AssVal: rupees(totals.taxable_paise), CgstVal: rupees(totals.cgst_paise), SgstVal: rupees(totals.sgst_paise), IgstVal: rupees(totals.igst_paise),
          OthChrg: rupees(totals.disbursement_paise), TotInvVal: roundedGrand, RndOffAmt: rndOffAmt },
        ...(ewbNumbers.length > 0 ? { EwbDtls: { EwbNo: ewbNumbers } } : {}),
      };

      return {
        schema: 'trizel.customer_invoice.print/1',
        invoice: {
          id: inv.id, number: inv.invoice_number, kind: inv.kind, status: inv.status, date: inv.invoice_date, financial_year: inv.financial_year,
          period: inv.kind === 'consolidated' ? { start: inv.period_start, end: inv.period_end } : null, currency: inv.currency,
          gst_type: inv.gst_type, origin_state: inv.origin_state, destination_state: inv.destination_state,
          place_of_supply: { name: inv.place_of_supply, code: posCode },
          irn: { value: inv.irn, status: inv.irn ? 'issued' : 'pending_gsp', label: inv.irn ? 'IRN' : 'IRN pending GSP', gsp },
          po_reference: inv.po_reference, spend_authorisation_id: inv.spend_authorisation_id, correlation_id: inv.correlation_id,
          issued_at: inv.issued_at, total_in_words: totals.in_words,
        },
        supplier, recipient,
        shipments: shipments.map((x: any) => ({
          lr_id: x.id, lr_number: x.lr_number, mode: x.mode, mawb_number: x.mawb_number, flight_number: x.flight_number,
          origin_state: x.origin_state, destination_state: x.destination_state,
          consignor: { name: x.consignor_name, address: x.consignor_address, gstin: x.consignor_gstin },
          consignee: { name: x.consignee_name, address: x.consignee_address, gstin: x.consignee_gstin },
          chargeable_weight_kg: x.chargeable_weight_kg, sfr_number: x.sfr_number,
          customer_invoice_numbers: x.customer_invoice_numbers, e_way_bill_numbers: x.e_way_bill_numbers,
          picked_up_at: x.picked_up_at, delivered_at: x.delivered_at, pod_received_at: x.pod_received_at,
        })),
        lines, tax_summary: [...summary.values()], totals,
        irn_payload: irnPayload,
        // Printed in the stored invoice's footer, so words only. The swap points behind them (docs/14):
        // ASM-05 po.consumption_trigger, ASM-06 invoice.trigger, ASM-08 gst.gsp; GST by route is docs/01 §13.1.
        assumptions: [
          'Purchase order: an invoice draws on the customer’s purchase order when it is issued, not before',
          'Billing: a shipment becomes billable at the stage agreed with the customer, and finance raises each invoice itself',
          'E-invoicing: the IRN payload is prepared, and an IRN is obtained only once a GST Suvidha Provider files it',
          'GST by route: IGST when the shipment crosses a state border, CGST + SGST when it stays within one state',
        ],
        warnings,
      };
    },
  };
  return svc;
}
