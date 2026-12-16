/**
 * Shared pieces of the ops desktop: status vocabulary, identifier rendering, the live indicator.
 *
 * The status vocabulary is the operator's, not the database's: `out_for_delivery` reads
 * "Out for delivery" on screen. The semantic colour is chosen by what the status MEANS
 * (brand book §10: semantic colours communicate system state, never decorate).
 */
import { useEffect, useRef, useState } from 'react';
import { changesSince } from './api';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'error';

const STATUS: Record<string, { text: string; tone: Tone }> = {
  draft:              { text: 'Draft',            tone: 'neutral' },
  assigned:           { text: 'Assigned',         tone: 'info' },
  picked_up:          { text: 'Picked up',        tone: 'info' },
  in_transit_airport: { text: 'To airport',       tone: 'info' },
  at_airport:         { text: 'At airport',       tone: 'info' },
  departed:           { text: 'Departed',         tone: 'info' },
  arrived:            { text: 'Arrived',          tone: 'info' },
  out_for_delivery:   { text: 'Out for delivery', tone: 'info' },
  delivered:          { text: 'Delivered',        tone: 'ok' },
  pod_received:       { text: 'POD received',     tone: 'ok' },
  invoiced:           { text: 'Invoiced',         tone: 'ok' },
  closed:             { text: 'Closed',           tone: 'neutral' },
};
export const statusText = (s: string) => STATUS[s]?.text ?? s;
export const statusTone = (s: string): Tone => STATUS[s]?.tone ?? 'neutral';

export const PAYMENT: Record<string, string> = { prepaid: 'Prepaid', to_be_billed: 'To be billed', to_pay: 'To pay' };
export const MODE: Record<string, string> = { air_a2a: 'Airport to airport', air_d2d: 'Door to door', air: 'Air' };

export function Badge({ children, tone = 'neutral', title }: { children: React.ReactNode; tone?: Tone; title?: string }) {
  return <span className={`badge ${tone === 'neutral' ? '' : tone}`} title={title}>{children}</span>;
}
export const StatusBadge = ({ status }: { status: string }) =>
  <Badge tone={statusTone(status)}>{statusText(status)}</Badge>;

/** LR numbers, MAWB numbers and flight numbers: JetBrains Mono, tabular numerals (22-Aug decision). */
export const Ident = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <span className={`mono ${className}`}>{children}</span>;

/** Times are the operator's local wall clock; the server stores instants. */
export const timeOf = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
export const dateOf = (t: string | null | undefined) =>
  t ? new Date(t).toLocaleDateString([], { day: '2-digit', month: 'short' }) : '—';
export const dateTimeOf = (t: string | null | undefined) =>
  t ? `${dateOf(t)} ${timeOf(t)}` : '—';
export function agoOf(t: string | null | undefined) {
  if (!t) return '—';
  const mins = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = mins / 60;
  if (hours < 24) return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/**
 * Keeps the screen current by polling the change feed, so there is no refresh button anywhere in
 * this desktop (calm control). Returns the "checking" flash for the live indicator.
 * Realtime replaces the poll later; the screens above this hook do not change.
 */
export function useLiveRefresh(headSeq: number | null, onChange: () => void, everyMs = 4000) {
  const [checking, setChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState<Date | null>(null);
  const cursor = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => { if (headSeq !== null && cursor.current === null) cursor.current = headSeq; }, [headSeq]);

  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (cursor.current === null || stopped) return;
      setChecking(true);
      try {
        const { next_cursor, count } = await changesSince(cursor.current);
        if (stopped) return;
        setLastCheck(new Date());
        if (count > 0 && next_cursor > cursor.current) { cursor.current = next_cursor; onChangeRef.current(); }
      } catch { /* a missed poll is not an error the operator should see; the next one recovers */ }
      finally { if (!stopped) setTimeout(() => setChecking(false), 400); }
    };
    const h = setInterval(tick, everyMs);
    return () => { stopped = true; clearInterval(h); };
  }, [everyMs]);

  /** Call after your own command so the cursor skips changes this screen already knows about. */
  const syncTo = (seq: number) => { if (cursor.current === null || seq > cursor.current) cursor.current = seq; };
  return { checking, lastCheck, syncTo };
}

export function LiveDot({ checking, lastCheck }: { checking: boolean; lastCheck: Date | null }) {
  return (
    <span className="live" data-testid="live">
      <span className={`live-dot${checking ? ' checking' : ''}`} />
      {checking ? 'Checking for changes' : lastCheck ? `Up to date · checked ${timeOf(lastCheck.toISOString())}` : 'Up to date'}
    </span>
  );
}

export function Alert({ kind, children }: { kind: 'error' | 'ok' | 'info'; children: React.ReactNode }) {
  return <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'} data-testid={`alert-${kind}`}>{children}</div>;
}
