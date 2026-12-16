/**
 * P2 + P3 · one shipment: where it is, and every document that exists for it.
 *
 * The journey rail is the field app's own shape — done, now, next — because the customer is asking
 * the same question the driver's screen answers, from the other side.
 *
 * Documents are ONE TAP AWAY and are honest. All four the proposal names are listed on every
 * shipment, and the panel says exactly one of two things about each: here it is, or here is why it
 * is not here yet.
 *
 * As of 23 Aug all four CAN have bytes. TRZ-DOC renders the lorry receipt, Trizel's air waybill
 * record and the tax invoice as A4 print pages (packages/domain/src/documentRender.ts) and stores
 * them in public.lr_documents; migration 037's trigger binds them to this projection, so nothing on
 * this screen special-cases them — a row becomes openable because bytes exist, exactly as the POD
 * row always did.
 *
 * The apology path is NOT removed, because it is still the right answer often: a shipment that has
 * not flown has no air waybill, a shipment nobody has invoiced has no invoice, and an LR whose
 * receipt has not been generated yet says so. What changed is that those sentences are now about a
 * document that does not exist YET, rather than about a generator that does not exist at all.
 */
import { useState } from 'react';
import { openDocument, type BookingRequest, type PortalDocument, type Shipment, type Step } from './api';
import { Alert, Ident, Journey, MODE, PAYMENT, StatusBadge, dateOf, dateTimeOf } from './ui';

const kb = (n: number | null) => (n == null ? '' : n < 1024 ? `${n} bytes` : `${Math.round(n / 1024)} KB`);

/** What the customer is about to open, in their words. Short: the row already carries a size and a
 *  date, and the document itself tells the reader it prints to A4. */
const formatOf = (contentType: string | null) =>
  contentType?.startsWith('text/html') ? 'A4 page'
  : contentType === 'image/jpeg' ? 'Photograph'
  : contentType ?? '';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (<><dt>{label}</dt><dd>{children}</dd></>);
}

export function ShipmentDetail({ data, onBack }: {
  data: { shipment: Shipment; steps: Step[]; documents: PortalDocument[]; request: BookingRequest | null };
  onBack: () => void;
}) {
  const { shipment: s, steps, documents, request } = data;
  const [error, setError] = useState<string | null>(null);

  const open = async (doc: PortalDocument) => {
    setError(null);
    try { await openDocument(doc); }
    catch (e) { setError(String((e as Error).message)); }
  };

  return (
    <>
      <button className="back" data-testid="back" onClick={onBack}>← All shipments</button>

      <div className="portal-hero">
        <div>
          <h1><Ident>{s.lr_number}</Ident></h1>
          <p>
            {s.origin ?? s.origin_code} → {s.destination ?? s.destination_code} · {MODE[s.mode] ?? s.mode}
            {s.commodity ? ` · ${s.commodity}` : ''}
          </p>
        </div>
        <div className="spacer" />
        <StatusBadge shipment={s} />
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="detail-grid">
        <div className="stack">
          <div className="card">
            <div className="card-head"><b>Where it is</b></div>
            <div className="card-body"><Journey steps={steps} /></div>
          </div>

          <div className="card">
            <div className="card-head"><b>The shipment</b></div>
            <div className="card-body">
              <dl className="dl">
                <Row label="LR date">{dateOf(s.lr_date)}</Row>
                <Row label="From">{s.consignor_name}</Row>
                <Row label="To">{s.consignee_name}{s.consignee_address ? <><br /><span className="hint">{s.consignee_address}</span></> : null}</Row>
                <Row label="Pieces">{s.pieces ?? '—'}</Row>
                <Row label="Weight declared">{s.declared_weight_kg != null ? `${Number(s.declared_weight_kg)} kg` : '—'}</Row>
                <Row label="Weight at pickup">{s.actual_weight_kg != null ? `${Number(s.actual_weight_kg)} kg` : '—'}</Row>
                <Row label="Chargeable weight">{s.chargeable_weight_kg != null ? `${Number(s.chargeable_weight_kg)} kg` : '—'}</Row>
                <Row label="Service">{MODE[s.mode] ?? s.mode}{s.payment_mode ? ` · ${PAYMENT[s.payment_mode] ?? s.payment_mode}` : ''}</Row>
                {s.po_number && <Row label="Your PO">{s.po_number}</Row>}
                {s.flight_number && <Row label="Flight"><Ident>{s.flight_number}</Ident></Row>}
                {s.mawb_number && <Row label="Air waybill"><Ident>{s.mawb_number}</Ident></Row>}
                {(s.etd || s.atd) && <Row label="Departure">{s.atd ? `${dateTimeOf(s.atd)} (actual)` : `${dateTimeOf(s.etd)} (planned)`}</Row>}
                {(s.eta || s.ata) && <Row label="Arrival">{s.ata ? `${dateTimeOf(s.ata)} (actual)` : `${dateTimeOf(s.eta)} (planned)`}</Row>}
                {s.delivered_at && <Row label="Delivered">{dateTimeOf(s.delivered_at)}{s.recipient_name ? ` · received by ${s.recipient_name}` : ''}</Row>}
              </dl>
            </div>
          </div>

          {request && (
            <div className="card">
              <div className="card-head"><b>Your request</b><span className="hint">{request.reference}</span></div>
              <div className="card-body">
                <dl className="dl">
                  <Row label="Sent">{dateTimeOf(request.submitted_at)}</Row>
                  <Row label="Status">{request.status_label}</Row>
                  {request.po_number && <Row label="PO number">{request.po_number}</Row>}
                </dl>
                {request.refs?.length > 0 && (
                  <div className="req-refs">
                    <span className="label">Your references</span>
                    {request.refs.map((r, i) => (
                      <div key={i}>
                        {r.customer_invoice_number && <>Invoice <Ident>{r.customer_invoice_number}</Ident>{' '}</>}
                        {r.e_way_bill_number && <>· E-Way Bill <Ident>{r.e_way_bill_number}</Ident>{' '}</>}
                        {r.part_numbers?.length > 0 && <>· {r.part_numbers.map((p, j) => `${p} × ${r.quantities[j]}`).join(', ')}</>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head"><b>Documents</b></div>
          <div className="card-body">
            <div className="docs">
              {documents.map((doc) => (
                <div key={doc.id} className={`doc${doc.available ? ' ready' : ''}`} data-testid={`doc-${doc.kind}`}>
                  <div className="doc-body">
                    <div className="doc-title">{doc.title}</div>
                    {doc.available
                      ? <div className="doc-size">{formatOf(doc.content_type)} · {kb(doc.byte_size)}{doc.issued_at ? ` · ${dateOf(doc.issued_at)}` : ''}</div>
                      : <div className="doc-reason">{doc.unavailable_reason}</div>}
                  </div>
                  <div className="doc-action">
                    {doc.available
                      ? <button className="primary" data-testid={`open-${doc.kind}`} onClick={() => open(doc)}>Open</button>
                      : <span className="hint">Not yet</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
