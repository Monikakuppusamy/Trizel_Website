/**
 * (f) Master shipment detail · TRZ-MAS, AT-OPS-011 + AT-OPS-014.
 *
 * The page where a MAWB is typed, and the page that shows what typing it did. Those two belong
 * together: assigning a MAWB is not a field edit, it is the act that generates the pre-alert, and
 * an operator who cannot see the pre-alert appear has been asked to trust that it did.
 *
 * So the page reads as the chain: the flight, the MAWB entry, the LRs riding it, the pre-alert
 * document that was generated, the recipients it reached, and the timeline underneath connecting
 * all of them. Nothing on it is derived from a status column; every step is an event.
 *
 * Re-entering the same MAWB is deliberately NOT an error. The server answers `assigned: false`,
 * changes nothing, and regenerates the pre-alert — so the copy says exactly that rather than
 * pretending something happened or refusing something harmless.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  getDispatchCopies, getPreAlerts, sendCommand,
  type DispatchCopy, type MasterDetail as MasterDetailShape, type MawbState, type PreAlertDocument,
} from './api';
import { Alert, Badge, Ident, MODE, StatusBadge, dateTimeOf, type Tone } from './ui';
import { useCanRunOps, useConfirm } from '../shell';

const MAWB_STATE: Record<MawbState, { text: string; tone: Tone }> = {
  none:     { text: 'No MAWB yet', tone: 'warn' },
  assigned: { text: 'MAWB on, pre-alert generated', tone: 'info' },
  sent:     { text: 'Pre-alert sent', tone: 'ok' },
  orphaned: { text: 'MAWB with no record of the assignment', tone: 'error' },
};

const EVENT_TEXT: Record<string, string> = {
  MASTER_SHIPMENT_CREATED: 'Flight booked',
  LR_LINKED_TO_MASTER: 'LR put on this flight',
  MAWB_ASSIGNED: 'MAWB assigned',
  PRE_ALERT_GENERATED: 'Pre-alert generated',
  PRE_ALERT_SENT: 'Pre-alert sent',
  FLIGHT_DEPARTED: 'Departed',
  FLIGHT_ARRIVED: 'Arrived at destination',
};

const ROLE_TEXT: Record<string, string> = {
  customer: 'Customer', destination_agent: 'Destination agent', shipper: 'Shipper',
  finance: 'Customer finance', tenant_finance: 'Our finance desk', none: 'Nobody reachable',
};

// One label per notification_channel value. The cells used to print 'Email' for anything that was
// not in_app, so a WhatsApp dispatch read as an email.
const CHANNEL_TEXT: Record<string, string> = { email: 'Email', in_app: 'In app', whatsapp: 'WhatsApp' };

function eventDetail(e: MasterDetailShape['timeline'][number]): string | null {
  const p = (e.payload ?? {}) as Record<string, any>;
  switch (e.event_type) {
    case 'MASTER_SHIPMENT_CREATED': return `${p.flight_number ?? '—'}${p.origin_code ? ` · ${p.origin_code} to ${p.destination_code ?? '—'}` : ''}`;
    case 'MAWB_ASSIGNED': return `MAWB ${p.mawb_number ?? '—'}`;
    case 'PRE_ALERT_GENERATED': return `${e.lr_number ?? 'An LR'} · MAWB ${p.mawb ?? p.mawb_number ?? '—'}${p.linked_after_assignment ? ' (linked after the MAWB was assigned)' : ''}`;
    case 'PRE_ALERT_SENT': return `${p.reference ?? '—'} to ${(p.recipients ?? []).length} recipient${(p.recipients ?? []).length === 1 ? '' : 's'}`;
    case 'LR_LINKED_TO_MASTER': return `${e.lr_number ?? p.lr_number ?? 'An LR'}${p.rerouted ? ' (moved from another flight)' : ''}`;
    case 'FLIGHT_DEPARTED': return p.atd ? `ATD ${dateTimeOf(p.atd)}` : null;
    case 'FLIGHT_ARRIVED': return p.ata ? `ATA ${dateTimeOf(p.ata)}` : null;
    default: return typeof p.note === 'string' ? p.note : null;
  }
}

export function MasterDetailScreen({ ms, onBack, onChanged, onOpenLr }: {
  ms: MasterDetailShape;
  onBack: () => void;
  onChanged: (serverVersion?: number) => void;
  onOpenLr: (id: string) => void;
}) {
  const [mawb, setMawb] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const { ask, dialog } = useConfirm();
  const can = useCanRunOps();

  /* AT-DECA-003 · the document bodies. Loaded here rather than folded into /ops/masters/:id
   * because they are one document plus N per-recipient copies, and the master detail payload is
   * already the biggest read on this desk; there is no reason to carry several kilobytes of text
   * on every 10-second live refresh when the operator has not opened the reader. */
  const [doc, setDoc] = useState<PreAlertDocument | null>(null);
  const [copies, setCopies] = useState<DispatchCopy[] | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [reading, setReading] = useState<string>('document');   // 'document' | dispatch id

  const preAlertId = ms.pre_alert?.id ?? null;
  const loadDocument = useCallback(async () => {
    if (!preAlertId) { setDoc(null); setCopies(null); return; }
    try {
      const [d, c] = await Promise.all([getPreAlerts(ms.id), getDispatchCopies(ms.pre_alert!.mawb_number)]);
      setDoc(d.rows[0] ?? null);
      setCopies(c.rows.filter((r) => r.kind === 'pre_alert' && r.pre_alert_reference === (d.rows[0]?.reference ?? null)));
      setDocError(null);
    } catch (e) { setDocError(String((e as Error).message)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preAlertId, ms.id]);
  useEffect(() => { loadDocument(); }, [loadDocument]);

  const assign = async (e: React.FormEvent) => {
    e.preventDefault();
    // Assigning a MAWB is the one act on this desk that sends email to people outside the company, and "a MAWB is
    // not corrected from a screen". So it states who is told, and with which number, before it goes.
    const typed = mawb.trim();
    const wellFormed = /^\d{3}-\d{8}$/.test(typed);
    const customers = [...new Set(ms.lrs.map((l) => l.customer_name).filter((n): n is string => !!n))];
    const earlier = [...new Map(ms.dispatches.filter((d) => d.status !== 'skipped').map((d) => [d.recipient, d])).values()];
    const yes = await ask({
      title: ms.mawb_number ? 'Send this MAWB again?' : 'Assign this MAWB and send the pre-alert?',
      body: (
        <>
          <p>
            {ms.mawb_number
              ? 'The same number again regenerates the pre-alert and sends it to the recipients again.'
              : `This generates the pre-alert for ${ms.lr_count} LR${ms.lr_count === 1 ? '' : 's'} on this flight and sends it to the people below. A message that has gone out cannot be recalled, and the number cannot be corrected from a screen.`}
          </p>
          {!wellFormed && (
            <p style={{ color: '#B45309', fontWeight: 600 }}>
              This does not look like a MAWB, which is usually 3 digits, a dash, then 8 digits (098-12345678). Check it against the airline's paperwork before you go on.
            </p>
          )}
        </>
      ),
      facts: [
        { label: 'MAWB', value: <span className="mono">{typed}</span> },
        { label: 'Flight', value: <span className="mono">{ms.flight_number ?? 'No flight number'} · {ms.origin_code ?? '-'} to {ms.dest_code ?? '-'}</span> },
        { label: 'LRs covered', value: `${ms.lr_count}` },
        { label: 'Customers on this flight', value: customers.length ? customers.join(', ') : 'None yet' },
        { label: 'Also sent to', value: 'The destination agent set up for this lane, if there is one' },
        ...(earlier.length > 0 ? [{ label: 'Last time it went to', value: earlier.map((d) => d.recipient_name ?? d.recipient).join(', ') }] : []),
      ],
      confirmLabel: ms.mawb_number ? 'Send again' : `Assign ${typed} and send`,
      irreversible: true,
    });
    if (!yes) return;
    setBusy(true); setError(null); setOk(null);
    try {
      const r = await sendCommand('AssignMAWB', 'master_shipment', ms.id, { mawb_number: typed });   // the value the dialog showed, trimmed, not the raw field
      if (r.result === 'REJECTED') { setError(r.reason); return; }
      setOk(String(r.message ?? 'Done.'));
      setMawb('');
      onChanged(r.server_version as number);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  };

  const state = MAWB_STATE[ms.mawb_state];

  return (
    <>
      <div className="page-head">
        <div>
          <button className="ghost small" data-testid="back" onClick={onBack}>← Master shipments</button>
          <h1><Ident>{ms.flight_number ?? 'Flight'}</Ident></h1>
          <p>
            Job <span data-testid="master-job-number"><Ident>{ms.job_number}</Ident></span> ·{' '}
            {ms.carrier_name ?? 'Carrier not set'} · {MODE[ms.mode] ?? ms.mode} ·{' '}
            <Ident>{ms.origin_code ?? '—'} → {ms.dest_code ?? '—'}</Ident>{' '}
            · {ms.lr_count} LR{ms.lr_count === 1 ? '' : 's'}, {ms.pieces} pcs, {ms.weight_kg} kg
          </p>
        </div>
        <Badge tone={state.tone}>{state.text}</Badge>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {ok && <Alert kind="ok">{ok}</Alert>}

      <div className="grid2">
        {/* ── the MAWB ─────────────────────────────────────────────────────────────── */}
        <div className="card" data-testid="mawb-card">
          <div className="card-head"><h3>Master air waybill</h3>{ms.mawb_number && <span className="label">assigned {dateTimeOf(ms.mawb_assigned_at)}</span>}</div>
          <div className="card-body">
            {ms.mawb_number ? (
              <>
                <div className="detail"><Ident className="t-num">{ms.mawb_number}</Ident></div>
                <p className="hint" style={{ marginTop: 8 }}>
                  {ms.mawb_events > 0
                    ? 'Recorded as an assignment, not as a field: the pre-alert below was generated from it, in the same transaction.'
                    : 'This number has no assignment behind it, so nothing was generated from it. It was written straight into the column.'}
                </p>
              </>
            ) : (
              <p className="hint" style={{ marginBottom: 14 }}>
                No MAWB yet. Typing it here is what generates the pre-alert for every LR on this flight — it is a
                step with a record, not an edit.
              </p>
            )}
            {!can('AssignMAWB') ? (
              <p className="hint" style={{ marginTop: 14 }}>You can see this flight, but your role does not assign its MAWB.</p>
            ) : (
            <form className="stack" style={{ gap: 12, marginTop: 14 }} onSubmit={assign}>
              <label className="field"><span>{ms.mawb_number ? 'Re-enter or correct the MAWB' : 'MAWB number'}</span>
                <input value={mawb} data-testid="mawb-input" placeholder="098-12345678" required
                  onChange={(e) => setMawb(e.target.value)} />
              </label>
              <div className="inline">
                <button className="primary" type="submit" disabled={busy} data-testid="assign-mawb">
                  {busy ? 'Assigning…' : ms.mawb_number ? 'Assign' : `Assign and generate the pre-alert${ms.lr_count ? ` for ${ms.lr_count} LR${ms.lr_count === 1 ? '' : 's'}` : ''}`}
                </button>
              </div>
              <p className="hint">
                {ms.mawb_number
                  ? 'The same number again regenerates the pre-alert and changes nothing else. A different number is refused — a MAWB is not corrected from a screen.'
                  : 'One transaction: the number, the assignment record, and one pre-alert trigger per LR on this flight.'}
              </p>
            </form>
            )}
          </div>
        </div>

        {/* ── the pre-alert this produced ──────────────────────────────────────────── */}
        <div className="card" data-testid="prealert-card">
          <div className="card-head"><h3>Pre-alert</h3>{ms.pre_alert && <span className="label">{ms.pre_alert.status === 'sent' ? `sent ${dateTimeOf(ms.pre_alert.sent_at)}` : 'generated'}</span>}</div>
          <div className="card-body">
            {ms.pre_alert ? (
              <>
                <dl className="dl">
                  <dt>Document</dt><dd><Ident>{ms.pre_alert.reference}</Ident></dd>
                  <dt>Covers</dt><dd>{ms.pre_alert.house_record_ids.length} LR{ms.pre_alert.house_record_ids.length === 1 ? '' : 's'}</dd>
                  <dt>Subject</dt><dd>{ms.pre_alert.rendered_subject}</dd>
                </dl>
                <h4 style={{ marginTop: 16 }}>Who it went to</h4>
                {ms.dispatches.length === 0
                  ? <p className="hint">Generated, not yet dispatched.</p>
                  : (
                    <table data-testid="dispatches">
                      <thead><tr><th>Recipient</th><th>As</th><th>Channel</th><th>Status</th></tr></thead>
                      <tbody>
                        {ms.dispatches.map((d) => (
                          <tr key={d.id} data-testid={`dispatch-${d.recipient}`}>
                            <td>{d.recipient_name ?? d.recipient}<div className="hint">{d.recipient}</div></td>
                            <td>{ROLE_TEXT[d.recipient_role] ?? d.recipient_role}</td>
                            <td>{CHANNEL_TEXT[d.channel] ?? d.channel}</td>
                            <td><Badge tone={d.status === 'sent' ? 'ok' : d.status === 'failed' ? 'error' : d.status === 'skipped' ? 'warn' : 'info'}>{d.status}</Badge>
                              {d.error && <div className="hint">{d.error}</div>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
              </>
            ) : (
              <p className="hint">
                {!ms.pre_alert_visible
                  ? 'The pre-alert and who it went to are not shown for your role.'
                  : ms.mawb_number
                  ? 'The trigger has been recorded; the document is built when the dispatch run next drains the queue.'
                  : 'A pre-alert is generated from the MAWB. There is nothing to show until one is assigned.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ── AT-DECA-003 · the document itself, and every copy that went out ───────────
          Until this card existed the platform generated a pre-alert body, stored it, rendered a
          separate copy per recipient, and showed an operator only the SUBJECT LINE. The document
          the customer reads was unreadable from here. Both are shown, side by side in one reader,
          because the difference between them is the thing worth checking: the customer's copy is
          filtered to that customer's own LRs and the destination agent's is not. */}
      {ms.pre_alert && (
        <div className="card" style={{ marginTop: 20 }} data-testid="prealert-reader">
          <div className="card-head">
            <h3>The pre-alert, as it reads</h3>
            <span className="label">{doc ? `${doc.dispatch_count} cop${doc.dispatch_count === 1 ? 'y' : 'ies'} sent from it` : 'loading'}</span>
          </div>
          <div className="card-body">
            {docError && <Alert kind="error">{docError}</Alert>}
            {!doc && !docError && <div className="empty">Loading the document…</div>}
            {doc && (
              <>
                <div className="doc-tabs" data-testid="prealert-copies">
                  <button className={reading === 'document' ? 'chip on' : 'chip'} data-testid="copy-document"
                    onClick={() => setReading('document')}>
                    Master document
                    <span className="hint">every LR under the MAWB</span>
                  </button>
                  {(copies ?? []).map((c) => (
                    <button key={c.id} className={reading === c.id ? 'chip on' : 'chip'} data-testid={`copy-${c.recipient_role}`}
                      onClick={() => setReading(c.id)}>
                      {ROLE_TEXT[c.recipient_role] ?? c.recipient_role} copy
                      <span className="hint">{c.recipient_name ?? c.recipient}</span>
                    </button>
                  ))}
                </div>
                {(() => {
                  const sel = reading === 'document' ? null : (copies ?? []).find((c) => c.id === reading) ?? null;
                  const body = sel ? sel.rendered_body : doc.rendered_body;
                  const subject = sel ? sel.rendered_subject : doc.rendered_subject;
                  // MEASURED on the two strings that are on screen, not asserted in prose: if a
                  // future change made every audience render the same text, this line would say so.
                  const same = sel ? sel.rendered_body === doc.rendered_body : true;
                  const shown = body.split('\n').filter((l) => l.startsWith('SHIPMENT ')).length;
                  const whole = doc.rendered_body.split('\n').filter((l) => l.startsWith('SHIPMENT ')).length;
                  return (
                    <>
                      <dl className="dl" style={{ marginTop: 14 }}>
                        <dt>Subject</dt><dd data-testid="reading-subject">{subject}</dd>
                        <dt>Shipments in this copy</dt>
                        <dd data-testid="reading-scope">
                          {shown} of {whole}
                          {sel && (
                            <> · <Badge tone={same ? 'error' : 'ok'} >
                              {same ? 'identical to the master document' : 'different text from the master document'}
                            </Badge></>
                          )}
                        </dd>
                        {sel && (<>
                          <dt>Sent to</dt>
                          <dd>{sel.recipient_name ?? sel.recipient} <span className="hint">{sel.recipient} · {(CHANNEL_TEXT[sel.channel] ?? sel.channel).toLowerCase()} · {sel.status}</span></dd>
                        </>)}
                      </dl>
                      <pre className="doc-body" data-testid="prealert-body">{body}</pre>
                    </>
                  );
                })()}
                <p className="hint" style={{ marginTop: 12 }}>
                  The master document is stored once on the pre-alert. Each recipient's copy is
                  rendered separately and stored with the dispatch, so what is shown here is the text
                  that was actually sent to that party — not this screen's rendering of it.
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── the LRs riding it ──────────────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head"><h3>On this flight</h3><span className="label">{ms.lrs.length} LR{ms.lrs.length === 1 ? '' : 's'}</span></div>
        {ms.lrs.length === 0
          ? <div className="empty">No LR is on this flight yet. Put one on it from the LR's own page.</div>
          : (
            <table data-testid="master-lrs">
              <thead><tr>
                <th>LR</th><th>Customer</th><th>To</th><th>Status</th>
                <th className="t-num">Pieces</th><th className="t-num">Chargeable</th><th>Pre-alert</th><th />
              </tr></thead>
              <tbody>
                {ms.lrs.map((l) => (
                  <tr key={l.id} data-testid={`ms-lr-${l.lr_number}`}>
                    <td><Ident>{l.lr_number}</Ident><div className="hint">{l.consignor_name} to {l.consignee_name}</div></td>
                    <td title={l.customer_code ?? undefined}>{l.customer_name ?? '—'}</td>
                    <td><Ident>{l.dest_code ?? '—'}</Ident></td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className="t-num num">{l.declared_pieces ?? '—'}</td>
                    <td className="t-num num">{l.chargeable_weight ?? '—'}</td>
                    <td>{l.pre_alert_events > 0
                      ? <Badge tone="ok">{l.pre_alert_events === 1 ? 'Generated' : `Generated ${l.pre_alert_events}×`}</Badge>
                      : <Badge tone={ms.mawb_number ? 'error' : 'neutral'}>{ms.mawb_number ? 'Missing' : 'Waiting on the MAWB'}</Badge>}</td>
                    <td><div className="row-actions"><button className="secondary" onClick={() => onOpenLr(l.id)}>Open</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      {/* ── the timeline ───────────────────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head"><h3>What has happened to this flight</h3><span className="label">{ms.timeline.length} entries</span></div>
        <div className="card-body">
          {ms.timeline.length === 0 ? <div className="empty">Nothing recorded yet.</div> : (
            <div className="timeline">
              {ms.timeline.map((e) => (
                <div className="tl-item" key={e.id} data-testid={`ms-event-${e.event_type}`}>
                  <span className={`tl-dot ${e.source}`} />
                  <div className="tl-head">
                    <span className="tl-type">{EVENT_TEXT[e.event_type] ?? e.event_type}</span>
                    <span className="tl-when">{dateTimeOf(e.occurred_at)}</span>
                    <Badge tone={e.source === 'mobile' ? 'ok' : 'neutral'}>{e.source === 'mobile' ? 'Field app' : e.source === 'web' ? 'Desk' : 'System'}</Badge>
                  </div>
                  {eventDetail(e) && <div className="tl-note">{eventDetail(e)}</div>}
                  {e.actor_name && <div className="hint">{e.actor_name}</div>}
                </div>
              ))}
            </div>
          )}
          <p className="hint" style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            The MAWB and its pre-alerts are entries here, each with its time and who did it, not a number typed into a column.
          </p>
        </div>
      </div>
      {dialog}
    </>
  );
}
