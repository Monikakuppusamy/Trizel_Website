/**
 * TRZ-DOC lane routes · producing and serving the three documents the portal used to apologise for.
 *
 *   POST /doc/lr/:lrId                       render + store the lorry receipt for one LR
 *   POST /doc/mawb/:lrId                     render + store Trizel's air waybill record for one LR
 *   POST /doc/invoices/:invoiceId            render + store the tax invoice, one copy per LR covered
 *   GET  /doc/invoices/:invoiceId/preview    the tax invoice as HTML, NOT stored (drafts, ops review)
 *   POST /doc/backfill                       every visible LR that has no receipt yet, in one call
 *   POST /doc/upload                         AT-SVC-014 · take a file in, bound to a parent LR
 *   GET  /doc/lr/:lrId/documents             what is held against one LR (the ops screens' list)
 *   GET  /doc/documents/:id/file             the bytes, for an LSP session
 *
 * Every access runs inside asUser(sess, ...) as the caller's own authenticated session, so RLS
 * decides what can be rendered: an operator who cannot see an LR gets a 404 from the SELECT, not a
 * document. There is no service-role path in this file.
 *
 * THE CUSTOMER DOES NOT COME THROUGH HERE. A customer's session holds no role on the LSP account and
 * so cannot read public.lr_documents at all. Their route is unchanged — GET /portal/documents/:id/file
 * through public.portal_document_bytes (migration 035) — and it starts working for these three kinds
 * the moment bytes exist, because migration 037's trigger binds the projection row to them. That is
 * the whole reason the projection was not special-cased.
 *
 * Rendering a tax invoice needs invoices.view (invoiceService.printModel asserts it); rendering a
 * lorry receipt needs only sight of the LR. Two different permissions for two different documents,
 * which is why the finance seat and the operations seat are separate people in the seed.
 */
import type { LaneMount } from '../server';
import {
  createDocumentService, DocumentCollisionError, DocumentNotFoundError, DocumentTooLargeError,
  EmptyDocumentError, InvoiceCancelledError, InvoiceNotIssuedError, LrNotVisibleError,
  MAX_DOCUMENT_BYTES, NoMasterShipmentError, RecipientGstinMissingError, UnsupportedContentTypeError,
  UnsupportedUploadKindError,
} from '../../domain/src/documentService';
import { InvoiceNotFoundError, PermissionDeniedError } from '../../domain/src/invoiceService';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LR_GEN = new RegExp(`^/doc/lr/(${UUID})$`);
const LR_LIST = new RegExp(`^/doc/lr/(${UUID})/documents$`);
const MAWB_GEN = new RegExp(`^/doc/mawb/(${UUID})$`);
const INV_GEN = new RegExp(`^/doc/invoices/(${UUID})$`);
const INV_PREVIEW = new RegExp(`^/doc/invoices/(${UUID})/preview$`);
const DOC_FILE = new RegExp(`^/doc/documents/(${UUID})/file$`);

/**
 * AT-SVC-014 · the request-body ceiling, checked from content-length BEFORE a byte is read.
 *
 * server.ts's readBody accumulates the whole request into a string with no limit at all, so a
 * ceiling applied after the read has already spent the memory it exists to protect - the same shape
 * of defect as guarding the finished lr_documents row and not the staging buffer (migration 103).
 * base64 costs 4 bytes per 3, plus the JSON envelope; a request that DECLARES more than that cannot
 * be carrying a document this route would accept, whatever it actually contains.
 */
const MAX_UPLOAD_REQUEST_BYTES = Math.ceil(MAX_DOCUMENT_BYTES * 4 / 3) + 4096;

function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e instanceof LrNotVisibleError || e instanceof InvoiceNotFoundError || e instanceof DocumentNotFoundError) return 404;
  if (e instanceof NoMasterShipmentError || e instanceof InvoiceNotIssuedError || e instanceof InvoiceCancelledError) return 409;
  // The document's operation id is held by a row that is not that document. The request is well formed
  // and the caller is entitled to it; the state of the store is what refuses it, and a retry meets the
  // same refusal until the row in the way is removed or re-keyed (no route here does either). Nothing was written.
  // Since dom173 the database refuses to create such a row, so only a database that has not taken that migration yet can hold one.
  if (e instanceof DocumentCollisionError) return 409;
  // 422, not 500: the request is well formed and the caller is entitled to it, the DATA is not
  // invoiceable. AT-COM-001 — a tax invoice with no recipient GSTIN is refused, not rendered blank.
  if (e instanceof RecipientGstinMissingError) return 422;
  // AT-SVC-014. 413 and 415 are the codes a browser's upload widget already knows how to explain;
  // 422 for a kind, because the request is well formed and the caller is entitled to it - this
  // system simply does not accept a scan standing in for that kind of record.
  if (e instanceof DocumentTooLargeError) return 413;
  if (e instanceof UnsupportedContentTypeError) return 415;
  if (e instanceof UnsupportedUploadKindError || e instanceof EmptyDocumentError) return 422;
  /*
   * A row-level security refusal is a 403, not a 500.
   *
   * Found by reading migration 102's own grant census back against dom061 rather than by a test,
   * and it is not reachable from any demo login, which is why it is written down here as well as
   * asserted in migrations/tests/doc_access_inheritance.test.sql (GP-01):
   *   `documents.generate` is held by six roles. Five of them (lsp_accounts, lsp_operations_manager,
   *   lsp_account_manager, lsp_billing_specialist, lsp_owner) also hold a permission from migration
   *   064's money set, so they pass both the route's gate and the RLS gate on a tax-invoice upload.
   *   The sixth is `owner`, which dom061 deliberately does NOT give costs.view - a customer holds
   *   `owner` on their own account and AT-COM-017 requires costs.view to reach no customer-facing
   *   role. So a genuine account owner uploading a scanned tax invoice passes the route and is
   *   refused by the policy, and without this line that arrives as an unhandled 500.
   * Mapped by SQLSTATE rather than by re-listing the money permissions in TypeScript: a third copy
   * of that list is exactly what migration 102 refused to write.
   */
  if (e?.code === '42501') return 403;
  return null;
}

export const mountDoc: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/doc/')) return false;
  const svcIn = (q: (sql: string, p?: unknown[]) => Promise<{ rows: any[] }>) =>
    createDocumentService((sql, params) => q(sql, params));

  try {
    /* ── the lorry receipt ─────────────────────────────────────────────────── */
    const lg = LR_GEN.exec(url.pathname);
    if (req.method === 'POST' && lg) {
      const doc = await asUser(sess, (q) => svcIn(q).generateLorryReceipt(sess.account_id, lg[1]!));
      rec(`DOC      LR       ${doc.document_number} ${doc.byte_size}b ${doc.regenerated ? 'regenerated' : 'created'}${doc.identifiers_verified ? '' : ' · PLACEHOLDER IDENTIFIERS'}`);
      json(res, doc.regenerated ? 200 : 201, { document: doc });
      return true;
    }

    /* ── the air waybill record ────────────────────────────────────────────── */
    const mg = MAWB_GEN.exec(url.pathname);
    if (req.method === 'POST' && mg) {
      const doc = await asUser(sess, (q) => svcIn(q).generateAirWaybillCopy(sess.account_id, mg[1]!));
      rec(`DOC      MAWB     ${doc.document_number} for ${doc.lr_number} ${doc.byte_size}b ${doc.regenerated ? 'regenerated' : 'created'}`);
      json(res, doc.regenerated ? 200 : 201, { document: doc });
      return true;
    }

    /* ── the tax invoice ───────────────────────────────────────────────────── */
    const ip = INV_PREVIEW.exec(url.pathname);
    if (req.method === 'GET' && ip) {
      const out = await asUser(sess, (q) => svcIn(q).previewTaxInvoice(sess.account_id, ip[1]!));
      rec(`DOC      PREVIEW  invoice ${out.invoice_number ?? 'draft'} status=${out.status} (not stored)`);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(out.html) });
      res.end(out.html);
      return true;
    }
    const ig = INV_GEN.exec(url.pathname);
    if (req.method === 'POST' && ig) {
      const docs = await asUser(sess, (q) => svcIn(q).generateTaxInvoice(sess.account_id, ig[1]!));
      rec(`DOC      INVOICE  ${docs[0]?.document_number ?? '-'} -> ${docs.length} copy/copies (${docs.map((d) => d.lr_number).join(', ')})`);
      json(res, 201, { documents: docs });
      return true;
    }

    /* ── the whole tenant, in one call ─────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/doc/backfill') {
      const out = await asUser(sess, (q) => svcIn(q).backfill(sess.account_id));
      rec(`DOC      BACKFILL lr=${out.lr} mawb=${out.mawb} skipped=${out.skipped} collisions=${out.collisions.length}`
        + out.collisions.map((c) => ` [${c.kind} ${c.lr_number} held by ${c.held_kind ?? '?'} ${c.held_id ?? '?'}]`).join(''));
      json(res, 200, out);
      return true;
    }

    /* ── AT-SVC-014 · taking one IN ─────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/doc/upload') {
      const declared = Number(req.headers['content-length'] ?? 0);
      if (declared > MAX_UPLOAD_REQUEST_BYTES) {
        rec(`DOC      UPLOAD   refused before reading: content-length ${declared} > ${MAX_UPLOAD_REQUEST_BYTES}`);
        json(res, 413, { error: 'DocumentTooLargeError',
          message: `That request declares ${(declared / 1048576).toFixed(1)} MB. The document limit is ${MAX_DOCUMENT_BYTES / 1048576} MB.` });
        return true;
      }
      const body = JSON.parse(await readBody(req) || '{}');
      // Buffer.from(base64) is lenient: it discards anything outside the alphabet rather than
      // throwing, so a corrupt payload would be stored as a shorter, valid-looking document. The
      // round trip is what catches that, and it costs one re-encode of a file already in memory.
      const bytes = Buffer.from(String(body.bytes_base64 ?? ''), 'base64');
      if (String(body.bytes_base64 ?? '').replace(/=+$/, '') !== bytes.toString('base64').replace(/=+$/, '')) {
        rec(`DOC      UPLOAD   refused: bytes_base64 is not valid base64`);
        json(res, 422, { error: 'InvalidBase64Error', message: 'bytes_base64 is not valid base64. Nothing was stored.' });
        return true;
      }
      const doc = await asUser(sess, (q) => svcIn(q).upload(
        sess.account_id, String(body.house_record_id ?? ''), String(body.kind ?? ''),
        String(body.content_type ?? ''), bytes,
        { documentNumber: body.document_number ?? null, filename: body.filename ?? null }));
      rec(`DOC      UPLOAD   ${doc.kind} for ${doc.lr_number} ${doc.byte_size}b upload #${doc.upload_sequence}${doc.supersedes ? ` (stands in front of ${doc.supersedes.slice(0, 8)}, still retrievable)` : ''}`);
      json(res, 201, { document: doc });
      return true;
    }

    /* ── reading them back, LSP side ───────────────────────────────────────── */
    const ll = LR_LIST.exec(url.pathname);
    if (req.method === 'GET' && ll) {
      const documents = await asUser(sess, (q) => svcIn(q).list(sess.account_id, ll[1]!));
      rec(`DOC      list lr=${ll[1]!.slice(0, 8)} -> ${documents.length}`);
      json(res, 200, { count: documents.length, documents });
      return true;
    }
    const df = DOC_FILE.exec(url.pathname);
    if (req.method === 'GET' && df) {
      const doc = await asUser(sess, (q) => svcIn(q).fetch(sess.account_id, df[1]!));
      rec(`DOC      serve ${doc.kind} ${doc.document_number ?? ''} -> ${doc.byte_size} bytes`);
      res.writeHead(200, { 'content-type': doc.content_type, 'content-length': doc.byte_size });
      res.end(doc.bytes);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    const rls = e?.code === '42501';
    const name = rls ? 'PermissionDeniedError' : e.name;
    const message = rls
      ? 'Your role on this account may not file that kind of document. A tax invoice or credit note needs a finance permission as well as documents.generate.'
      : e.message;
    rec(`DOC      ${req.method} ${url.pathname} -> ${code} ${name}: ${String(message).slice(0, 90)}`);
    json(res, code, { error: name, message });
    return true;
  }
};
