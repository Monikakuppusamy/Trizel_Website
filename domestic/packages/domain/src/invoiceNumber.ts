/**
 * FIN-07 · invoice numbering: per account + Indian financial year, from the tenant's
 * invoice.number_format (tenant_config, seeded by migration 011). Pure: the sequence value
 * comes from public.next_invoice_seq() inside the issue transaction.
 *
 * Tokens:  {FY} -> 2026-27   {fy} -> 26-27   {yyyy} / {yy} of the invoice date
 *          {seq} -> 17       {seqN} -> zero-padded to N digits, e.g. {seq5} -> 00017
 * A format MUST contain a seq token (otherwise numbers collide); anything else is literal.
 */

/** Indian financial year (April to March) of an ISO date, e.g. '2026-08-22' -> '2026-27'. */
export function financialYearFor(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`financialYearFor: expected YYYY-MM-DD, got "${isoDate}"`);
  const year = Number(m[1]), month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`financialYearFor: invalid month in "${isoDate}"`);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export class InvalidInvoiceNumberFormatError extends Error {
  constructor(format: string) {
    super(`invoice.number_format "${format}" has no {seq} / {seqN} token; every issued number would collide.`);
    this.name = 'InvalidInvoiceNumberFormatError';
  }
}

export function formatInvoiceNumber(format: string, args: { invoiceDate: string; seq: number }): string {
  if (!/\{seq\d*\}/.test(format)) throw new InvalidInvoiceNumberFormatError(format);
  if (!Number.isInteger(args.seq) || args.seq < 1) throw new Error(`formatInvoiceNumber: seq must be a positive integer, got ${args.seq}`);
  const fy = financialYearFor(args.invoiceDate);
  const yyyy = args.invoiceDate.slice(0, 4);
  return format
    .replace(/\{FY\}/g, fy)
    .replace(/\{fy\}/g, fy.slice(2))
    .replace(/\{yyyy\}/g, yyyy)
    .replace(/\{yy\}/g, yyyy.slice(2))
    .replace(/\{seq(\d*)\}/g, (_m, width: string) => (width ? String(args.seq).padStart(Number(width), '0') : String(args.seq)));
}

/* ------------------------------------------------------------------------------------------------
 * The statutory shape of a tax document number.
 *
 * CGST Rule 46(b): a consecutive serial number of not more than SIXTEEN characters, in one or multiple
 * series, containing alphabets or numerals or special characters hyphen or slash, unique for a
 * financial year. The e-invoice portal (IRP) applies the same limit to DocDtls.No and rejects a number
 * that starts with 0, / or -. Nothing here knew that: a seeded format rendered 20 characters. Two
 * guards use these functions, one when a format is WRITTEN (finConfig.ts) and one when a number is
 * ASSIGNED (invoiceService.issue, creditNoteService.issue), because a stored format can be old and a
 * sequence can outgrow its pad.
 * ---------------------------------------------------------------------------------------------- */

export const MAX_DOCUMENT_NUMBER_LENGTH = 16;
const ALLOWED_NUMBER = /^[A-Za-z0-9/-]+$/;

/** Why a rendered number is not a legal GST document number, in plain English, or null when it is. */
export function documentNumberProblem(n: string): string | null {
  if (n.length === 0) return 'it is empty';
  if (n.length > MAX_DOCUMENT_NUMBER_LENGTH) return `it is ${n.length} characters and GST (CGST Rule 46(b)) allows at most ${MAX_DOCUMENT_NUMBER_LENGTH}`;
  if (!ALLOWED_NUMBER.test(n)) return 'it contains a character other than letters, digits, "/" and "-", which are the only ones GST allows';
  if (/^[0/-]/.test(n)) return 'it starts with 0, "/" or "-", which the e-invoice portal rejects';
  return null;
}

/** What the issue-time guard knows about the number it refused, so its advice can fit the format that produced it. */
export interface NumberContext { readonly format: string; readonly invoiceDate: string; readonly seq: number }

/**
 * Advice that would actually WORK. The usual reflex, "widen the {seqN} pad", is wrong for a number that is too LONG: padding only ever
 * adds characters, so widening can never shorten a 17-character number. What helps is room: a sequence that has reached D digits leaves
 * 16 - D characters for everything else (prefix and financial year), and the prefix is the part a tenant controls.
 */
function adviceFor(problem: string, documentNumber: string, ctx?: NumberContext): string {
  if (!/characters and GST/.test(problem)) {
    return `Change the number format in the tenant settings: use only letters, digits, "/" and "-", at most ${MAX_DOCUMENT_NUMBER_LENGTH} characters, not starting with 0, "/" or "-".`;
  }
  if (!ctx) return `Shorten the number format in the tenant settings (at most ${MAX_DOCUMENT_NUMBER_LENGTH} characters in all).`;
  // The sequence takes the LARGER of its own digit count and the pad the format declares: {seq5} at 9011 still renders 09011, five
  // characters, so sizing the room from String(seq).length alone (four) overstates it by one and advises a prefix that still does not fit.
  const declared = [...ctx.format.matchAll(/\{seq(\d*)\}/g)].map((t) => (t[1] ? Number(t[1]) : 6));
  const digits = Math.max(String(ctx.seq).length, ...declared);
  const room = MAX_DOCUMENT_NUMBER_LENGTH - digits;
  return `The sequence takes ${digits} digits, so the rest of the number (prefix and financial year) may use at most ${room} characters; ` +
    `widening the {seqN} pad cannot help, it only adds characters. Shorten the prefix of the number format in the tenant settings.`;
}

export class NonCompliantDocumentNumberError extends Error {
  constructor(public readonly documentNumber: string, public readonly what: string, problem: string, ctx?: NumberContext) {
    super(`Cannot issue ${what} number "${documentNumber}": ${problem}. Nothing was issued. ${adviceFor(problem, documentNumber, ctx)}`);
    this.name = 'NonCompliantDocumentNumberError';
  }
}

/** Throws when a number about to be ISSUED could not be filed. `what` is "invoice" or "credit note". */
export function assertIssuableNumber(documentNumber: string, what: string, ctx?: NumberContext): string {
  const problem = documentNumberProblem(documentNumber);
  if (problem) throw new NonCompliantDocumentNumberError(documentNumber, what, problem, ctx);
  return documentNumber;
}

/**
 * Why a number FORMAT could produce an illegal number, or null when every number it can produce is legal.
 * Renders with the real formatter, for the first and the last financial year the system will meet, at
 * sequence 1 and at the largest value the declared pad holds ({seq6} -> 999999; a bare {seq} is taken
 * as six digits). The digits past the declared width are the issue-time guard's business.
 */
export function numberFormatProblem(format: string): string | null {
  const tokens = [...format.matchAll(/\{seq(\d*)\}/g)];
  if (tokens.length === 0) return `it has no {seq} or {seqN} token, so every issued number would collide`;
  if (tokens.some((t) => t[1] !== '' && Number(t[1]) === 0)) return 'its sequence token has a pad of 0 digits ({seq0}); use {seq} or {seqN} with N from 1 up';
  const width = Math.max(...tokens.map((t) => (t[1] ? Number(t[1]) : 6)));
  if (width > MAX_DOCUMENT_NUMBER_LENGTH) return `its sequence pad is ${width} digits wide, more than the ${MAX_DOCUMENT_NUMBER_LENGTH} characters GST allows in the whole number`;
  const biggest = Number('9'.repeat(width));
  const renderings: string[] = [];
  for (const invoiceDate of ['2026-04-01', '2099-03-31']) {
    for (const seq of [biggest, 1]) renderings.push(formatInvoiceNumber(format, { invoiceDate, seq }));
  }
  // KNOWN EDGE, left as a comment on purpose: {yy} renders '00' for the year 2100 and a format starting with it would then begin with 0.
  // The two sample dates are 2026 and 2099, so that case is not tested; it is 74 years away.
  // the longest first, so the sentence quotes the number that matters ("... can render BLIS/INV/26-27/99999")
  for (const rendered of renderings.sort((a, b) => b.length - a.length)) {
    const problem = documentNumberProblem(rendered);
    if (problem) return `it can render "${rendered}" and ${problem}`;
  }
  return null;
}
