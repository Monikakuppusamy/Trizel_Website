/**
 * TRZ-DOC · generating the three documents the customer portal has had to apologise for.
 *
 *   generateLorryReceipt(accountId, lrId)      the printable LR (docs/01 §6.2, proposal module 1)
 *   generateAirWaybillCopy(accountId, lrId)    Trizel's record of the MAWB, or the scan if one exists
 *   generateTaxInvoice(accountId, invoiceId)   invoiceService.printModel() rendered (docs/01 §14)
 *   previewTaxInvoice(accountId, invoiceId)    the same page WITHOUT storing it (drafts, ops review)
 *   backfill(accountId)                        every visible LR that has no receipt yet
 *
 * Contract as every other service in this package: an injected QueryRunner carrying the CALLER's
 * authenticated session, RLS in force, never service-role. Nothing here elevates: an operator who
 * cannot see an LR cannot render its lorry receipt, because the SELECT returns no row.
 *
 * THE INVOICE IS NOT REBUILT HERE. `invoiceService.printModel()` already assembles every mandatory
 * field of an Indian tax invoice, the SAC-and-rate tax summary, the total in words and the IRN-ready
 * payload, and it is covered by the FIN suite. This service calls it and renders it. A second
 * assembler for the same document is how two versions of one number start to disagree.
 *
 * STORAGE · one row per (house record, kind) in public.lr_documents, at a DETERMINISTIC operation_id
 * (UUIDv5 over a fixed namespace), upserted. Regenerating a lorry receipt after a weight correction
 * therefore REPLACES the bytes behind the customer's existing link instead of leaving the old bytes
 * in the table with nothing pointing at them. Migration 037 adds the UPDATE policy and grant that
 * makes the second write possible, and the trigger that makes the portal serve the result with no
 * special case.
 *
 * A CONSOLIDATED INVOICE renders one document per LR it covers. They are the same page — the invoice
 * is one document covering several shipments — but a customer reaches a document through a SHIPMENT
 * (public.portal_documents is keyed on portal_shipment_id), so each covered LR needs its own row.
 * The alternative, one row plus a lookup, would mean a special case in the portal door for exactly
 * one kind of document.
 *
 * A DRAFT INVOICE IS NEVER STORED. previewTaxInvoice will render one (with a DRAFT strip across it)
 * so finance can read it before issuing; generateTaxInvoice refuses, because a stored document is a
 * document a customer can download, and a customer must not download an invoice nobody has issued.
 */
import { createHash } from 'node:crypto';
import type { QueryRunner } from './spendAuthService';
import { createInvoiceService, PermissionDeniedError } from './invoiceService';
import { createCreditNoteService } from './creditNoteService';
import {
  DOCUMENT_CONTENT_TYPE, DOCUMENT_RENDER_VERSION, LR_STATUS_LABEL, MODE_LABEL, PAYMENT_LABEL,
  renderAirWaybillCopy, renderCreditNote, renderLorryReceipt, renderTaxInvoice,
  type AirWaybillModel, type CreditNoteHeader, type InvoicePrintModel, type LorryReceiptModel,
} from './documentRender';

/* ------------------------------------------------------------------ errors */
export class LrNotVisibleError extends Error {
  constructor(lrId: string) {
    super(`LR ${lrId} is not visible to your account.`);
    this.name = 'LrNotVisibleError';
  }
}
export class NoMasterShipmentError extends Error {
  constructor(public readonly lrNumber: string) {
    super(`LR ${lrNumber} has no master air waybill yet. An air waybill copy exists once the airport team assigns a MAWB.`);
    this.name = 'NoMasterShipmentError';
  }
}
export class InvoiceNotIssuedError extends Error {
  constructor(public readonly status: string) {
    super(`This invoice is ${status}. Only an issued invoice is stored as a downloadable document; use the preview to read a draft.`);
    this.name = 'InvoiceNotIssuedError';
  }
}
export class InvoiceCancelledError extends Error {
  constructor() {
    super('This invoice is cancelled. A cancelled invoice is not re-rendered.');
    this.name = 'InvoiceCancelledError';
  }
}
export class CreditNoteNotIssuedError extends Error {
  constructor(public readonly status: string) {
    super(`This credit note is ${status}. Only an issued credit note is stored as a downloadable document; use the preview to read a draft.`);
    this.name = 'CreditNoteNotIssuedError';
  }
}
export class CreditNoteCancelledError extends Error {
  constructor() { super('This credit note is cancelled. A cancelled credit note is not re-rendered.'); this.name = 'CreditNoteCancelledError'; }
}
export class DocumentNotFoundError extends Error {
  constructor() { super('Document not found or not visible to your account.'); this.name = 'DocumentNotFoundError'; }
}
/**
 * The row that holds a document's operation id, as the session that tried to store over it can read it.
 * Enough to find the row and to say what it is; never its bytes.
 */
export interface HeldDocument {
  readonly id: string;
  readonly kind: string;
  readonly origin: string;
  readonly house_record_id: string;
}
/** One document backfill() could not store because its slot is held by a row that is not that document. */
export interface BackfillCollision {
  readonly kind: DocumentKind;
  readonly lr_number: string;
  readonly operation_id: string;
  readonly held_id: string | null;
  readonly held_kind: string | null;
}
/**
 * A document's operation id is a function of what it is a document OF (documentOperationId), so anyone
 * who can see the lorry receipt can compute the id a tax invoice, a lorry receipt or an air waybill copy
 * will be stored at, and until dom173 could file a row of their own there first. store() replaces a row only
 * when that row IS the document being stored (same kind, same house record); when the id is held by anything
 * else it writes nothing and raises this, naming the document it could not store and the row in the way.
 * Before this, the upsert replaced whatever it found and left the row's kind alone, so the bytes of an invoice
 * ended up in a row of another kind that a driver could read.
 *
 * Since dom173 the database refuses to create such a row at all (lr_documents_generated_id_reserved: a
 * version-5 operation id is the generated document's own) and refuses to take the migration while one stands,
 * so this is what a database that has not taken dom173 yet still produces. It does not go away by itself. The row that holds the id stays, and every later
 * attempt to store that document raises this again until the row is given another operation id (ADR-014,
 * decision 3, which also gives the read-only query that lists them). Nothing in the application does that:
 * authenticated holds no DELETE on lr_documents (deliberately) and no route re-keys a row, although an UPDATE
 * of the operation id is open, as for any column, to a seat that can see the row and reaches the table
 * directly. That is the point: the alternative is to keep the wrong bytes in the wrong row without a word.
 */
export class DocumentCollisionError extends Error {
  constructor(
    public readonly kind: DocumentKind,
    public readonly documentNumber: string,
    public readonly lrNumber: string,
    public readonly operationId: string,
    public readonly held: HeldDocument | null,
  ) {
    super(`${kind} ${documentNumber} for LR ${lrNumber} was not stored: its operation id ${operationId} is held by `
      + (held
        ? `document ${held.id} (kind ${held.kind}, ${held.origin}, filed against house record ${held.house_record_id})`
        : 'a row this session cannot read')
      + ', which is not that document. Nothing was written. No route in the application clears it: until that row '
      + 'is removed or given another operation id, this document cannot be stored.');
    this.name = 'DocumentCollisionError';
  }
}
/**
 * AT-COM-001 · a tax invoice with no recipient GSTIN is not a tax invoice.
 *
 * Until wave 7 this condition produced a WARNING on the print model and a rendered document with an
 * empty "GSTIN" field beside the customer's name — a statutory document missing a statutory
 * identifier, stored in lr_documents and downloadable by the customer. Warnings are read by whoever
 * chooses to read them; a thrown error is read by everyone. The recipient block now comes from
 * `public.customer_tax_identities` (migration dom070), so "missing" means a real, checkable state:
 * the customer has no tax identity row, or has one carrying no GSTIN because it is not registered.
 */
export class RecipientGstinMissingError extends Error {
  constructor(public readonly customerCode: string | null, public readonly invoiceNumber: string | null) {
    super(`No recipient GSTIN on file for customer ${customerCode ?? '(unknown)'}${invoiceNumber ? ` (invoice ${invoiceNumber})` : ''}. `
      + 'A tax invoice cannot be issued without one. Record the customer\'s GSTIN, PAN, billing address and state of supply '
      + '(public.customer_tax_identities) and generate again.');
    this.name = 'RecipientGstinMissingError';
  }
}

/**
 * The one check that stands between a missing GSTIN and a stored statutory document. Applied to the
 * PREVIEW as well as to the stored copy: a draft with no recipient GSTIN is not a document finance
 * should be looking at and calling a tax invoice, it is a data-entry task.
 */
function assertRecipientIsTaxable(pm: InvoicePrintModel): void {
  if (!pm.recipient.gstin) throw new RecipientGstinMissingError(pm.recipient.customer_code, pm.invoice.number);
}

/** The credit-note header the shared invoice template needs, out of the credit note's print model. */
function creditNoteHeader(pm: any): CreditNoteHeader {
  return {
    number: pm.credit_note.number, date: pm.credit_note.date, financial_year: pm.credit_note.financial_year,
    scope: pm.credit_note.scope, reason_code: pm.credit_note.reason_code, reason: pm.credit_note.reason,
    against_invoice_number: pm.credit_note.against_invoice_number,
    against_invoice_date: pm.credit_note.against_invoice_date,
    issued: pm.credit_note.status === 'issued',
  };
}

/* ---------------------------------------------------------------- uploads */
/**
 * AT-SVC-014 · the upload half of the document store.
 *
 * ADR-014 recorded that the domestic module was generation-first and had NO upload route: the
 * schema, the precedence rule ("an uploaded document outranks a generated one of the same kind",
 * migration 037) and the pgTAP fixtures for a scanned copy all existed, and the HTTP door did not.
 * AT-SVC-012 §6.3 named that door as the trigger to re-read its own recommendation. It is written
 * here rather than in a new service because a document is a document: the same table, the same
 * inheritance policies (migration 102), the same list and fetch on the way out.
 *
 * THE FOUR KINDS ARE THE FOUR THE PROPOSAL PROMISES THE CUSTOMER (docs/15 row P3): the lorry
 * receipt, the master air waybill, the tax invoice and the POD. `credit_note` and `signature` are
 * deliberately NOT uploadable — a credit note is an instrument this system ISSUES and a signature is
 * captured by a handset, so accepting either as a file would let a scan stand in for a record that
 * has to be generated to exist.
 */
export type UploadKind = 'lr' | 'mawb' | 'tax_invoice' | 'pod_photo';
export const UPLOADABLE_KINDS: ReadonlyArray<UploadKind> = ['lr', 'mawb', 'tax_invoice', 'pod_photo'];

/** documents.generate, held by six roles, all inside the carrier. The census is in migration 103. */
export const UPLOAD_PERMISSIONS = ['documents.generate'] as const;

/**
 * 20 MiB and these nine types are `storage.buckets` id='shipment-documents' (the platform's own
 * bucket) plus text/html, which is what documentRender.ts produces. Restated here so the API can
 * answer 413/415 with a sentence instead of letting a CHECK constraint surface as a 500; migration
 * 103 carries the same two limits as the constraint that actually enforces them. Both, deliberately:
 * the API refusal is the one a person reads, the constraint is the one that cannot be bypassed.
 */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const UPLOAD_CONTENT_TYPES: ReadonlyArray<string> = [
  'text/html',
  'application/pdf', 'image/jpeg', 'image/png', 'image/tiff',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
];
/** 'IMAGE/JPEG' and 'text/html; charset=utf-8' are the same two types the CHECK normalises. */
export const normaliseContentType = (ct: string): string => ct.split(';')[0]!.trim().toLowerCase();

export class UnsupportedUploadKindError extends Error {
  constructor(public readonly kind: string) {
    super(`'${kind}' is not a kind of document that can be uploaded. Upload one of: ${UPLOADABLE_KINDS.join(', ')}.`);
    this.name = 'UnsupportedUploadKindError';
  }
}
export class UnsupportedContentTypeError extends Error {
  constructor(public readonly contentType: string) {
    super(`Files of type '${contentType}' are not accepted. Accepted: ${UPLOAD_CONTENT_TYPES.join(', ')}.`);
    this.name = 'UnsupportedContentTypeError';
  }
}
export class DocumentTooLargeError extends Error {
  constructor(public readonly byteSize: number) {
    super(`That file is ${(byteSize / 1048576).toFixed(1)} MB. The limit is ${MAX_DOCUMENT_BYTES / 1048576} MB, the same limit the platform's document bucket carries.`);
    this.name = 'DocumentTooLargeError';
  }
}
export class EmptyDocumentError extends Error {
  constructor() { super('That file is empty. A document with no bytes is not a document.'); this.name = 'EmptyDocumentError'; }
}

export interface UploadedDocument {
  readonly id: string;
  readonly operation_id: string;
  readonly kind: UploadKind;
  readonly house_record_id: string;
  readonly lr_number: string;
  readonly document_number: string | null;
  readonly content_type: string;
  readonly byte_size: number;
  readonly origin: 'uploaded';
  readonly filename: string | null;
  /** Always null for a desk upload. Present only on a document a handset produced. */
  readonly device_id: string | null;
  /** How many uploads of this kind now stand against this LR, this one included. */
  readonly upload_sequence: number;
  /** The upload of the same kind this one now stands in front of, still retrievable by its id. */
  readonly supersedes: string | null;
}

/* ------------------------------------------------------ deterministic ids */

/**
 * The namespace that makes a document's operation_id a FUNCTION of what it is a document OF.
 * Fixed forever: change it and every existing document orphans itself on the next regeneration.
 */
const DOC_NAMESPACE = '7f3b2a10-9c41-5d68-b2e7-0a6c4d1f8e23';

/** RFC 4122 v5 (SHA-1 over namespace + name). Ten lines rather than a dependency. */
export function uuidv5(namespace: string, name: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  if (ns.length !== 16) throw new Error(`uuidv5: bad namespace ${namespace}`);
  const h = createHash('sha1').update(Buffer.concat([ns, Buffer.from(name, 'utf8')])).digest();
  const b = Buffer.from(h.subarray(0, 16));
  b[6] = (b[6]! & 0x0f) | 0x50;          // version 5
  b[8] = (b[8]! & 0x3f) | 0x80;          // RFC 4122 variant
  const s = b.toString('hex');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export type DocumentKind = 'lr' | 'mawb' | 'tax_invoice' | 'credit_note';

/** A uuid as Postgres reads one: 32 hex digits in groups of four, a hyphen optional between groups, the whole in braces or not. */
const UUID_BODY = '[0-9a-f]{4}(?:-?[0-9a-f]{4}){7}';
const UUID_AS_POSTGRES_READS_IT = new RegExp(`^(?:${UUID_BODY}|\\{${UUID_BODY}\\})$`, 'i');

/**
 * A uuid as Postgres prints it: lower case, hyphenated 8-4-4-4-12, no braces. Anything Postgres would not read as a uuid comes
 * back as it was, because the statement that uses it will be refused by the database with its own error.
 */
function canonicalUuid(id: string): string {
  if (!UUID_AS_POSTGRES_READS_IT.test(id)) return id;
  const h = id.replace(/[{}-]/g, '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The one place a document's identity is decided. `lr` and `mawb` are one per LR; `tax_invoice` is
 *  one per LR too, so re-invoicing an LR after a full credit note replaces the copy the customer
 *  holds. `credit_note` takes a DISCRIMINATOR — its own number — because one LR can accumulate
 *  several credit notes over time and each is its own statutory document; without it the second
 *  would overwrite the first at the same deterministic id. The two-argument form is byte-identical
 *  to what it produced before, so every document TRZ-DOC already stored keeps its id.
 *
 *  The house record is named by the text Postgres prints for its id (canonicalUuid), whatever spelling the caller holds. The
 *  CHECK dom173 puts on lr_documents computes the same id from the stored column, which is that text, so the two cannot
 *  disagree about one document; for an id spelled the way the database prints it, which is every caller today, this is the
 *  identity function and no stored id moves. */
export const documentOperationId = (kind: DocumentKind, houseRecordId: string, discriminator?: string): string => {
  // The CHECK appends a number for a credit note and never for any other kind, and a credit note with no number computes no id
  // there. An id made any other way here would be refused by the database as HTTP 500, so it is refused here, by name.
  if (kind === 'credit_note' && !discriminator) {
    throw new Error('documentOperationId: a credit note is named by its number, and none was given');
  }
  if (kind !== 'credit_note' && discriminator !== undefined) {
    throw new Error(`documentOperationId: only a credit note takes a number in its id, and a ${kind} was given one`);
  }
  const house = canonicalUuid(houseRecordId);
  return uuidv5(DOC_NAMESPACE, discriminator ? `${kind}:${house}:${discriminator}` : `${kind}:${house}`);
};

/**
 * Whether an operation id lies in the space reserved for generated documents: a version-5 UUID, which is the only version
 * documentOperationId makes. dom173 reserves that space in the database (lr_documents_generated_id_reserved: a version-5
 * operation id is held by the generated document it names and by nothing else), so a writer that files a row at a client-chosen
 * operation id can ask first and answer with a refusal it can word, instead of the CHECK's error. POST /photos/chunk is that
 * writer. A client that makes its own ids makes version 4 (the handset's generator, crypto.randomUUID in every test here), so
 * refusing version 5 refuses none of them. The database is the floor and this is the early, readable no: the spellings are the
 * ones Postgres reads (case, braces, hyphens), because the database reads the id after the cast and so must this.
 */
export function isGeneratedDocumentId(operationId: string): boolean {
  if (!UUID_AS_POSTGRES_READS_IT.test(operationId)) return false;
  return operationId.replace(/[{}-]/g, '')[12] === '5';
}

/* ------------------------------------------------------------------ labels */

// The words a document uses live with the templates (documentRender.ts); re-exported here so a
// caller assembling a model imports one thing.
export { LR_STATUS_LABEL, MODE_LABEL, PAYMENT_LABEL } from './documentRender';

/**
 * Whether the holder of this piece of paper is entitled to see what the shipment costs.
 *
 * On a TO PAY consignment the consignee settles the freight on delivery, so the amounts must be on
 * the receipt they are handed — that is what the column is for. On a PREPAID or TO BE BILLED
 * consignment the money is between the carrier and the account holder, and the receipt travels with
 * the goods to a consignee who is not a party to it. Printing a price there is a commercial leak of
 * the same family as CONF-07, so the section states the payment term instead of the number.
 *
 * Buy-side costs are absent in EVERY mode: no model in documentRender.ts has a field for one.
 */
export function chargeVisibility(paymentMode: string, lineCount: number): { visible: boolean; statement: string } {
  if (paymentMode === 'to_pay') {
    return lineCount > 0
      ? { visible: true, statement: 'To pay · collectable from the consignee on delivery.' }
      : { visible: false, statement: 'To pay · charges have not been priced on this LR yet. The amount collectable on delivery will be confirmed by the branch.' };
  }
  if (paymentMode === 'to_be_billed') {
    return { visible: false, statement: 'To be billed · charges are raised on the tax invoice against this consignment and are not printed here.' };
  }
  return { visible: false, statement: 'Freight prepaid · charges are settled by the account holder and are not printed on this receipt.' };
}

/**
 * What the Insurance field says on an LR with no cover recorded (docs/01 §6.2 section 8). The LR is
 * handed to the consignor, the driver and the consignee, so it carries no internal reference (#437).
 */
export const NOT_INSURED_STATEMENT = 'Not insured · no insurance cover recorded on this LR.';

/* ------------------------------------------------------------------ shapes */

export interface StoredDocument {
  readonly id: string;
  readonly operation_id: string;
  readonly kind: DocumentKind;
  readonly house_record_id: string;
  readonly lr_number: string;
  readonly document_number: string;
  readonly content_type: string;
  readonly byte_size: number;
  readonly render_version: string;
  readonly regenerated: boolean;
  readonly identifiers_verified: boolean;
}

/**
 * What public.trz_supplier_identity(account) returns (migration 076). `show_placeholder_banner` is
 * the field this module acts on; the rest is the letterhead.
 */
export interface SupplierIdentity {
  readonly legal_name: string | null;
  readonly address: string | null;
  readonly city: string | null;
  readonly pin: string | null;
  readonly state: string | null;
  readonly gstin: string | null;
  readonly pan: string | null;
  readonly cin: string | null;
  readonly lut_number: string | null;
  readonly email: string | null;
  readonly bank_details: string | null;
  readonly is_configured: boolean;
  readonly identifiers_verified: boolean;
  /** Which of gstin/pan/cin/legal_name still carry the value recorded as the placeholder. */
  readonly placeholder_fields: ReadonlyArray<string>;
  readonly is_placeholder: boolean;
  /** (not identifiers_verified) OR is_placeholder. Neither half alone clears the red strip. */
  readonly show_placeholder_banner: boolean;
  readonly swap_point: string;
}

const IST_TS = `'DD-MM-YYYY HH24:MI'`;
const ist = (col: string, alias: string) => `to_char(${col} at time zone 'Asia/Kolkata', ${IST_TS}) as ${alias}`;
const isoDay = (col: string, alias: string) => `to_char(${col}, 'YYYY-MM-DD') as ${alias}`;

/* ═══════════════════════════════════════════════════════════════ the service */

export function createDocumentService(run: QueryRunner) {
  const invoices = createInvoiceService(run);
  const creditNotes = createCreditNoteService(run);

  /**
   * AT-SVC-014 · the upload gate. Asked through public.has_permission, the platform's own resolver,
   * exactly as invoiceService.assertPermission does — one answer to "may this user do that", not a
   * second one written here. Migration 103 registers the same permission against POST /doc/upload
   * and asserts at APPLY time that no role outside the carrier's desk holds it.
   */
  async function assertCanUpload(accountId: string): Promise<void> {
    const r = await run(
      `select bool_or(public.has_permission((select auth.uid()), $1::uuid, p::public.app_permissions)) as ok
         from unnest($2::text[]) as p`,
      [accountId, [...UPLOAD_PERMISSIONS]]);
    if (!r.rows[0]?.ok) throw new PermissionDeniedError(UPLOAD_PERMISSIONS);
  }

  const nowIst = async (): Promise<string> =>
    (await run(`select to_char(now() at time zone 'Asia/Kolkata', ${IST_TS}) as t`, [])).rows[0].t as string;

  /**
   * TRZ-CFG · AT-PLTX-008. The supplier block and the banner verdict, in ONE call to
   * public.trz_supplier_identity (migration 076), which replaced a raw query listing eight
   * `supplier.*` key names as string literals in this file - a second, silent registry of what a
   * letterhead is made of, drifting from the one in finConfig.ts.
   */
  const supplierIdentity = async (accountId: string): Promise<SupplierIdentity> =>
    (await run(`select public.trz_supplier_identity($1::uuid) as r`, [accountId])).rows[0].r as SupplierIdentity;

  /**
   * "Verified" now means the document may drop the red strip, and it takes BOTH halves:
   *   supplier.identifiers_verified is true  AND  the stored identity is no longer the placeholder.
   *
   * It used to be the flag alone (documentConfig(run).get(DOC_KEYS.supplierIdentifiersVerified)),
   * which meant one boolean stood between a rendered tax invoice carrying the invented GSTIN
   * 33AAACB0000B1Z9 and a page with nothing on it to say so. The flag is still required - docConfig
   * argued correctly that a value match alone would pass the moment somebody typed a DIFFERENT
   * invented number - and migration 076 adds the half that was missing.
   */
  const identifiersVerified = async (accountId: string): Promise<boolean> =>
    !(await supplierIdentity(accountId)).show_placeholder_banner;

  /** The carrier's own block, from the supplier config the invoice already uses. */
  async function letterhead(accountId: string) {
    const s = await supplierIdentity(accountId);
    return {
      legal_name: s.legal_name, address: s.address, city: s.city,
      pin: s.pin, state: s.state, gstin: s.gstin,
      cin: s.cin, email: s.email,
    };
  }

  /** One LR with everything the nine sections need. Buy-side tables are not in this query. */
  async function lrRow(accountId: string, lrId: string) {
    const r = await run(
      `select hr.id, hr.lr_number, hr.status::text as status, hr.mode::text as mode, hr.payment_mode::text as payment_mode,
              ${isoDay('hr.lr_date', 'lr_date')}, ${isoDay('hr.pickup_date', 'pickup_date')},
              hr.consignor_name, hr.consignor_address, hr.consignor_pin, hr.consignor_gstin,
              hr.consignee_name, hr.consignee_address, hr.consignee_pin, hr.consignee_gstin,
              hr.declared_pieces, hr.gross_weight_declared, hr.gross_weight_actual, hr.airport_weight,
              hr.airline_confirmed_weight, hr.volumetric_weight, hr.chargeable_weight, hr.commodity,
              hr.sfr_number, hr.origin_state, hr.destination_state, hr.recipient_name, hr.master_shipment_id,
              hr.insured, hr.insurer_name, hr.insurance_policy_number, hr.insured_value_paise,
              ${ist('hr.created_at', 'created_at_ist')}, ${ist('hr.picked_up_at', 'picked_up_at_ist')},
              ${ist('hr.delivered_at', 'delivered_at_ist')}, ${ist('hr.pod_received_at', 'pod_received_at_ist')},
              ol.location_code as origin_code, ol.city_name as origin_city,
              dl.location_code as destination_code, dl.city_name as destination_city,
              veh.vehicle_number, drv.full_name as driver_name, drv.phone as driver_phone,
              ms.mawb_number, ms.flight_number, ${ist('ms.mawb_assigned_at', 'mawb_assigned_at_ist')},
              ${ist('ms.etd', 'etd_ist')}, ${ist('ms.atd', 'atd_ist')}, ${ist('ms.eta', 'eta_ist')}, ${ist('ms.ata', 'ata_ist')},
              mol.location_code as ms_origin_code, mol.city_name as ms_origin_city,
              mdl.location_code as ms_destination_code, mdl.city_name as ms_destination_city,
              car.carrier_name as airline, car.carrier_code as airline_code,
              cr.customer_name as billing_customer_name, cr.customer_code as billing_customer_code
         from public.house_records hr
         left join public.locations ol  on ol.id  = hr.origin_location_id
         left join public.locations dl  on dl.id  = hr.destination_location_id
         left join public.vehicles veh  on veh.id = hr.vehicle_id
         left join public.drivers drv   on drv.id = hr.driver_id
         left join public.master_shipments ms on ms.id = hr.master_shipment_id
         left join public.locations mol on mol.id = ms.origin_location_id
         left join public.locations mdl on mdl.id = ms.destination_location_id
         left join public.carriers car  on car.id = ms.carrier_id
         left join public.customer_relationships cr on cr.id = hr.billing_customer_id
        where hr.id = $1 and hr.account_id = $2`, [lrId, accountId]);
    if (!r.rows[0]) throw new LrNotVisibleError(lrId);
    return r.rows[0];
  }

  const svc = {
    /* ───────────────────────────────────────────── the lorry receipt (P3, module 1) */

    async lorryReceiptModel(accountId: string, lrId: string): Promise<LorryReceiptModel> {
      const hr = await lrRow(accountId, lrId);
      // Serial, deliberately: one QueryRunner is one session, and a runner that sets claims and
      // takes a savepoint per statement (every caller in this repo does) cannot be driven in parallel.
      const packages = await run(
        `select pieces, length_cm, breadth_cm, height_cm, packaging from public.lr_packages
          where account_id = $1 and house_record_id = $2 order by created_at, id`, [accountId, lrId]);
      const refs = await run(
        `select customer_invoice_number, e_way_bill_number, part_numbers, quantities from public.lr_customer_refs
          where account_id = $1 and house_record_id = $2 order by captured_at, id`, [accountId, lrId]);
      const charges = await run(
        `select line_no, charge_code, description, sac_code, is_disbursement, quantity, unit, rate_paise, amount_paise
           from public.lr_charge_lines where account_id = $1 and house_record_id = $2 order by line_no`, [accountId, lrId]);
      // docs/01 §6.2 section 1 asks for "created by": the LR_CREATED actor, named as the staff
      // member the account knows rather than as a uuid.
      const createdBy = await run(
        `select coalesce(fp.display_name, a.name) as who
           from public.domain_events e
           left join public.field_personas fp on fp.user_id = e.actor_user_id and fp.account_id = e.account_id
           left join public.accounts a on a.id = e.actor_user_id
          where e.account_id = $1 and e.entity_type = 'lr' and e.entity_id = $2 and e.event_type = 'LR_CREATED'
          order by e.id asc limit 1`, [accountId, lrId]);
      const carrier = await letterhead(accountId);
      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();

      const lines = charges.rows.map((l: any) => ({
        line_no: Number(l.line_no), charge_code: l.charge_code, description: l.description, sac_code: l.sac_code,
        is_disbursement: !!l.is_disbursement, quantity: Number(l.quantity), unit: l.unit,
        rate_paise: Number(l.rate_paise), amount_paise: Number(l.amount_paise),
      }));
      const vis = chargeVisibility(hr.payment_mode, lines.length);

      return {
        carrier,
        identifiers_verified: verified,
        header: {
          lr_number: hr.lr_number, lr_date: hr.lr_date, status: hr.status,
          status_label: LR_STATUS_LABEL[hr.status] ?? hr.status,
          mode: hr.mode, mode_label: MODE_LABEL[hr.mode] ?? hr.mode,
          payment_mode: hr.payment_mode, payment_mode_label: PAYMENT_LABEL[hr.payment_mode] ?? hr.payment_mode,
          created_at_ist: hr.created_at_ist, created_by: createdBy.rows[0]?.who ?? null,
          branch: hr.lr_number?.split('/')?.[1] ?? null,
        },
        billing_customer: hr.billing_customer_name
          ? { name: hr.billing_customer_name, code: hr.billing_customer_code }
          : null,
        consignor: { name: hr.consignor_name, address: hr.consignor_address, pin: hr.consignor_pin, gstin: hr.consignor_gstin },
        consignee: { name: hr.consignee_name, address: hr.consignee_address, pin: hr.consignee_pin, gstin: hr.consignee_gstin },
        cargo: {
          declared_pieces: hr.declared_pieces === null ? null : Number(hr.declared_pieces),
          gross_weight_declared: hr.gross_weight_declared, gross_weight_actual: hr.gross_weight_actual,
          airport_weight: hr.airport_weight, airline_confirmed_weight: hr.airline_confirmed_weight,
          volumetric_weight: hr.volumetric_weight, chargeable_weight: hr.chargeable_weight,
          commodity: hr.commodity,
          packages: packages.rows.map((p: any) => ({
            pieces: p.pieces === null ? null : Number(p.pieces),
            length_cm: p.length_cm, breadth_cm: p.breadth_cm, height_cm: p.height_cm, packaging: p.packaging,
          })),
        },
        references: refs.rows.map((r: any) => ({
          customer_invoice_number: r.customer_invoice_number, e_way_bill_number: r.e_way_bill_number,
          part_numbers: r.part_numbers ?? [], quantities: (r.quantities ?? []).map(Number),
        })),
        transport: {
          origin_city: hr.origin_city, origin_code: hr.origin_code, origin_state: hr.origin_state,
          destination_city: hr.destination_city, destination_code: hr.destination_code, destination_state: hr.destination_state,
          airline: hr.airline, flight_number: hr.flight_number, mawb_number: hr.mawb_number,
          vehicle_number: hr.vehicle_number, driver_name: hr.driver_name, driver_phone: hr.driver_phone,
          pickup_date: hr.pickup_date, picked_up_at_ist: hr.picked_up_at_ist,
          delivered_at_ist: hr.delivered_at_ist, recipient_name: hr.recipient_name,
          pod_received_at_ist: hr.pod_received_at_ist,
        },
        charges: { visible: vis.visible, statement: vis.statement, lines, total_paise: lines.reduce((s, l) => s + l.amount_paise, 0) },
        flags: { sfr_number: hr.sfr_number },
        insurance: hr.insured
          ? {
              captured: true,
              statement: null,
              insurer_name: hr.insurer_name,
              policy_number: hr.insurance_policy_number,
              insured_value_paise: hr.insured_value_paise === null ? null : Number(hr.insured_value_paise),
            }
          : {
              captured: false,
              statement: NOT_INSURED_STATEMENT,
              insurer_name: null,
              policy_number: null,
              insured_value_paise: null,
            },
        generated_at_ist: generatedAt,
      };
    },

    async generateLorryReceipt(accountId: string, lrId: string): Promise<StoredDocument> {
      const model = await svc.lorryReceiptModel(accountId, lrId);
      return store(accountId, lrId, 'lr', model.header.lr_number, model.header.lr_number,
        renderLorryReceipt(model), null, model.identifiers_verified);
    },

    /* ───────────────────────────────────────────────── the air waybill copy (P3) */

    async airWaybillModel(accountId: string, lrId: string): Promise<AirWaybillModel> {
      const hr = await lrRow(accountId, lrId);
      if (!hr.mawb_number) throw new NoMasterShipmentError(hr.lr_number);
      const carrier = await letterhead(accountId);
      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();
      return {
        carrier,
        identifiers_verified: verified,
        mawb_number: hr.mawb_number,
        airline: hr.airline, airline_code: hr.airline_code, flight_number: hr.flight_number,
        origin_city: hr.ms_origin_city ?? hr.origin_city, origin_code: hr.ms_origin_code ?? hr.origin_code,
        destination_city: hr.ms_destination_city ?? hr.destination_city, destination_code: hr.ms_destination_code ?? hr.destination_code,
        etd_ist: hr.etd_ist, atd_ist: hr.atd_ist, eta_ist: hr.eta_ist, ata_ist: hr.ata_ist,
        mawb_assigned_at_ist: hr.mawb_assigned_at_ist,
        shipment: {
          lr_number: hr.lr_number, lr_date: hr.lr_date, mode_label: MODE_LABEL[hr.mode] ?? hr.mode,
          consignor_name: hr.consignor_name, consignee_name: hr.consignee_name,
          declared_pieces: hr.declared_pieces === null ? null : Number(hr.declared_pieces),
          commodity: hr.commodity,
          gross_weight_declared: hr.gross_weight_declared, gross_weight_actual: hr.gross_weight_actual,
          airline_confirmed_weight: hr.airline_confirmed_weight, chargeable_weight: hr.chargeable_weight,
        },
        generated_at_ist: generatedAt,
      };
    },

    async generateAirWaybillCopy(accountId: string, lrId: string): Promise<StoredDocument> {
      const model = await svc.airWaybillModel(accountId, lrId);
      return store(accountId, lrId, 'mawb', model.mawb_number, model.shipment.lr_number,
        renderAirWaybillCopy(model), null, model.identifiers_verified);
    },

    /* ───────────────────────────────────────────────────── the tax invoice (P3) */

    /** Render without storing: a draft is readable by finance and downloadable by nobody. */
    async previewTaxInvoice(accountId: string, invoiceId: string): Promise<{ html: string; invoice_number: string | null; status: string; identifiers_verified: boolean }> {
      const pm = (await invoices.printModel(accountId, invoiceId)) as unknown as InvoicePrintModel;
      assertRecipientIsTaxable(pm);
      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();
      return {
        html: renderTaxInvoice(pm, { identifiers_verified: verified, generated_at_ist: generatedAt }),
        invoice_number: pm.invoice.number, status: pm.invoice.status, identifiers_verified: verified,
      };
    },

    /** One stored document per LR the invoice covers. Issued invoices only. */
    async generateTaxInvoice(accountId: string, invoiceId: string): Promise<StoredDocument[]> {
      const pm = (await invoices.printModel(accountId, invoiceId)) as unknown as InvoicePrintModel;
      if (pm.invoice.status === 'cancelled') throw new InvoiceCancelledError();
      if (pm.invoice.status !== 'issued' || !pm.invoice.number) throw new InvoiceNotIssuedError(pm.invoice.status);
      assertRecipientIsTaxable(pm);

      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();
      const links = await run(
        `select l.house_record_id, hr.lr_number from public.invoice_lr_links l
           join public.house_records hr on hr.id = l.house_record_id
          where l.customer_invoice_id = $1 and l.account_id = $2 order by hr.lr_number`, [invoiceId, accountId]);

      const out: StoredDocument[] = [];
      for (const link of links.rows as any[]) {
        const html = renderTaxInvoice(pm, {
          identifiers_verified: verified, generated_at_ist: generatedAt, for_lr_number: link.lr_number,
        });
        out.push(await store(accountId, link.house_record_id, 'tax_invoice', pm.invoice.number!, link.lr_number, html, invoiceId, verified));
      }
      return out;
    },

    /* ─────────────────────────────────────────────── the credit note (FIN2 · 017) */

    /**
     * A credit note is a statutory document of the same standing as the invoice it corrects, so it
     * is rendered by the SAME template (renderCreditNote is one line over renderTaxInvoice) and
     * carries the SAME placeholder-registration banner while supplier.identifiers_verified is false.
     * That is not a shortcut: the recipient reads the two pages side by side, and a second template
     * would be a second place for the mandatory-field list to fall behind.
     *
     * One stored document per LR the credit note covers, keyed on its own number, because a shipment
     * can accumulate several credit notes and each one stands.
     */
    async generateCreditNote(accountId: string, creditNoteId: string): Promise<StoredDocument[]> {
      const pm = await creditNotes.printModel(accountId, creditNoteId) as any;
      if (pm.credit_note.status === 'cancelled') throw new CreditNoteCancelledError();
      if (pm.credit_note.status !== 'issued' || !pm.credit_note.number) throw new CreditNoteNotIssuedError(pm.credit_note.status);
      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();
      const header = creditNoteHeader(pm);

      // through the credit note's OWN lines: a full reversal releases invoice_lr_links, and a
      // document that vanished at exactly that moment would be the bug this whole path exists to fix
      const lrs = await run(
        `select distinct cnl.house_record_id, hr.lr_number
           from public.credit_note_lines cnl join public.house_records hr on hr.id = cnl.house_record_id
          where cnl.credit_note_id = $1 and cnl.account_id = $2 order by hr.lr_number`, [creditNoteId, accountId]);

      const out: StoredDocument[] = [];
      for (const lr of lrs.rows as any[]) {
        const html = renderCreditNote(pm as InvoicePrintModel, {
          identifiers_verified: verified, generated_at_ist: generatedAt,
          for_lr_number: lr.lr_number, credit_note: header,
        });
        out.push(await store(accountId, lr.house_record_id, 'credit_note', pm.credit_note.number,
          lr.lr_number, html, pm.credit_note.against_invoice_id ?? null, verified, pm.credit_note.number));
      }
      return out;
    },

    /** Render a credit note without storing it: a draft is readable by finance and downloadable by nobody. */
    async previewCreditNote(accountId: string, creditNoteId: string) {
      const pm = await creditNotes.printModel(accountId, creditNoteId) as any;
      const verified = await identifiersVerified(accountId);
      const generatedAt = await nowIst();
      return {
        html: renderCreditNote(pm as InvoicePrintModel, {
          identifiers_verified: verified, generated_at_ist: generatedAt, credit_note: creditNoteHeader(pm),
        }),
        credit_note_number: pm.credit_note.number, status: pm.credit_note.status, identifiers_verified: verified,
      };
    },

    /* ───────────────────────────────────────────────────────── reading them back */

    /* ───────────────────────────────────────────────────────────── AT-SVC-014 */

    /**
     * Take a file in, bound to a parent LR.
     *
     * FOUR REFUSALS, IN THIS ORDER, AND THE ORDER IS THE POINT.
     *   1. the permission (documents.generate) — asked before anything is read, so an unauthorised
     *      caller learns nothing about whether the LR exists;
     *   2. the kind and the content type — cheap, and they refuse before any byte is decoded;
     *   3. the size — refused in Node, before the bytes reach Postgres at all;
     *   4. the parent LR — one SELECT under the caller's own session, so RLS decides. An operator
     *      who cannot see the LR gets LrNotVisibleError, which the route answers 404: the same
     *      answer as an LR that does not exist, because a different answer is a probe.
     *
     * NO VERSION COLUMN, AND ONE ROW PER UPLOAD. AT-SVC-014's written acceptance asks that "a second
     * upload to the same slot yields version 2 with version 1 still retrievable". AT-SVC-012 §2.2
     * established that this store deliberately has no supersede-and-keep model — regeneration
     * overwrites at a DETERMINISTIC operation_id so the customer's link keeps working. Both are
     * satisfied without a schema change: an UPLOAD takes a fresh operation_id, so every upload is
     * its own row, every earlier one stays retrievable by its id through list()/fetch(), and the
     * portal shows the newest because migration 037's binding trigger already orders candidates
     * `(origin='uploaded') desc, coalesce(generated_at, captured_at) desc, id desc limit 1`. What is
     * NOT here is a `version_number` column and a `superseded_by_id` self-FK; the sequence is
     * computed from the rows, and `supersedes` names the row this one now stands in front of.
     */
    async upload(
      accountId: string, lrId: string, kind: string, contentType: string, bytes: Buffer,
      opts: { documentNumber?: string | null; filename?: string | null } = {},
    ): Promise<UploadedDocument> {
      await assertCanUpload(accountId);

      if (!UPLOADABLE_KINDS.includes(kind as UploadKind)) throw new UnsupportedUploadKindError(kind);
      const ct = normaliseContentType(contentType);
      if (!UPLOAD_CONTENT_TYPES.includes(ct)) throw new UnsupportedContentTypeError(contentType);
      if (bytes.length === 0) throw new EmptyDocumentError();
      if (bytes.length > MAX_DOCUMENT_BYTES) throw new DocumentTooLargeError(bytes.length);

      // The parent, under the caller's own session. This is the whole of AT-SVC-013 on the write
      // side: no SELECT means no LR the caller may see, so there is nothing to file against.
      const lr = (await run(
        `select id, lr_number from public.house_records where id = $1 and account_id = $2`, [lrId, accountId])).rows[0];
      if (!lr) throw new LrNotVisibleError(lrId);

      const prior = (await run(
        `select id from public.lr_documents
          where account_id = $1 and house_record_id = $2 and kind = $3 and origin = 'uploaded'
          order by captured_at desc, id desc limit 1`, [accountId, lrId, kind])).rows[0];

      // byte_size is COMPUTED here, never taken from the caller. It is what the portal advertises to
      // the customer as content-length, and a client that mis-states it makes the projection lie.
      // device_id is deliberately NOT set. A desk upload has no handset; the filename goes to
      // source_filename (migration 104), which exists because this statement briefly bound the
      // filename to device_id and the suite, asserting the echo rather than the column, said fine.
      const r = await run(
        `insert into public.lr_documents
           (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
            origin, document_number, uploaded_by, source_filename)
         values ($1, $2, $3, extensions.uuid_generate_v4(), $4, $5, $6, 'uploaded', $7, (select auth.uid()), $8)
         returning id, operation_id, kind, house_record_id, content_type, byte_size, document_number,
                   origin, source_filename, device_id`,
        [accountId, lrId, kind, contentType, bytes.length, bytes, opts.documentNumber ?? null, opts.filename ?? null]);
      const row = r.rows[0];

      const seq = Number((await run(
        `select count(*)::int as n from public.lr_documents
          where account_id = $1 and house_record_id = $2 and kind = $3 and origin = 'uploaded'`,
        [accountId, lrId, kind])).rows[0].n);

      return {
        id: row.id, operation_id: row.operation_id, kind: row.kind, house_record_id: row.house_record_id,
        lr_number: lr.lr_number, document_number: row.document_number,
        content_type: row.content_type, byte_size: Number(row.byte_size), origin: 'uploaded',
        // Read BACK from the row, not echoed from the request: an echo is what hid the defect
        // migration 104 records.
        filename: row.source_filename ?? null, device_id: row.device_id ?? null,
        upload_sequence: seq, supersedes: prior?.id ?? null,
      };
    },

    /** Every document held against one LR, metadata only. The ops screens' list. */
    async list(accountId: string, lrId: string) {
      const r = await run(
        `select id, kind, origin, content_type, byte_size, document_number, render_version,
                ${ist('coalesce(generated_at, captured_at)', 'issued_at_ist')}, source_invoice_id,
                withdrawn_at, withdrawn_reason, source_filename, device_id
           from public.lr_documents where account_id = $1 and house_record_id = $2
          order by kind, coalesce(generated_at, captured_at) desc`, [accountId, lrId]);
      return r.rows.map((x: any) => ({ ...x, byte_size: Number(x.byte_size) }));
    },

    /** The bytes, for an LSP session. The customer's door is public.portal_document_bytes (035). */
    async fetch(accountId: string, documentId: string) {
      const r = await run(
        `select id, kind, content_type, byte_size, bytes, document_number, withdrawn_at, withdrawn_reason
           from public.lr_documents where id = $1 and account_id = $2`, [documentId, accountId]);
      if (!r.rows[0]) throw new DocumentNotFoundError();
      // A withdrawn document is still readable HERE, by the carrier's own staff: it is the statutory
      // record of what was sent, and the whole point of withdrawing rather than deleting is that the
      // evidence survives. The CUSTOMER's door (migration 035) refuses it.
      return { ...r.rows[0], byte_size: Number(r.rows[0].byte_size), withdrawn: r.rows[0].withdrawn_at !== null };
    },

    /**
     * Generate the receipt (and the air waybill copy where a MAWB exists) for every LR the caller
     * can see that has none. Idempotent by construction — every write is the same upsert — so it is
     * safe to re-run, and it is how a freshly seeded demo tenant gets its documents in one call.
     */
    async backfill(accountId: string): Promise<{ lr: number; mawb: number; skipped: number; collisions: BackfillCollision[] }> {
      const rows = (await run(
        `select hr.id, ms.mawb_number is not null as has_mawb
           from public.house_records hr
           left join public.master_shipments ms on ms.id = hr.master_shipment_id
          where hr.account_id = $1 order by hr.lr_number`, [accountId])).rows as any[];
      let lr = 0, mawb = 0, skipped = 0;
      // A document that cannot be stored because its slot is held by a row that is not that document
      // is counted as skipped like any other, and ALSO named: a count alone is how it would be missed.
      const collisions: BackfillCollision[] = [];
      const skip = (e: unknown) => {
        skipped += 1;
        if (e instanceof DocumentCollisionError) {
          collisions.push({ kind: e.kind, lr_number: e.lrNumber, operation_id: e.operationId,
            held_id: e.held?.id ?? null, held_kind: e.held?.kind ?? null });
        }
      };
      for (const row of rows) {
        try { await svc.generateLorryReceipt(accountId, row.id); lr += 1; } catch (e) { skip(e); continue; }
        if (row.has_mawb) { try { await svc.generateAirWaybillCopy(accountId, row.id); mawb += 1; } catch (e) { skip(e); } }
      }
      return { lr, mawb, skipped, collisions };
    },
  };

  /**
   * The single write. Deterministic operation_id + upsert, so a regeneration replaces the bytes the
   * customer's link already points at rather than adding a second row nothing references. The
   * conflict target is (account_id, operation_id), the key lr_documents carries since dom120: a
   * document operation_id is unique within an account, not across tenants, and naming the old
   * single-column key here would fail with 42P10 once that unique is gone.
   * `xmax <> 0` distinguishes an UPDATE from an INSERT on the way out, which is what makes
   * "regenerating is idempotent" an observable fact rather than a claim.
   *
   * THE UPSERT REPLACES ONLY THE ROW THAT IS THIS DOCUMENT. The operation id is a function of the
   * kind and the house record, so anyone who can see the lorry receipt can compute it, and a seat
   * that files a row of its own at that id first used to receive the document: the conflict branch
   * does not set `kind` or `house_record_id`, so the bytes of an invoice were left in a row of
   * whatever kind the seat chose, which that seat can read (dom102 keys money visibility on the
   * stored kind). The WHERE below makes the update conditional on the stored row being the same
   * kind of document for the same house record. When it is not, the statement writes nothing and
   * returns no row (the row is locked, not changed), and this raises DocumentCollisionError naming
   * both. No UPDATE policy can do this: in an ON CONFLICT DO UPDATE a policy sees only the stored
   * row, whose kind does not change, so it cannot tell a regeneration from a collision. The check
   * is in the statement, not before it, so it is atomic with the lock the conflict takes.
   */
  async function store(
    accountId: string, houseRecordId: string, kind: DocumentKind,
    documentNumber: string, lrNumber: string, html: string, sourceInvoiceId: string | null,
    identifiersVerifiedFlag: boolean, discriminator?: string,
  ): Promise<StoredDocument> {
    const bytes = Buffer.from(html, 'utf8');
    const operationId = documentOperationId(kind, houseRecordId, discriminator);
    const r = await run(
      `insert into public.lr_documents
         (account_id, house_record_id, kind, operation_id, content_type, byte_size, bytes,
          origin, generated_at, document_number, render_version, source_invoice_id, uploaded_by)
       values ($1, $2, $3, $4, $5, $6, $7, 'generated', now(), $8, $9, $10, (select auth.uid()))
       on conflict (account_id, operation_id) do update set
         content_type = excluded.content_type, byte_size = excluded.byte_size, bytes = excluded.bytes,
         origin = 'generated', generated_at = now(), document_number = excluded.document_number,
         render_version = excluded.render_version, source_invoice_id = excluded.source_invoice_id,
         uploaded_by = excluded.uploaded_by,
         -- Re-rendering at the same id is a NEW document standing in the old one's place, so the
         -- withdrawal that removed the old one does not survive it. Without this a corrected invoice
         -- rendered over a withdrawn copy would be born unreachable (migration 017).
         withdrawn_at = null, withdrawn_reason = null
       -- Only the row that IS this document: the same kind, filed against the same house record.
       where lr_documents.kind = excluded.kind and lr_documents.house_record_id = excluded.house_record_id
       returning id, operation_id, kind, house_record_id, document_number, content_type, byte_size,
                 render_version, (xmax <> 0) as regenerated`,
      [accountId, houseRecordId, kind, operationId, DOCUMENT_CONTENT_TYPE, bytes.length, bytes,
        documentNumber, DOCUMENT_RENDER_VERSION, sourceInvoiceId]);
    const row = r.rows[0];
    if (!row) {
      // The id is held by a row that is not this document, and the statement above changed nothing.
      // Say what holds it, as far as THIS session can read it: the WHERE is decided before row-level
      // security looks at the stored row, so the row may be one the session may not see (a money kind
      // under a seat with no money permission). That comes back as nothing, and the error says so.
      const held = (await run(
        `select id, kind, origin, house_record_id from public.lr_documents where account_id = $1 and operation_id = $2`,
        [accountId, operationId])).rows[0] ?? null;
      throw new DocumentCollisionError(kind, documentNumber, lrNumber, operationId, held);
    }
    return {
      id: row.id, operation_id: row.operation_id, kind: row.kind, house_record_id: row.house_record_id,
      lr_number: lrNumber, document_number: row.document_number, content_type: row.content_type,
      byte_size: Number(row.byte_size), render_version: row.render_version,
      regenerated: !!row.regenerated, identifiers_verified: identifiersVerifiedFlag,
    };
  }

  return svc;
}

export type DocumentService = ReturnType<typeof createDocumentService>;
