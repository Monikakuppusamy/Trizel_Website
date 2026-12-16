/**
 * (a) Booking inbox · the requests waiting to become LRs (docs/01 §8 step 1, proposal row P1).
 *
 * One row per requested booking, oldest first, because the oldest is the one keeping a customer
 * waiting. "Convert to LR" opens the draft LR form with everything the customer already told us.
 */
import { useCallback, useEffect, useState } from 'react';
import { getBookings, sendCommand, type Booking } from './api';
import { Alert, Badge, Ident, MODE, agoOf, dateOf } from './ui';
import { LoadState, useCanRunOps } from '../shell';

export function BookingInbox({ onConvert, onOpenLr, refreshKey, onChanged }: {
  onConvert: (booking: Booking) => void;
  onOpenLr: (lrId: string) => void;
  refreshKey: number;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const can = useCanRunOps();

  const load = useCallback(async () => {
    try { setRows(await getBookings()); setError(null); } catch (e) { setError(String((e as Error).message)); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const decline = async (booking: Booking) => {
    setBusy(true); setError(null);
    try {
      const r = await sendCommand('DeclineBooking', 'booking', booking.id, { reason });
      if (r.result === 'REJECTED') { setError(r.reason); return; }
      setDeclining(null); setReason(''); await load(); onChanged();
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  };

  // "Oldest first" is what the heading promises and what an operator needs (the oldest request is the one
  // keeping a customer waiting). The server lists newest first, so the order is made true HERE.
  const waiting = (rows ?? []).filter((b) => b.status === 'requested')
    .sort((a, b) => new Date(a.requested_at).getTime() - new Date(b.requested_at).getTime());
  const settled = (rows ?? []).filter((b) => b.status !== 'requested');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Bookings</h1>
          <p>{waiting.length === 0 ? 'Nothing is waiting to be turned into an LR.'
            : `${waiting.length} ${waiting.length === 1 ? 'request is' : 'requests are'} waiting to become an LR. Oldest first.`}</p>
        </div>
      </div>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}

      <div className="card" data-testid="booking-inbox">
        <div className="card-head"><h3>Waiting</h3><span className="label">{waiting.length} to convert</span></div>
        {rows === null ? <LoadState what="the bookings" error={error} onRetry={() => { setError(null); load(); }} />
          : waiting.length === 0 ? <div className="empty">The inbox is clear.</div>
          : (
            <table>
              <thead><tr>
                <th>Customer</th><th>Route</th><th>Cargo</th><th>Pickup</th><th>PO number</th><th>Waiting</th><th />
              </tr></thead>
              <tbody>
                {waiting.map((b) => (
                  <tr key={b.id} data-testid={`booking-${b.po_number}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.customer_name}</div>
                      <div className="hint">{b.consignor_name} to {b.consignee_name}</div>
                      <div style={{ marginTop: 5 }}>
                        <Badge tone={b.source === 'portal' ? 'info' : 'neutral'}>{b.source === 'portal' ? 'From the portal' : 'Taken by ops'}</Badge>
                      </div>
                    </td>
                    <td>
                      <Ident>{b.origin_code ?? '—'} → {b.dest_code ?? '—'}</Ident>
                      <div className="hint">{MODE[b.mode] ?? b.mode}</div>
                    </td>
                    <td>
                      <span className="num">{b.pieces ?? '—'}</span> pcs · <span className="num">{b.declared_weight_kg ?? '—'}</span> kg
                      <div className="hint">{b.commodity ?? '—'}</div>
                      {b.refs.length > 0 && (
                        <div className="hint" style={{ marginTop: 4 }}>
                          {b.refs[0]!.e_way_bill_number && <>E-Way Bill <Ident>{b.refs[0]!.e_way_bill_number}</Ident></>}
                          {b.refs[0]!.part_numbers.length > 0 && <> · {b.refs[0]!.part_numbers.length} part numbers</>}
                        </div>
                      )}
                    </td>
                    <td>{dateOf(b.pickup_date)}</td>
                    <td><Ident>{b.po_number ?? '—'}</Ident></td>
                    <td>{agoOf(b.requested_at)}</td>
                    <td>
                      <div className="row-actions">
                        {can('CreateDraftLR') && <button className="primary small" data-testid={`convert-${b.po_number}`} onClick={() => onConvert(b)}>Convert to LR</button>}
                        {can('DeclineBooking') && <button className="ghost small" onClick={() => { setDeclining(declining === b.id ? null : b.id); setReason(''); }}>Decline</button>}
                        {!can('CreateDraftLR') && !can('DeclineBooking') && <span className="hint">View only</span>}
                      </div>
                      {declining === b.id && (
                        <div className="stack" style={{ marginTop: 10, gap: 8 }}>
                          <label className="field">
                            <span>Why are we declining? The customer will be told.</span>
                            <input value={reason} data-testid="decline-reason" onChange={(e) => setReason(e.target.value)}
                              placeholder="No capacity on tomorrow's flight" />
                          </label>
                          <div className="row-actions">
                            <button className="secondary small" disabled={busy || reason.trim() === ''} onClick={() => decline(b)}>
                              {busy ? 'Saving…' : 'Decline this booking'}
                            </button>
                            <button className="ghost small" onClick={() => setDeclining(null)}>Keep it</button>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      {settled.length > 0 && (
        <div className="card" style={{ marginTop: 20 }}>
          <div className="card-head"><h3>Already handled</h3></div>
          <table>
            <thead><tr><th>Customer</th><th>PO number</th><th>What happened</th><th>Requested</th></tr></thead>
            <tbody>
              {settled.map((b) => (
                <tr key={b.id}>
                  <td>{b.customer_name}</td>
                  <td><Ident>{b.po_number ?? '—'}</Ident></td>
                  <td>
                    {b.status === 'converted' && b.converted_lr_id ? (
                      <button className="ghost small" onClick={() => onOpenLr(b.converted_lr_id!)}>
                        Became <Ident>{b.converted_lr_number}</Ident>
                      </button>
                    ) : b.status === 'declined' ? (
                      <span><Badge tone="warn">Declined</Badge> <span className="hint">{b.decline_reason}</span></span>
                    ) : <Badge>{b.status}</Badge>}
                  </td>
                  <td>{agoOf(b.requested_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
