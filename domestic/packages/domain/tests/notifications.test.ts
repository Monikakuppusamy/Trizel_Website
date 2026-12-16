/** SVC-02/04 · the renderers and the adapters. Pure: no database, no network, nothing sent. */
import { describe, it, expect } from 'vitest';
import {
  renderPreAlert, renderMilestone, renderVehicleAssignment, renderSpendAlert, renderInvoiceNotice,
  fmtInstant, fmtKg, type PreAlertDocument, type PreAlertLrBlock,
} from '../src/notificationRender.js';
import { DemoSink, InAppSink, ResendAdapter, AdapterNotWiredError, adaptersFromEnv } from '../src/notificationAdapters.js';
import { sendPass } from '../src/outboxProcessor.js';

const C1 = 'cust-1', C2 = 'cust-2';
const lr = (over: Partial<PreAlertLrBlock> & { lrNumber: string; customerId: string }): PreAlertLrBlock => ({
  houseRecordId: `hr-${over.lrNumber}`, lrCreatedAt: '2026-08-20T04:30:00Z', customerName: over.customerId === C1 ? 'Sample Industries' : 'Southern Textiles',
  consignor: { name: 'Harbour Chemicals', address: 'Manali, Chennai', pin: '600068' },
  consignee: { name: 'Deccan Labs', address: 'Jubilee Hills, Hyderabad', pin: '500033', gstin: '36GGGGG6666G1Z5' },
  pieces: 8, commodity: 'Laboratory reagents', packaging: 'Carton',
  declaredKg: 152, actualKg: 152, airportKg: null, airlineKg: 154, volumetricKg: 120, chargeableKg: 154,
  invoiceNumbers: ['INV-771'], ewayBills: ['881234567890'], parts: [{ value: 'PN-9', quantity: 4 }],
  paymentMode: 'to_pay', sfrNumber: null, ...over,
});
const doc: PreAlertDocument = {
  reference: 'PA/26/000001', generatedAt: '2026-08-22T09:00:00Z', mawbNumber: '098-44556677', tenantName: 'Broekman Demo',
  mode: 'air_d2d', carrierName: 'Air India', flightNumber: '6E-332',
  originCode: 'MAA', originCity: 'Chennai', destinationCode: 'BOM', destinationCity: 'Mumbai',
  etd: '2026-08-22T12:00:00Z', atd: null, eta: '2026-08-22T15:00:00Z', ata: null, mawbAssignedAt: '2026-08-22T08:55:00Z',
  lrs: [lr({ lrNumber: 'BLIS/MAA/26/000990', customerId: C1 }), lr({ lrNumber: 'BLIS/MAA/26/000991', customerId: C1 }),
        lr({ lrNumber: 'BLIS/MAA/26/000985', customerId: C2, consignee: { name: 'Garden City Motors', address: 'Whitefield, Bengaluru' } })],
};

describe('pre-alert document · docs/pre-alert-template.md Part A at master grain', () => {
  const full = renderPreAlert(doc, { kind: 'document' });

  it('carries the MAWB, the master block and every linked LR', () => {
    expect(full.subject).toContain('098-44556677');
    expect(full.body).toContain('PA/26/000001');
    expect(full.body).toContain('098-44556677');
    expect(full.body).toContain('6E-332');
    for (const l of doc.lrs) expect(full.body).toContain(l.lrNumber);
    expect(full.body).toMatch(/SHIPMENT 1 of 3/);
  });

  it('shows both declared and actual weights, and says which weight bills is not decided (Q-06)', () => {
    expect(full.body).toContain('declared 152 kg');
    expect(full.body).toContain('airline 154 kg');
    expect(full.body).toContain('chargeable 154 kg');
    expect(full.body).toMatch(/open customer decision and is not asserted/);
  });

  it('prints no internal reference codes in the text a customer reads', () => {
    expect(full.body).not.toMatch(/Q-0\d|docs\/\d|§/);
  });

  it('totals the chargeable weight when the driver hands NUMERIC back as strings', () => {
    // The outbox CLI sets no pg type parser, so its weights arrived as '154.00'. The header line
    // read "chargeable NaN kg" on the 19 Oct 2026 rehearsal.
    const asStrings: PreAlertDocument = { ...doc, lrs: doc.lrs.map((l) => ({ ...l, chargeableKg: '154.00' as unknown as number })) };
    const body = renderPreAlert(asStrings, { kind: 'document' }).body;
    expect(body).toContain('chargeable 462 kg');
    expect(body).not.toContain('NaN');
  });

  it('states it was derived, never typed (docs/01 §16 capture once, generate many)', () => {
    expect(full.body).toMatch(/Generated automatically from the master shipment and its linked LRs/);
  });

  it('renders instants in IST with the zone named', () => {
    expect(fmtInstant('2026-08-22T08:55:00Z')).toBe('22 Aug 2026, 14:25 IST');
    expect(fmtInstant(null)).toBe('-');
    expect(fmtKg(null)).toBe('-');
  });

  it('gives the destination agent the whole MAWB', () => {
    const agent = renderPreAlert(doc, { kind: 'destination_agent' });
    expect(agent.body).toContain('full MAWB');
    for (const l of doc.lrs) expect(agent.body).toContain(l.lrNumber);
  });

  it('scopes a customer copy to that customer\'s LRs: one customer never reads another\'s consignee', () => {
    const c1 = renderPreAlert(doc, { kind: 'customer', customerId: C1 });
    expect(c1.body).toContain('BLIS/MAA/26/000990');
    expect(c1.body).toContain('BLIS/MAA/26/000991');
    expect(c1.body).not.toContain('BLIS/MAA/26/000985');
    expect(c1.body).not.toContain('Garden City Motors');
    expect(c1.subject).toContain('2 LRs');
    const c2 = renderPreAlert(doc, { kind: 'customer', customerId: C2 });
    expect(c2.body).toContain('Garden City Motors');
    expect(c2.body).not.toContain('BLIS/MAA/26/000990');
    expect(c2.subject).toMatch(/· 1 LR$/);   // singular, and it is the only one
  });
});

describe('milestone, vehicle, spend and invoice renderers', () => {
  const base = { lrNumber: 'BLIS/MAA/26/000991', consigneeName: 'Bharat Pharma Labs', destinationCity: 'Mumbai', mawbNumber: '098-44556677', flightNumber: '6E-332', pieces: 5, chargeableKg: 90 };

  it('delivery names the recipient and the delivery instant', () => {
    const r = renderMilestone({ eventType: 'DELIVERY_COMPLETED', occurredAt: '2026-08-22T13:44:47Z', payload: { delivered_at: '2026-08-22T13:44:35Z', recipient_name: 'Dr Meera Iyer' }, lr: base });
    expect(r.subject).toBe('LR BLIS/MAA/26/000991 delivered · Mumbai');
    expect(r.body).toContain('Dr Meera Iyer');
    expect(r.body).toContain('22 Aug 2026, 19:14 IST');
  });

  it('pickup reports the captured instant, not the drain time (proposal row M1)', () => {
    const r = renderMilestone({ eventType: 'PICKUP_COMPLETED', occurredAt: '2026-08-22T14:00:00Z', payload: { picked_up_at: '2026-08-22T03:10:00Z', actual_gross_weight: 341 }, lr: base });
    expect(r.body).toContain('22 Aug 2026, 08:40 IST');
    expect(r.body).toContain('341 kg');
  });

  it('POD capture and POD received are distinct notices', () => {
    expect(renderMilestone({ eventType: 'POD_CAPTURED', occurredAt: '2026-08-22T13:50:00Z', payload: {}, lr: base }).subject).toContain('POD captured');
    expect(renderMilestone({ eventType: 'POD_RECEIVED', occurredAt: '2026-08-22T13:51:00Z', payload: { pod_received_date: '2026-08-22' }, lr: base }).subject).toContain('POD received');
  });

  it('vehicle assignment carries the vehicle number and the driver\'s first name (REQ-OPS-12, 1A-NOT-010)', () => {
    const r = renderVehicleAssignment({ eventType: 'LR_ASSIGNED', occurredAt: '2026-08-22T05:00:00Z',
      payload: { vehicle_number: 'TN 09 BX 4412', driver_name: 'Ravi Kumar', driver_phone: '+91-90000-00001', planned_pickup_at: '2026-08-22T06:30:00Z' },
      lr: { lrNumber: 'BLIS/MAA/26/001001', consignorName: 'Sample Industries', originCity: 'Chennai' } });
    expect(r.subject).toContain('TN 09 BX 4412');
    expect(r.body).toMatch(/^\s*Driver\s+Ravi$/m);
    expect(r.body).not.toContain('Kumar');
    expect(r.body).toContain('22 Aug 2026, 12:00 IST');
  });

  it('never puts the driver\'s phone number in the customer\'s vehicle notice (#450, OQ-137, 1A-NOT-010)', () => {
    // The phone is in the event payload for the operations desk; the notice goes to the customer's contacts.
    // Any run of 10 or more digits, once spaces, dashes, dots and brackets are removed, counts as a phone number.
    const phoneIn = (text: string) => /\d{10,}/.test(text.replace(/[\s\-.()+]/g, ''));
    const phones = ['+91-90000-00001', '+91 98400 12345', '9840012345', '(044) 2434 5678', '098400.12345'];
    for (const eventType of ['LR_ASSIGNED', 'VEHICLE_NUMBER_NOTIFICATION'] as const) {
      for (const driver_phone of phones) {
        const r = renderVehicleAssignment({ eventType, occurredAt: '2026-08-22T05:00:00Z',
          payload: { vehicle_number: 'TN 09 BX 4412', driver_name: 'Ravi Kumar', driver_phone, reason: 'vehicle_changed' },
          lr: { lrNumber: 'BLIS/MAA/26/001001', consignorName: 'Sample Industries', originCity: 'Chennai' } });
        expect(phoneIn(r.subject), `${eventType} subject with ${driver_phone}`).toBe(false);
        expect(phoneIn(r.body), `${eventType} body with ${driver_phone}`).toBe(false);
        expect(r.body).not.toContain(driver_phone);
      }
    }
    // Without a driver name the line shows the usual dash, not the phone.
    const noName = renderVehicleAssignment({ eventType: 'LR_ASSIGNED', occurredAt: '2026-08-22T05:00:00Z',
      payload: { vehicle_number: 'TN 09 BX 4412', driver_phone: '9840012345' }, lr: { lrNumber: 'BLIS/MAA/26/001001' } });
    expect(noName.body).toMatch(/^\s*Driver\s+-$/m);
    expect(phoneIn(noName.body)).toBe(false);
  });

  it('spend alerts state consumption in rupees and the exhaustion behaviour (ASM-07)', () => {
    const t = renderSpendAlert({ eventType: 'SPEND_THRESHOLD_REACHED', occurredAt: '2026-08-22T09:00:00Z', customerName: 'Sample Industries',
      payload: { po_number: 'PO-2026-11', authorised_amount: 500000, consumed_amount: 400000, consumed_pct: 80, threshold_pct: 80 } });
    expect(t.subject).toContain('PO-2026-11');
    expect(t.body).toContain('₹4,00,000 of ₹5,00,000');
    const x = renderSpendAlert({ eventType: 'SPEND_EXHAUSTED', occurredAt: '2026-08-22T09:00:00Z', customerName: 'Sample Industries',
      payload: { po_number: 'PO-2026-11', authorised_amount: 500000, consumed_amount: 500000, consumed_pct: 100 } });
    expect(x.subject).toContain('exhausted');
    expect(x.body).toMatch(/billing is held and flagged \(ASM-07\)/);
  });

  it('the invoice notice names the invoice, the amount and the PO it drew down', () => {
    const r = renderInvoiceNotice({ occurredAt: '2026-08-22T09:00:00Z', customerName: 'Sample Industries',
      payload: { invoice_number: 'INV-2026-0007', invoice_type: 'individual', grand_total: 41300, lr_numbers: ['BLIS/MAA/26/000990'], mawb_numbers: ['098-44556677'], po_number: 'PO-2026-11', issued_at: '2026-08-22T08:00:00Z' } });
    expect(r.subject).toContain('INV-2026-0007');
    expect(r.body).toContain('₹41,300');
    expect(r.body).toContain('PO-2026-11');
  });
});

describe('adapters · nothing leaves the building', () => {
  const msg = { dispatchId: 'd-1', accountId: 'a-1', channel: 'email' as const, to: 'ops@svaan.local', toName: 'Ops', subject: 's', body: 'b' };

  it('DemoSink accepts the message, records it, and sends nothing', async () => {
    const sink = new DemoSink();
    const r = await sink.send(msg);
    expect(r.provider).toBe('demo_sink');
    expect(r.providerMessageId).toBe('demo-d-1');
    expect(sink.sent).toEqual([msg]);
  });

  it('InAppSink accepts the in-app channel (the dispatch row IS the notification)', async () => {
    expect((await new InAppSink().send({ ...msg, channel: 'in_app' })).provider).toBe('in_app');
  });

  it('ResendAdapter refuses to send without a key, and says why', async () => {
    await expect(new ResendAdapter({}).send(msg)).rejects.toBeInstanceOf(AdapterNotWiredError);
    await expect(new ResendAdapter({}).send(msg)).rejects.toMatchObject({ message: expect.stringContaining('RESEND_API_KEY') });
  });

  it('ResendAdapter still refuses with a key but no verified sender (AT-DEV-003)', async () => {
    await expect(new ResendAdapter({ RESEND_API_KEY: 'test-key' }).send(msg)).rejects.toMatchObject({ message: expect.stringContaining('RESEND_FROM') });
  });

  it('builds an idempotent Resend request shape without performing one', () => {
    const req = new ResendAdapter({}).buildRequest(msg, 'prealert@example.invalid');
    expect(req).toEqual({ from: 'prealert@example.invalid', to: ['Ops <ops@svaan.local>'], subject: 's', text: 'b', headers: { 'Idempotency-Key': 'dispatch/d-1' } });
  });

  it('defaults to the demo sink: the real provider is opt-in only', () => {
    expect(adaptersFromEnv({} as NodeJS.ProcessEnv).email.provider).toBe('demo_sink');
    expect(adaptersFromEnv({ NOTIFY_EMAIL_ADAPTER: 'resend' } as NodeJS.ProcessEnv).email.provider).toBe('resend');
  });
});

describe('send pass · hold, never fail, when the channel is not open yet (AT-SVC-008)', () => {
  // A fake transaction: records the SQL the pass issues and serves one queued dispatch.
  const dispatchRow = {
    id: 'd-1', account_id: 'acct-1', channel: 'email', recipient: 'ops@broekman.example',
    recipient_name: 'Broekman Ops', rendered_subject: 'Pre-alert MAWB 098-44556677', rendered_body: 'body',
  };
  // An UPDATE ... returning id answers with the row it changed (TRZ-202: the pass reads that result); every other
  // statement that selects is served the one dispatch, which is also what the lock probe asks for.
  const fakeTx = (issued: string[]) => (async (fn: any) =>
    fn(async (sql: string, params: unknown[] = []) => {
      issued.push(sql.trim().split('\n')[0]!);
      return { rows: /\breturning\b/.test(sql) ? [{ id: params[0] }] : sql.includes('select') ? [dispatchRow] : [] };
    })) as any;
  const summary = () => ({ passes: 0, claimed: 0, processed: 0, deadLettered: 0, unrouted: 0, preAlertsCreated: 0,
    dispatchesCreated: 0, skippedCreated: 0, sent: 0, failed: 0, held: 0, heldReasons: [], unclaimed: 0, preAlertSentEmitted: 0, errors: [] });

  it('an unwired provider HOLDS the dispatch: nothing sent, nothing failed, no attempt burnt', async () => {
    const issued: string[] = [];
    const s = summary();
    await sendPass(fakeTx(issued), { email: new ResendAdapter({}), in_app: new InAppSink() } as any, 5, s as any);
    expect(s.held).toBe(1);
    expect(s.failed).toBe(0);
    expect(s.sent).toBe(0);
    // the decisive assertion: the row was never written, so attempts stays 0 and status stays queued
    expect(issued.some((q) => q.includes('update public.notification_dispatches'))).toBe(false);
  });

  it('a real delivery failure DOES fail the row and burn an attempt', async () => {
    const issued: string[] = [];
    const s = summary();
    const broken = { provider: 'broken', send: async () => { throw new Error('550 mailbox unavailable'); } };
    await sendPass(fakeTx(issued), { email: broken, in_app: new InAppSink() } as any, 5, s as any);
    expect(s.failed).toBe(1);
    expect(s.held).toBe(0);
    expect(issued.some((q) => q.includes('update public.notification_dispatches'))).toBe(true);
  });

  it('a successful send records the provider and its message id', async () => {
    const issued: string[] = [];
    const s = summary();
    const ok = { provider: 'demo', send: async () => ({ provider: 'demo', providerMessageId: 'msg-42', acceptedAt: new Date(0) }) };
    await sendPass(fakeTx(issued), { email: ok, in_app: new InAppSink() } as any, 5, s as any);
    expect(s.sent).toBe(1);
    expect(s.held).toBe(0);
    expect(issued.some((q) => q.includes("status='sent'"))).toBe(true);
  });
});
