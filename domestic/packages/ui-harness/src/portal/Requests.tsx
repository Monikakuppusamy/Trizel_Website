/**
 * P1, the other half · the requests this customer has sent, and what became of each one.
 *
 * A request that was accepted names the lorry receipt it became and links to it, so the customer
 * never has to work out which shipment their request turned into. A request that was not accepted
 * carries the team's reason, in the team's words.
 */
import { useEffect, useState } from 'react';
import { getRequests, type BookingRequest } from './api';
import { Alert, Badge, Ident, MODE, dateOf, dateTimeOf } from './ui';
import { LoadState } from '../shell';

const tone = (status: string) =>
  status === 'converted' ? 'ok' : status === 'declined' ? 'warn' : status === 'cancelled' ? 'neutral' : 'info';

export function Requests({ onOpenShipment, refreshKey, onNew }: {
  onOpenShipment: (id: string) => void; refreshKey: number; onNew: () => void;
}) {
  const [rows, setRows] = useState<BookingRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stale = false;
    setError(null);
    getRequests()
      .then((r) => { if (!stale) setRows(r.requests); })
      .catch((e) => { if (!stale) setError(String((e as Error).message)); });
    return () => { stale = true; };
  }, [refreshKey, tries]);

  return (
    <>
      <div className="portal-hero">
        <div>
          <h1>Your requests</h1>
          <p>Everything you have asked us to move, and where each one got to.</p>
        </div>
        <div className="spacer" />
        <button className="primary" data-testid="new-request" onClick={onNew}>New request</button>
      </div>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {rows === null && <LoadState what="your requests" error={error} onRetry={() => setTries((t) => t + 1)} />}
      {rows?.length === 0 && <div className="quiet">You have not sent a request yet.</div>}

      {rows?.map((r) => (
        <div className="req" key={r.id} data-testid={`req-${r.reference}`}>
          <div className="req-top">
            <Ident>{r.reference}</Ident>
            <Badge tone={tone(r.status) as any}>{r.status_label}</Badge>
            {r.converted_lr_number && (
              <button className="linkish" data-testid={`open-${r.converted_lr_number}`}
                onClick={() => r.converted_portal_shipment_id && onOpenShipment(r.converted_portal_shipment_id)}>
                Track <Ident>{r.converted_lr_number}</Ident>
              </button>
            )}
          </div>
          <div className="req-meta">
            <span>Sent {dateTimeOf(r.submitted_at)}</span>
            {r.origin_code && <span><Ident>{r.origin_code}</Ident> → <Ident>{r.destination_code ?? '—'}</Ident></span>}
            {r.mode && <span>{MODE[r.mode] ?? r.mode}</span>}
            {r.pieces != null && <span>{r.pieces} pieces</span>}
            {r.declared_weight_kg != null && <span>{Number(r.declared_weight_kg)} kg</span>}
            {r.pickup_date && <span>Pickup {dateOf(r.pickup_date)}</span>}
            {r.po_number && <span>PO {r.po_number}</span>}
          </div>
          {r.decline_reason && <div className="req-refs"><span className="label">Why not</span>{r.decline_reason}</div>}
          {r.refs?.length > 0 && (
            <div className="req-refs">
              <span className="label">Your references</span>
              {r.refs.map((x, i) => (
                <div key={i}>
                  {x.customer_invoice_number && <>Invoice <Ident>{x.customer_invoice_number}</Ident>{' '}</>}
                  {x.e_way_bill_number && <>· E-Way Bill <Ident>{x.e_way_bill_number}</Ident>{' '}</>}
                  {x.part_numbers?.length > 0 && <>· {x.part_numbers.map((p, j) => `${p} × ${x.quantities[j]}`).join(', ')}</>}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
