/**
 * FIN-10 · the provision and AR tracker (docs/01 §15, client scope §15.1).
 *
 *   register(accountId, filters)     the per-customer submission tracker, one row per invoice
 *   summary(accountId, filters)      the same population totalled by ageing bucket, plus the POs
 *   recordSubmission(...)            the invoice was submitted to the customer, on this date
 *   recordCourier(...)               the hard copy went out, with this docket
 *   recordReceipt(...)               money arrived — partial payment is simply another call
 *   reverseReceipt(...)              the cheque bounced; a new row, never an edited one
 *   setNotes(...)                    the free-text column the spreadsheet had
 *
 * Contract as invoiceService: injected query runner, the caller's authenticated session, RLS in
 * force, never service-role. Money is INTEGER PAISE.
 *
 * ── WHAT THIS SERVICE DELIBERATELY CANNOT DO ────────────────────────────────────────────────────
 * There is no `setStatus`. PENDING, SUBMITTED and COURIERED are recorded acts and are set by the
 * three methods that record those acts; PAID and CREDITED are consequences of money and of credit
 * notes and are computed by public.provision_submission_status(). An operator cannot mark an
 * invoice paid, which is the single most common way a spreadsheet AR tracker becomes fiction.
 *
 * ── PO UTILISATION IS READ, NOT RESTATED ────────────────────────────────────────────────────────
 * Every PO figure the register returns comes from public.spend_authorisation_balance_paise(), which
 * sums the append-only drawdown ledger (014). This service writes nothing to it. A credit note is
 * what puts balance back, through creditNoteService.
 *
 * EVENTS · INVOICE_SUBMITTED, INVOICE_COURIERED, PAYMENT_RECEIVED, PAYMENT_REVERSED and
 * INVOICE_SETTLED on entity `invoice`. None is in the wave-1 catalogue (docs/event-contracts.md
 * lists them now as FIN2 extensions) and no notification config routes them, so they notify nobody
 * today; they exist for the invoice timeline and the audit.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';

/* ------------------------------------------------------------------ errors */
export class ProvisionPermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>) {
    super(`This action needs one of: ${permissions.join(', ')}.`);
    this.name = 'ProvisionPermissionDeniedError';
  }
}
export class ProvisionEntryNotFoundError extends Error {
  constructor() {
    super('No provision entry for that invoice. A tracker row exists only once the invoice is issued.');
    this.name = 'ProvisionEntryNotFoundError';
  }
}
export class SubmissionOutOfOrderError extends Error {
  constructor(message: string) { super(message); this.name = 'SubmissionOutOfOrderError'; }
}
export class ReceiptRefusedError extends Error {
  constructor(message: string, public readonly sqlstate: string) { super(message); this.name = 'ReceiptRefusedError'; }
}

/** Reading the tracker is a finance-desk read; recording an act on it is a finance-desk write. */
export const VIEW_PERMISSIONS = ['invoices.view', 'invoices.process', 'invoices.create', 'invoices.admin'] as const;
export const RECORD_PERMISSIONS = ['invoices.process', 'invoices.create', 'invoices.admin'] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const RECEIPT_METHODS = ['neft', 'rtgs', 'imps', 'upi', 'cheque', 'cash', 'tds', 'adjustment', 'other'] as const;
export const AGEING_BUCKETS = ['0-30', '31-60', '61-90', '90+', 'not-issued'] as const;

export const RecordSubmissionSchema = z.object({
  accountId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  submissionDate: z.string().regex(ISO_DATE).optional(),
  reference: z.string().trim().min(1).optional(),
  notes: z.string().trim().min(1).optional(),
});
export const RecordCourierSchema = z.object({
  accountId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  courierDate: z.string().regex(ISO_DATE).optional(),
  vendor: z.string().trim().min(1).optional(),
  reference: z.string().trim().min(1).optional(),
  notes: z.string().trim().min(1).optional(),
});
export const RecordReceiptSchema = z.object({
  accountId: z.string().uuid(),
  invoiceId: z.string().uuid(),
  receiptDate: z.string().regex(ISO_DATE).optional(),
  amountPaise: z.number().int().positive(),
  method: z.enum(RECEIPT_METHODS),
  reference: z.string().trim().min(1).optional(),
  remarks: z.string().trim().min(1).optional(),
  correlationId: z.string().uuid().optional(),
});

const num = (v: unknown): number => Number(v ?? 0);
const isoDate = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
};
const MONEY = ['grand_total_paise', 'taxable_paise', 'total_tax_paise', 'disbursement_paise', 'credited_paise',
  'paid_paise', 'outstanding_paise', 'credit_balance_paise', 'po_authorised_paise', 'po_consumed_paise', 'po_remaining_paise',
  'po_drawn_by_this_invoice_paise'] as const;
const DATES = ['invoice_date', 'submission_date', 'courier_date', 'payment_date', 'due_date'] as const;

function shape(row: any): any {
  const o: any = { ...row };
  for (const k of MONEY) if (o[k] !== undefined && o[k] !== null) o[k] = num(o[k]);
  for (const k of DATES) if (o[k] !== undefined) o[k] = isoDate(o[k]);
  for (const k of ['days_outstanding', 'days_overdue', 'lr_count', 'receipt_count', 'credit_note_count', 'credit_days'] as const) {
    if (o[k] !== undefined && o[k] !== null) o[k] = Number(o[k]);
  }
  return o;
}

/**
 * Ageing buckets in TypeScript, over the same brackets public.ar_ageing_bucket() uses.
 *
 * Exported so a test can bucket an invoice without calling the database, which is what makes
 * "the report agrees with the arithmetic" an assertion rather than the same query run twice.
 */
export function ageingBucket(days: number | null): string {
  if (days === null || days === undefined) return 'not-issued';
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

/**
 * The client's §15.1 vocabulary, in TypeScript, over the same five inputs
 * public.provision_submission_status() takes. Same reason as above.
 */
export function submissionStatus(args: {
  invoiceStatus: string; submissionState: string;
  grandTotalPaise: number; creditedPaise: number; paidPaise: number;
}): string {
  if (args.invoiceStatus === 'cancelled') return 'CANCELLED';
  if (args.invoiceStatus !== 'issued') return 'PENDING';
  if (args.creditedPaise >= args.grandTotalPaise) return 'CREDITED';
  if (args.creditedPaise + args.paidPaise >= args.grandTotalPaise) return 'PAID';
  if (args.submissionState === 'couriered') return 'COURIERED';
  if (args.submissionState === 'submitted') return 'SUBMITTED';
  return 'PENDING';
}

/* ----------------------------------------------------------------- service */
export function createProvisionService(run: QueryRunner) {
  async function assertPermission(accountId: string, perms: ReadonlyArray<string>): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`, [accountId, [...perms]]);
    if (!r.rows[0]?.ok) throw new ProvisionPermissionDeniedError(perms);
  }
  async function emit(accountId: string, entityId: string, eventType: string, payload: unknown, correlationId: string | null): Promise<number> {
    const r = await run(`select public.emit_domain_event($1,'invoice',$2,$3,$4::jsonb,'web',null,$5) as id`,
      [accountId, entityId, eventType, JSON.stringify(payload ?? {}), correlationId]);
    return Number(r.rows[0].id);
  }
  const today = async (): Promise<string> =>
    (await run(`select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as d`, [])).rows[0].d as string;

  async function entryFor(accountId: string, invoiceId: string) {
    const r = await run(
      `select * from public.ar_provision_register where account_id = $1 and customer_invoice_id = $2`,
      [accountId, invoiceId]);
    if (!r.rows[0]) throw new ProvisionEntryNotFoundError();
    return shape(r.rows[0]);
  }

  const svc = {
    /** One row per invoice. The screen that replaces the spreadsheet. */
    async register(accountId: string, filters: {
      customerId?: string; status?: string; ageingBucket?: string; outstandingOnly?: boolean;
      from?: string; to?: string;
    } = {}) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      const r = await run(
        `select * from public.ar_provision_register
          where account_id = $1
            and ($2::uuid is null or customer_id = $2)
            and ($3::text is null or submission_status = $3)
            and ($4::text is null or ageing_bucket = $4)
            and ($5::boolean is not true or outstanding_paise > 0)
            and ($6::date is null or invoice_date >= $6)
            and ($7::date is null or invoice_date <= $7)
          order by coalesce(days_outstanding, -1) desc, customer_name, invoice_number`,
        [accountId, filters.customerId ?? null, filters.status ?? null, filters.ageingBucket ?? null,
         filters.outstandingOnly ?? null, filters.from ?? null, filters.to ?? null]);
      return r.rows.map(shape);
    },

    async get(accountId: string, invoiceId: string) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      return entryFor(accountId, invoiceId);
    },

    /**
     * The tracker totalled: how much is out, in which bucket, and how much PO is left.
     * Computed in SQL over the same view the register returns, so a total can never describe a
     * different population from the rows beneath it.
     */
    async summary(accountId: string, filters: { customerId?: string } = {}) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      const buckets = (await run(
        `select ageing_bucket, count(*)::int as invoice_count,
                sum(outstanding_paise)::bigint as outstanding_paise,
                sum(grand_total_paise)::bigint as invoiced_paise
           from public.ar_provision_register
          where account_id = $1 and ($2::uuid is null or customer_id = $2)
            and invoice_status = 'issued' and outstanding_paise > 0
          group by ageing_bucket order by ageing_bucket`,
        [accountId, filters.customerId ?? null])).rows.map((x: any) => ({
          ageing_bucket: x.ageing_bucket, invoice_count: Number(x.invoice_count),
          outstanding_paise: num(x.outstanding_paise), invoiced_paise: num(x.invoiced_paise),
        }));
      const states = (await run(
        `select submission_status, count(*)::int as invoice_count,
                sum(grand_total_paise)::bigint as invoiced_paise,
                sum(outstanding_paise)::bigint as outstanding_paise
           from public.ar_provision_register
          where account_id = $1 and ($2::uuid is null or customer_id = $2)
          group by submission_status order by submission_status`,
        [accountId, filters.customerId ?? null])).rows.map((x: any) => ({
          submission_status: x.submission_status, invoice_count: Number(x.invoice_count),
          invoiced_paise: num(x.invoiced_paise), outstanding_paise: num(x.outstanding_paise),
        }));
      // The blanket POs of the same population, straight off the ledger-derived balance.
      const pos = (await run(
        `select sa.id, sa.po_number, sa.status::text as status, cr.id as customer_id, cr.customer_code, cr.customer_name,
                round(sa.authorised_amount * 100)::bigint as authorised_paise,
                public.spend_authorisation_balance_paise(sa.id) as remaining_paise,
                sa.alert_threshold_pct, sa.effective_date, sa.expiry_date
           from public.spend_authorisations sa
           join public.customer_relationships cr on cr.id = sa.customer_id
          where sa.account_id = $1 and ($2::uuid is null or sa.customer_id = $2)
          order by cr.customer_name, sa.po_number`,
        [accountId, filters.customerId ?? null])).rows.map((x: any) => {
          const authorised = num(x.authorised_paise), remaining = num(x.remaining_paise);
          return {
            spend_authorisation_id: x.id, po_number: x.po_number, status: x.status,
            customer_id: x.customer_id, customer_code: x.customer_code, customer_name: x.customer_name,
            authorised_paise: authorised, consumed_paise: authorised - remaining, remaining_paise: remaining,
            alert_threshold_pct: Number(x.alert_threshold_pct),
            effective_date: isoDate(x.effective_date), expiry_date: isoDate(x.expiry_date),
          };
        });
      // What customers have paid beyond what stands owed (dom132). A separate figure beside outstanding, never
      // netted into it: for one issued invoice exactly one of the two can be non-zero, so the buckets above
      // (outstanding_paise > 0) and these rows (credit_balance_paise > 0) are disjoint populations.
      const credit = (await run(
        `select count(*)::int as invoice_count, coalesce(sum(credit_balance_paise), 0)::bigint as credit_balance_paise
           from public.ar_provision_register
          where account_id = $1 and ($2::uuid is null or customer_id = $2)
            and invoice_status = 'issued' and credit_balance_paise > 0`,
        [accountId, filters.customerId ?? null])).rows[0];
      const totals = buckets.reduce((a, b) => ({
        ...a,
        invoice_count: a.invoice_count + b.invoice_count,
        outstanding_paise: a.outstanding_paise + b.outstanding_paise,
      }), {
        invoice_count: 0, outstanding_paise: 0,
        credit_balance_paise: num(credit.credit_balance_paise), credit_balance_invoice_count: Number(credit.invoice_count),
      });
      return { totals, ageing: buckets, by_status: states, spend_authorisations: pos };
    },

    /** The invoice was submitted to the customer. */
    async recordSubmission(input: z.input<typeof RecordSubmissionSchema>) {
      const p = RecordSubmissionSchema.parse(input);
      await assertPermission(p.accountId, RECORD_PERMISSIONS);
      const before = await entryFor(p.accountId, p.invoiceId);
      const date = p.submissionDate ?? (await today());
      if (before.invoice_date && date < before.invoice_date) {
        throw new SubmissionOutOfOrderError(
          `Invoice ${before.invoice_number} is dated ${before.invoice_date}; it cannot have been submitted on ${date}.`);
      }
      await run(
        `update public.provision_entries
            set submission_state = case when submission_state = 'couriered' then 'couriered' else 'submitted' end,
                submission_date = $3::date,
                submission_reference = coalesce($4, submission_reference),
                notes = coalesce($5, notes), last_modified = now()
          where account_id = $1 and customer_invoice_id = $2`,
        [p.accountId, p.invoiceId, date, p.reference ?? null, p.notes ?? null]);
      await emit(p.accountId, p.invoiceId, 'INVOICE_SUBMITTED', {
        invoice_id: p.invoiceId, invoice_number: before.invoice_number, customer_id: before.customer_id,
        submission_date: date, reference: p.reference ?? null,
      }, null);
      return entryFor(p.accountId, p.invoiceId);
    },

    /** The hard copy went out. COURIERED implies SUBMITTED, so an unsubmitted invoice gets both. */
    async recordCourier(input: z.input<typeof RecordCourierSchema>) {
      const p = RecordCourierSchema.parse(input);
      await assertPermission(p.accountId, RECORD_PERMISSIONS);
      const before = await entryFor(p.accountId, p.invoiceId);
      const date = p.courierDate ?? (await today());
      if (before.submission_date && date < before.submission_date) {
        throw new SubmissionOutOfOrderError(
          `Invoice ${before.invoice_number} was submitted on ${before.submission_date}; it cannot have been couriered on ${date}.`);
      }
      if (before.invoice_date && date < before.invoice_date) {
        throw new SubmissionOutOfOrderError(
          `Invoice ${before.invoice_number} is dated ${before.invoice_date}; it cannot have been couriered on ${date}.`);
      }
      await run(
        `update public.provision_entries
            set submission_state = 'couriered',
                submission_date = coalesce(submission_date, $3::date),
                courier_date = $3::date,
                courier_vendor = coalesce($4, courier_vendor),
                courier_reference = coalesce($5, courier_reference),
                notes = coalesce($6, notes), last_modified = now()
          where account_id = $1 and customer_invoice_id = $2`,
        [p.accountId, p.invoiceId, date, p.vendor ?? null, p.reference ?? null, p.notes ?? null]);
      await emit(p.accountId, p.invoiceId, 'INVOICE_COURIERED', {
        invoice_id: p.invoiceId, invoice_number: before.invoice_number, customer_id: before.customer_id,
        courier_date: date, courier_vendor: p.vendor ?? null, courier_reference: p.reference ?? null,
      }, null);
      return entryFor(p.accountId, p.invoiceId);
    },

    /**
     * Money arrived. Partial payment needs no special case: it is this call with a smaller amount,
     * and the invoice stays outstanding for the rest. The database refuses a receipt against an
     * unissued invoice (FN010) and one larger than what is owed (FN011), so the arithmetic cannot
     * be talked around by a caller.
     */
    async recordReceipt(input: z.input<typeof RecordReceiptSchema>) {
      const p = RecordReceiptSchema.parse(input);
      await assertPermission(p.accountId, RECORD_PERMISSIONS);
      const before = await entryFor(p.accountId, p.invoiceId);
      const date = p.receiptDate ?? (await today());
      let receipt: any;
      try {
        receipt = (await run(
          `insert into public.invoice_receipts
             (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method, reference, remarks, correlation_id, created_by)
           values ($1,$2,'receipt',$3::date,$4,$5,$6,$7,$8,(select auth.uid()))
           returning id, receipt_date, amount_paise, method, reference`,
          [p.accountId, p.invoiceId, date, p.amountPaise, p.method, p.reference ?? null, p.remarks ?? null, p.correlationId ?? null])).rows[0];
      } catch (e: any) {
        if (typeof e?.code === 'string' && ['FN010', 'FN011', 'FN012'].includes(e.code)) throw new ReceiptRefusedError(e.message, e.code);
        throw e;
      }
      const after = await entryFor(p.accountId, p.invoiceId);
      await emit(p.accountId, p.invoiceId, 'PAYMENT_RECEIVED', {
        invoice_id: p.invoiceId, invoice_number: before.invoice_number, customer_id: before.customer_id,
        receipt_id: receipt.id, receipt_date: date, method: p.method, reference: p.reference ?? null,
        currency: 'INR', amount: p.amountPaise / 100, amount_paise: p.amountPaise,
        paid_total_paise: after.paid_paise, outstanding_paise: after.outstanding_paise,
        settled: after.outstanding_paise === 0,
      }, p.correlationId ?? null);
      if (after.outstanding_paise === 0) {
        await emit(p.accountId, p.invoiceId, 'INVOICE_SETTLED', {
          invoice_id: p.invoiceId, invoice_number: before.invoice_number, customer_id: before.customer_id,
          settled_on: after.payment_date, currency: 'INR',
          grand_total_paise: after.grand_total_paise, paid_paise: after.paid_paise, credited_paise: after.credited_paise,
        }, p.correlationId ?? null);
      }
      return { receipt: { ...receipt, receipt_date: isoDate(receipt.receipt_date), amount_paise: num(receipt.amount_paise) }, entry: after };
    },

    /** The cheque bounced. A new row in the other direction; the receipt it reverses is untouched. */
    async reverseReceipt(input: z.input<typeof RecordReceiptSchema>) {
      const p = RecordReceiptSchema.parse(input);
      await assertPermission(p.accountId, RECORD_PERMISSIONS);
      const before = await entryFor(p.accountId, p.invoiceId);
      const date = p.receiptDate ?? (await today());
      let row: any;
      try {
        row = (await run(
          `insert into public.invoice_receipts
             (account_id, customer_invoice_id, direction, receipt_date, amount_paise, method, reference, remarks, correlation_id, created_by)
           values ($1,$2,'reversal',$3::date,$4,$5,$6,$7,$8,(select auth.uid()))
           returning id, receipt_date, amount_paise, method, reference`,
          [p.accountId, p.invoiceId, date, p.amountPaise, p.method, p.reference ?? null, p.remarks ?? null, p.correlationId ?? null])).rows[0];
      } catch (e: any) {
        if (typeof e?.code === 'string' && ['FN010', 'FN011', 'FN012'].includes(e.code)) throw new ReceiptRefusedError(e.message, e.code);
        throw e;
      }
      const after = await entryFor(p.accountId, p.invoiceId);
      await emit(p.accountId, p.invoiceId, 'PAYMENT_REVERSED', {
        invoice_id: p.invoiceId, invoice_number: before.invoice_number, customer_id: before.customer_id,
        receipt_id: row.id, receipt_date: date, method: p.method, reference: p.reference ?? null,
        currency: 'INR', amount: p.amountPaise / 100, amount_paise: p.amountPaise,
        paid_total_paise: after.paid_paise, outstanding_paise: after.outstanding_paise,
      }, p.correlationId ?? null);
      return { reversal: { ...row, receipt_date: isoDate(row.receipt_date), amount_paise: num(row.amount_paise) }, entry: after };
    },

    async receipts(accountId: string, invoiceId: string) {
      await assertPermission(accountId, VIEW_PERMISSIONS);
      const r = await run(
        `select id, direction, receipt_date, amount_paise, method, reference, remarks, created_at
           from public.invoice_receipts where account_id = $1 and customer_invoice_id = $2
          order by receipt_date, created_at`, [accountId, invoiceId]);
      return r.rows.map((x: any) => ({ ...x, receipt_date: isoDate(x.receipt_date), amount_paise: num(x.amount_paise) }));
    },

    async setNotes(accountId: string, invoiceId: string, notes: string) {
      await assertPermission(accountId, RECORD_PERMISSIONS);
      await entryFor(accountId, invoiceId);
      await run(`update public.provision_entries set notes = $3, last_modified = now()
                  where account_id = $1 and customer_invoice_id = $2`, [accountId, invoiceId, notes]);
      return entryFor(accountId, invoiceId);
    },
  };
  return svc;
}

export type ProvisionService = ReturnType<typeof createProvisionService>;
