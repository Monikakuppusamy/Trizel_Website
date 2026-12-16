/**
 * Shared pieces of the finance desk.
 *
 * Money is rendered by the REPORTS module's formatter, not by a second one written here. ADR-015 §4
 * made this argument about ageing brackets — one `public.ar_ageing_bucket()`, so "the tracker a
 * finance seat opens and the report an operator exports cannot drift into two sets of brackets".
 * The same argument applies to the rupee: a finance desk that rounds or groups differently from the
 * report of the same figure is the same defect, one layer up. So there is one `en-IN` formatter and
 * this file borrows it.
 *
 * Paise are integers everywhere below the API. The single division by 100 happens at the edge, in
 * that formatter, and nowhere in this module.
 */
import { formatCell } from '../rpt/format';
import type { SubmissionStatus, AgeingBucket } from './api';

/** One rupee figure, from integer paise. Delegates to the reports' formatter (see above). */
export const money = (paise: number | null | undefined): string =>
  paise === null || paise === undefined ? '·' : formatCell('amount_paise', paise);

/** A plain date column ('YYYY-MM-DD' from the API, never a JS Date at UTC midnight). */
export const day = (d: string | null | undefined): string =>
  d ? formatCell('invoice_date', d) : '·';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'error';

/**
 * The submission vocabulary is ADR-015 §4's, and its colours say what the operator should DO.
 * PENDING and SUBMITTED are work in hand; COURIERED is waiting on the customer; PAID and CREDITED
 * are finished and must not be chased; CANCELLED was never issued.
 */
const SUBMISSION: Record<SubmissionStatus, { text: string; tone: Tone; hint: string }> = {
  PENDING:   { text: 'Pending',   tone: 'warn',    hint: 'Issued, not yet submitted to the customer' },
  SUBMITTED: { text: 'Submitted', tone: 'info',    hint: 'Handed to the customer, awaiting courier or payment' },
  COURIERED: { text: 'Couriered', tone: 'info',    hint: 'Hard copy despatched' },
  PAID:      { text: 'Paid',      tone: 'ok',      hint: 'Computed from the receipts — not a status anyone set' },
  CREDITED:  { text: 'Credited',  tone: 'neutral', hint: 'Reversed in full by a credit note. Do not chase' },
  CANCELLED: { text: 'Cancelled', tone: 'neutral', hint: 'A draft that was scrapped before it was ever issued' },
};
export const submissionText = (s: SubmissionStatus) => SUBMISSION[s]?.text ?? s;
export const submissionTone = (s: SubmissionStatus): Tone => SUBMISSION[s]?.tone ?? 'neutral';
export const submissionHint = (s: SubmissionStatus) => SUBMISSION[s]?.hint ?? '';

const INVOICE_TONE: Record<string, Tone> = { draft: 'neutral', issued: 'ok', cancelled: 'neutral' };
export const invoiceTone = (s: string): Tone => INVOICE_TONE[s] ?? 'neutral';

/** Older money is worse money, and the colour says so. Buckets come from the server. */
export const ageingTone = (b: AgeingBucket | null): Tone =>
  b === '90+' ? 'error' : b === '61-90' ? 'warn' : b === '31-60' ? 'info' : 'neutral';

// title?: string | undefined, because a caller passes `row.x ?? undefined` for "no tooltip" and
// React omits an attribute whose value is undefined - the same boundary as a JSON body.
export function Pill({ children, tone = 'neutral', title }: { children: React.ReactNode; tone?: Tone; title?: string | undefined }) {
  return <span className={`pill ${tone === 'neutral' ? '' : tone}`} title={title}>{children}</span>;
}

export const StatusPill = ({ status }: { status: SubmissionStatus }) => (
  <Pill tone={submissionTone(status)} title={submissionHint(status)}>{submissionText(status)}</Pill>
);

export function Alert({ kind, children }: { kind: 'error' | 'ok'; children: React.ReactNode }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

/**
 * Why a control an operator might look for is ABSENT rather than greyed out.
 *
 * A disabled button says "not now". These rules say "not ever, and here is the instrument you
 * should be reaching for instead" — which is a different sentence, and the one the database is
 * actually making. Putting it on screen is what stops an operator hunting for a Cancel button that
 * migration 017 refuses in a trigger.
 */
export function Refusal({ children }: { children: React.ReactNode }) {
  return <p className="refusal">{children}</p>;
}
