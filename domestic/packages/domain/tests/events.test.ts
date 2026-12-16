/** AT-SVC-003 · the publisher and the catalogue. Pure: the runner is a fake, no database. */
import { describe, it, expect } from 'vitest';
import {
  publishEvent, canonicalEventType, DOCS05_EVENT_TYPES, EVENT_TYPES, EVENT_ALIASES, EVENT_ENTITY,
  UnknownEventTypeError, MissingCorrelationIdError, EventEntityMismatchError, InvalidEventPayloadError,
  InvalidEventVersionError, DEFAULT_EVENT_VERSION, MAX_EVENT_VERSION, isEventVersion,
} from '../src/events.js';

const ACC = '11111111-1111-4111-8111-111111111111';
const ENT = '22222222-2222-4222-8222-222222222222';
const OP  = '33333333-3333-4333-8333-333333333333';

function fakeTx(id = 42) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const run = async (sql: string, params: unknown[]) => { calls.push({ sql, params }); return { rows: [{ id }] }; };
  return { run, calls };
}

describe('the catalogue covers docs/05 §4.4 exactly', () => {
  it('accepts all twenty documented names', () => {
    expect(DOCS05_EVENT_TYPES).toHaveLength(20);
    for (const name of DOCS05_EVENT_TYPES) expect(canonicalEventType(name)).toBeTruthy();
  });

  it('normalises the three docs-era spellings to the names this schema uses', () => {
    expect(canonicalEventType('PO_THRESHOLD_REACHED')).toBe('SPEND_THRESHOLD_REACHED');
    expect(canonicalEventType('PO_EXHAUSTED')).toBe('SPEND_EXHAUSTED');
    expect(canonicalEventType('INVOICE_GENERATED')).toBe('INVOICE_ISSUED');
    expect(Object.keys(EVENT_ALIASES)).toHaveLength(3);
  });

  it('gives every catalogue event an entity grain, and rejects an unregistered name', () => {
    for (const t of EVENT_TYPES) expect(EVENT_ENTITY[t].length).toBeGreaterThan(0);
    expect(canonicalEventType('SOMETHING_ELSE')).toBeUndefined();
  });
});

describe('publishEvent · one call, the caller\'s transaction', () => {
  it('writes the event and its outbox row through emit_domain_event and returns the id', async () => {
    const { run, calls } = fakeTx(77);
    const out = await publishEvent(run, {
      accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'MAWB_ASSIGNED',
      correlationId: OP, payload: { master_shipment_id: ENT, mawb_number: '098-12345678' },
    });
    expect(out).toEqual({ id: 77, eventType: 'MAWB_ASSIGNED', version: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.sql).toContain('public.emit_domain_event');
    expect(calls[0]!.params[0]).toBe(ACC);
    expect(calls[0]!.params[3]).toBe('MAWB_ASSIGNED');
    expect(calls[0]!.params[7]).toBe(OP);              // correlation_id reaches the row
  });

  it('never begins or commits: atomicity belongs to the caller (ADR-008)', async () => {
    const { run, calls } = fakeTx();
    await publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'POD_CAPTURED', correlationId: OP, payload: {} });
    const sql = calls.map((c) => c.sql.toLowerCase()).join(' ');
    expect(sql).not.toMatch(/\bbegin\b|\bcommit\b|\brollback\b/);
  });

  it('stores the canonical name when a producer uses a docs-era alias', async () => {
    const { run, calls } = fakeTx();
    const out = await publishEvent(run, {
      accountId: ACC, entityType: 'spend_authorisation', entityId: ENT, eventType: 'PO_THRESHOLD_REACHED', correlationId: OP,
      payload: { spend_authorisation_id: ENT, customer_id: ENT, po_number: 'PO-1', authorised_amount: 100000, consumed_amount: 80000, consumed_pct: 80, threshold_pct: 80 },
    });
    expect(out.eventType).toBe('SPEND_THRESHOLD_REACHED');
    expect(calls[0]!.params[3]).toBe('SPEND_THRESHOLD_REACHED');
  });

  it('refuses an unknown event type before touching the database', async () => {
    const { run, calls } = fakeTx();
    await expect(publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'MADE_UP' as never, correlationId: OP, payload: {} as never }))
      .rejects.toBeInstanceOf(UnknownEventTypeError);
    expect(calls).toHaveLength(0);
  });

  it('requires a correlation_id (docs/05 §4.4: "Do not omit it")', async () => {
    const { run } = fakeTx();
    await expect(publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'POD_CAPTURED', correlationId: '', payload: {} }))
      .rejects.toBeInstanceOf(MissingCorrelationIdError);
    await expect(publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'POD_CAPTURED', correlationId: 'not-a-uuid', payload: {} }))
      .rejects.toBeInstanceOf(MissingCorrelationIdError);
  });

  it('refuses an event attached to the wrong entity grain, naming the grain it belongs to', async () => {
    const { run } = fakeTx();
    await expect(publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'MAWB_ASSIGNED', correlationId: OP, payload: { master_shipment_id: ENT, mawb_number: 'x' } }))
      .rejects.toMatchObject({ name: 'EventEntityMismatchError', message: expect.stringContaining('master_shipment') });
  });

  it('refuses a payload that breaks the contract other lanes read, naming the field', async () => {
    const { run } = fakeTx();
    const bad = publishEvent(run, {
      accountId: ACC, entityType: 'invoice', entityId: ENT, eventType: 'INVOICE_ISSUED', correlationId: OP,
      payload: { invoice_id: ENT, invoice_number: 'INV-1', invoice_type: 'individual', customer_id: ENT, lr_numbers: ['L1'], subtotal: 100, tax_total: 18, issued_at: '2026-08-22T00:00:00Z' } as never,
    });
    await expect(bad).rejects.toBeInstanceOf(InvalidEventPayloadError);
    await expect(bad).rejects.toMatchObject({ message: expect.stringContaining('grand_total') });
  });

  it('accepts BOTH pre-alert grains: the master document and the per-LR event the demo API emits today', async () => {
    const { run } = fakeTx();
    await expect(publishEvent(run, { accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'PRE_ALERT_GENERATED', correlationId: OP,
      payload: { master_shipment_id: ENT, mawb_number: '098-1', house_record_ids: [ENT] } })).resolves.toMatchObject({ eventType: 'PRE_ALERT_GENERATED' });
    await expect(publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'PRE_ALERT_GENERATED', correlationId: OP,
      payload: { mawb: '098-1' } })).resolves.toMatchObject({ eventType: 'PRE_ALERT_GENERATED' });
  });

  it('accepts a recipient on every channel the platform has, WhatsApp included, and refuses one it has not heard of', async () => {
    const { run } = fakeTx();
    const sent = (channel: string) => publishEvent(run, { accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'PRE_ALERT_SENT', correlationId: OP,
      payload: { pre_alert_id: ENT, reference: 'PA/26/000001', mawb_number: '098-1', house_record_ids: [ENT], sent_at: '2026-08-22T10:00:00Z',
        recipients: [{ dispatch_id: ENT, channel, role: 'customer', status: 'queued' }] } as never });
    for (const channel of ['email', 'in_app', 'whatsapp']) await expect(sent(channel), channel).resolves.toMatchObject({ eventType: 'PRE_ALERT_SENT' });
    await expect(sent('sms')).rejects.toBeInstanceOf(InvalidEventPayloadError);
  });

  it('PRE_ALERT_SENT needs no recipient address (TRZ-297), and an event stored with one before that change still validates', async () => {
    const { run } = fakeTx();
    const body = (recipient: Record<string, unknown>) => ({ pre_alert_id: ENT, reference: 'PA/26/000001', mawb_number: '098-1', house_record_ids: [ENT], sent_at: '2026-08-22T10:00:00Z',
      recipients: [{ dispatch_id: ENT, channel: 'email', role: 'customer', status: 'sent', ...recipient }] });
    await expect(publishEvent(run, { accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'PRE_ALERT_SENT', correlationId: OP, payload: body({}) as never }))
      .resolves.toMatchObject({ eventType: 'PRE_ALERT_SENT' });
    await expect(publishEvent(run, { accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'PRE_ALERT_SENT', correlationId: OP, payload: body({ recipient: 'legacy@example.test' }) as never }))
      .resolves.toMatchObject({ eventType: 'PRE_ALERT_SENT' });
  });

  it('passes extra payload keys through untouched (contracts are minimums, not ceilings)', async () => {
    const { run, calls } = fakeTx();
    await publishEvent(run, { accountId: ACC, entityType: 'lr', entityId: ENT, eventType: 'DELIVERY_COMPLETED', correlationId: OP,
      payload: { delivered_at: '2026-08-22T10:00:00Z', recipient_name: 'R Kumar', signed_by_relation: 'security' } as never });
    expect(JSON.parse(String(calls[0]!.params[4]))).toMatchObject({ recipient_name: 'R Kumar', signed_by_relation: 'security' });
  });
});

/**
 * dom112 · the schema version on the envelope. The fake runner records the SQL and parameters, so
 * what is proven here is the CONTRACT with public.emit_domain_event: which argument the version
 * rides in, what is sent when the producer says nothing, and what is refused before the database is
 * touched. That the function really persists it, and that the default really applies, is the
 * database's to prove and is proven in eventVersion.integration.test.ts and domain_event_version.test.sql.
 */
describe('publishEvent · the payload schema version', () => {
  const mawb = { master_shipment_id: ENT, mawb_number: '098-12345678' };
  const publish = (run: Parameters<typeof publishEvent>[0], extra: { version?: number } = {}) =>
    publishEvent(run, { accountId: ACC, entityType: 'master_shipment', entityId: ENT, eventType: 'MAWB_ASSIGNED', correlationId: OP, payload: mawb, ...extra });

  it('stamps version 1 when the producer says nothing, as the ninth argument, and hands it back', async () => {
    const { run, calls } = fakeTx(5);
    const out = await publish(run);
    expect(DEFAULT_EVENT_VERSION).toBe(1);
    expect(calls[0]!.sql).toContain('$9::integer');
    expect(calls[0]!.params).toHaveLength(9);
    expect(calls[0]!.params[8]).toBe(1);
    expect(out.version).toBe(1);
  });

  it('carries an explicit version through to the function and hands the same one back', async () => {
    const { run, calls } = fakeTx(6);
    const out = await publish(run, { version: 3 });
    expect(calls[0]!.params[8]).toBe(3);
    expect(out).toEqual({ id: 6, eventType: 'MAWB_ASSIGNED', version: 3 });
  });

  it('leaves the other eight arguments exactly where they were, so no existing position moved', async () => {
    const { run, calls } = fakeTx();
    await publish(run, { version: 2 });
    const p = calls[0]!.params;
    expect(p.slice(0, 4)).toEqual([ACC, 'master_shipment', ENT, 'MAWB_ASSIGNED']);
    expect(JSON.parse(String(p[4]))).toEqual(mawb);
    expect(p.slice(5, 8)).toEqual(['web', null, OP]);
  });

  it('keeps the version OUT of the payload: it is an envelope field, not payload content', async () => {
    const { run, calls } = fakeTx();
    await publish(run, { version: 4 });
    expect(JSON.parse(String(calls[0]!.params[4]))).not.toHaveProperty('version');
  });

  it('accepts the largest version the integer column can hold', async () => {
    const { run, calls } = fakeTx();
    await publish(run, { version: MAX_EVENT_VERSION });
    expect(calls[0]!.params[8]).toBe(2_147_483_647);
  });

  it.each([
    ['zero', 0], ['negative', -1], ['fractional', 1.5], ['NaN', Number.NaN], ['Infinity', Number.POSITIVE_INFINITY],
    ['past what an integer column holds', MAX_EVENT_VERSION + 1],
    ['a numeric string', '2'], ['null (only undefined means "not said")', null], ['a bigint', 2n], ['a boolean', true],
  ])('refuses %s before touching the database', async (_label, bad) => {
    const { run, calls } = fakeTx();
    await expect(publish(run, { version: bad as never })).rejects.toBeInstanceOf(InvalidEventVersionError);
    expect(calls).toHaveLength(0);
  });

  it('names the event type and what it was given, so the producer can find its own mistake', async () => {
    const { run } = fakeTx();
    await expect(publish(run, { version: 0 })).rejects.toMatchObject({
      name: 'InvalidEventVersionError', version: 0,
      message: expect.stringMatching(/MAWB_ASSIGNED.*number 0/s),
    });
  });

  it('isEventVersion agrees with the database CHECK (version >= 1) and the integer ceiling', () => {
    expect([1, 2, 41, MAX_EVENT_VERSION].every(isEventVersion)).toBe(true);
    expect([0, -1, 0.5, MAX_EVENT_VERSION + 1, '1', null, undefined, Number.NaN].some(isEventVersion)).toBe(false);
  });
});
