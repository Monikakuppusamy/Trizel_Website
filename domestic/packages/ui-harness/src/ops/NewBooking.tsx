/**
 * (g) Phone-in booking capture · AT-DECA-002.
 *
 * `CreateBooking` has existed on the server since wave 1 (routes/ops.ts) and had NO screen. Every
 * booking in the demo therefore arrived either from a seed script or from the customer portal —
 * and most of Broekman's bookings arrive by telephone. An operator with the customer on the line
 * had nowhere to type, so the inbox only ever showed requests the customer had entered themselves.
 *
 * Written for someone holding a phone, which is why it is one column and not four: the fields sit
 * in the order the call goes — who is calling, what is moving, where from and to, when, and what
 * they quoted as their reference. Nothing here is required except the four the server insists on
 * (customer, consignor, consignee, and a mode it supports), because a caller rarely knows the
 * weight and the operator should not have to invent one to save the call.
 *
 * It creates a BOOKING, not an LR. That distinction is the whole point of the inbox: the request
 * is recorded first, and converting it into a numbered LR is a second, separate act with its own
 * screen (DraftLrForm) and its own event. `source` is 'ops', so the inbox tells a phone booking
 * apart from a portal one on sight.
 */
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { sendCommand, type Reference } from './api';
import { Alert, Ident } from './ui';

const RefSchema = z.object({
  customer_invoice_number: z.string().trim().optional(),
  e_way_bill_number: z.string().trim().optional(),
  part_numbers: z.string().trim().optional(),   // comma separated on screen, arrays on the wire
  quantities: z.string().trim().optional(),
});
const FormSchema = z.object({
  customer_id: z.string().uuid('Pick the customer who is calling'),
  mode: z.enum(['air_a2a', 'air_d2d']),
  payment_mode: z.enum(['prepaid', 'to_be_billed', 'to_pay']),
  origin_location_id: z.string().uuid().or(z.literal('')),
  destination_location_id: z.string().uuid().or(z.literal('')),
  consignor_name: z.string().trim().min(1, 'The consignor (who hands over the cargo) needs a name'),
  consignor_address: z.string().trim().optional(),
  consignor_pin: z.string().trim().optional(),
  consignee_name: z.string().trim().min(1, 'The consignee (who receives it) needs a name'),
  consignee_address: z.string().trim().optional(),
  consignee_pin: z.string().trim().optional(),
  pieces: z.coerce.number().int().positive('Pieces must be a positive count').or(z.literal('')),
  declared_weight_kg: z.coerce.number().positive('Declared weight must be a positive number of kilograms').or(z.literal('')),
  commodity: z.string().trim().optional(),
  pickup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').or(z.literal('')),
  po_number: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  refs: z.array(RefSchema),
});
type FormValues = z.input<typeof FormSchema>;

const splitList = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '');

const EMPTY: FormValues = {
  customer_id: '', mode: 'air_a2a', payment_mode: 'prepaid',
  origin_location_id: '', destination_location_id: '',
  consignor_name: '', consignor_address: '', consignor_pin: '',
  consignee_name: '', consignee_address: '', consignee_pin: '',
  pieces: '' as any, declared_weight_kg: '' as any, commodity: '',
  pickup_date: '', po_number: '', notes: '',
  refs: [{ customer_invoice_number: '', e_way_bill_number: '', part_numbers: '', quantities: '' }],
};

export function NewBooking({ reference, onCreated, onCancel }: {
  reference: Reference;
  onCreated: (bookingId: string, customerName: string) => void;
  onCancel: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema) as any, defaultValues: EMPTY });
  const refs = useFieldArray({ control: form.control, name: 'refs' });
  const err = (name: string) => (form.formState.errors as any)[name]?.message as string | undefined;

  const customerId = form.watch('customer_id');
  const customer = reference.customers.find((c) => c.id === customerId);

  const submit = form.handleSubmit(async (v) => {
    setBusy(true); setServerError(null);
    try {
      const originState = reference.airports.find((a) => a.id === v.origin_location_id)?.state_province ?? null;
      const destState = reference.airports.find((a) => a.id === v.destination_location_id)?.state_province ?? null;
      const r = await sendCommand('CreateBooking', 'booking', null, {
        customer_id: v.customer_id,
        source: 'ops',                       // the point of this screen: taken by us, not by the customer
        mode: v.mode, payment_mode: v.payment_mode,
        origin_location_id: v.origin_location_id || null,
        destination_location_id: v.destination_location_id || null,
        // The route states come from the airports the operator picked rather than being typed
        // again: they decide CGST/SGST vs IGST later, and a second place to type them is a second
        // place to get them wrong.
        origin_state: originState, destination_state: destState,
        consignor_name: v.consignor_name, consignor_address: v.consignor_address || null, consignor_pin: v.consignor_pin || null,
        consignee_name: v.consignee_name, consignee_address: v.consignee_address || null, consignee_pin: v.consignee_pin || null,
        pieces: v.pieces === '' ? null : Number(v.pieces),
        declared_weight_kg: v.declared_weight_kg === '' ? null : Number(v.declared_weight_kg),
        commodity: v.commodity || null,
        pickup_date: v.pickup_date || null,
        po_number: v.po_number || null,
        notes: v.notes || null,
        refs: v.refs
          .map((x) => ({
            customer_invoice_number: x.customer_invoice_number || null, e_way_bill_number: x.e_way_bill_number || null,
            part_numbers: splitList(x.part_numbers), quantities: splitList(x.quantities).map(Number),
          }))
          .filter((x) => x.customer_invoice_number || x.e_way_bill_number || x.part_numbers.length > 0),
      });
      if (r.result === 'REJECTED') { setServerError(r.reason); return; }
      onCreated(r.booking_id as string, customer?.customer_name ?? 'the customer');
    } catch (e) { setServerError(String((e as Error).message)); }
    finally { setBusy(false); }
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Take a booking</h1>
          <p>
            A request that came in by telephone or mail. It lands in the inbox as a booking, exactly
            as a portal request does, and is turned into an LR from there.
          </p>
        </div>
        <button className="ghost" onClick={onCancel} style={{ marginLeft: 'auto' }}>Cancel</button>
      </div>

      {serverError && <Alert kind="error">{serverError}</Alert>}

      <form onSubmit={submit} aria-label="Take a booking" data-testid="new-booking-form">
        <div className="card">
          <div className="card-body">

            <div className="form-section">
              <span className="label">Who is calling</span>
              <div className="grid4">
                <label className="field">
                  <span>Customer</span>
                  <select {...form.register('customer_id')} data-testid="customer_id">
                    <option value="">Pick a customer</option>
                    {reference.customers.map((c) => <option key={c.id} value={c.id}>{c.customer_name}</option>)}
                  </select>
                  {err('customer_id') && <span className="err">{err('customer_id')}</span>}
                </label>
                <label className="field">
                  <span>Service mode</span>
                  <select {...form.register('mode')} data-testid="mode">
                    <option value="air_a2a">Airport to airport</option>
                    <option value="air_d2d">Door to door</option>
                  </select>
                </label>
                <label className="field">
                  <span>Payment</span>
                  <select {...form.register('payment_mode')} data-testid="payment_mode">
                    <option value="prepaid">Prepaid</option>
                    <option value="to_be_billed">To be billed</option>
                    <option value="to_pay">To pay</option>
                  </select>
                </label>
                <label className="field">
                  <span>Their PO number</span>
                  <input className="mono" {...form.register('po_number')} data-testid="po_number" placeholder="PO-2026-0043" />
                </label>
              </div>
              {customer && (
                <p className="hint" style={{ marginTop: 8 }}>
                  Booking for <Ident>{customer.customer_code}</Ident> — {customer.customer_name}.
                  It will show in the inbox as taken by ops, not from the portal.
                </p>
              )}
            </div>

            <div className="form-section">
              <span className="label">What is moving</span>
              <div className="grid4">
                <label className="field">
                  <span>Pieces</span>
                  <input className="mono" {...form.register('pieces')} data-testid="pieces" placeholder="4" />
                  {err('pieces') && <span className="err">{err('pieces')}</span>}
                </label>
                <label className="field">
                  <span>Declared weight (kg)</span>
                  <input className="mono" {...form.register('declared_weight_kg')} data-testid="declared_weight_kg" placeholder="120" />
                  {err('declared_weight_kg') && <span className="err">{err('declared_weight_kg')}</span>}
                </label>
                <label className="field">
                  <span>Commodity</span>
                  <input {...form.register('commodity')} data-testid="commodity" placeholder="Auto components" />
                </label>
                <label className="field">
                  <span>Pickup date</span>
                  <input className="mono" {...form.register('pickup_date')} data-testid="pickup_date" placeholder="2026-08-24" />
                  {err('pickup_date') && <span className="err">{err('pickup_date')}</span>}
                </label>
              </div>
              <p className="hint" style={{ marginTop: 8 }}>
                Leave the weight blank if the caller does not know it. The booking is a request, not
                a measurement — the LR captures what the cargo actually turned out to be.
              </p>
            </div>

            <div className="form-section">
              <span className="label">Route</span>
              <div className="grid4">
                <label className="field">
                  <span>From (airport)</span>
                  <select {...form.register('origin_location_id')} data-testid="origin_location_id">
                    <option value="">Pick an airport</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>To (airport)</span>
                  <select {...form.register('destination_location_id')} data-testid="destination_location_id">
                    <option value="">Pick an airport</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                </label>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Consignor · who hands the cargo over</span>
              <div className="grid4">
                <label className="field">
                  <span>Name</span>
                  <input {...form.register('consignor_name')} data-testid="consignor_name" />
                  {err('consignor_name') && <span className="err">{err('consignor_name')}</span>}
                </label>
                <label className="field">
                  <span>Address</span>
                  <input {...form.register('consignor_address')} data-testid="consignor_address" />
                </label>
                <label className="field">
                  <span>PIN</span>
                  <input className="mono" {...form.register('consignor_pin')} data-testid="consignor_pin" />
                </label>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Consignee · who receives it</span>
              <div className="grid4">
                <label className="field">
                  <span>Name</span>
                  <input {...form.register('consignee_name')} data-testid="consignee_name" />
                  {err('consignee_name') && <span className="err">{err('consignee_name')}</span>}
                </label>
                <label className="field">
                  <span>Address</span>
                  <input {...form.register('consignee_address')} data-testid="consignee_address" />
                </label>
                <label className="field">
                  <span>PIN</span>
                  <input className="mono" {...form.register('consignee_pin')} data-testid="consignee_pin" />
                </label>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Their references</span>
              {refs.fields.map((f, i) => (
                <div className="grid4" key={f.id} style={{ marginTop: i === 0 ? 0 : 12 }}>
                  <label className="field">
                    <span>Their invoice number</span>
                    <input className="mono" {...form.register(`refs.${i}.customer_invoice_number` as const)} data-testid={`ref-inv-${i}`} />
                  </label>
                  <label className="field">
                    <span>E-Way Bill</span>
                    <input className="mono" {...form.register(`refs.${i}.e_way_bill_number` as const)} data-testid={`ref-ewb-${i}`} />
                  </label>
                  <label className="field">
                    <span>Part numbers (comma separated)</span>
                    <input {...form.register(`refs.${i}.part_numbers` as const)} data-testid={`ref-parts-${i}`} />
                  </label>
                  <label className="field">
                    <span>Quantities (one per part)</span>
                    <input className="mono" {...form.register(`refs.${i}.quantities` as const)} data-testid={`ref-qtys-${i}`} />
                  </label>
                </div>
              ))}
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button type="button" className="ghost small"
                  onClick={() => refs.append({ customer_invoice_number: '', e_way_bill_number: '', part_numbers: '', quantities: '' })}>
                  Another reference
                </button>
                {refs.fields.length > 1 && (
                  <button type="button" className="ghost small" onClick={() => refs.remove(refs.fields.length - 1)}>Remove the last</button>
                )}
              </div>
              <p className="hint" style={{ marginTop: 8 }}>
                A part number without its quantity is refused by the server, because the two are read
                as pairs downstream. Give both or neither.
              </p>
            </div>

            <div className="form-section">
              <span className="label">Anything else they said</span>
              <label className="field">
                <span>Notes</span>
                <input {...form.register('notes')} data-testid="notes" placeholder="Wants it on tomorrow morning's flight; will confirm the weight by 6pm" />
              </label>
            </div>

            <div className="row-actions" style={{ marginTop: 18 }}>
              <button className="primary" type="submit" disabled={busy} data-testid="create-booking">
                {busy ? 'Recording…' : 'Record this booking'}
              </button>
              <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
            </div>
          </div>
        </div>
      </form>
    </>
  );
}
