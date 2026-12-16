/**
 * AT-SVC-003 · SVC-01 · the event publisher and the typed event catalogue.
 *
 * ONE function, publishEvent(tx, event), writes the domain_events row and its outbox row inside
 * the CALLER'S transaction (it never begins or commits) through public.emit_domain_event
 * (migration 008), so the actor is auth.uid() of the session and both rows commit with the
 * business mutation or not at all (ADR-008). correlation_id is REQUIRED on every event
 * (docs/05 §4.4: "Do not omit it"). `version` is the schema version of the payload (default 1,
 * docs/event-contracts.md §1 rule 7): it is what lets a consumer tell which shape of an event type
 * it is reading, so a payload can change later without a flag day.
 *
 * Catalogue: all 20 docs/05 §4.4 names are accepted. Three are docs-era spellings of events the
 * build names after the schema it actually has (spend_authorisations; ASM-05 "invoice ISSUED
 * consumes the PO"): those are ALIASES, normalised on publish so a stored event_type has one
 * spelling. Extensions the demo API already emits, or wave-1 lanes were told to emit, are
 * registered alongside. Payload contracts and producers: docs/event-contracts.md.
 *
 * Engine-agnostic like the other services: the caller injects a QueryRunner bound to ITS
 * transaction (node-postgres here, the Supabase server client on landing).
 */
// The ONLY file in this package on the v4 export, and the whole of the zod 3/4 split (TRZ-029).
//
// It needs `z.looseObject()` and top-level `z.uuid()`, which exist only in v4. Everything else in
// domain/src uses the classic API and stays on `from 'zod'`, because spendAuthService.ts exports
// CreateSpendAuthSchema and UpdateSpendAuthSchema out to the actions layer, which hands them to the
// platform's action wrapper, and the platform is on classic v3 across 304 call sites. A v4 schema is
// a different runtime class there, so handing one over does not typecheck. Measured 13 Oct: moving
// this whole package to v4 produced exactly that, two TS2740 errors in the actions file.
//
// Nothing in this file crosses that boundary, so v4 is free here. It is also deliberately NOT
// translated down to v3: v4's `z.uuid()` enforces the RFC variants, while v3's `z.string().uuid()`
// accepts values that are not, so rewriting it would quietly LOOSEN validation on every event id.
//
// One zod is installed, 3.25.76, the same version the rest of the repository pins. Both APIs ship
// inside it, which is the only reason this works without touching the platform at all. The day the
// platform moves to v4, this comment and the `/v4` go away together. That move is a separate
// decision about modifying code this project does not own.
//
// This comment names no platform path on purpose: moduleBoundary.test.ts forbids those literals in
// domain/src even inside a comment, and it caught an earlier draft of this very note.
import { z } from 'zod/v4';
import type { QueryRunner } from './spendAuthService';
import { NOTIFICATION_CHANNELS } from './notificationChannels';

/** docs/05 §4.4, verbatim, exactly twenty. */
export const DOCS05_EVENT_TYPES = [
  'BOOKING_CREATED', 'LR_CREATED', 'LR_ASSIGNED', 'DRIVER_NOTIFIED',
  'PICKUP_STARTED', 'PICKUP_COMPLETED', 'WEIGHT_UPDATED', 'AIRPORT_RECEIVED',
  'MAWB_ASSIGNED', 'PRE_ALERT_GENERATED', 'PRE_ALERT_SENT',
  'FLIGHT_DEPARTED', 'FLIGHT_ARRIVED', 'DELIVERY_STARTED', 'DELIVERY_COMPLETED',
  'POD_CAPTURED', 'INVOICE_GENERATED', 'PO_CONSUMED',
  'PO_THRESHOLD_REACHED', 'PO_EXHAUSTED',
] as const;

/** docs/05 spelling -> canonical stored name (see docs/event-contracts.md §2). */
export const EVENT_ALIASES = {
  PO_THRESHOLD_REACHED: 'SPEND_THRESHOLD_REACHED',
  PO_EXHAUSTED: 'SPEND_EXHAUSTED',
  INVOICE_GENERATED: 'INVOICE_ISSUED',
} as const;
export type EventAlias = keyof typeof EVENT_ALIASES;

export const EVENT_TYPES = [
  // docs/05 §4.4 (canonical spellings)
  'BOOKING_CREATED', 'LR_CREATED', 'LR_ASSIGNED', 'DRIVER_NOTIFIED',
  'PICKUP_STARTED', 'PICKUP_COMPLETED', 'WEIGHT_UPDATED', 'AIRPORT_RECEIVED',
  'MAWB_ASSIGNED', 'PRE_ALERT_GENERATED', 'PRE_ALERT_SENT',
  'FLIGHT_DEPARTED', 'FLIGHT_ARRIVED', 'DELIVERY_STARTED', 'DELIVERY_COMPLETED',
  'POD_CAPTURED', 'INVOICE_ISSUED', 'PO_CONSUMED', 'SPEND_THRESHOLD_REACHED', 'SPEND_EXHAUSTED',
  // extensions (demo API today / wave-1 lanes)
  'CUSTOMER_REFS_UPDATED', 'POD_RECEIVED', 'WEIGHT_CORRECTED', 'GP_RESTATED', 'VEHICLE_NUMBER_NOTIFICATION',
  // WEB-OPS · the ops desktop's own steps, which docs/05 §4.4 has no name for (docs/01 §8 steps 1-2, 5, 13)
  'BOOKING_DECLINED', 'BOOKING_CONVERTED', 'LR_LINKED_TO_MASTER', 'TRUCK_DEPARTED', 'LR_CLOSED',
  // TRZ-MAS · the flight itself being booked (AT-OPS-014). docs/05 §4.4 starts the master's story at
  // MAWB_ASSIGNED, which leaves the detail screen's timeline beginning half way through the life of
  // the thing it is about. Same reasoning as the five names above it.
  'MASTER_SHIPMENT_CREATED',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const ENTITY_TYPES = ['booking', 'lr', 'master_shipment', 'spend_authorisation', 'invoice'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];
export type EventSource = 'web' | 'mobile' | 'system';

/** Which entity grain(s) each event may be attached to. Wrong grain is refused at publish. */
export const EVENT_ENTITY: Record<EventType, ReadonlyArray<EntityType>> = {
  BOOKING_CREATED: ['booking'], BOOKING_DECLINED: ['booking'], BOOKING_CONVERTED: ['booking'],
  LR_CREATED: ['lr'], LR_ASSIGNED: ['lr'], DRIVER_NOTIFIED: ['lr'], VEHICLE_NUMBER_NOTIFICATION: ['lr'],
  PICKUP_STARTED: ['lr'], PICKUP_COMPLETED: ['lr'], CUSTOMER_REFS_UPDATED: ['lr'],
  WEIGHT_UPDATED: ['lr'], WEIGHT_CORRECTED: ['lr'], AIRPORT_RECEIVED: ['lr'],
  MASTER_SHIPMENT_CREATED: ['master_shipment'],
  MAWB_ASSIGNED: ['master_shipment'],
  // today's producer emits one per linked LR; the template's grain is the master (docs/pre-alert-template.md B.2)
  PRE_ALERT_GENERATED: ['master_shipment', 'lr'],
  PRE_ALERT_SENT: ['master_shipment'],
  FLIGHT_DEPARTED: ['master_shipment'], FLIGHT_ARRIVED: ['master_shipment'],
  DELIVERY_STARTED: ['lr'], DELIVERY_COMPLETED: ['lr'], POD_CAPTURED: ['lr'], POD_RECEIVED: ['lr'],
  LR_LINKED_TO_MASTER: ['lr'], TRUCK_DEPARTED: ['lr'], LR_CLOSED: ['lr'],
  INVOICE_ISSUED: ['invoice'],
  PO_CONSUMED: ['spend_authorisation'], SPEND_THRESHOLD_REACHED: ['spend_authorisation'], SPEND_EXHAUSTED: ['spend_authorisation'],
  GP_RESTATED: ['lr'],
};

/* ------------------------------------------------------------- payloads */
const iso = z.string().min(1);            // ISO-8601 instant; producers format, consumers parse
const money = z.number().finite();         // INR; `currency` is stated alongside
const customerRef = z.looseObject({ kind: z.enum(['invoice', 'eway_bill', 'part']), value: z.string(), quantity: z.number().optional() });
const spendBase = {
  spend_authorisation_id: z.uuid(), customer_id: z.uuid(), po_number: z.string().min(1),
  authorised_amount: money, consumed_amount: money, consumed_pct: z.number().min(0),
  currency: z.literal('INR').default('INR'),
  triggered_by: z.looseObject({ invoice_id: z.uuid().optional(), invoice_number: z.string().optional() }).optional(),
};

/** Minimum payload per event (docs/event-contracts.md §3). loose: extra keys pass through. */
export const EVENT_PAYLOADS = {
  BOOKING_CREATED: z.looseObject({ booking_id: z.uuid(), customer_id: z.uuid(), requested_at: iso, notes: z.string().nullish() }),
  LR_CREATED: z.looseObject({ lr_number: z.string().optional(), booking_id: z.uuid().nullish(), customer_id: z.uuid().nullish(), seed: z.boolean().optional() }),
  LR_ASSIGNED: z.looseObject({
    lr_number: z.string().min(1), driver_id: z.uuid(), driver_name: z.string().min(1), driver_phone: z.string().nullish(),
    vehicle_id: z.uuid(), vehicle_number: z.string().min(1), vehicle_type: z.string().nullish(), planned_pickup_at: iso.nullish(),
  }),
  VEHICLE_NUMBER_NOTIFICATION: z.looseObject({
    lr_number: z.string().min(1), vehicle_number: z.string().min(1), driver_name: z.string().nullish(), driver_phone: z.string().nullish(),
    reason: z.enum(['assignment', 'vehicle_changed', 'resend']).default('assignment'),
  }),
  DRIVER_NOTIFIED: z.looseObject({ driver_id: z.uuid(), channel: z.literal('push'), device_id: z.string().nullish() }),
  PICKUP_STARTED: z.looseObject({}),
  PICKUP_COMPLETED: z.looseObject({ lr_id: z.uuid().optional(), actual_pieces: z.number().nullish(), actual_gross_weight: z.number().nullish(), picked_up_at: iso.nullish(), customer_refs: z.array(customerRef).optional() }),
  CUSTOMER_REFS_UPDATED: z.looseObject({ customer_refs: z.array(customerRef).optional() }),
  WEIGHT_UPDATED: z.looseObject({ source: z.enum(['driver', 'airport', 'airline']), kg: z.number().nullish(), chargeable: z.number().nullish(), divisor: z.number().nullish() }),
  WEIGHT_CORRECTED: z.looseObject({ field: z.string().min(1), previous: z.number().nullish(), corrected: z.number(), reason: z.string().min(1) }),
  AIRPORT_RECEIVED: z.looseObject({ airport_weight: z.number().nullish() }),
  MASTER_SHIPMENT_CREATED: z.looseObject({
    master_shipment_id: z.uuid(), flight_number: z.string().nullish(), carrier_id: z.uuid().nullish(),
    carrier_name: z.string().nullish(), origin_code: z.string().nullish(), destination_code: z.string().nullish(),
    mode: z.string().min(1), etd: iso.nullish(), eta: iso.nullish(),
  }),
  MAWB_ASSIGNED: z.looseObject({ master_shipment_id: z.uuid(), mawb_number: z.string().min(1) }),
  PRE_ALERT_GENERATED: z.union([
    z.looseObject({ master_shipment_id: z.uuid(), mawb_number: z.string().min(1), house_record_ids: z.array(z.uuid()) }),   // master grain
    z.looseObject({ mawb: z.string().min(1) }),                                                                             // lr grain (today)
  ]),
  PRE_ALERT_SENT: z.looseObject({
    pre_alert_id: z.uuid(), reference: z.string().min(1), mawb_number: z.string().min(1), house_record_ids: z.array(z.uuid()),
    // no `recipient` (the address): events carry the dispatch id, the channel, the role and the status; the address stays on the dispatch row (TRZ-297). Events stored before that change still carry it, hence looseObject.
    recipients: z.array(z.looseObject({ dispatch_id: z.uuid(), channel: z.enum(NOTIFICATION_CHANNELS), role: z.string(), status: z.string() })),
    sent_at: iso,
  }),
  FLIGHT_DEPARTED: z.looseObject({ master_shipment_id: z.uuid(), mawb_number: z.string().nullish(), flight_number: z.string().nullish(), atd: iso }),
  FLIGHT_ARRIVED: z.looseObject({ master_shipment_id: z.uuid(), mawb_number: z.string().nullish(), flight_number: z.string().nullish(), ata: iso }),
  DELIVERY_STARTED: z.looseObject({}),
  DELIVERY_COMPLETED: z.looseObject({ lr_id: z.uuid().optional(), delivered_at: iso.nullish(), recipient_name: z.string().nullish() }),
  POD_CAPTURED: z.looseObject({ photo_operation_id: z.uuid().nullish() }),
  POD_RECEIVED: z.looseObject({ lr_id: z.uuid().optional(), pod_received_date: z.string().nullish() }),
  INVOICE_ISSUED: z.looseObject({
    invoice_id: z.uuid(), invoice_number: z.string().min(1), invoice_type: z.enum(['individual', 'consolidated']), customer_id: z.uuid(),
    lr_numbers: z.array(z.string()), mawb_numbers: z.array(z.string()).default([]), po_number: z.string().nullish(), spend_authorisation_id: z.uuid().nullish(),
    subtotal: money, tax_total: money, grand_total: money, currency: z.literal('INR').default('INR'), issued_at: iso, irn_status: z.string().nullish(),
  }),
  PO_CONSUMED: z.looseObject({ spend_authorisation_id: z.uuid(), customer_id: z.uuid(), po_number: z.string().min(1), invoice_id: z.uuid(), amount: money, consumed_total: money, remaining: money, currency: z.literal('INR').default('INR') }),
  SPEND_THRESHOLD_REACHED: z.looseObject({ ...spendBase, threshold_pct: z.number().min(1).max(100) }),
  SPEND_EXHAUSTED: z.looseObject({ ...spendBase, behaviour: z.literal('continue_hold_billing').default('continue_hold_billing') }),
  GP_RESTATED: z.looseObject({ previous_gp: money.nullish(), restated_gp: money, cost_line_id: z.uuid().nullish(), reason: z.string().min(1) }),
  // WEB-OPS · the ops desktop (docs/event-contracts.md §3). Every one carries lr_number or the
  // booking id so a consumer never has to join back to name the thing in a message.
  BOOKING_DECLINED: z.looseObject({ booking_id: z.uuid(), customer_id: z.uuid(), reason: z.string().min(1), po_number: z.string().nullish() }),
  BOOKING_CONVERTED: z.looseObject({ booking_id: z.uuid(), lr_id: z.uuid(), lr_number: z.string().min(1) }),
  LR_LINKED_TO_MASTER: z.looseObject({
    lr_number: z.string().min(1), master_shipment_id: z.uuid(), flight_number: z.string().nullish(), mawb_number: z.string().nullish(),
    previous_master_shipment_id: z.uuid().nullish(), previous_flight_number: z.string().nullish(), rerouted: z.boolean().default(false),
  }),
  TRUCK_DEPARTED: z.looseObject({ lr_number: z.string().min(1) }),
  LR_CLOSED: z.looseObject({ lr_number: z.string().min(1), closed_at: iso.nullish() }),
} as const satisfies Record<EventType, z.ZodType>;

export type EventPayload<T extends EventType> = z.input<(typeof EVENT_PAYLOADS)[T]>;
export type Canonical<T extends EventType | EventAlias> = T extends EventAlias ? (typeof EVENT_ALIASES)[T] : T;

/* --------------------------------------------------------------- errors */
export class UnknownEventTypeError extends Error {
  constructor(public readonly eventType: string) {
    super(`Unknown event type "${eventType}". Register it in packages/domain/src/events.ts and docs/event-contracts.md before publishing it.`);
    this.name = 'UnknownEventTypeError';
  }
}
export class MissingCorrelationIdError extends Error {
  constructor(eventType: string) {
    super(`${eventType} needs a correlation_id (uuid): the command's operation_id, or the triggering event's correlation_id. docs/05 §4.4: "Do not omit it."`);
    this.name = 'MissingCorrelationIdError';
  }
}
export class EventEntityMismatchError extends Error {
  constructor(eventType: string, entityType: string, allowed: ReadonlyArray<string>) {
    super(`${eventType} is a ${allowed.join('|')} event; it cannot be attached to a ${entityType}.`);
    this.name = 'EventEntityMismatchError';
  }
}
export class InvalidEventPayloadError extends Error {
  constructor(eventType: string, public readonly issues: ReadonlyArray<{ path: string; message: string }>) {
    super(`${eventType} payload does not meet docs/event-contracts.md: ${issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ')}`);
    this.name = 'InvalidEventPayloadError';
  }
}

/* -------------------------------------------------------------- version */
/** The payload schema version an event carries unless its producer says otherwise. Every event written so far. */
export const DEFAULT_EVENT_VERSION = 1;
/** public.domain_events.version is an integer, and postgres refuses a larger one with "integer out of range". */
export const MAX_EVENT_VERSION = 2_147_483_647;
/** A payload schema version: a whole number from 1 up to what the column can hold. */
export const isEventVersion = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_EVENT_VERSION;

export class InvalidEventVersionError extends Error {
  constructor(eventType: string, public readonly version: unknown) {
    super(`${eventType} needs a version that is a whole number from 1 to ${MAX_EVENT_VERSION}: the schema version of its payload (docs/event-contracts.md §1 rule 7). Got ${typeof version} ${String(version)}.`);
    this.name = 'InvalidEventVersionError';
  }
}

/* -------------------------------------------------------------- publish */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** Canonical name for any accepted spelling, or undefined. */
export function canonicalEventType(name: string): EventType | undefined {
  const aliased = (EVENT_ALIASES as Record<string, EventType>)[name];
  if (aliased) return aliased;
  return (EVENT_TYPES as ReadonlyArray<string>).includes(name) ? (name as EventType) : undefined;
}

export interface DomainEventInput<T extends EventType | EventAlias = EventType> {
  readonly accountId: string;
  readonly entityType: EntityType;
  readonly entityId: string;
  readonly eventType: T;
  readonly payload: EventPayload<Canonical<T>>;
  /** REQUIRED. The command's operation_id, or the triggering event's correlation_id. */
  readonly correlationId: string;
  readonly source?: EventSource;
  readonly deviceId?: string | null;
  /**
   * The schema version of THIS payload (Solution Architecture v0.3 §9.2; docs/event-contracts.md §1
   * rule 7). Defaults to DEFAULT_EVENT_VERSION (1). A whole number from 1. Publish a higher one only
   * after the consumers of this event type can read it, because the row is append-only: the version
   * written here is the version it keeps.
   */
  readonly version?: number;
}
export interface PublishedEvent { readonly id: number; readonly eventType: EventType; readonly version: number }

/**
 * Validate, normalise and write one event + its outbox row on the caller's transaction.
 * Throws before touching the database when the catalogue is violated; the database refuses
 * (RLS) when accountId is not the session's account.
 */
export async function publishEvent<T extends EventType | EventAlias>(tx: QueryRunner, event: DomainEventInput<T>): Promise<PublishedEvent> {
  const type = canonicalEventType(event.eventType);
  if (!type) throw new UnknownEventTypeError(String(event.eventType));
  if (!isUuid(event.correlationId)) throw new MissingCorrelationIdError(type);
  // Only `undefined` means "not said". A null or a string is a producer that computed a version
  // wrongly, and quietly turning it into 1 would stamp the wrong shape on an append-only row.
  const version: unknown = event.version === undefined ? DEFAULT_EVENT_VERSION : event.version;
  if (!isEventVersion(version)) throw new InvalidEventVersionError(type, version);
  const allowed = EVENT_ENTITY[type];
  if (!allowed.includes(event.entityType)) throw new EventEntityMismatchError(type, event.entityType, allowed);
  const parsed = EVENT_PAYLOADS[type].safeParse(event.payload ?? {});
  if (!parsed.success) {
    throw new InvalidEventPayloadError(type, parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })));
  }
  const r = await tx(
    `select public.emit_domain_event($1::uuid, $2::text, $3::uuid, $4::text, $5::jsonb, $6::text, $7::text, $8::uuid, $9::integer) as id`,
    [event.accountId, event.entityType, event.entityId, type, JSON.stringify(parsed.data), event.source ?? 'web', event.deviceId ?? null, event.correlationId, version],
  );
  const id = r.rows[0]?.id;
  if (id === undefined || id === null) throw new Error('emit_domain_event returned no id: the session could not write the event (RLS?)');
  return { id: Number(id), eventType: type, version };
}
