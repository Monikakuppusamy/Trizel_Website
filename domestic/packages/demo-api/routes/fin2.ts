/**
 * TRZ-FIN2 lane routes · provision and AR tracking, credit notes, and the customer's finance view.
 *
 *   GET  /fin/provision                              the submission tracker (filters: customer, status, ageing, outstanding, from, to)
 *   GET  /fin/provision/summary                      the same population by ageing bucket and by status, with the POs
 *   GET  /fin/provision/:invoiceId                   one invoice's tracker row
 *   GET  /fin/provision/:invoiceId/receipts          every receipt and reversal against it
 *   POST /fin/provision/:invoiceId/submit            { submission_date?, reference?, notes? }
 *   POST /fin/provision/:invoiceId/courier           { courier_date?, vendor?, reference?, notes? }
 *   POST /fin/provision/:invoiceId/receipt           { amount_paise, method, receipt_date?, reference?, remarks? }
 *   POST /fin/provision/:invoiceId/reverse-receipt   same body; a bounced cheque
 *   POST /fin/provision/:invoiceId/notes             { notes }
 *
 *   GET  /fin/invoices/:invoiceId/creditable         what is still creditable, line by line
 *   GET  /fin/credit-notes                           ?customer= ?invoice= ?status=
 *   POST /fin/credit-notes                           { invoice_id, scope: full|partial, reason_code, reason?, lines? }
 *   GET  /fin/credit-notes/:id                       one, with its lines
 *   GET  /fin/credit-notes/:id/print-model           every mandatory field, credit-note header
 *   GET  /fin/credit-notes/:id/preview               the rendered page, NOT stored (drafts)
 *   POST /fin/credit-notes/:id/issue                 { credit_note_date? } · number, reverse the PO, release the LRs
 *   POST /fin/credit-notes/:id/document              render + store one copy per LR it covers
 *   POST /fin/credit-notes/:id/cancel                { reason } · drafts only
 *
 * EVERY ENDPOINT HERE IS STAFF. P4 — the customer's own finance view — is deliberately NOT in this
 * file: it lives in routes/portal.ts as GET /portal/finance, because
 * packages/domain/tests/buySideConfidentiality.test.ts (AT-COM-014) asserts that a customer-reachable
 * endpoint is served from exactly ONE file, and that file is portal.ts. The reason the COM lane gave
 * is the right one: a customer entering a route file that also answers staff questions is how a cost
 * leaks — not through a bad query, but through a handler nobody re-read. This file answers staff
 * questions about credit notes and AR, so no customer may enter it.
 *
 * MOUNT ORDER MATTERS. mountFin claims every /fin/ path and 404s the ones it does not know, so
 * mountFin2 is registered FIRST in server.ts's LANE_MOUNTS and returns false for anything that is
 * not its own. That is one line in server.ts, at the marked spot, as the shared-file rule requires.
 *
 * Every access runs inside asUser(sess, ...) as the caller's authenticated session: RLS and
 * has_permission apply exactly as on the platform.
 */
import type { LaneMount } from '../server';
import {
  createProvisionService, ProvisionPermissionDeniedError, ProvisionEntryNotFoundError,
  SubmissionOutOfOrderError, ReceiptRefusedError,
} from '../../domain/src/provisionService';
import {
  createCreditNoteService, CreditNotePermissionDeniedError, CreditNoteNotFoundError,
  InvoiceNotCreditableError, NothingLeftToCreditError, CreditExceedsInvoiceError,
  UnknownInvoiceLineError, InvalidCreditNoteStateError,
} from '../../domain/src/creditNoteService';
import { UnmappedChargeCodesError } from '../../domain/src/cw1Mapping';
import {
  createDocumentService, CreditNoteNotIssuedError, CreditNoteCancelledError, DocumentCollisionError,
} from '../../domain/src/documentService';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const P_ONE      = new RegExp(`^/fin/provision/(${UUID})$`);
const P_RECEIPTS = new RegExp(`^/fin/provision/(${UUID})/receipts$`);
const P_ACTION   = new RegExp(`^/fin/provision/(${UUID})/(submit|courier|receipt|reverse-receipt|notes)$`);
const CREDITABLE = new RegExp(`^/fin/invoices/(${UUID})/creditable$`);
const CN_ONE     = new RegExp(`^/fin/credit-notes/(${UUID})$`);
const CN_PRINT   = new RegExp(`^/fin/credit-notes/(${UUID})/print-model$`);
const CN_PREVIEW = new RegExp(`^/fin/credit-notes/(${UUID})/preview$`);
const CN_ACTION  = new RegExp(`^/fin/credit-notes/(${UUID})/(issue|document|cancel)$`);

export function statusFor(e: any): number | null {
  if (e?.name === 'ZodError') return 400;
  // See routes/fin.ts: a credit note number over the 16-character GST limit is a business refusal, not a 500.
  if (e?.name === 'NonCompliantDocumentNumberError') return 409;
  if (e instanceof ProvisionPermissionDeniedError || e instanceof CreditNotePermissionDeniedError) return 403;
  if (e instanceof ProvisionEntryNotFoundError || e instanceof CreditNoteNotFoundError) return 404;
  if (e instanceof SubmissionOutOfOrderError || e instanceof ReceiptRefusedError
    || e instanceof InvoiceNotCreditableError || e instanceof NothingLeftToCreditError
    || e instanceof CreditExceedsInvoiceError || e instanceof UnknownInvoiceLineError
    || e instanceof InvalidCreditNoteStateError || e instanceof CreditNoteNotIssuedError
    || e instanceof CreditNoteCancelledError
    // TRZ-213: the tenant enforces the CW1 mapping and a line's charge code is not mapped
    || e instanceof UnmappedChargeCodesError
    // POST /fin/credit-notes/:id/document: the credit note's operation id is held by a row that is not it (only a database that has not taken dom173 yet can hold one)
    || e instanceof DocumentCollisionError) return 409;
  // the database's own refusals, surfaced as sentences rather than 500s
  if (typeof e?.code === 'string' && /^FN0(0[1-9]|1[0-2]|19)$/.test(e.code)) return 409;
  if (e?.code === '42501') return 403;
  return null;
}

const rupees = (paise: unknown): string => `₹${(Number(paise ?? 0) / 100).toFixed(2)}`;

/**
 * The desk roles, and the reason there is a persona gate here at all.
 *
 * `has_permission` and RLS already make this safe: a customer session's `account_id` is the
 * CUSTOMER's account, so the AR register returns its own account's rows, which is nothing. But it
 * returns them with a **200 and an empty list**, which is the wrong answer to the wrong question —
 * a customer principal has no business inside a route file that answers staff questions, and
 * "empty because you are on the other side of a tenant boundary" reads exactly like "you have no
 * outstanding invoices". Measured on the running demo API before this gate existed: `nilgiri`, the
 * DEMO-C7 portal login, got 200 from `/fin/provision`. `/rpt/reports` got 403, because TRZ-RPT had
 * already made this decision; this is the same decision, made the same way.
 */
// One definition, shared with routes/fin.ts and GET /auth/me, so the three cannot drift apart.
import { DESK_PERSONAS } from './fin';
const forbidden = (persona: string, what: string) => ({
  error: 'forbidden',
  message: `Your role (${persona}) cannot ${what}. This was decided by the server, not the app.`,
});

export const mountFin2: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  const path = url.pathname;
  const isMine =
    path.startsWith('/fin/provision')
    || path.startsWith('/fin/credit-notes')
    || CREDITABLE.test(path);
  if (!isMine) return false;

  if (!DESK_PERSONAS.has(sess.persona)) {
    rec(`REJECT   ${path} persona=${sess.persona}`);
    json(res, 403, forbidden(sess.persona, 'open the AR register or raise a credit note'));
    return true;
  }

  const provisionIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) =>
    createProvisionService((sql, params) => q(sql, params));
  const creditIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) =>
    createCreditNoteService((sql, params) => q(sql, params));
  const docsIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) =>
    createDocumentService((sql, params) => q(sql, params));

  try {
    /* ══════════════════════════════════════════════════ FIN-10 · the tracker */
    if (req.method === 'GET' && path === '/fin/provision') {
      const f = {
        ...(url.searchParams.get('customer') ? { customerId: url.searchParams.get('customer')! } : {}),
        ...(url.searchParams.get('status') ? { status: url.searchParams.get('status')! } : {}),
        ...(url.searchParams.get('ageing') ? { ageingBucket: url.searchParams.get('ageing')! } : {}),
        ...(url.searchParams.get('outstanding') === '1' ? { outstandingOnly: true } : {}),
        ...(url.searchParams.get('from') ? { from: url.searchParams.get('from')! } : {}),
        ...(url.searchParams.get('to') ? { to: url.searchParams.get('to')! } : {}),
      };
      const rows = await asUser(sess, (q) => provisionIn(q).register(sess.account_id, f));
      rec(`FIN2     provision ${JSON.stringify(f)} -> ${rows.length} row(s)`);
      json(res, 200, { count: rows.length, entries: rows });
      return true;
    }

    if (req.method === 'GET' && path === '/fin/provision/summary') {
      const customer = url.searchParams.get('customer');
      const out = await asUser(sess, (q) => provisionIn(q).summary(sess.account_id, customer ? { customerId: customer } : {}));
      rec(`FIN2     provision summary outstanding=${rupees(out.totals.outstanding_paise)} across ${out.totals.invoice_count} invoice(s), ${out.spend_authorisations.length} PO(s)`);
      json(res, 200, out);
      return true;
    }

    const pr = P_RECEIPTS.exec(path);
    if (req.method === 'GET' && pr) {
      const rows = await asUser(sess, (q) => provisionIn(q).receipts(sess.account_id, pr[1]!));
      rec(`FIN2     receipts ${pr[1]!.slice(0, 8)} -> ${rows.length}`);
      json(res, 200, { count: rows.length, receipts: rows });
      return true;
    }

    const po = P_ONE.exec(path);
    if (req.method === 'GET' && po) {
      const entry = await asUser(sess, (q) => provisionIn(q).get(sess.account_id, po[1]!));
      rec(`FIN2     provision ${entry.invoice_number} ${entry.submission_status} outstanding=${rupees(entry.outstanding_paise)}`);
      json(res, 200, { entry });
      return true;
    }

    const pa = P_ACTION.exec(path);
    if (req.method === 'POST' && pa) {
      const b = JSON.parse((await readBody(req)) || '{}');
      const invoiceId = pa[1]!, action = pa[2]!;
      const out = await asUser(sess, (q) => {
        const svc = provisionIn(q);
        const base = { accountId: sess.account_id, invoiceId };
        switch (action) {
          case 'submit':
            return svc.recordSubmission({ ...base,
              ...(b.submission_date ? { submissionDate: String(b.submission_date) } : {}),
              ...(b.reference ? { reference: String(b.reference) } : {}),
              ...(b.notes ? { notes: String(b.notes) } : {}) });
          case 'courier':
            return svc.recordCourier({ ...base,
              ...(b.courier_date ? { courierDate: String(b.courier_date) } : {}),
              ...(b.vendor ? { vendor: String(b.vendor) } : {}),
              ...(b.reference ? { reference: String(b.reference) } : {}),
              ...(b.notes ? { notes: String(b.notes) } : {}) });
          case 'receipt':
          case 'reverse-receipt': {
            const args = { ...base, amountPaise: Number(b.amount_paise), method: String(b.method ?? 'other') as any,
              ...(b.receipt_date ? { receiptDate: String(b.receipt_date) } : {}),
              ...(b.reference ? { reference: String(b.reference) } : {}),
              ...(b.remarks ? { remarks: String(b.remarks) } : {}),
              ...(b.correlation_id ? { correlationId: String(b.correlation_id) } : {}) };
            return action === 'receipt' ? svc.recordReceipt(args) : svc.reverseReceipt(args);
          }
          default:
            return svc.setNotes(sess.account_id, invoiceId, String(b.notes ?? ''));
        }
      });
      const entry: any = (out as any).entry ?? out;
      rec(`FIN2     ${action.toUpperCase().padEnd(16)} ${entry.invoice_number} -> ${entry.submission_status} paid=${rupees(entry.paid_paise)} outstanding=${rupees(entry.outstanding_paise)}`);
      json(res, 200, out);
      return true;
    }

    /* ══════════════════════════════════════════════════ FIN-1B · credit notes */
    const cr = CREDITABLE.exec(path);
    if (req.method === 'GET' && cr) {
      const out = await asUser(sess, (q) => creditIn(q).creditable(sess.account_id, cr[1]!));
      rec(`FIN2     creditable ${out.invoice.invoice_number} remaining=${rupees(out.invoice.remaining_paise)} over ${out.lines.length} line(s)`);
      json(res, 200, out);
      return true;
    }

    if (req.method === 'GET' && path === '/fin/credit-notes') {
      const f = {
        ...(url.searchParams.get('customer') ? { customerId: url.searchParams.get('customer')! } : {}),
        ...(url.searchParams.get('invoice') ? { invoiceId: url.searchParams.get('invoice')! } : {}),
        ...(url.searchParams.get('status') ? { status: url.searchParams.get('status')! } : {}),
      };
      const rows = await asUser(sess, (q) => creditIn(q).list(sess.account_id, f));
      rec(`FIN2     credit-notes ${JSON.stringify(f)} -> ${rows.length}`);
      json(res, 200, { count: rows.length, credit_notes: rows });
      return true;
    }

    if (req.method === 'POST' && path === '/fin/credit-notes') {
      const b = JSON.parse((await readBody(req)) || '{}');
      const cn = await asUser(sess, (q) => {
        const svc = creditIn(q);
        const base = { accountId: sess.account_id, customerInvoiceId: String(b.invoice_id),
          reasonCode: String(b.reason_code ?? 'other') as any,
          ...(b.reason ? { reason: String(b.reason) } : {}),
          ...(b.correlation_id ? { correlationId: String(b.correlation_id) } : {}) };
        if (b.scope === 'partial' || Array.isArray(b.lines)) {
          return svc.generatePartial({ ...base, lines: (b.lines ?? []).map((l: any) => ({
            invoiceLineId: String(l.invoice_line_id), taxablePaise: Number(l.taxable_paise) })) });
        }
        return svc.generateFull(base);
      });
      rec(`FIN2     CN DRAFT ${String(cn.id).slice(0, 8)} ${cn.scope} against ${cn.against_invoice_number} ${cn.gst_type} grand=${cn.grand_total_paise}p`);
      json(res, 201, { credit_note: cn });
      return true;
    }

    const cp = CN_PRINT.exec(path);
    if (req.method === 'GET' && cp) {
      const model = await asUser(sess, (q) => creditIn(q).printModel(sess.account_id, cp[1]!));
      rec(`FIN2     CN print-model ${model.credit_note.number ?? 'draft'} ${model.totals.display.grand_total} warnings=${model.warnings.length}`);
      json(res, 200, model);
      return true;
    }

    const cv = CN_PREVIEW.exec(path);
    if (req.method === 'GET' && cv) {
      const out = await asUser(sess, (q) => docsIn(q).previewCreditNote(sess.account_id, cv[1]!));
      rec(`FIN2     CN preview ${out.credit_note_number ?? 'draft'} ${out.status} verified=${out.identifiers_verified} ${Buffer.byteLength(out.html)} bytes`);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(out.html) });
      res.end(out.html);
      return true;
    }

    const co = CN_ONE.exec(path);
    if (req.method === 'GET' && co) {
      const cn = await asUser(sess, (q) => creditIn(q).get(sess.account_id, co[1]!));
      rec(`FIN2     CN ${cn.credit_note_number ?? '(draft)'} ${cn.status} ${cn.lines.length} line(s)`);
      json(res, 200, { credit_note: cn });
      return true;
    }

    const ca = CN_ACTION.exec(path);
    if (req.method === 'POST' && ca) {
      const b = JSON.parse((await readBody(req)) || '{}');
      const id = ca[1]!, action = ca[2]!;
      if (action === 'document') {
        const docs = await asUser(sess, (q) => docsIn(q).generateCreditNote(sess.account_id, id));
        rec(`FIN2     CN DOCUMENT ${docs[0]?.document_number ?? '?'} -> ${docs.length} cop${docs.length === 1 ? 'y' : 'ies'}`);
        json(res, 201, { documents: docs });
        return true;
      }
      if (action === 'cancel') {
        const cn = await asUser(sess, (q) => creditIn(q).cancelDraft(sess.account_id, id, String(b.reason ?? 'no reason given')));
        rec(`FIN2     CN CANCEL ${String(id).slice(0, 8)} -> ${cn.status}`);
        json(res, 200, { credit_note: cn });
        return true;
      }
      const out = await asUser(sess, (q) => creditIn(q).issue({ accountId: sess.account_id, creditNoteId: id,
        ...(b.credit_note_date ? { creditNoteDate: String(b.credit_note_date) } : {}),
        ...(b.correlation_id ? { correlationId: String(b.correlation_id) } : {}) }));
      rec(`FIN2     CN ISSUE  ${out.credit_note.credit_note_number} ${out.credit_note.scope} grand=${out.credit_note.grand_total_paise}p `
        + `po_restored=${out.drawdown_reversal ? out.drawdown_reversal.reversed_paise + 'p balance=' + out.drawdown_reversal.balance_after_paise + 'p' : 'none'} `
        + `documents_withdrawn=${out.documents_withdrawn} lrs_released=${out.lrs_released.length}`);
      json(res, 200, out);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`FIN2     ${req.method} ${path} -> ${code} ${e.name ?? e.code}: ${String(e.message).slice(0, 110)}`);
    json(res, code, { error: e.name ?? e.code, message: e.message, ...(e.issues ? { issues: e.issues } : {}) });
    return true;
  }
};
