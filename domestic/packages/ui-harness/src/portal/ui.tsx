/**
 * Shared pieces of the customer portal.
 *
 * The vocabulary here is the CUSTOMER'S, not the operator's and not the database's. The server
 * already sends `status_label` in plain words (public.portal_status_label, migration 035), so this
 * file never maps an enum to English a second time — it only decides the semantic colour, which
 * the brand book §10 reserves for system state and never for decoration.
 */
import type { Step } from './api';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'error';

/** Tone by what the status MEANS to the person waiting for the box. */
export function toneFor(status: string): Tone {
  if (status === 'draft') return 'neutral';
  if (['delivered', 'pod_received', 'invoiced'].includes(status)) return 'ok';
  if (status === 'closed') return 'neutral';
  return 'info';                       // everything between booked and delivered is simply in motion
}

export function Badge({ children, tone = 'neutral', title }: { children: React.ReactNode; tone?: Tone; title?: string }) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`} title={title}>{children}</span>;
}
export const StatusBadge = ({ shipment }: { shipment: { status: string; status_label: string } }) =>
  <Badge tone={toneFor(shipment.status)}>{shipment.status_label}</Badge>;

/** LR numbers, MAWB numbers and flight numbers: JetBrains Mono, tabular numerals (22-Aug decision). */
export const Ident = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <span className={`mono ${className}`}>{children}</span>;

export const MODE: Record<string, string> = { air_a2a: 'Airport to airport', air_d2d: 'Door to door', air: 'Air' };
export const PAYMENT: Record<string, string> = { prepaid: 'Prepaid', to_be_billed: 'To be billed', to_pay: 'To pay' };

/** Times are the reader's own wall clock; the server stores instants. */
export const timeOf = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
export const dateOf = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleDateString([], { day: '2-digit', month: 'short' }) : '—';
export const dateTimeOf = (t: string | null | undefined) => (t ? `${dateOf(t)} · ${timeOf(t)}` : '—');

/**
 * The journey, the shape the field app already uses: what is done, what is happening now, what
 * comes next. A done step with no time says so rather than inventing one — the milestone is real,
 * the instant was never recorded (a backfilled fixture, or a transition with no event behind it).
 */
export function Journey({ steps }: { steps: Step[] }) {
  const currentIndex = steps.reduce((acc, s, i) => (s.is_done ? i : acc), -1);
  return (
    <ol className="journey" data-testid="journey">
      {steps.map((s, i) => {
        const state = s.is_done ? (i === currentIndex ? 'now' : 'done') : 'next';
        return (
          <li key={s.step} className={`jstep ${state}`} data-testid={`step-${s.step}`} data-state={state}>
            <span className="jdot" aria-hidden="true" />
            <span className="jlabel">{s.label}</span>
            <span className="jwhen">
              {s.occurred_at ? dateTimeOf(s.occurred_at) : s.is_done ? 'Done' : ''}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A compact done/now/next line for a list row. */
export function JourneyLine({ shipment }: { shipment: { steps_done: number; steps_total: number; current_step: string | null; next_step: string | null } }) {
  return (
    <div className="jline">
      <span className="jline-bar" aria-hidden="true">
        {Array.from({ length: shipment.steps_total }, (_, i) => (
          <span key={i} className={i < shipment.steps_done ? 'on' : ''} />
        ))}
      </span>
      <span className="jline-text">
        {shipment.current_step ?? 'Not started'}
        {shipment.next_step ? <span className="jline-next"> · next {shipment.next_step.toLowerCase()}</span> : <span className="jline-next"> · complete</span>}
      </span>
    </div>
  );
}

export function Alert({ kind, children }: { kind: 'error' | 'ok' | 'info'; children: React.ReactNode }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'} data-testid={`alert-${kind}`}>{children}</div>;
}
