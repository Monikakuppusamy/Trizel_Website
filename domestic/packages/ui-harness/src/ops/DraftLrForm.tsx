/**
 * (b) Draft LR desktop form · the screen docs/15 row 1 records as missing ("NOT built: desktop LR
 * form"). Nine sections of docs/01 §6.2, minus the two that have no tables yet (charges, costs).
 *
 * Opened from a booking, every field the customer already gave us is filled in and the operator
 * changes what the real cargo turned out to be. Opened empty, it is the walk-in LR.
 *
 * Two commands, one screen: CreateDraftLR then AssignDriver, so the operator's single "Create and
 * assign" produces a numbered LR that is already on a driver's phone. Each is separately
 * idempotent; if the assign is refused the LR still exists as a draft and says so.
 *
 * Platform shape: react-hook-form + zodResolver, the same pattern as PORegister.tsx, so on landing
 * only the fetch layer and the field markup swap.
 */
import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { sendCommand, type Booking, type Reference } from './api';
import { Alert, Ident } from './ui';

const RefSchema = z.object({
  customer_invoice_number: z.string().trim().optional(),
  e_way_bill_number: z.string().trim().optional(),
  part_numbers: z.string().trim().optional(),   // comma separated on screen, arrays on the wire
  quantities: z.string().trim().optional(),
});
const PackageSchema = z.object({
  pieces: z.coerce.number().int().positive('Pieces must be more than zero'),
  // Unknown at draft time for a phone booking - docs/01 §6.2 lists dimensions as an LR field,
  // not a mandatory one (§5.1's table), and §8 captures them as "actuals" at pickup. Optional
  // here so a blank row never blocks submission; a row missing any of the three is dropped
  // before the wire by the filter in submit(), below.
  length_cm: z.coerce.number().positive('Length must be more than zero').or(z.literal('')),
  breadth_cm: z.coerce.number().positive('Breadth must be more than zero').or(z.literal('')),
  height_cm: z.coerce.number().positive('Height must be more than zero').or(z.literal('')),
  packaging: z.string().trim().optional(),
});
const FormSchema = z.object({
  billing_customer_id: z.string().uuid('Pick the customer this LR is billed to'),
  mode: z.enum(['air_a2a', 'air_d2d']),
  payment_mode: z.enum(['prepaid', 'to_be_billed', 'to_pay']),
  lr_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  pickup_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').or(z.literal('')),
  origin_location_id: z.string().uuid('Pick the origin airport'),
  destination_location_id: z.string().uuid('Pick the destination airport').or(z.literal('')),
  origin_state: z.string().trim().optional(),
  destination_state: z.string().trim().optional(),
  consignor_name: z.string().trim().min(1, 'The consignor needs a name'),
  consignor_address: z.string().trim().optional(),
  consignor_pin: z.string().trim().optional(),
  consignor_gstin: z.string().trim().optional(),
  consignee_name: z.string().trim().min(1, 'The consignee needs a name'),
  consignee_address: z.string().trim().optional(),
  consignee_pin: z.string().trim().optional(),
  consignee_gstin: z.string().trim().optional(),
  declared_pieces: z.coerce.number().int().positive('Pieces must be more than zero').or(z.literal('')),
  gross_weight_declared: z.coerce.number().positive('Weight must be more than zero').or(z.literal('')),
  commodity: z.string().trim().optional(),
  sfr_number: z.string().trim().optional(),   // REQ-PLT-06: shown only for customers configured for it
  driver_id: z.string().uuid().or(z.literal('')),
  vehicle_id: z.string().uuid().or(z.literal('')),
  insured: z.boolean().optional(),
  insurer_name: z.string().trim().optional(),
  insurance_policy_number: z.string().trim().optional(),
  insured_value: z.coerce.number().positive('Insured value must be more than zero').or(z.literal('')),
  packages: z.array(PackageSchema),
  refs: z.array(RefSchema),
});
type FormValues = z.input<typeof FormSchema>;

const today = () => new Date().toISOString().slice(0, 10);

/** Comma-separated text on screen, arrays on the wire (lr_customer_refs.part_numbers / quantities). */
const splitList = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '');

function defaultsFrom(booking: Booking | null, ref: Reference): FormValues {
  return {
    billing_customer_id: booking?.customer_id ?? '',
    mode: (booking?.mode === 'air_d2d' ? 'air_d2d' : 'air_a2a'),
    payment_mode: (booking?.payment_mode as any) ?? 'prepaid',
    lr_date: today(),
    pickup_date: booking?.pickup_date ?? '',
    origin_location_id: booking?.origin_location_id ?? '',
    destination_location_id: booking?.destination_location_id ?? '',
    origin_state: booking?.origin_state ?? '',
    destination_state: booking?.destination_state ?? '',
    consignor_name: booking?.consignor_name ?? '',
    consignor_address: booking?.consignor_address ?? '',
    consignor_pin: booking?.consignor_pin ?? '',
    consignor_gstin: booking?.consignor_gstin ?? '',
    consignee_name: booking?.consignee_name ?? '',
    consignee_address: booking?.consignee_address ?? '',
    consignee_pin: booking?.consignee_pin ?? '',
    consignee_gstin: booking?.consignee_gstin ?? '',
    declared_pieces: (booking?.pieces ?? '') as any,
    gross_weight_declared: (booking?.declared_weight_kg ?? '') as any,
    commodity: booking?.commodity ?? '',
    sfr_number: '',
    driver_id: '', vehicle_id: '',
    insured: false, insurer_name: '', insurance_policy_number: '', insured_value: '' as any,
    packages: [{ pieces: (booking?.pieces ?? 1) as any, length_cm: '' as any, breadth_cm: '' as any, height_cm: '' as any, packaging: '' }],
    refs: booking?.refs?.length
      ? booking.refs.map((r) => ({
          customer_invoice_number: r.customer_invoice_number ?? '', e_way_bill_number: r.e_way_bill_number ?? '',
          part_numbers: r.part_numbers.join(', '), quantities: r.quantities.join(', '),
        }))
      : [{ customer_invoice_number: '', e_way_bill_number: '', part_numbers: '', quantities: '' }],
    ref: undefined as never,
  } as FormValues;
}

export function DraftLrForm({ booking, reference, onCreated, onCancel }: {
  booking: Booking | null;
  reference: Reference;
  onCreated: (lrId: string, lrNumber: string, assigned: boolean) => void;
  onCancel: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [partial, setPartial] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema) as any, defaultValues: defaultsFrom(booking, reference) });
  const packages = useFieldArray({ control: form.control, name: 'packages' });
  const refs = useFieldArray({ control: form.control, name: 'refs' });
  useEffect(() => { form.reset(defaultsFrom(booking, reference)); }, [booking?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const err = (name: string) => (form.formState.errors as any)[name]?.message as string | undefined;
  const pkgErr = (i: number, field: string) => (form.formState.errors as any)?.packages?.[i]?.[field]?.message as string | undefined;
  const originId = form.watch('origin_location_id');
  const branch = reference.airports.find((a) => a.id === originId)?.location_code;
  const billingCustomerId = form.watch('billing_customer_id');
  // REQ-PLT-06: the SFR field is configuration per customer (ZF Commercial today), never a
  // customer name compiled into the form - see configService.ts's lr.sfr_field.enabled.
  const sfrEnabled = reference.customers.find((c) => c.id === billingCustomerId)?.sfr_field_enabled ?? false;

  const submit = form.handleSubmit(async (v) => {
    setBusy(true); setServerError(null); setPartial(null);
    try {
      const created = await sendCommand('CreateDraftLR', 'booking', booking?.id ?? null, {
        booking_id: booking?.id ?? null,
        billing_customer_id: v.billing_customer_id, mode: v.mode, payment_mode: v.payment_mode,
        lr_date: v.lr_date, pickup_date: v.pickup_date || null,
        origin_location_id: v.origin_location_id, destination_location_id: v.destination_location_id || null,
        origin_state: v.origin_state || null, destination_state: v.destination_state || null,
        consignor_name: v.consignor_name, consignor_address: v.consignor_address || null,
        consignor_pin: v.consignor_pin || null, consignor_gstin: v.consignor_gstin || null,
        consignee_name: v.consignee_name, consignee_address: v.consignee_address || null,
        consignee_pin: v.consignee_pin || null, consignee_gstin: v.consignee_gstin || null,
        declared_pieces: v.declared_pieces === '' ? null : Number(v.declared_pieces),
        gross_weight_declared: v.gross_weight_declared === '' ? null : Number(v.gross_weight_declared),
        commodity: v.commodity || null,
        sfr_number: sfrEnabled ? (v.sfr_number || null) : null,
        insured: !!v.insured,
        insurer_name: v.insured && v.insurer_name ? v.insurer_name : null,
        insurance_policy_number: v.insured && v.insurance_policy_number ? v.insurance_policy_number : null,
        insured_value_paise: v.insured && v.insured_value !== '' ? Math.round(Number(v.insured_value) * 100) : null,
        packages: v.packages.filter((p) => p.length_cm && p.breadth_cm && p.height_cm),
        refs: v.refs
          .map((r) => ({
            customer_invoice_number: r.customer_invoice_number || null, e_way_bill_number: r.e_way_bill_number || null,
            part_numbers: splitList(r.part_numbers), quantities: splitList(r.quantities).map(Number),
          }))
          .filter((r) => r.customer_invoice_number || r.e_way_bill_number || r.part_numbers.length > 0),
      });
      if (created.result === 'REJECTED') { setServerError(created.reason); return; }
      const lrId = created.lr_id as string, lrNumber = created.lr_number as string;

      if (v.driver_id && v.vehicle_id) {
        const assigned = await sendCommand('AssignDriver', 'lr', lrId, { driver_id: v.driver_id, vehicle_id: v.vehicle_id });
        if (assigned.result === 'REJECTED') {
          // The LR exists and is safe; only the assignment failed. Say exactly that.
          setPartial(`${lrNumber} was created as a draft, but the driver was not assigned: ${assigned.reason}`);
          onCreated(lrId, lrNumber, false);
          return;
        }
        onCreated(lrId, lrNumber, true);
        return;
      }
      onCreated(lrId, lrNumber, false);
    } catch (e) { setServerError(String((e as Error).message)); }
    finally { setBusy(false); }
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{booking ? 'Convert to LR' : 'New LR'}</h1>
          <p>
            {booking
              ? <>Everything {booking.customer_name} told us is already filled in. Change what the cargo actually turned out to be.</>
              : <>A shipment that was not booked through the portal.</>}
          </p>
        </div>
        <button className="ghost" onClick={onCancel} style={{ marginLeft: 'auto' }}>Cancel</button>
      </div>

      {serverError && <Alert kind="error">{serverError}</Alert>}
      {partial && <Alert kind="info">{partial}</Alert>}

      <form onSubmit={submit} aria-label="Draft LR" data-testid="draft-lr-form">
        <div className="card">
          <div className="card-body">

            <div className="form-section">
              <span className="label">The shipment</span>
              <div className="grid4">
                <label className="field">
                  <span>Billing customer</span>
                  <select {...form.register('billing_customer_id')} data-testid="billing_customer_id">
                    <option value="">Pick a customer</option>
                    {reference.customers.map((c) => <option key={c.id} value={c.id}>{c.customer_name}</option>)}
                  </select>
                  {err('billing_customer_id') && <span className="err">{err('billing_customer_id')}</span>}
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
                  <span>LR date</span>
                  <input className="mono" {...form.register('lr_date')} data-testid="lr_date" placeholder="2026-08-22" />
                  {err('lr_date') && <span className="err">{err('lr_date')}</span>}
                </label>
              </div>
              <div className="grid4" style={{ marginTop: 12 }}>
                <label className="field">
                  <span>From (airport)</span>
                  <select {...form.register('origin_location_id')} data-testid="origin_location_id">
                    <option value="">Pick an airport</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                  {err('origin_location_id') && <span className="err">{err('origin_location_id')}</span>}
                </label>
                <label className="field">
                  <span>To (airport)</span>
                  <select {...form.register('destination_location_id')} data-testid="destination_location_id">
                    <option value="">Pick an airport</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Pickup date</span>
                  <input className="mono" {...form.register('pickup_date')} data-testid="pickup_date" placeholder="2026-08-23" />
                </label>
                <div className="field">
                  <span>LR number</span>
                  <div className="hint" style={{ paddingTop: 8 }}>
                    {branch
                      ? <>Will be <Ident>{(reference.config.lr_number_format ?? '').replace('{branch}', branch).replace('{yy}', String(new Date().getFullYear()).slice(2)).replace('{seq6}', '……')}</Ident></>
                      : 'Pick the origin airport first'}
                    <div className="assumed">Numbered from your LR series in Settings</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Consignor · who hands the cargo over</span>
              <div className="grid4">
                <label className="field"><span>Name</span>
                  <input {...form.register('consignor_name')} data-testid="consignor_name" />
                  {err('consignor_name') && <span className="err">{err('consignor_name')}</span>}
                </label>
                <label className="field"><span>Address</span><input {...form.register('consignor_address')} data-testid="consignor_address" /></label>
                <label className="field"><span>PIN</span><input className="mono" {...form.register('consignor_pin')} data-testid="consignor_pin" /></label>
                <label className="field"><span>GSTIN</span><input className="mono" {...form.register('consignor_gstin')} data-testid="consignor_gstin" /></label>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Consignee · who receives it</span>
              <div className="grid4">
                <label className="field"><span>Name</span>
                  <input {...form.register('consignee_name')} data-testid="consignee_name" />
                  {err('consignee_name') && <span className="err">{err('consignee_name')}</span>}
                </label>
                <label className="field"><span>Address</span><input {...form.register('consignee_address')} data-testid="consignee_address" /></label>
                <label className="field"><span>PIN</span><input className="mono" {...form.register('consignee_pin')} data-testid="consignee_pin" /></label>
                <label className="field"><span>GSTIN</span><input className="mono" {...form.register('consignee_gstin')} data-testid="consignee_gstin" /></label>
              </div>
            </div>

            <div className="form-section">
              <span className="label">Cargo</span>
              <div className="grid3">
                <label className="field"><span>Pieces declared</span>
                  <input className="num" {...form.register('declared_pieces')} data-testid="declared_pieces" inputMode="numeric" />
                  {err('declared_pieces') && <span className="err">{err('declared_pieces')}</span>}
                </label>
                <label className="field"><span>Gross weight declared (kg)</span>
                  <input className="num" {...form.register('gross_weight_declared')} data-testid="gross_weight_declared" inputMode="decimal" />
                </label>
                <label className="field"><span>Commodity</span><input {...form.register('commodity')} data-testid="commodity" /></label>
                {sfrEnabled && (
                  <label className="field"><span>SFR number</span>
                    <input className="mono" {...form.register('sfr_number')} data-testid="sfr_number" />
                  </label>
                )}
              </div>

              <div style={{ marginTop: 14 }}>
                <div className="inline" style={{ marginBottom: 8 }}>
                  <span className="hint">Packages · dimensions decide the volumetric weight</span>
                  <button type="button" className="ghost small" onClick={() => packages.append({ pieces: 1, length_cm: '' as any, breadth_cm: '' as any, height_cm: '' as any, packaging: '' })}>
                    Add a package line
                  </button>
                </div>
                {packages.fields.map((f, i) => (
                  <div key={f.id} className="grid4" style={{ marginBottom: 8, alignItems: 'end' }}>
                    <label className="field"><span>Pieces</span><input className="num" {...form.register(`packages.${i}.pieces`)} data-testid={`pkg-${i}-pieces`} />
                      {pkgErr(i, 'pieces') && <span className="err">{pkgErr(i, 'pieces')}</span>}
                    </label>
                    <div className="grid3" style={{ gridColumn: 'span 2' }}>
                      <label className="field"><span>Length cm</span><input className="num" {...form.register(`packages.${i}.length_cm`)} data-testid={`pkg-${i}-length`} />
                        {pkgErr(i, 'length_cm') && <span className="err">{pkgErr(i, 'length_cm')}</span>}
                      </label>
                      <label className="field"><span>Breadth cm</span><input className="num" {...form.register(`packages.${i}.breadth_cm`)} data-testid={`pkg-${i}-breadth`} />
                        {pkgErr(i, 'breadth_cm') && <span className="err">{pkgErr(i, 'breadth_cm')}</span>}
                      </label>
                      <label className="field"><span>Height cm</span><input className="num" {...form.register(`packages.${i}.height_cm`)} data-testid={`pkg-${i}-height`} />
                        {pkgErr(i, 'height_cm') && <span className="err">{pkgErr(i, 'height_cm')}</span>}
                      </label>
                    </div>
                    <div className="inline">
                      <label className="field" style={{ flex: 1 }}><span>Packaging</span><input {...form.register(`packages.${i}.packaging`)} data-testid={`pkg-${i}-packaging`} /></label>
                      {packages.fields.length > 1 && <button type="button" className="ghost small" onClick={() => packages.remove(i)}>Remove</button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-section">
              <span className="label">Customer references</span>
              <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>
                One block per customer invoice: its number, the E-Way Bill, and the parts it covers. Typed, not scanned.
              </p>
              {refs.fields.map((f, i) => (
                <div key={f.id} className="grid4" style={{ marginBottom: 8, alignItems: 'end' }}>
                  <label className="field"><span>Customer invoice number</span>
                    <input className="mono" {...form.register(`refs.${i}.customer_invoice_number`)} data-testid={`ref-${i}-invoice`} />
                  </label>
                  <label className="field"><span>E-Way Bill number</span>
                    <input className="mono" {...form.register(`refs.${i}.e_way_bill_number`)} data-testid={`ref-${i}-ewb`} />
                  </label>
                  <label className="field"><span>Part numbers</span>
                    <input {...form.register(`refs.${i}.part_numbers`)} data-testid={`ref-${i}-parts`} placeholder="ZF-4471, ZF-4472" />
                  </label>
                  <div className="inline">
                    <label className="field" style={{ flex: 1 }}><span>Quantities</span>
                      <input className="num" {...form.register(`refs.${i}.quantities`)} data-testid={`ref-${i}-qtys`} placeholder="40, 80" />
                    </label>
                    {refs.fields.length > 1 && <button type="button" className="ghost small" onClick={() => refs.remove(i)}>Remove</button>}
                  </div>
                </div>
              ))}
              <button type="button" className="ghost small" onClick={() => refs.append({ customer_invoice_number: '', e_way_bill_number: '', part_numbers: '', quantities: '' })}>
                Add another invoice
              </button>
            </div>

            <div className="form-section">
              <span className="label">Insurance</span>
              <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" {...form.register('insured')} data-testid="insured" />
                <span>This shipment carries insurance cover</span>
              </label>
              {form.watch('insured') && (
                <div className="grid3" style={{ marginTop: 10 }}>
                  <label className="field"><span>Insurer</span>
                    <input {...form.register('insurer_name')} data-testid="insurer_name" />
                  </label>
                  <label className="field"><span>Policy / cover note number</span>
                    <input className="mono" {...form.register('insurance_policy_number')} data-testid="insurance_policy_number" />
                  </label>
                  <label className="field"><span>Insured value (Rs.)</span>
                    <input className="num" {...form.register('insured_value')} data-testid="insured_value" inputMode="decimal" />
                    {err('insured_value') && <span className="err">{err('insured_value')}</span>}
                  </label>
                </div>
              )}
            </div>

            <div className="form-section">
              <span className="label">Pickup · driver and vehicle</span>
              <p className="hint" style={{ marginTop: -6, marginBottom: 10 }}>
                Assign now and the LR goes straight to the driver's phone, and the customer is told the vehicle number.
                Leave it blank to keep the LR as a draft.
              </p>
              <div className="grid2">
                <label className="field"><span>Driver</span>
                  <select {...form.register('driver_id')} data-testid="driver_id">
                    <option value="">Assign later</option>
                    {reference.drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}{d.phone ? ` · ${d.phone}` : ''}</option>)}
                  </select>
                </label>
                <label className="field"><span>Vehicle</span>
                  <select {...form.register('vehicle_id')} data-testid="vehicle_id">
                    <option value="">Assign later</option>
                    {reference.vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicle_number}{v.vehicle_type ? ` · ${v.vehicle_type}` : ''}</option>)}
                  </select>
                </label>
              </div>
            </div>

          </div>
          <div className="card-head" style={{ borderTop: '1px solid var(--border)', borderBottom: 'none', justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
            <button type="submit" className="primary" disabled={busy} data-testid="create-lr">
              {busy ? 'Creating…' : form.watch('driver_id') && form.watch('vehicle_id') ? 'Create LR and assign the driver' : 'Create the LR'}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
