/**
 * P1 · booking request.
 *
 * The proposal's whole payload: service mode, route, packages, weight, pickup date, invoice
 * references, part numbers, PO number and E-Way Bill numbers. The references are a REPEATING
 * section, because docs/01 §18.2 asks for one per customer invoice received and the driver's own
 * screen is missing exactly that (docs/15 A.2 M1).
 *
 * The request goes into the carrier's own booking inbox (public.bookings, source=portal) through
 * public.submit_portal_booking — the same rows the ops desk converts with CreateDraftLR. There is
 * deliberately no second queue: a portal request has to land where a phoned-in request lands.
 *
 * Every rejection the customer can see is a sentence written by the server, never a field name.
 */
import { useState } from 'react';
import { submitBooking, type Reference } from './api';
import { Alert } from './ui';

interface RefRow { customer_invoice_number: string; e_way_bill_number: string; parts: Array<{ part: string; qty: string }> }

const emptyRef = (): RefRow => ({ customer_invoice_number: '', e_way_bill_number: '', parts: [] });

export function RequestForm({ reference, onSent, onCancel }: {
  reference: Reference; onSent: (referenceCode: string) => void; onCancel: () => void;
}) {
  const [form, setForm] = useState({
    consignor_name: '', consignor_address: '', consignor_pin: '',
    consignee_name: '', consignee_address: '', consignee_pin: '',
    mode: 'air_a2a', payment_mode: 'prepaid',
    origin_location_id: '', destination_location_id: '',
    pieces: '', declared_weight_kg: '', commodity: '', pickup_date: '', po_number: '', notes: '',
  });
  const [refs, setRefs] = useState<RefRow[]>([emptyRef()]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const patchRef = (i: number, patch: Partial<RefRow>) =>
    setRefs((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSending(true);
    try {
      const payload = {
        ...form,
        refs: refs
          .map((r) => ({
            customer_invoice_number: r.customer_invoice_number.trim() || null,
            e_way_bill_number: r.e_way_bill_number.trim() || null,
            part_numbers: r.parts.filter((p) => p.part.trim()).map((p) => p.part.trim()),
            quantities: r.parts.filter((p) => p.part.trim()).map((p) => Number(p.qty || 0)),
          }))
          .filter((r) => r.customer_invoice_number || r.e_way_bill_number || r.part_numbers.length > 0),
      };
      const out = await submitBooking(payload);
      onSent(out.request.reference);
    } catch (err) {
      setError(String((err as Error).message));
    } finally {
      setSending(false);
    }
  }

  const airports = (
    <>
      <option value="">Choose…</option>
      {reference.airports.map((a) => (
        <option key={a.id} value={a.id}>{a.location_code} · {a.city_name ?? a.state_province ?? ''}</option>
      ))}
    </>
  );

  return (
    <>
      <button className="back" onClick={onCancel}>← All shipments</button>
      <div className="portal-hero">
        <div>
          <h1>New booking request</h1>
          <p>Tell {reference.carriers[0]?.carrier_name ?? 'your carrier'} what is moving. They confirm it and turn it into a lorry receipt you can track here.</p>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <form className="card" onSubmit={send} data-testid="request-form">
        <div className="card-body">
          <section className="form-section">
            <span className="label">Service</span>
            <div className="grid4">
              <label className="field"><span>Service</span>
                <select value={form.mode} onChange={set('mode')} data-testid="mode">
                  {reference.modes.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
              <label className="field"><span>Payment</span>
                <select value={form.payment_mode} onChange={set('payment_mode')} data-testid="payment_mode">
                  {reference.payment_modes.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </label>
              <label className="field"><span>From airport</span>
                <select value={form.origin_location_id} onChange={set('origin_location_id')} data-testid="origin">{airports}</select>
              </label>
              <label className="field"><span>To airport</span>
                <select value={form.destination_location_id} onChange={set('destination_location_id')} data-testid="destination">{airports}</select>
              </label>
            </div>
          </section>

          <section className="form-section">
            <span className="label">Who is sending it</span>
            <div className="grid3">
              <label className="field"><span>Consignor</span>
                <input value={form.consignor_name} onChange={set('consignor_name')} data-testid="consignor_name" /></label>
              <label className="field"><span>Pickup address</span>
                <input value={form.consignor_address} onChange={set('consignor_address')} data-testid="consignor_address" /></label>
              <label className="field"><span>PIN</span>
                <input className="mono" value={form.consignor_pin} onChange={set('consignor_pin')} data-testid="consignor_pin" /></label>
            </div>
          </section>

          <section className="form-section">
            <span className="label">Who is receiving it</span>
            <div className="grid3">
              <label className="field"><span>Consignee</span>
                <input value={form.consignee_name} onChange={set('consignee_name')} data-testid="consignee_name" /></label>
              <label className="field"><span>Delivery address</span>
                <input value={form.consignee_address} onChange={set('consignee_address')} data-testid="consignee_address" /></label>
              <label className="field"><span>PIN</span>
                <input className="mono" value={form.consignee_pin} onChange={set('consignee_pin')} data-testid="consignee_pin" /></label>
            </div>
          </section>

          <section className="form-section">
            <span className="label">The cargo</span>
            <div className="grid4">
              <label className="field"><span>Pieces</span>
                <input className="mono" inputMode="numeric" value={form.pieces} onChange={set('pieces')} data-testid="pieces" /></label>
              <label className="field"><span>Weight (kg)</span>
                <input className="mono" inputMode="decimal" value={form.declared_weight_kg} onChange={set('declared_weight_kg')} data-testid="weight" /></label>
              <label className="field"><span>What it is</span>
                <input value={form.commodity} onChange={set('commodity')} data-testid="commodity" /></label>
              <label className="field"><span>Pickup date</span>
                <input type="date" value={form.pickup_date} onChange={set('pickup_date')} data-testid="pickup_date" /></label>
            </div>
          </section>

          <section className="form-section">
            <span className="label">Your references</span>
            <p className="hint" style={{ marginBottom: 10 }}>
              One block per invoice you are shipping against. Part numbers and quantities pair up, one for one.
            </p>
            {refs.map((r, i) => (
              <div className="ref-row" key={i} data-testid={`ref-${i}`}>
                <label className="field"><span>Your invoice number</span>
                  <input className="mono" value={r.customer_invoice_number} data-testid={`ref-invoice-${i}`}
                    onChange={(e) => patchRef(i, { customer_invoice_number: e.target.value })} /></label>
                <label className="field"><span>E-Way Bill number</span>
                  <input className="mono" value={r.e_way_bill_number} data-testid={`ref-ewb-${i}`}
                    onChange={(e) => patchRef(i, { e_way_bill_number: e.target.value })} /></label>
                <div className="parts">
                  {r.parts.map((p, j) => (
                    <div className="part-row" key={j}>
                      <label className="field"><span>Part number</span>
                        <input className="mono" value={p.part} data-testid={`ref-${i}-part-${j}`}
                          onChange={(e) => patchRef(i, { parts: r.parts.map((q, k) => (k === j ? { ...q, part: e.target.value } : q)) })} /></label>
                      <label className="field"><span>Qty</span>
                        <input className="mono" inputMode="numeric" value={p.qty} data-testid={`ref-${i}-qty-${j}`}
                          onChange={(e) => patchRef(i, { parts: r.parts.map((q, k) => (k === j ? { ...q, qty: e.target.value } : q)) })} /></label>
                      <button type="button" className="linkish" onClick={() => patchRef(i, { parts: r.parts.filter((_, k) => k !== j) })}>Remove</button>
                    </div>
                  ))}
                  <button type="button" className="linkish" data-testid={`add-part-${i}`}
                    onClick={() => patchRef(i, { parts: [...r.parts, { part: '', qty: '' }] })}>+ Add a part number</button>
                </div>
              </div>
            ))}
            <button type="button" className="linkish" data-testid="add-ref" onClick={() => setRefs((rs) => [...rs, emptyRef()])}>
              + Add another invoice
            </button>
          </section>

          <section className="form-section">
            <span className="label">Anything else</span>
            <div className="grid2">
              <label className="field"><span>Your PO number</span>
                <input className="mono" value={form.po_number} onChange={set('po_number')} data-testid="po_number" /></label>
              <label className="field"><span>Note for the team</span>
                <input value={form.notes} onChange={set('notes')} data-testid="notes" /></label>
            </div>
          </section>

          <div className="row-actions" style={{ marginTop: 18 }}>
            <button className="primary" type="submit" disabled={sending} data-testid="send-request">
              {sending ? 'Sending…' : 'Send request'}
            </button>
            <button className="secondary" type="button" onClick={onCancel}>Cancel</button>
          </div>
        </div>
      </form>
    </>
  );
}
