/**
 * FIN-1B · credit notes: the correction instrument for an issued tax invoice.
 *
 *   generateFull(invoiceId, reason)          the whole invoice, every line, at what is left on it
 *   generatePartial(invoiceId, lines)        named invoice lines, named amounts
 *   issue(creditNoteId)                      number it, reverse the PO drawdown, release the LRs
 *                                            of a full reversal, withdraw its stored copies, events
 *   printModel(creditNoteId)                 the invoice print model with a credit-note header
 *   cancelDraft(creditNoteId, reason)        a draft is scratch and may be discarded
 *   list / get
 *
 * Contract as invoiceService: injected query runner, the caller's authenticated session, RLS in
 * force, never service-role. Money is INTEGER PAISE.
 *
 * ── WHY NOT AN EDIT ─────────────────────────────────────────────────────────────────────────────
 * invoiceService.cancelDraft() refuses to cancel an issued invoice and says "an issued invoice needs
 * a credit note". Migration 017 makes that refusal a database trigger (FN006). This is the other
 * half: the instrument the refusal points at. Under CGST s.34 the tax on an issued invoice has been
 * charged, and the only lawful reduction is a separate document referencing the original.
 *
 * ── THE FOUR THINGS THIS SERVICE WILL NOT LET YOU DO ────────────────────────────────────────────
 *  · re-decide the GST. The credit note copies the invoice's gst_type, place of supply and route,
 *    and every line credits at the rate ITS INVOICE LINE carried. Running determineGst() against
 *    today's master data could reverse IGST on a supply that was billed CGST+SGST. Migration 017's
 *    trigger refuses the row if they differ, so this is belt and braces on purpose.
 *  · credit more than was invoiced, in total (FN008) or on any one line (FN009), cumulatively
 *    across every credit note ever raised against that invoice.
 *  · give back more PO balance than the invoice took (FN005).
 *  · leave a stored tax-invoice copy downloadable after a FULL reversal. See issue().
 *
 * EVENTS · CREDIT_NOTE_DRAFTED and CREDIT_NOTE_ISSUED on entity `credit_note`, plus
 * LR_BILLING_REVERSED per released LR. None of these is in the wave-1 catalogue
 * (docs/event-contracts.md) and no notification config routes them, so they notify nobody today;
 * they exist for the invoice timeline and the audit. PO_CREDIT_RESTORED is emitted by migration
 * 017's reverse_spend_drawdown(), beside the PO_CONSUMED the draw emitted. LR_BILLING_REVERSED also
 * says how the LR moved when it moved (from, to, note, transition_reason), TRZ-178.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';
import { createInvoiceService, IRN_PENDING_PREFIX } from './invoiceService';
import { transitionLrStatus } from './lrStatusWriter';
import { determineGst } from './gst';
import { assertIssuableNumber, financialYearFor, formatInvoiceNumber } from './invoiceNumber';
import { assertChargeCodesMapped } from './cw1Mapping';
import { rupeesInWords } from './amountInWords';
import { financeConfig, FIN_KEYS } from './finConfig';

/* ------------------------------------------------------------------ errors */
export class CreditNotePermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>) {
    super(`This action needs one of: ${permissions.join(', ')}.`);
    this.name = 'CreditNotePermissionDeniedError';
  }
}
export class CreditNoteNotFoundError extends Error {
  constructor() { super('Credit note not found on this account.'); this.name = 'CreditNoteNotFoundError'; }
}
export class InvoiceNotCreditableError extends Error {
  constructor(public readonly status: string) {
    super(`Only an ISSUED invoice can be credited; this one is ${status}. A draft is discarded, not credited.`);
    this.name = 'InvoiceNotCreditableError';
  }
}
export class NothingLeftToCreditError extends Error {
  constructor(public readonly invoiceNumber: string) {
    super(`Invoice ${invoiceNumber} has already been credited in full; there is nothing left to reverse.`);
    this.name = 'NothingLeftToCreditError';
  }
}
export class CreditExceedsInvoiceError extends Error {
  constructor(message: string) { super(message); this.name = 'CreditExceedsInvoiceError'; }
}
export class UnknownInvoiceLineError extends Error {
  constructor(public readonly lineId: string) {
    super(`Invoice line ${lineId} is not on this invoice.`);
    this.name = 'UnknownInvoiceLineError';
  }
}
export class InvalidCreditNoteStateError extends Error {
  constructor(public readonly status: string, action: string) {
    super(`A credit note that is ${status} cannot be ${action}.`);
    this.name = 'InvalidCreditNoteStateError';
  }
}

export const CREATE_PERMISSIONS = ['invoices.create', 'invoices.admin'] as const;
export const VIEW_PERMISSIONS = ['invoices.view', 'invoices.process', 'invoices.create', 'invoices.admin'] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const REASON_CODES = ['rate_error', 'quantity_error', 'service_not_rendered', 'duplicate_invoice',
  'post_supply_discount', 'tax_error', 'other'] as const;

export const GenerateFullSchema = z.object({
  accountId: z.string().uuid(),
  customerInvoiceId: z.string().uuid(),
  reasonCode: z.enum(REASON_CODES),
  reason: z.string().trim().min(1).optional(),
  correlationId: z.string().uuid().optional(),
});
export const GeneratePartialSchema = z.object({
  accountId: z.string().uuid(),
  customerInvoiceId: z.string().uuid(),
  reasonCode: z.enum(REASON_CODES),
  reason: z.string().trim().min(1).optional(),
  lines: z.array(z.object({
    invoiceLineId: z.string().uuid(),
    taxablePaise: z.number().int().positive(),
  })).min(1),
  correlationId: z.string().uuid().optional(),
});
export const IssueCreditNoteSchema = z.object({
  accountId: z.string().uuid(),
  creditNoteId: z.string().uuid(),
  creditNoteDate: z.string().regex(ISO_DATE).optional(),
  correlationId: z.string().uuid().optional(),
});

/* ------------------------------------------------------------ pure pieces */
const taxOf = (taxablePaise: number, bp: number): number => Math.round((taxablePaise * bp) / 10_000);

export interface CreditSourceLine {
  readonly invoice_line_id: string;
  readonly house_record_id: string;
  readonly line_no: number;
  readonly charge_code: string;
  readonly description: string;
  readonly sac_code: string | null;
  readonly quantity: number;
  readonly unit: string;
  readonly is_disbursement: boolean;
  /** The rate the INVOICE line carried. Never re-derived from a charge code. */
  readonly gst_rate_pct: number;
  /** How much of that line is being credited. */
  readonly taxable_paise: number;
  /**
   * Set when this credit FINISHES the invoice line (it takes everything the line has left): the tax is then the tax the invoice
   * line still has (its own tax less what earlier credit notes took), not a fresh rounding of this piece. Re-rounding the last
   * piece can leave the reversal a paisa short of the invoice or a paisa over the cap, so the invoice could never be reversed in
   * full. dom134's issue check demands exactly this.
   */
  readonly final_tax?: { readonly cgst_paise: number; readonly sgst_paise: number; readonly igst_paise: number };
}
export interface CreditedLine extends CreditSourceLine {
  readonly cgst_paise: number;
  readonly sgst_paise: number;
  readonly igst_paise: number;
  readonly line_total_paise: number;
}
export interface CreditTotals {
  taxable_paise: number; disbursement_paise: number; cgst_paise: number; sgst_paise: number;
  igst_paise: number; total_tax_paise: number; grand_total_paise: number;
}

/**
 * Tax the credited amounts at the rates the INVOICE lines carried, on the INVOICE's route.
 *
 * Pure, and exported so a test can compute the expected reversal from the invoice rows without
 * calling the service (which would be the service checking itself). The route arguments are the
 * invoice's own origin and destination states, so determineGst returns the same kind it returned
 * when the invoice was raised — the same function, the same rounding, by construction rather than
 * by a copied constant.
 */
export function creditTaxedLines(
  lines: ReadonlyArray<CreditSourceLine>,
  originState: string,
  destinationState: string,
): { gstType: 'cgst_sgst' | 'igst'; lines: CreditedLine[]; totals: CreditTotals } {
  const gstType = determineGst(originState, destinationState, 0).kind === 'CGST_SGST' ? 'cgst_sgst' : 'igst';
  const totals: CreditTotals = { taxable_paise: 0, disbursement_paise: 0, cgst_paise: 0, sgst_paise: 0, igst_paise: 0, total_tax_paise: 0, grand_total_paise: 0 };
  const out: CreditedLine[] = [];
  for (const l of lines) {
    const rate = l.is_disbursement ? 0 : Number(l.gst_rate_pct);
    const g = determineGst(originState, destinationState, rate);
    const taxable = Number(l.taxable_paise);
    const cgst = l.final_tax ? l.final_tax.cgst_paise : g.kind === 'CGST_SGST' ? taxOf(taxable, g.cgstBp) : 0;
    const sgst = l.final_tax ? l.final_tax.sgst_paise : g.kind === 'CGST_SGST' ? taxOf(taxable, g.sgstBp) : 0;
    const igst = l.final_tax ? l.final_tax.igst_paise : g.kind === 'IGST' ? taxOf(taxable, g.igstBp) : 0;
    out.push({ ...l, gst_rate_pct: rate, cgst_paise: cgst, sgst_paise: sgst, igst_paise: igst,
      line_total_paise: taxable + cgst + sgst + igst });
    if (l.is_disbursement) totals.disbursement_paise += taxable; else totals.taxable_paise += taxable;
    totals.cgst_paise += cgst; totals.sgst_paise += sgst; totals.igst_paise += igst;
  }
  totals.total_tax_paise = totals.cgst_paise + totals.sgst_paise + totals.igst_paise;
  totals.grand_total_paise = totals.taxable_paise + totals.disbursement_paise + totals.total_tax_paise;
  return { gstType, lines: out, totals };
}

const isoDate = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
};
const num = (v: unknown): number => Number(v ?? 0);
const newCorrelationId = (): string => globalThis.crypto.randomUUID();

/* ----------------------------------------------------------------- service */
export function createCreditNoteService(run: QueryRunner) {
  const invoices = createInvoiceService(run);

  async function assertPermission(accountId: string, perms: ReadonlyArray<string>): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`, [accountId, [...perms]]);
    if (!r.rows[0]?.ok) throw new CreditNotePermissionDeniedError(perms);
  }

  async function emit(accountId: string, entityType: string, entityId: string, eventType: string, payload: unknown, correlationId: string | null): Promise<number> {
    const r = await run(`select public.emit_domain_event($1,$2,$3,$4,$5::jsonb,'web',null,$6) as id`,
      [accountId, entityType, entityId, eventType, JSON.stringify(payload ?? {}), correlationId]);
    return Number(r.rows[0].id);
  }

  async function loadInvoice(accountId: string, invoiceId: string) {
    const r = await run(
      `select ci.id, ci.invoice_number, ci.status::text as status, ci.billing_customer_id, ci.origin_state,
              ci.destination_state, ci.place_of_supply, ci.gst_type::text as gst_type, ci.grand_total_paise,
              ci.taxable_paise, ci.spend_authorisation_id, ci.po_reference, ci.correlation_id, ci.invoice_date,
              public.invoice_credited_paise(ci.id) as credited_paise
         from public.customer_invoices ci where ci.id = $1 and ci.account_id = $2`, [invoiceId, accountId]);
    if (!r.rows[0]) throw new CreditNoteNotFoundError();
    return r.rows[0];
  }

  /** Every line of the invoice with how much of it is still uncredited. */
  async function creditableLines(accountId: string, invoiceId: string) {
    const r = await run(
      `select cil.id as invoice_line_id, cil.house_record_id, cil.line_no, cil.charge_code, cil.description,
              cil.sac_code, cil.quantity, cil.unit, cil.is_disbursement, cil.gst_rate_pct,
              cil.taxable_paise as invoiced_paise,
              coalesce(cr.taxable, 0) as credited_paise,
              cil.cgst_paise - coalesce(cr.cgst, 0) as left_cgst_paise,
              cil.sgst_paise - coalesce(cr.sgst, 0) as left_sgst_paise,
              cil.igst_paise - coalesce(cr.igst, 0) as left_igst_paise
         from public.customer_invoice_lines cil
         left join lateral (
           select sum(cnl.taxable_paise) as taxable, sum(cnl.cgst_paise) as cgst, sum(cnl.sgst_paise) as sgst, sum(cnl.igst_paise) as igst
             from public.credit_note_lines cnl
             join public.credit_notes cn on cn.id = cnl.credit_note_id
            where cnl.customer_invoice_line_id = cil.id and cn.status = 'issued'
         ) cr on true
        where cil.customer_invoice_id = $1 and cil.account_id = $2
        order by cil.line_no`, [invoiceId, accountId]);
    return r.rows.map((x: any) => ({
      invoice_line_id: x.invoice_line_id, house_record_id: x.house_record_id, line_no: Number(x.line_no),
      charge_code: x.charge_code, description: x.description, sac_code: x.sac_code,
      quantity: Number(x.quantity), unit: x.unit, is_disbursement: !!x.is_disbursement,
      gst_rate_pct: Number(x.gst_rate_pct),
      invoiced_paise: num(x.invoiced_paise), credited_paise: num(x.credited_paise),
      remaining_paise: num(x.invoiced_paise) - num(x.credited_paise),
      left_tax: { cgst_paise: num(x.left_cgst_paise), sgst_paise: num(x.left_sgst_paise), igst_paise: num(x.left_igst_paise) },
    }));
  }

  /** A credit of `taxable` on a line is the credit that FINISHES it when it takes everything the line has left. */
  function withFinalTax<T extends { remaining_paise: number; left_tax: { cgst_paise: number; sgst_paise: number; igst_paise: number } }>(
    l: T, taxable: number): { taxable_paise: number; final_tax?: T['left_tax'] } {
    return taxable === l.remaining_paise ? { taxable_paise: taxable, final_tax: l.left_tax } : { taxable_paise: taxable };
  }

  async function insertDraft(args: {
    accountId: string; invoice: any; scope: 'full' | 'partial'; reasonCode: string; reason: string | null;
    taxed: ReturnType<typeof creditTaxedLines>; correlationId: string;
  }) {
    const t = args.taxed.totals;
    const cn = (await run(
      `insert into public.credit_notes
         (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
          origin_state, destination_state, place_of_supply, gst_type,
          taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, grand_total_paise,
          correlation_id, created_by)
       values ($1,$2,$3,'draft',$4,$5,$6,$7,$8,$9,$10::public.gst_type,$11,$12,$13,$14,$15,$16,$17,$18,(select auth.uid()))
       returning id`,
      [args.accountId, args.invoice.id, args.invoice.billing_customer_id, args.scope, args.reasonCode, args.reason,
       args.invoice.origin_state, args.invoice.destination_state, args.invoice.place_of_supply, args.invoice.gst_type,
       t.taxable_paise, t.disbursement_paise, t.cgst_paise, t.sgst_paise, t.igst_paise, t.total_tax_paise, t.grand_total_paise,
       args.correlationId])).rows[0];

    let n = 0;
    for (const l of args.taxed.lines) {
      n += 1;
      await run(
        `insert into public.credit_note_lines
           (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description,
            sac_code, quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, cgst_paise, sgst_paise, igst_paise, line_total_paise)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [args.accountId, cn.id, l.invoice_line_id, l.house_record_id, n, l.charge_code, l.description,
         l.is_disbursement ? null : l.sac_code, l.quantity, l.unit, l.taxable_paise, l.is_disbursement,
         l.gst_rate_pct, l.cgst_paise, l.sgst_paise, l.igst_paise, l.line_total_paise]);
    }

    await emit(args.accountId, 'credit_note', cn.id, 'CREDIT_NOTE_DRAFTED', {
      credit_note_id: cn.id, invoice_id: args.invoice.id, invoice_number: args.invoice.invoice_number,
      customer_id: args.invoice.billing_customer_id, scope: args.scope, reason_code: args.reasonCode,
      currency: 'INR', grand_total: t.grand_total_paise / 100, ...t,
    }, args.correlationId);

    return svc.get(args.accountId, cn.id);
  }

  const svc = {
    async get(accountId: string, creditNoteId: string) {
      const r = await run(
        `select cn.*, ci.invoice_number as against_invoice_number, ci.invoice_date as against_invoice_date,
                ci.grand_total_paise as invoice_grand_total_paise, cr.customer_name, cr.customer_code
           from public.credit_notes cn
           join public.customer_invoices ci on ci.id = cn.customer_invoice_id
           join public.customer_relationships cr on cr.id = cn.billing_customer_id
          where cn.id = $1 and cn.account_id = $2`, [creditNoteId, accountId]);
      if (!r.rows[0]) throw new CreditNoteNotFoundError();
      const cn: any = { ...r.rows[0] };
      for (const k of ['taxable_paise', 'disbursement_paise', 'cgst_paise', 'sgst_paise', 'igst_paise',
        'total_tax_paise', 'grand_total_paise', 'drawdown_reversed_paise', 'invoice_grand_total_paise'] as const) cn[k] = num(cn[k]);
      for (const k of ['credit_note_date', 'against_invoice_date'] as const) cn[k] = isoDate(cn[k]);
      cn.lines = (await run(
        `select cnl.*, hr.lr_number from public.credit_note_lines cnl
           join public.house_records hr on hr.id = cnl.house_record_id
          where cnl.credit_note_id = $1 order by cnl.line_no`, [creditNoteId])).rows.map((l: any) => {
        const o: any = { ...l };
        for (const k of ['taxable_paise', 'cgst_paise', 'sgst_paise', 'igst_paise', 'line_total_paise'] as const) o[k] = num(o[k]);
        o.quantity = Number(o.quantity); o.gst_rate_pct = Number(o.gst_rate_pct);
        return o;
      });
      return cn;
    },

    async list(accountId: string, filters: { customerId?: string; invoiceId?: string; status?: string } = {}) {
      const r = await run(
        `select cn.id, cn.credit_note_number, cn.credit_note_date, cn.status::text as status, cn.scope,
                cn.reason_code, cn.grand_total_paise, cn.total_tax_paise, cn.taxable_paise,
                cn.customer_invoice_id, ci.invoice_number as against_invoice_number,
                cn.billing_customer_id, cr.customer_code, cr.customer_name,
                cn.drawdown_reversed_paise, cn.po_reference, cn.documents_withdrawn, cn.issued_at, cn.created_at
           from public.credit_notes cn
           join public.customer_invoices ci on ci.id = cn.customer_invoice_id
           join public.customer_relationships cr on cr.id = cn.billing_customer_id
          where cn.account_id = $1
            and ($2::uuid is null or cn.billing_customer_id = $2)
            and ($3::uuid is null or cn.customer_invoice_id = $3)
            and ($4::text is null or cn.status::text = $4)
          order by cn.created_at desc`,
        [accountId, filters.customerId ?? null, filters.invoiceId ?? null, filters.status ?? null]);
      return r.rows.map((x: any) => {
        const o: any = { ...x };
        for (const k of ['grand_total_paise', 'total_tax_paise', 'taxable_paise', 'drawdown_reversed_paise'] as const) o[k] = num(o[k]);
        o.credit_note_date = isoDate(o.credit_note_date);
        return o;
      });
    },

    /** What is still creditable on an invoice, line by line. The screen a finance seat opens first. */
    async creditable(accountId: string, invoiceId: string) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      const inv = await loadInvoice(accountId, invoiceId);
      const lines = await creditableLines(accountId, invoiceId);
      return {
        invoice: { id: inv.id, invoice_number: inv.invoice_number, status: inv.status,
          grand_total_paise: num(inv.grand_total_paise), credited_paise: num(inv.credited_paise),
          remaining_paise: num(inv.grand_total_paise) - num(inv.credited_paise) },
        lines,
      };
    },

    /** The whole invoice, at whatever is still uncredited on each line. */
    async generateFull(input: z.input<typeof GenerateFullSchema>) {
      const p = GenerateFullSchema.parse(input);
      await assertPermission(p.accountId, CREATE_PERMISSIONS);
      const inv = await loadInvoice(p.accountId, p.customerInvoiceId);
      if (inv.status !== 'issued') throw new InvoiceNotCreditableError(inv.status);
      const lines = (await creditableLines(p.accountId, p.customerInvoiceId)).filter((l) => l.remaining_paise > 0);
      if (lines.length === 0) throw new NothingLeftToCreditError(inv.invoice_number);
      // every line is finished by a full credit, so each takes exactly the tax it has left
      const taxed = creditTaxedLines(
        lines.map((l) => ({ ...l, ...withFinalTax(l, l.remaining_paise) })),
        inv.origin_state, inv.destination_state);
      return insertDraft({ accountId: p.accountId, invoice: inv, scope: 'full', reasonCode: p.reasonCode,
        reason: p.reason ?? null, taxed, correlationId: p.correlationId ?? inv.correlation_id ?? newCorrelationId() });
    },

    /** Named lines, named amounts. Anything above what is left on a line is refused here and again
     *  by migration 017's FN009 trigger at issue. */
    async generatePartial(input: z.input<typeof GeneratePartialSchema>) {
      const p = GeneratePartialSchema.parse(input);
      await assertPermission(p.accountId, CREATE_PERMISSIONS);
      const inv = await loadInvoice(p.accountId, p.customerInvoiceId);
      if (inv.status !== 'issued') throw new InvoiceNotCreditableError(inv.status);
      const all = await creditableLines(p.accountId, p.customerInvoiceId);
      const byId = new Map(all.map((l) => [l.invoice_line_id, l]));
      const picked: CreditSourceLine[] = [];
      for (const want of p.lines) {
        const l = byId.get(want.invoiceLineId);
        if (!l) throw new UnknownInvoiceLineError(want.invoiceLineId);
        if (want.taxablePaise > l.remaining_paise) {
          throw new CreditExceedsInvoiceError(
            `Line ${l.line_no} (${l.charge_code}) was invoiced at ${l.invoiced_paise} paise with ${l.credited_paise} already credited; ${want.taxablePaise} paise cannot be credited.`);
        }
        picked.push({ ...l, ...withFinalTax(l, want.taxablePaise) });
      }
      const taxed = creditTaxedLines(picked, inv.origin_state, inv.destination_state);
      // Crediting every line to the full remainder IS a full reversal, whatever the caller called it. dom134 enforces the same
      // rule at issue (a note is scope full if and only if, with those before it, every line is credited to the last paisa).
      const pickedBy = new Map(picked.map((l) => [l.invoice_line_id, l.taxable_paise]));
      const scope = all.every((l) => l.remaining_paise === 0 || pickedBy.get(l.invoice_line_id) === l.remaining_paise) ? 'full' : 'partial';
      return insertDraft({ accountId: p.accountId, invoice: inv, scope, reasonCode: p.reasonCode,
        reason: p.reason ?? null, taxed, correlationId: p.correlationId ?? inv.correlation_id ?? newCorrelationId() });
    },

    async cancelDraft(accountId: string, creditNoteId: string, reason: string) {
      await assertPermission(accountId, CREATE_PERMISSIONS);
      const cn = await svc.get(accountId, creditNoteId);
      if (cn.status !== 'draft') throw new InvalidCreditNoteStateError(cn.status, 'cancelled (an issued credit note stands)');
      await run(`update public.credit_notes set status = 'cancelled', cancelled_at = now(), cancel_reason = $2, last_modified = now() where id = $1`,
        [creditNoteId, reason]);
      return svc.get(accountId, creditNoteId);
    },

    /**
     * Issue it. In one transaction (the caller's):
     *   1. number it from its OWN series
     *   2. reverse the PO drawdown on the SAME basis the invoice drew on, capped at what it drew
     *   3. if this reverses the invoice in full: withdraw the stored tax-invoice copies, release the
     *      LR links, and move the LRs back out of `invoiced` so the shipment can be re-billed. The
     *      move goes through the LR guard on the credit_note_reversal path (TRZ-178): it is the one
     *      backward step in the system, invoiced -> delivered or pod_received, and it is an explicit
     *      edge of lrStateMachine.ts, not a bare UPDATE
     *   4. events
     *
     * Step 3 is the invoice-lifecycle decision TRZ-DOC left open. A full reversal means the invoice
     * no longer stands for money: the customer owes nothing on it, and the LRs it billed are
     * unbilled again. Leaving its rendered copy downloadable would let the customer pull a document
     * for an amount nobody owes, and leaving the LR links in place would make the shipment
     * permanently unbillable. The bytes are RETAINED and marked withdrawn rather than deleted,
     * because a tax invoice is a statutory record and destroying the evidence of what was sent is a
     * worse failure than serving it to the wrong reader; migration 035's portal door and 037's
     * binding trigger both refuse a withdrawn row, so the customer's path closes while the carrier's
     * own finance seat can still see what was issued and when it was pulled.
     */
    async issue(input: z.input<typeof IssueCreditNoteSchema>) {
      const p = IssueCreditNoteSchema.parse(input);
      await assertPermission(p.accountId, CREATE_PERMISSIONS);
      const cfg = financeConfig(run);
      const basis = await cfg.getRequired<string>(FIN_KEYS.invoiceDrawdownBasis, { accountId: p.accountId });
      const format = await cfg.getRequired<string>(FIN_KEYS.creditNoteNumberFormat, { accountId: p.accountId });

      const locked = (await run(
        `select id, status::text as status, correlation_id from public.credit_notes
          where id = $1 and account_id = $2 for update`, [p.creditNoteId, p.accountId])).rows[0];
      if (!locked) throw new CreditNoteNotFoundError();
      if (locked.status !== 'draft') throw new InvalidCreditNoteStateError(locked.status, 'issued again');
      // TRZ-213 · a tenant that enforces the CW1 mapping refuses an unmapped credit note before anything is drawn or numbered.
      await assertChargeCodesMapped(run, p.accountId, 'credit note', p.creditNoteId);

      const cn = await svc.get(p.accountId, p.creditNoteId);
      const inv = await loadInvoice(p.accountId, cn.customer_invoice_id);
      if (inv.status !== 'issued') throw new InvoiceNotCreditableError(inv.status);
      const correlationId = p.correlationId ?? cn.correlation_id ?? newCorrelationId();
      const creditNoteDate = p.creditNoteDate
        ?? (await run(`select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as d`, [])).rows[0].d as string;

      // 2 · the PO. Same basis the draw used, so the reversal is the mirror of the consumption and
      // not a different reading of the same document. Capped by FN005 at what the invoice drew.
      let reversal: any = null;
      let reversedPaise = 0;
      if (inv.spend_authorisation_id) {
        const amount = basis === 'taxable_value' ? cn.taxable_paise : cn.grand_total_paise;
        const drawn = num((await run(`select public.invoice_net_drawn_paise($1) as n`, [cn.customer_invoice_id])).rows[0].n);
        reversedPaise = Math.min(amount, drawn);
        if (reversedPaise > 0) {
          reversal = (await run(`select public.reverse_spend_drawdown($1,$2,$3,$4,$5,$6,'web') as r`,
            [p.accountId, inv.spend_authorisation_id, cn.customer_invoice_id, p.creditNoteId, reversedPaise, correlationId])).rows[0].r;
        }
      }

      // 1 · the number, after the reversal, for the reason 014 gives for the draw: a refused
      // operation must not burn a sequence number.
      const fy = financialYearFor(creditNoteDate);
      const seq = Number((await run(`select public.next_credit_note_seq($1,$2) as seq`, [p.accountId, fy])).rows[0].seq);
      const number = assertIssuableNumber(formatInvoiceNumber(format, { invoiceDate: creditNoteDate, seq }), 'credit note', { format, invoiceDate: creditNoteDate, seq });

      // The stored copies of a fully reversed invoice are withdrawn BEFORE the issuing update, so that the count is written by
      // that one update: an issued credit note is sealed (dom134) and takes no second update.
      let withdrawn = 0;
      if (cn.scope === 'full') {
        withdrawn = Number((await run(
          `select public.withdraw_invoice_documents($1,$2,$3) as n`,
          [p.accountId, cn.customer_invoice_id,
           `Invoice ${inv.invoice_number} was reversed in full by credit note ${number}.`])).rows[0].n);
      }

      await run(
        `update public.credit_notes
            set status = 'issued', credit_note_number = $3, financial_year = $4, credit_note_date = $5::date,
                total_in_words = $6, spend_authorisation_id = $7, po_reference = $8,
                drawdown_reversed_paise = $9, documents_withdrawn = $11, issued_at = now(), issued_by = (select auth.uid()),
                correlation_id = $10, last_modified = now()
          where id = $1 and account_id = $2`,
        [p.creditNoteId, p.accountId, number, fy, creditNoteDate, rupeesInWords(cn.grand_total_paise),
         inv.spend_authorisation_id, inv.po_reference, reversedPaise, correlationId, withdrawn]);

      // 3 · a FULL reversal takes the invoice out of the money, and everything that follows from it
      const released: Array<{ id: string; lr_number: string; status: string }> = [];
      if (cn.scope === 'full') {
        const lrs = (await run(
          `select hr.id, hr.lr_number, hr.status::text as status, hr.pod_received_at
             from public.invoice_lr_links l join public.house_records hr on hr.id = l.house_record_id
            where l.customer_invoice_id = $1 and l.account_id = $2 and l.released_at is null
            order by hr.lr_number`,
          [cn.customer_invoice_id, p.accountId])).rows;
        // RELEASED, not deleted (017 §6b): the invoice keeps the list of shipments it billed, which
        // it must, and the LR becomes billable again, which it also must.
        await run(
          `update public.invoice_lr_links set released_at = now(), release_reason = $3
            where customer_invoice_id = $1 and account_id = $2 and released_at is null`,
          [cn.customer_invoice_id, p.accountId, `Reversed in full by credit note ${number}.`]);
        for (const lr of lrs as any[]) {
          // back to where it was before it was billed, which is the only state it can honestly be in
          const back = lr.pod_received_at ? 'pod_received' : 'delivered';
          // An LR that has moved on since (closed) is left where it is, as it always was. Anything
          // else is moved by the writer, which reads the status again under a lock and refuses a
          // step the billing path does not contain instead of overwriting whatever it finds.
          const moved = lr.status === 'invoiced'
            ? await transitionLrStatus(run, {
              accountId: p.accountId, lrId: lr.id, to: back,
              note: `Invoice ${inv.invoice_number} reversed in full by credit note ${number}.`,
              billing: { reason: 'credit_note_reversal' },
            })
            : null;
          released.push({ id: lr.id, lr_number: lr.lr_number, status: moved ? back : lr.status });
          await emit(p.accountId, 'lr', lr.id, 'LR_BILLING_REVERSED', {
            invoice_id: cn.customer_invoice_id, invoice_number: inv.invoice_number,
            credit_note_id: p.creditNoteId, credit_note_number: number,
            customer_id: cn.billing_customer_id, status_after: moved ? back : lr.status,
            ...(moved ? { lr_number: moved.lrNumber, from: moved.fromStatus, to: moved.toStatus, note: moved.note,
              transition_reason: 'credit_note_reversal' } : {}),
          }, correlationId);
        }
      }

      await emit(p.accountId, 'credit_note', p.creditNoteId, 'CREDIT_NOTE_ISSUED', {
        credit_note_id: p.creditNoteId, credit_note_number: number, credit_note_date: creditNoteDate,
        invoice_id: cn.customer_invoice_id, invoice_number: inv.invoice_number,
        customer_id: cn.billing_customer_id, scope: cn.scope, reason_code: cn.reason_code,
        gst_type: cn.gst_type, financial_year: fy, currency: 'INR',
        taxable: cn.taxable_paise / 100, tax_total: cn.total_tax_paise / 100, grand_total: cn.grand_total_paise / 100,
        taxable_paise: cn.taxable_paise, total_tax_paise: cn.total_tax_paise, grand_total_paise: cn.grand_total_paise,
        po_number: inv.po_reference, drawdown_basis: inv.spend_authorisation_id ? basis : null,
        drawdown_reversed_paise: reversedPaise, drawdown: reversal,
        documents_withdrawn: withdrawn, lrs_released: released.map((l) => l.lr_number),
        issued_at: new Date().toISOString(),
      }, correlationId);

      return {
        credit_note: await svc.get(p.accountId, p.creditNoteId),
        drawdown_reversal: reversal,
        documents_withdrawn: withdrawn,
        lrs_released: released,
      };
    },

    /**
     * The print model. The invoice's own print model — every mandatory field, the SAC-and-rate tax
     * summary, the supplier and recipient blocks — with the CREDIT NOTE's numbers substituted and a
     * credit-note header attached. invoiceService.printModel() is not re-implemented here for the
     * same reason documentService does not re-implement it: a second assembler for one statutory
     * document is how two versions of one number start to disagree.
     */
    async printModel(accountId: string, creditNoteId: string) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      const cn = await svc.get(accountId, creditNoteId);
      const base: any = await invoices.printModel(accountId, cn.customer_invoice_id);

      const money = (paise: number): string => {
        const neg = paise < 0, abs = Math.abs(paise);
        const r = Math.floor(abs / 100), p = abs % 100;
        return `${neg ? '-' : ''}${r.toLocaleString('en-IN')}.${String(p).padStart(2, '0')}`;
      };
      const lines = cn.lines.map((l: any, i: number) => ({
        line_no: i + 1, lr_number: l.lr_number, description: l.description, sac_code: l.sac_code,
        quantity: l.quantity, unit: l.unit, is_disbursement: l.is_disbursement, gst_rate_pct: l.gst_rate_pct,
        display: {
          rate: money(l.taxable_paise), taxable: money(l.taxable_paise), cgst: money(l.cgst_paise),
          sgst: money(l.sgst_paise), igst: money(l.igst_paise), total: money(l.line_total_paise),
        },
      }));
      const summary = new Map<string, any>();
      for (const l of cn.lines as any[]) {
        const k = `${l.is_disbursement ? 'D' : l.sac_code}|${l.gst_rate_pct}`;
        const cur = summary.get(k) ?? { sac_code: l.sac_code, is_disbursement: l.is_disbursement,
          gst_rate_pct: l.gst_rate_pct, taxable_paise: 0, cgst_paise: 0, sgst_paise: 0, igst_paise: 0 };
        cur.taxable_paise += l.taxable_paise; cur.cgst_paise += l.cgst_paise;
        cur.sgst_paise += l.sgst_paise; cur.igst_paise += l.igst_paise;
        summary.set(k, cur);
      }

      return {
        ...base,
        schema: 'trizel.credit_note.print/1',
        credit_note: {
          id: cn.id, number: cn.credit_note_number, date: cn.credit_note_date,
          financial_year: cn.financial_year, scope: cn.scope, reason_code: cn.reason_code, reason: cn.reason,
          status: cn.status, issued: cn.status === 'issued',
          against_invoice_id: cn.customer_invoice_id,
          against_invoice_number: cn.against_invoice_number, against_invoice_date: cn.against_invoice_date,
          drawdown_reversed_paise: cn.drawdown_reversed_paise, po_reference: cn.po_reference,
          total_in_words: cn.total_in_words ?? rupeesInWords(cn.grand_total_paise),
        },
        lines,
        tax_summary: [...summary.values()],
        totals: {
          display: {
            taxable: money(cn.taxable_paise), disbursement: money(cn.disbursement_paise),
            cgst: money(cn.cgst_paise), sgst: money(cn.sgst_paise), igst: money(cn.igst_paise),
            total_tax: money(cn.total_tax_paise), grand_total: money(cn.grand_total_paise),
          },
          in_words: cn.total_in_words ?? rupeesInWords(cn.grand_total_paise),
        },
        // Printed in the stored credit note's footer, so words only (the database rule behind the
        // second line is migration 017 FN007; the swap points behind the last two are ASM-05 and ASM-08).
        assumptions: [
          'CGST Act s.34 · a credit note references the original tax invoice and reverses the tax charged on it',
          'GST treatment mirrors the invoice: same type, same place of supply, same per-line rate',
          'Purchase order: the credited amount goes back to the customer’s purchase order, up to what the invoice drew from it',
          'E-invoicing: the IRN payload is prepared, and an IRN is obtained only once a GST Suvidha Provider files it',
        ],
        warnings: [
          ...(base.warnings ?? []).filter((w: string) => !w.startsWith(IRN_PENDING_PREFIX)),
          ...(cn.status === 'issued' ? [] : ['This credit note is a DRAFT: it carries no number and no legal effect.']),
          ...(cn.irn ? [] : [`Credit note ${IRN_PENDING_PREFIX}: no GST Suvidha Provider is connected yet`]),
        ],
      };
    },
  };
  return svc;
}

export type CreditNoteService = ReturnType<typeof createCreditNoteService>;
