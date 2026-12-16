/**
 * SVC-01 drain worker (AT-SVC-004/005) + SVC-02 notification router (AT-SVC-007) +
 * SVC-04 pre-alert dispatch (AT-OPS-012) · the outbox consumer behind go-live criterion 2.
 *
 * WHAT ONE RUN DOES (runOutboxOnce), repeated until quiescent:
 *   1. ROUTE (one transaction) · claim the NAMED TENANT's unprocessed outbox rows FOR UPDATE SKIP LOCKED, resolve each
 *      event's customer + notification_configs + customer_contacts, render, and INSERT
 *      notification_dispatches rows (status queued; ON CONFLICT on dedupe_key does nothing).
 *      PRE_ALERT_GENERATED events are grouped per (master shipment, MAWB) into ONE pre_alerts
 *      document regardless of grain: today's producer emits one event per linked LR
 *      (packages/demo-api AssignMAWB) and the template's grain is the master; both fold into the
 *      same row via the unique index. Claimed rows are marked processed in the same transaction.
 *      A row whose routing errors is retried (attempts+1) and dead-lettered with last_error after
 *      MAX_ROUTE_ATTEMPTS, so one poison event cannot stall the queue silently (docs/06 §8).
 *   2. SEND · the queued/failed dispatches THIS SESSION CAN UPDATE are handed to the adapter for THEIR channel
 *      (packages/domain/src/notificationAdapters.ts: DemoSink / InAppSink / Resend stub /
 *      WhatsAppCloudAdapter). Each attempt updates its own row: sent (+sent_at, provider id) or
 *      failed (+attempts, error), and the run reads the result of that update (SEND AND THE GATE below).
 *      A channel that is not open yet throws AdapterNotWiredError and is
 *      HELD: nothing is attempted, the row is not written, no attempt is burnt, and it does not count
 *      as progress, so a held channel cannot keep a run spinning. NOTHING in this build sends anything
 *      anywhere.
 *   3. FINALISE · a pre-alert whose dispatches were all attempted with at least one sent flips
 *      generated -> sent and emits PRE_ALERT_SENT ONCE per document (entity master_shipment,
 *      correlation carried from the AssignMAWB command), in the same transaction as the flip.
 *
 * IDEMPOTENT BY CONSTRUCTION (docs/06 §3.3): processed_at stops re-claims; dedupe_key stops
 * duplicate dispatches; the pre_alerts unique index stops duplicate documents; the
 * status='generated' guard stops duplicate PRE_ALERT_SENT. Running twice changes nothing.
 *
 * IDENTITY · the processor runs as an AUTHENTICATED account session (RLS in force, never
 * service-role). The caller supplies a SessionTx that opens a transaction as that session (the demo
 * API's asUser, the CLI's makeSessionTx, the tests' savepoint runner).
 *
 * TENANT (TRZ-200) · a run drains ONE tenant, and the caller NAMES it: opts.accountId, required. The claim
 * selects, and the two bookkeeping updates (markProcessed, recordFailure) write, only outbox rows whose
 * account_id is that tenant. RLS alone is not that scope: a session that is a member of several
 * tenants can read all of them, so before this option a run claimed every tenant's rows it could lock
 * and marked or dead-lettered them. Naming a tenant widens nothing: the session still has to be able to
 * see and update the rows, so a tenant it is not a member of drains nothing. A run that names no
 * tenant, or a value that is not a uuid, is REFUSED before any statement is issued (a refusal, not
 * a default and not "every tenant this session can see").
 *
 * STATUS OF THAT SCOPE · it covers the ROUTE stage (the claim and the rows it marks). The SEND and
 * FINALISE stages of the same run still pick up queued dispatches and generated pre-alerts by status,
 * under RLS alone; they do not use accountId yet.
 *
 * SEND AND THE GATE (TRZ-202) · a restrictive write gate (dom124: notifications.dispatch, on notification_dispatches)
 * refuses an UPDATE by HIDING the row: the statement changes no row and raises nothing. This stage used to pick its
 * candidates with a plain SELECT, call the adapter, and only then run an UPDATE whose result it never read, so a session
 * the gate hides the rows from (a seat admitted by persona whose platform role lacks the permission) handed every queued
 * dispatch to its adapter on every pass and recorded none of it. Two things hold now.
 *   1. Before any adapter is called the pass asks the database which of its candidates the session can lock FOR UPDATE.
 *      A locking read applies the UPDATE policy and a plain SELECT does not (measured 18 Oct 2026: all four row-locking
 *      clauses hide a dispatch from a refused seat and a plain SELECT shows it). The ranking query that picks the
 *      candidates cannot carry FOR UPDATE itself (Postgres refuses a locking clause beside a window function), so the
 *      lock is a second read of the ids it returned. Only the dispatches that come back are sent. The rest are left
 *      untouched and counted, once each per run, in summary.unclaimed: hidden from this session, or held or already
 *      recorded by another run. That lock is released when the read's transaction ends, so it FILTERS. It does not stop
 *      another run from sending the same dispatch, which this stage has never done: a second run can send what a first
 *      is sending. The Resend request carries Idempotency-Key dispatch/<id>; the WhatsApp Cloud adapter has no
 *      idempotency key and no transport in this build (notificationAdapters.ts), and holding the claim across the
 *      adapter call would be the way to exclude a second run there.
 *      The ranking still counts every dispatch the session can SELECT, the ones this read will refuse included, so a
 *      tenant the session is refused on can fill a channel's window (sendBatchPerChannel) and keep the session's own
 *      dispatches in that channel out of it. Scoping this stage to the tenant a run names, which the STATUS OF THAT
 *      SCOPE paragraph says is not done, is what removes that.
 *   2. Both outcome UPDATEs end in `returning id` and their result is read. A statement that changes no row is followed by
 *      a re-read of the dispatch. A status other than queued/failed means another run recorded an outcome first (the
 *      statement guards on status, which is why it matched nothing) and the run goes on. A dispatch still queued or
 *      failed means this session may not write it, and the run stops with DispatchMarkRefusedError instead of counting a
 *      send it could not record. The adapter has been called by then, and the error says so.
 *
 * CLI (demo): npx tsx packages/domain/src/outboxProcessor.ts --once --as ops@svaan.local --account broekman-demo
 *             (--account takes a uuid or a slug and is required: the CLI never picks a tenant; without it
 *             it lists the accounts the --as user belongs to and exits 1. TRIZEL_TEST_DB names the
 *             database; --interval 5000 loops; --db overrides)
 */
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { QueryRunner } from './spendAuthService';
import { publishEvent, canonicalEventType, type EventType } from './events';
import {
  renderPreAlert, renderPreAlertTemplate, renderMilestone, renderVehicleAssignment, renderSpendAlert, renderInvoiceNotice,
  type PreAlertAudience, type PreAlertDocument, type PreAlertLrBlock,
} from './notificationRender';
import {
  AdapterNotWiredError, adaptersFromEnv,
  type AdapterSet, type OutboundMessage, type SendResult, type TextMessage, type WhatsAppMessage,
} from './notificationAdapters';
import type { NotificationChannel } from './notificationChannels';
import { whatsAppTemplateFor, type NotificationKind } from './whatsappTemplates';
import { normaliseMsisdn } from './msisdn';

/** Runs fn inside ONE transaction as the processor's authenticated session. */
export type SessionTx = <T>(fn: (q: QueryRunner) => Promise<T>) => Promise<T>;

export interface ProcessorOptions {
  /**
   * The ONE tenant this run drains (outbox.account_id), as a uuid. Required: there is no default and no
   * "every tenant this session can see". runOutboxOnce refuses a missing or malformed value before it
   * issues a statement. See TENANT in the file header for what it scopes and what it does not.
   */
  accountId: string;
  adapters?: AdapterSet;
  batchSize?: number;         // outbox rows claimed per routing pass (default 50)
  maxRouteAttempts?: number;  // routing errors before dead-letter (default 3)
  maxSendAttempts?: number;   // send failures before a dispatch stays failed (default 3)
  maxPasses?: number;         // safety bound on route->send->finalise cycles (default 20)
  sendBatchPerChannel?: number; // dispatches considered per CHANNEL per send pass (default 200)
}
export interface RunSummary {
  passes: number;
  claimed: number;            // outbox rows claimed across passes
  processed: number;          // marked processed (routed or unrouted)
  deadLettered: number;       // processed with last_error after repeated routing failure
  unrouted: number;           // processed events no configuration routes (LR_CREATED, WEIGHT_UPDATED, ...)
  preAlertsCreated: number;
  dispatchesCreated: number;  // queued rows created this run (dedupe hits create nothing)
  skippedCreated: number;     // visible 'skipped' rows (config resolved to no reachable contact)
  sent: number;               // an adapter accepted it (counted whatever another run recorded first)
  failed: number;             // an adapter, or the message itself, failed it (likewise)
  held: number;             // DISTINCT dispatches whose channel is not wired yet: nothing attempted, nothing burnt
  heldReasons: string[];    // why, in the adapter's own words, a handful at most. Never a secret.
  /**
   * DISTINCT queued/failed dispatches the send stage left alone because this session could not lock them for update:
   * the dispatch gate hides them from it, or another run holds them or has already recorded them. No adapter was
   * called for them and no row was written. A run by a seat the gate refuses reports here the dispatches it looked at,
   * at most sendBatchPerChannel per channel (TRZ-202). Each is counted as at its last look, so a dispatch that was held
   * in one pass and could not be claimed in a later one is in both held and unclaimed.
   */
  unclaimed: number;
  preAlertSentEmitted: number;
  errors: Array<{ eventId: number; error: string }>;
}

interface ClaimedEvent {
  event_id: number; attempts: number; account_id: string; entity_type: string; entity_id: string;
  event_type: string; occurred_at: string | Date; correlation_id: string | null; payload: Record<string, unknown>;
  /**
   * The schema version of `payload` (dom112; docs/event-contracts.md §1 rule 7). Read with the row so
   * that a handler can tell which shape of its event type it was handed. Every event written so far is
   * version 1 and no handler branches on it yet: the first producer that publishes a version 2 has to
   * teach the handler for that event type to branch first.
   */
  version: number;
}
interface RecipientRow {
  config_id: string; channel: NotificationChannel;
  contact_id: string | null; kind: string | null; name: string | null; email: string | null; phone: string | null; location_id: string | null;
}
interface DispatchInsert {
  accountId: string; eventId: number; eventType: string; entityType: string; entityId: string;
  customerId: string | null; masterShipmentId: string | null; houseRecordId: string | null; preAlertId: string | null;
  configId: string | null; contactId: string | null;
  channel: NotificationChannel; recipient: string; recipientName: string | null; recipientRole: string;
  kind: NotificationKind;
  dedupeKey: string; status: 'queued' | 'skipped'; subject: string; body: string; error?: string | null;
  /** WhatsApp only: what is actually sent. subject/body above are then the human-readable preview. */
  template?: DispatchTemplate | null;
}
/** The three notification_dispatches columns a WhatsApp send needs and an email does not (migration 108). */
interface DispatchTemplate { name: string; language: string; variables: readonly string[] }

// Any 8-4-4-4-12 hex uuid, which is what the account_id column accepts. Not events.ts's isUuid: that one also
// demands an RFC version and variant nibble, and this check only has to tell "a uuid" from "nothing" so that a
// typo is refused here with a plain message instead of failing inside Postgres with a cast error.
const ACCOUNT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The run's tenant, or a refusal. Nothing has been claimed or written when this throws. */
function requireAccountId(v: unknown): string {
  if (typeof v !== 'string' || !ACCOUNT_UUID.test(v)) {
    throw new Error('runOutboxOnce: opts.accountId is required and must be the uuid of the one tenant to drain. A run that names no tenant is refused; nothing was claimed or written.');
  }
  return v;
}

const ROLE_BY_KIND: Record<string, string> = { ops: 'customer', finance: 'finance', destination_agent: 'destination_agent', shipper: 'shipper' };
const MILESTONES = new Set<EventType>(['PICKUP_COMPLETED', 'DELIVERY_COMPLETED', 'POD_CAPTURED', 'POD_RECEIVED', 'TRUCK_DEPARTED']);
const iso = (v: string | Date | null | undefined): string => (v instanceof Date ? v.toISOString() : v ?? new Date().toISOString());

async function insertDispatch(q: QueryRunner, d: DispatchInsert): Promise<boolean> {
  const r = await q(
    `insert into public.notification_dispatches
       (account_id, outbox_id, event_id, event_type, entity_type, entity_id, customer_id, master_shipment_id, house_record_id, pre_alert_id,
        config_id, contact_id, channel, recipient, recipient_name, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body, error,
        template_name, template_language, template_variables)
     values ($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::public.notification_channel,$13,$14,$15,$16,$17,$18::public.dispatch_status,$19,$20,$21,
             $22,$23,$24::jsonb)
     on conflict (account_id, dedupe_key) do nothing
     returning id`,
    [d.accountId, d.eventId, d.eventType, d.entityType, d.entityId, d.customerId, d.masterShipmentId, d.houseRecordId, d.preAlertId,
     d.configId, d.contactId, d.channel, d.recipient, d.recipientName, d.recipientRole, d.kind, d.dedupeKey, d.status, d.subject, d.body, d.error ?? null,
     d.template?.name ?? null, d.template?.language ?? null, d.template ? JSON.stringify(d.template.variables) : null],
  );
  return r.rows.length > 0;
}

/**
 * One recipient's copy of the pre-alert in the shape their channel needs. Email and in-app get the
 * text document. WhatsApp gets the template: what is sent is `template`, and subject/body are only
 * the preview kept on the row for the screens (migration 108).
 */
function renderPreAlertFor(doc: PreAlertDocument, audience: PreAlertAudience, channel: NotificationChannel):
  { subject: string; body: string; template: DispatchTemplate | null } {
  if (channel === 'whatsapp') {
    const w = renderPreAlertTemplate(doc, audience);
    return { subject: w.preview.subject, body: w.preview.body, template: { name: w.templateName, language: w.languageCode, variables: w.variables } };
  }
  return { ...renderPreAlert(doc, audience), template: null };
}

/** notification_configs joined to the ACTIVE same-customer contacts its contact_ids resolve to. */
async function resolveRecipients(q: QueryRunner, accountId: string, customerId: string, eventType: string): Promise<Map<string, { channel: NotificationChannel; contacts: RecipientRow[] }>> {
  const r = await q(
    `select c.id as config_id, c.channel::text as channel,
            ct.id as contact_id, ct.kind::text as kind, ct.name, ct.email, ct.phone, ct.location_id
     from public.notification_configs c
     left join public.customer_contacts ct
       on ct.id = any(c.contact_ids) and ct.customer_id = c.customer_id and ct.account_id = c.account_id and ct.is_active
     where c.account_id = $1 and c.customer_id = $2 and c.event_type = $3 and c.enabled
     order by c.id, ct.kind, ct.name`,
    [accountId, customerId, eventType],
  );
  const byConfig = new Map<string, { channel: NotificationChannel; contacts: RecipientRow[] }>();
  for (const row of r.rows as RecipientRow[]) {
    const g = byConfig.get(row.config_id) ?? { channel: row.channel, contacts: [] };
    if (row.contact_id) g.contacts.push(row);
    byConfig.set(row.config_id, g);
  }
  return byConfig;
}

/**
 * recipient identity per channel; null = unreachable on that channel.
 *   email     the address
 *   whatsapp  the mobile number as international digits (msisdn.ts). Never the email: a contact with
 *             an address and no usable number is unreachable here, and the dispatch says so
 *   in_app    the first handle the contact has: the dispatch row itself is the notification
 */
function recipientFor(c: RecipientRow): string | null {
  switch (c.channel) {
    case 'email': return c.email ? c.email.toLowerCase() : null;
    case 'whatsapp': return normaliseMsisdn(c.phone);
    case 'in_app': return (c.email ?? c.phone ?? (c.contact_id ? `contact:${c.contact_id}` : null))?.toLowerCase() ?? null;
  }
}

/* ─────────────────────────────── pre-alert grouping ─────────────────────────────── */

interface PreAlertGroup { masterId: string; mawb: string; accountId: string; eventIds: number[]; lrIdsFromEvents: string[]; correlationId: string | null }

async function groupPreAlertEvents(q: QueryRunner, events: ClaimedEvent[]): Promise<{ groups: PreAlertGroup[]; orphans: ClaimedEvent[] }> {
  const lrIds = events.filter((e) => e.entity_type === 'lr').map((e) => e.entity_id);
  const lrMaster = new Map<string, string | null>();
  if (lrIds.length) {
    const r = await q(`select id, master_shipment_id from public.house_records where id = any($1::uuid[])`, [lrIds]);
    for (const row of r.rows) lrMaster.set(row.id, row.master_shipment_id);
  }
  const groups = new Map<string, PreAlertGroup>();
  const orphans: ClaimedEvent[] = [];
  for (const e of events) {
    const p = e.payload as { mawb?: string; mawb_number?: string; master_shipment_id?: string; house_record_ids?: string[] };
    const masterId = e.entity_type === 'master_shipment' ? e.entity_id : lrMaster.get(e.entity_id) ?? null;
    const mawb = p.mawb ?? p.mawb_number ?? null;
    if (!masterId) { orphans.push(e); continue; }   // an LR no longer linked to any master: nothing to document
    const key = `${masterId}`;
    const g = groups.get(key) ?? { masterId, mawb: mawb ?? '', accountId: e.account_id, eventIds: [], lrIdsFromEvents: [], correlationId: null };
    g.eventIds.push(e.event_id);
    if (mawb && !g.mawb) g.mawb = mawb;
    if (e.entity_type === 'lr') g.lrIdsFromEvents.push(e.entity_id);
    for (const id of p.house_record_ids ?? []) g.lrIdsFromEvents.push(id);
    if (!g.correlationId && e.correlation_id) g.correlationId = e.correlation_id;
    groups.set(key, g);
  }
  return { groups: [...groups.values()], orphans };
}

async function processPreAlertGroup(q: QueryRunner, g: PreAlertGroup, s: RunSummary): Promise<void> {
  const ms = (await q(
    `select ms.*, c.carrier_name, a.name as tenant_name,
            lo.location_code as origin_code, lo.city_name as origin_city,
            ld.location_code as dest_code,  ld.city_name as dest_city
     from public.master_shipments ms
     left join public.carriers c on c.id = ms.carrier_id
     left join public.locations lo on lo.id = ms.origin_location_id
     left join public.locations ld on ld.id = ms.destination_location_id
     left join public.accounts a on a.id = ms.account_id
     where ms.id = $1`, [g.masterId])).rows[0];
  if (!ms) throw new Error(`master shipment ${g.masterId} is not visible to this session`);
  const mawb: string = g.mawb || ms.mawb_number;
  if (!mawb) throw new Error(`master shipment ${g.masterId} has no MAWB; a pre-alert cannot exist before MAWB entry (docs/01 §16)`);

  const lrs = (await q(
    `select hr.*, cr.customer_name
     from public.house_records hr
     left join public.customer_relationships cr on cr.id = hr.billing_customer_id
     where hr.master_shipment_id = $1
     order by hr.lr_number`, [g.masterId])).rows;
  if (!lrs.length) throw new Error(`master shipment ${g.masterId} has no linked LRs to document`);
  const ids = lrs.map((l: any) => l.id as string);
  const refs = (await q(`select house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities from public.lr_customer_refs where house_record_id = any($1::uuid[]) order by captured_at`, [ids])).rows;
  const packs = (await q(`select house_record_id, packaging from public.lr_packages where house_record_id = any($1::uuid[])`, [ids])).rows;

  // Weights are NUMERIC columns. This module also runs as its own CLI, which sets no pg type parser
  // (the demo API does), so they arrive as strings unless converted here, where the type says number.
  const kg = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  const blocks: PreAlertLrBlock[] = lrs.map((l: any) => {
    const myRefs = refs.filter((r: any) => r.house_record_id === l.id);
    const parts: Array<{ value: string; quantity?: number | null }> = [];
    for (const r of myRefs) (r.part_numbers ?? []).forEach((v: string, i: number) => parts.push({ value: v, quantity: r.quantities?.[i] ?? null }));
    return {
      houseRecordId: l.id, lrNumber: l.lr_number, lrCreatedAt: iso(l.created_at),
      customerId: l.billing_customer_id ?? null, customerName: l.customer_name ?? null,
      consignor: { name: l.consignor_name, address: l.consignor_address, pin: l.consignor_pin, gstin: l.consignor_gstin },
      consignee: { name: l.consignee_name, address: l.consignee_address, pin: l.consignee_pin, gstin: l.consignee_gstin },
      pieces: l.declared_pieces ?? null, commodity: l.commodity ?? null,
      packaging: packs.find((p: any) => p.house_record_id === l.id)?.packaging ?? null,
      declaredKg: kg(l.gross_weight_declared), actualKg: kg(l.gross_weight_actual),
      airportKg: kg(l.airport_weight), airlineKg: kg(l.airline_confirmed_weight),
      volumetricKg: kg(l.volumetric_weight), chargeableKg: kg(l.chargeable_weight),
      invoiceNumbers: myRefs.map((r: any) => r.customer_invoice_number).filter(Boolean),
      ewayBills: myRefs.map((r: any) => r.e_way_bill_number).filter(Boolean),
      parts, paymentMode: String(l.payment_mode), sfrNumber: l.sfr_number ?? null,
    };
  });

  // per-tenant human reference PA/{yy}/{seq6} (template A.1). RLS scopes the max to this account.
  const yy = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: '2-digit' }).format(new Date());
  const seqRow = (await q(`select coalesce(max(nullif(split_part(reference, '/', 3), '')::int), 0) + 1 as seq from public.pre_alerts where reference like $1`, [`PA/${yy}/%`])).rows[0];
  const reference = `PA/${yy}/${String(seqRow?.seq ?? 1).padStart(6, '0')}`;

  const doc: PreAlertDocument = {
    reference, generatedAt: new Date().toISOString(), mawbNumber: mawb, tenantName: ms.tenant_name ?? null,
    mode: String(ms.mode), carrierName: ms.carrier_name ?? null, flightNumber: ms.flight_number ?? null,
    originCode: ms.origin_code ?? null, originCity: ms.origin_city ?? null,
    destinationCode: ms.dest_code ?? null, destinationCity: ms.dest_city ?? null,
    etd: ms.etd ? iso(ms.etd) : null, atd: ms.atd ? iso(ms.atd) : null, eta: ms.eta ? iso(ms.eta) : null, ata: ms.ata ? iso(ms.ata) : null,
    mawbAssignedAt: ms.mawb_assigned_at ? iso(ms.mawb_assigned_at) : null,
    lrs: blocks,
  };
  const master = renderPreAlert(doc, { kind: 'document' });
  const snapshot = [...new Set([...ids, ...g.lrIdsFromEvents])];

  const up = (await q(
    `insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, house_record_ids, source_event_ids, correlation_id, rendered_subject, rendered_body)
     values ($1,$2,$3,$4,$5::uuid[],$6::bigint[],$7,$8,$9)
     on conflict (account_id, master_shipment_id, mawb_number)
     do update set source_event_ids = (select array(select distinct e from unnest(public.pre_alerts.source_event_ids || excluded.source_event_ids) as t(e) order by e)),
                   last_modified = now()
     returning id, reference, (xmax = 0) as inserted`,
    [g.accountId, g.masterId, mawb, reference, snapshot, g.eventIds, g.correlationId, master.subject, master.body])).rows[0];
  if (!up) throw new Error('pre_alerts upsert returned nothing (RLS?)');
  if (!up.inserted) return;   // document already exists for this master+MAWB: nothing new to dispatch
  s.preAlertsCreated += 1;

  // recipients: per customer with LRs on the master (scoped copy), destination agents lane-matched (full copy)
  const customers = [...new Set(blocks.map((b) => b.customerId).filter((v): v is string => !!v))];
  const firstEventId = Math.min(...g.eventIds);
  for (const customerId of customers) {
    const configs = await resolveRecipients(q, g.accountId, customerId, 'PRE_ALERT_GENERATED');
    for (const [configId, cfg] of configs) {
      let reachable = 0;
      for (const ct of cfg.contacts) {
        const isAgent = ct.kind === 'destination_agent';
        if (isAgent && ct.location_id && ms.destination_location_id && ct.location_id !== ms.destination_location_id) continue;   // wrong lane
        const to = recipientFor({ ...ct, channel: cfg.channel });
        if (!to) continue;
        reachable += 1;
        const rendered = renderPreAlertFor(doc, isAgent ? { kind: 'destination_agent' } : { kind: 'customer', customerId }, cfg.channel);
        const created = await insertDispatch(q, {
          accountId: g.accountId, eventId: firstEventId, eventType: 'PRE_ALERT_GENERATED', entityType: 'master_shipment', entityId: g.masterId,
          customerId, masterShipmentId: g.masterId, houseRecordId: null, preAlertId: up.id, configId, contactId: ct.contact_id,
          channel: cfg.channel, recipient: to, recipientName: ct.name, recipientRole: ROLE_BY_KIND[ct.kind ?? ''] ?? 'customer',
          kind: 'pre_alert', dedupeKey: `pre_alert:${up.id}:${cfg.channel}:${to}`, status: 'queued', subject: rendered.subject, body: rendered.body,
          template: rendered.template,
        });
        if (created) s.dispatchesCreated += 1;
      }
      if (reachable === 0) {
        const whole = renderPreAlertFor(doc, { kind: 'document' }, cfg.channel);   // the document-grain copy; for email it is `master`
        const created = await insertDispatch(q, {
          accountId: g.accountId, eventId: firstEventId, eventType: 'PRE_ALERT_GENERATED', entityType: 'master_shipment', entityId: g.masterId,
          customerId, masterShipmentId: g.masterId, houseRecordId: null, preAlertId: up.id, configId, contactId: null,
          channel: cfg.channel, recipient: '-', recipientName: null, recipientRole: 'none',
          kind: 'pre_alert', dedupeKey: `pre_alert:${up.id}:${cfg.channel}:config:${configId}:skipped`, status: 'skipped',
          subject: whole.subject, body: whole.body, template: whole.template,
          error: `configuration enabled but no active reachable contact resolved (wrong lane, inactive, or ${cfg.channel === 'whatsapp' ? 'no usable mobile number' : 'missing address'})`,
        });
        if (created) s.skippedCreated += 1;
      }
    }
  }
}

/* ─────────────────────────────── single-event routing ─────────────────────────────── */

async function routeSingleEvent(q: QueryRunner, e: ClaimedEvent, s: RunSummary): Promise<void> {
  const type = canonicalEventType(e.event_type);
  const dispatchCommon = { accountId: e.account_id, eventId: e.event_id, eventType: type ?? e.event_type, entityType: e.entity_type, entityId: e.entity_id };

  const routeToConfigs = async (
    customerId: string | null, kind: NotificationKind,
    rendered: { subject: string; body: string },
    extra: { masterShipmentId?: string | null; houseRecordId?: string | null } = {},
  ): Promise<number> => {
    if (!customerId) return 0;
    let made = 0;
    const configs = await resolveRecipients(q, e.account_id, customerId, type ?? e.event_type);
    for (const [configId, cfg] of configs) {
      if (cfg.channel === 'whatsapp' && !whatsAppTemplateFor(kind)) {
        // The settings screen offers WhatsApp for every event, but only the pre-alert has a message
        // Meta can approve (whatsappTemplates.ts). Record that on the row, as every other "nothing
        // to send" is recorded, instead of sending nothing in silence. (When a template for this
        // kind is added it needs its renderer here too; until then its INSERT would fail the table's
        // template check, loudly, which is the right way to learn it.)
        if (await insertDispatch(q, {
          ...dispatchCommon, customerId, masterShipmentId: extra.masterShipmentId ?? null, houseRecordId: extra.houseRecordId ?? null, preAlertId: null,
          configId, contactId: null, channel: 'whatsapp', recipient: '-', recipientName: null, recipientRole: 'none', kind,
          dedupeKey: `event:${e.event_id}:whatsapp:config:${configId}:no-template`, status: 'skipped', subject: rendered.subject, body: rendered.body,
          error: `no WhatsApp template exists for ${kind} notices yet (only the pre-alert has one), so nothing was queued`, template: null,
        })) { made += 1; s.skippedCreated += 1; }
        continue;
      }
      let reachable = 0;
      for (const ct of cfg.contacts) {
        const to = recipientFor({ ...ct, channel: cfg.channel });
        if (!to) continue;
        reachable += 1;
        if (await insertDispatch(q, {
          ...dispatchCommon, customerId, masterShipmentId: extra.masterShipmentId ?? null, houseRecordId: extra.houseRecordId ?? null, preAlertId: null,
          configId, contactId: ct.contact_id, channel: cfg.channel, recipient: to, recipientName: ct.name,
          recipientRole: ROLE_BY_KIND[ct.kind ?? ''] ?? 'customer', kind,
          dedupeKey: `event:${e.event_id}:${cfg.channel}:${to}`, status: 'queued', subject: rendered.subject, body: rendered.body,
        })) { made += 1; s.dispatchesCreated += 1; }
      }
      if (reachable === 0) {
        if (await insertDispatch(q, {
          ...dispatchCommon, customerId, masterShipmentId: extra.masterShipmentId ?? null, houseRecordId: extra.houseRecordId ?? null, preAlertId: null,
          configId, contactId: null, channel: cfg.channel, recipient: '-', recipientName: null, recipientRole: 'none', kind,
          dedupeKey: `event:${e.event_id}:${cfg.channel}:config:${configId}:skipped`, status: 'skipped', subject: rendered.subject, body: rendered.body,
          error: 'configuration enabled but no active reachable contact resolved',
        })) { made += 1; s.skippedCreated += 1; }
      }
    }
    return made;
  };

  const loadLr = async () => (await q(
    `select hr.id, hr.lr_number, hr.billing_customer_id, hr.master_shipment_id, hr.consignor_name, hr.consignee_name,
            hr.declared_pieces, hr.chargeable_weight, hr.destination_state,
            lo.city_name as origin_city, ld.city_name as dest_city, ms.mawb_number, ms.flight_number,
            cr.customer_name, a.name as tenant_name
     from public.house_records hr
     left join public.master_shipments ms on ms.id = hr.master_shipment_id
     left join public.locations lo on lo.id = hr.origin_location_id
     left join public.locations ld on ld.id = hr.destination_location_id
     left join public.customer_relationships cr on cr.id = hr.billing_customer_id
     left join public.accounts a on a.id = hr.account_id
     where hr.id = $1`, [e.entity_id])).rows[0];

  let made = 0;
  if (type && MILESTONES.has(type) && e.entity_type === 'lr') {
    const lr = await loadLr();
    if (!lr) throw new Error(`LR ${e.entity_id} is not visible to this session`);
    const rendered = renderMilestone({
      eventType: type as 'PICKUP_COMPLETED' | 'DELIVERY_COMPLETED' | 'POD_CAPTURED' | 'POD_RECEIVED' | 'TRUCK_DEPARTED',
      occurredAt: iso(e.occurred_at), payload: e.payload,
      lr: { lrNumber: lr.lr_number, customerName: lr.customer_name, consigneeName: lr.consignee_name, destinationCity: lr.dest_city ?? lr.destination_state, mawbNumber: lr.mawb_number, flightNumber: lr.flight_number, pieces: lr.declared_pieces, chargeableKg: lr.chargeable_weight },
      tenantName: lr.tenant_name,
    });
    made = await routeToConfigs(lr.billing_customer_id, 'milestone', rendered, { masterShipmentId: lr.master_shipment_id, houseRecordId: lr.id });
  } else if ((type === 'LR_ASSIGNED' || type === 'VEHICLE_NUMBER_NOTIFICATION') && e.entity_type === 'lr') {
    const lr = await loadLr();
    if (!lr) throw new Error(`LR ${e.entity_id} is not visible to this session`);
    const rendered = renderVehicleAssignment({
      eventType: type, occurredAt: iso(e.occurred_at), payload: e.payload,
      lr: { lrNumber: lr.lr_number, consignorName: lr.consignor_name, originCity: lr.origin_city }, tenantName: lr.tenant_name,
    });
    made = await routeToConfigs(lr.billing_customer_id, 'vehicle_assignment', rendered, { masterShipmentId: lr.master_shipment_id, houseRecordId: lr.id });
  } else if (type === 'SPEND_THRESHOLD_REACHED' || type === 'SPEND_EXHAUSTED') {
    const p = e.payload as { customer_id?: string };
    const sa = (await q(`select sa.customer_id, cr.customer_name, a.name as tenant_name from public.spend_authorisations sa left join public.customer_relationships cr on cr.id = sa.customer_id left join public.accounts a on a.id = sa.account_id where sa.id = $1`, [e.entity_id])).rows[0];
    const customerId = p.customer_id ?? sa?.customer_id ?? null;
    const rendered = renderSpendAlert({ eventType: type, occurredAt: iso(e.occurred_at), payload: e.payload, customerName: sa?.customer_name ?? null, tenantName: sa?.tenant_name ?? null });
    made = await routeToConfigs(customerId, 'spend_alert', rendered);
    // proposal row 6: the alert also reaches Broekman's own finance desk, from tenant_config
    const tf = (await q(`select value from public.tenant_config where account_id=$1 and key='notifications.tenant_finance_contact'`, [e.account_id])).rows[0]?.value as { name?: string; email?: string } | undefined;
    if (tf?.email) {
      if (await insertDispatch(q, {
        ...dispatchCommon, customerId, masterShipmentId: null, houseRecordId: null, preAlertId: null, configId: null, contactId: null,
        channel: 'email', recipient: tf.email.toLowerCase(), recipientName: tf.name ?? null, recipientRole: 'tenant_finance', kind: 'spend_alert',
        dedupeKey: `event:${e.event_id}:email:${tf.email.toLowerCase()}`, status: 'queued', subject: rendered.subject, body: rendered.body,
      })) { made += 1; s.dispatchesCreated += 1; }
    }
  } else if (type === 'INVOICE_ISSUED') {
    const p = e.payload as { customer_id?: string };
    const cr = p.customer_id ? (await q(`select customer_name from public.customer_relationships where id=$1`, [p.customer_id])).rows[0] : undefined;
    const rendered = renderInvoiceNotice({ occurredAt: iso(e.occurred_at), payload: e.payload, customerName: cr?.customer_name ?? null });
    made = await routeToConfigs(p.customer_id ?? null, 'invoice_notice', rendered);
  }
  if (made === 0) s.unrouted += 1;
}

/* ─────────────────────────────── the run ─────────────────────────────── */

async function routePass(q: QueryRunner, o: Required<Pick<ProcessorOptions, 'accountId' | 'batchSize' | 'maxRouteAttempts'>>, s: RunSummary): Promise<number> {
  // The tenant is IN the claim, not left to RLS. Both sides of the join must name it: o.account_id is the column
  // outbox_unprocessed_idx (account_id, processed_at) leads with, and e.account_id is what routing writes under,
  // so a row whose two sides disagree is drained by no run at all.
  const claimed = (await q(
    `select o.event_id, o.attempts, e.account_id, e.entity_type, e.entity_id, e.event_type, e.occurred_at, e.correlation_id, e.version, e.payload
     from public.outbox o join public.domain_events e on e.id = o.event_id
     where o.account_id = $2 and e.account_id = $2 and o.processed_at is null
     order by o.event_id
     limit $1
     for update of o skip locked`, [o.batchSize, o.accountId])).rows as ClaimedEvent[];
  if (!claimed.length) return 0;
  s.claimed += claimed.length;

  const preAlertEvents = claimed.filter((e) => canonicalEventType(e.event_type) === 'PRE_ALERT_GENERATED');
  const rest = claimed.filter((e) => canonicalEventType(e.event_type) !== 'PRE_ALERT_GENERATED');

  // Both bookkeeping updates repeat the tenant. The ids come from the claim above, so today the predicate
  // removes nothing; it is there so that the statement says whose rows it writes without relying on that.
  const markProcessed = async (ids: number[]) => {
    if (!ids.length) return;
    await q(`update public.outbox set processed_at = now(), attempts = attempts + 1, last_error = null where account_id = $2 and event_id = any($1::bigint[])`, [ids, o.accountId]);
    s.processed += ids.length;
  };
  const recordFailure = async (ids: number[], attempts: number, err: unknown) => {
    const message = String(err instanceof Error ? err.message : err).slice(0, 500);
    const dead = attempts + 1 >= o.maxRouteAttempts;
    await q(`update public.outbox set attempts = attempts + 1, last_error = $2, processed_at = case when $3 then now() else null end where account_id = $4 and event_id = any($1::bigint[])`, [ids, message, dead, o.accountId]);
    if (dead) { s.deadLettered += ids.length; s.processed += ids.length; }
    for (const id of ids) s.errors.push({ eventId: id, error: message });
  };

  const { groups, orphans } = await groupPreAlertEvents(q, preAlertEvents);
  await markProcessed(orphans.map((e) => e.event_id));   // unlinked LR events: nothing to document
  s.unrouted += orphans.length;
  for (const g of groups) {
    await q(`savepoint svc_route`, []);
    try {
      await processPreAlertGroup(q, g, s);
      await q(`release savepoint svc_route`, []);
      await markProcessed(g.eventIds);
    } catch (err) {
      await q(`rollback to savepoint svc_route`, []);
      const minAttempts = Math.min(...preAlertEvents.filter((e) => g.eventIds.includes(e.event_id)).map((e) => e.attempts));
      await recordFailure(g.eventIds, minAttempts, err);
    }
  }
  for (const e of rest) {
    await q(`savepoint svc_route`, []);
    try {
      await routeSingleEvent(q, e, s);
      await q(`release savepoint svc_route`, []);
      await markProcessed([e.event_id]);
    } catch (err) {
      await q(`rollback to savepoint svc_route`, []);
      await recordFailure([e.event_id], e.attempts, err);
    }
  }
  return claimed.length;
}

interface SendCandidate {
  id: string; account_id: string; channel: string; recipient: string; recipient_name: string | null;
  rendered_subject: string; rendered_body: string;
  template_name: string | null; template_language: string | null; template_variables: unknown;
}

/** A dispatch row as the message its channel's adapter takes. A malformed row is a plain Error: that is a defect, not a closed channel. */
function toOutboundMessage(d: SendCandidate): OutboundMessage {
  const base = { dispatchId: d.id, accountId: d.account_id, to: d.recipient, toName: d.recipient_name };
  if (d.channel === 'email' || d.channel === 'in_app') {
    return { ...base, channel: d.channel, subject: d.rendered_subject, body: d.rendered_body };
  }
  if (d.channel === 'whatsapp') {
    if (!d.template_name || !d.template_language || !Array.isArray(d.template_variables)) {
      throw new Error(`dispatch ${d.id} is a WhatsApp row without a template; the table's template check should make that impossible.`);
    }
    return {
      ...base, channel: 'whatsapp', templateName: d.template_name, languageCode: d.template_language,
      variables: d.template_variables.map(String), preview: { subject: d.rendered_subject, body: d.rendered_body },
    };
  }
  // No fall-through to some default adapter. This used to be `email ? adapters.email : adapters.in_app`,
  // which would have recorded any new channel as SENT by the in-app sink.
  throw new Error(`dispatch ${d.id} names channel "${d.channel}", which this build has no adapter for.`);
}

/** The adapter for a message's own channel. A set with no adapter for it is "not wired", not a crash. */
function routeToAdapter(adapters: AdapterSet, m: OutboundMessage): { provider: string; send: () => Promise<SendResult> } {
  if (m.channel === 'whatsapp') {
    const wa: WhatsAppMessage = m;
    const a = adapters.whatsapp;
    if (!a) throw new AdapterNotWiredError('whatsapp', 'no adapter is registered for this channel.');
    return { provider: a.provider, send: () => a.send(wa) };
  }
  const text: TextMessage = m;
  const a = m.channel === 'email' ? adapters.email : adapters.in_app;
  if (!a) throw new AdapterNotWiredError(m.channel, 'no adapter is registered for this channel.');
  return { provider: a.provider, send: () => a.send(text) };
}

/**
 * TRZ-202 · the send stage called an adapter for a dispatch and the UPDATE that records the outcome changed no row,
 * although the dispatch is still queued or failed (or can no longer be read): the database did not let this session
 * write it. A restrictive write gate does that by hiding the row, without raising. The run stops. A dispatch that
 * another run had recorded first is no longer queued or failed, and that is not this error.
 */
export class DispatchMarkRefusedError extends Error {
  constructor(
    public readonly dispatchId: string,
    public readonly wanted: 'sent' | 'failed',
    /** The status the re-read found (queued or failed), or null when the row could not be read at all. */
    public readonly found: string | null,
  ) {
    super(
      `notification_dispatches: the update that marks dispatch ${dispatchId} ${wanted} changed 0 rows, not 1, and the row ` +
      `${found === null ? 'can no longer be read' : `is still ${found}`}: the database did not let this session write it ` +
      `(a write gate hides it from the session) or the row is gone, so the run stops. ` +
      (wanted === 'sent'
        ? 'The adapter had already accepted the message, so it may have left; nothing is recorded, and a session that is allowed to will send it again.'
        : 'The adapter had failed the message, and that failure is not recorded.'),
    );
    this.name = 'DispatchMarkRefusedError';
  }
}

/**
 * Runs the UPDATE that records a dispatch's outcome (it must end in `returning id`) and READS its result. One row
 * changed: done. None: re-read the dispatch. A status other than queued/failed means another run recorded an outcome
 * first (the statement guards on status, which is why it matched nothing), so this run goes on: the message reached the
 * adapter twice, which is the at-least-once this stage has always had. A status of queued/failed means the statement
 * was hidden from this session, and that is DispatchMarkRefusedError. The caller counts `sent` or `failed` after this
 * returns either way: those counters say what this run's adapters answered, not what the row ended up saying.
 */
async function recordOutcome(tx: SessionTx, id: string, wanted: 'sent' | 'failed', sql: string, params: unknown[]): Promise<void> {
  if ((await tx((q) => q(sql, params))).rows.length === 1) return;
  const now = (await tx((q) => q(`select status::text as status from public.notification_dispatches where id = $1`, [id]))).rows[0] as { status: string } | undefined;
  if (now && now.status !== 'queued' && now.status !== 'failed') return;
  throw new DispatchMarkRefusedError(id, wanted, now?.status ?? null);
}

export async function sendPass(
  tx: SessionTx, adapters: AdapterSet, maxSendAttempts: number, s: RunSummary,
  perChannelLimit = 200, held: Set<string> = new Set<string>(), unclaimed: Set<string> = new Set<string>(),
): Promise<number> {
  // The window is per CHANNEL. A held channel never leaves 'queued' (WhatsApp until its credentials
  // exist, email until the sending domain is verified), so under one global limit the oldest 200 held
  // rows would fill the window on every pass and starve every other channel queued behind them. It ranks every dispatch
  // the session can SELECT, whether or not the lock read below will accept it (SEND AND THE GATE in the header).
  const candidates = await tx(async (q) =>
    (await q(`select id, account_id, channel::text as channel, recipient, recipient_name, rendered_subject, rendered_body,
                     template_name, template_language, template_variables
              from (
                select d.*, row_number() over (partition by d.channel order by d.created_at, d.id) as rn
                  from public.notification_dispatches d
                 where d.status in ('queued','failed') and d.attempts < $1
              ) w
              where rn <= $2
              order by created_at, id`, [maxSendAttempts, perChannelLimit])).rows as SendCandidate[]);
  if (!candidates.length) return 0;

  // WHICH OF THEM THIS SESSION CAN RECORD (TRZ-202), asked BEFORE any adapter is called. A plain SELECT shows a row the
  // dispatch gate hides from this session's UPDATE (dom124: notifications.dispatch), and the UPDATE that would record
  // the send then changes no row and raises nothing, so the old pass sent such a row on every pass and recorded none of
  // it. A locking read applies the UPDATE policy; the window query above cannot take FOR UPDATE, so this is a second
  // read of the same ids, and the rows that come back are the ones this session can write. The status and attempts
  // predicates are repeated so that a candidate another run recorded in the meantime drops out too, and SKIP LOCKED
  // means a row another run is writing right now is skipped and never waited for. The lock ends with this
  // transaction, so it filters: the file header (SEND AND THE GATE) says what it does not do.
  const claimable = new Set<string>((await tx((q) => q(
    `select id from public.notification_dispatches
      where id = any($1::uuid[]) and status in ('queued','failed') and attempts < $2
      order by created_at, id
      for update skip locked`, [candidates.map((c) => c.id), maxSendAttempts]))).rows.map((r: { id: string }) => String(r.id)));

  let attempted = 0;
  for (const d of candidates) {
    if (!claimable.has(d.id)) {
      // Left alone: no adapter, no write. Not progress either, so it cannot keep a run looping, and it is counted once
      // however many passes see it, like a held row.
      if (!unclaimed.has(d.id)) { unclaimed.add(d.id); s.unclaimed += 1; }
      continue;
    }
    if (unclaimed.delete(d.id)) s.unclaimed -= 1;   // an earlier pass could not claim it and this one could
    let provider: string | null = null;
    let accepted: SendResult;
    try {
      const route = routeToAdapter(adapters, toOutboundMessage(d));
      provider = route.provider;
      accepted = await route.send();
    } catch (err) {
      // HOLD, NEVER FAIL, when the channel is not open yet. An unwired adapter means nothing was
      // attempted: the founder has not verified the sending domain (AT-DEV-003), or a WhatsApp tenant
      // has no credentials. Marking these 'failed' would burn an attempt against maxSendAttempts and
      // leave every pending notification in a failed state on the day the channel IS opened. The field
      // app settled the same question the same way (trizel-mobile src/engine/auth.ts: a 401 HOLDS the
      // queue, it never fails it). A held row is not written and is not "attempted": it must not keep
      // a run looping, and it is counted once however many passes see it.
      if (err instanceof AdapterNotWiredError || (err as { name?: string } | null)?.name === 'AdapterNotWiredError') {
        if (!held.has(d.id)) {
          held.add(d.id);
          s.held += 1;
          const why = String(err instanceof Error ? err.message : err).slice(0, 400);
          if (s.heldReasons.length < 5 && !s.heldReasons.includes(why)) s.heldReasons.push(why);
        }
        continue;
      }
      const message = String(err instanceof Error ? err.message : err).slice(0, 500);
      await recordOutcome(tx, d.id, 'failed',
        `update public.notification_dispatches set status='failed', attempts=attempts+1, provider=$3, error=$2, last_modified=now() where id=$1 and status in ('queued','failed') returning id`,
        [d.id, message, provider]);
      s.failed += 1;
      attempted += 1;
      continue;
    }
    // Outside the try on purpose: recording the send is not part of sending it. A recording that is refused (or that
    // fails in the database) must reach the caller as itself, not be caught above and written down as a failed send.
    await recordOutcome(tx, d.id, 'sent',
      `update public.notification_dispatches set status='sent', sent_at=$2, attempts=attempts+1, provider=$3, provider_message_id=$4, error=null, last_modified=now() where id=$1 and status in ('queued','failed') returning id`,
      [d.id, accepted.acceptedAt.toISOString(), accepted.provider, accepted.providerMessageId]);
    s.sent += 1;
    attempted += 1;
  }
  return attempted;
}

async function finalisePreAlerts(tx: SessionTx, s: RunSummary): Promise<number> {
  return tx(async (q) => {
    const ready = (await q(
      `select pa.id, pa.account_id, pa.master_shipment_id, pa.mawb_number, pa.reference, pa.house_record_ids, pa.correlation_id
       from public.pre_alerts pa
       where pa.status = 'generated'
         and exists (select 1 from public.notification_dispatches d where d.pre_alert_id = pa.id and d.status = 'sent')
         and not exists (select 1 from public.notification_dispatches d where d.pre_alert_id = pa.id and d.status = 'queued')
       for update skip locked`, [])).rows;
    for (const pa of ready) {
      // The address is NOT selected: it is not copied into the event (see the payload below). id, channel, role and status are all the event needs.
      const recips = (await q(`select id, channel::text as channel, recipient_role, status::text as status from public.notification_dispatches where pre_alert_id=$1 and status <> 'skipped' order by created_at`, [pa.id])).rows;
      const sentAt = new Date().toISOString();
      const flip = await q(`update public.pre_alerts set status='sent', sent_at=$2, last_modified=now() where id=$1 and status='generated' returning id`, [pa.id, sentAt]);
      if (!flip.rows.length) continue;      // raced: someone else finalised it; PRE_ALERT_SENT already emitted there
      await publishEvent(q, {
        accountId: pa.account_id, entityType: 'master_shipment', entityId: pa.master_shipment_id,
        eventType: 'PRE_ALERT_SENT', correlationId: pa.correlation_id ?? randomUUID(), source: 'system',
        payload: {
          pre_alert_id: pa.id, reference: pa.reference, mawb_number: pa.mawb_number, house_record_ids: pa.house_record_ids,
          // No `recipient` (the address) in the payload, on purpose (TRZ-297, dom142). domain_events is readable by every signed-in seat of
          // the tenant and the master timeline returns the payload, so an address copied here is an address a driver reads. The dispatch
          // row holds it, behind notification_dispatches_read_gated, and dispatch_id is the key to it for a seat that may read that table.
          recipients: recips.map((r: any) => ({ dispatch_id: r.id, channel: r.channel, role: r.recipient_role, status: r.status })),
          sent_at: sentAt,
        },
      });
      s.preAlertSentEmitted += 1;
    }
    return ready.length;
  });
}

/**
 * One drain of ONE tenant: route -> send -> finalise, repeated until a full cycle does nothing. Idempotent.
 * `opts.accountId` is required; without a valid one this rejects before `tx` is called (see TENANT in the header).
 */
export async function runOutboxOnce(tx: SessionTx, opts: ProcessorOptions): Promise<RunSummary> {
  const accountId = requireAccountId(opts?.accountId);
  const adapters = opts.adapters ?? adaptersFromEnv();
  const batchSize = opts.batchSize ?? 50;
  const maxRouteAttempts = opts.maxRouteAttempts ?? 3;
  const maxSendAttempts = opts.maxSendAttempts ?? 3;
  const maxPasses = opts.maxPasses ?? 20;
  const sendBatchPerChannel = opts.sendBatchPerChannel ?? 200;
  const s: RunSummary = { passes: 0, claimed: 0, processed: 0, deadLettered: 0, unrouted: 0, preAlertsCreated: 0, dispatchesCreated: 0, skippedCreated: 0, sent: 0, failed: 0, held: 0, heldReasons: [], unclaimed: 0, preAlertSentEmitted: 0, errors: [] };
  const held = new Set<string>();       // shared across passes, so a held dispatch is counted once per run
  const unclaimed = new Set<string>();  // likewise for a dispatch this session could not claim (TRZ-202)
  for (let i = 0; i < maxPasses; i++) {
    s.passes += 1;
    const claimed = await tx((q) => routePass(q, { accountId, batchSize, maxRouteAttempts }, s));
    const attempted = await sendPass(tx, adapters, maxSendAttempts, s, sendBatchPerChannel, held, unclaimed);
    const finalised = await finalisePreAlerts(tx, s);
    if (claimed === 0 && attempted === 0 && finalised === 0) break;
  }
  return s;
}

/* ─────────────────────────────── CLI (demo) ─────────────────────────────── */

/** A SessionTx over one node-postgres client: begin -> claims + role -> fn -> commit. */
export function makeSessionTx(client: { query: (sql: string, params?: unknown[]) => Promise<any> }, userId: string): SessionTx {
  return async (fn) => {
    await client.query('begin');
    try {
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated', aal: 'aal1' })]);
      await client.query('set local role authenticated');
      const out = await fn((sql, params) => client.query(sql, params as unknown[]));
      await client.query('commit');
      return out;
    } catch (e) {
      await client.query('rollback').catch(() => {});
      throw e;
    }
  };
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href; } catch { return false; } })();
if (isMain)

  (async function cli() {
    const args = process.argv.slice(2);
    const val = (flag: string): string | undefined => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
    const once = args.includes('--once');
    const interval = Number(val('--interval') ?? 5000);
    const db = val('--db') ?? process.env.TRIZEL_TEST_DB;
    const asEmail = val('--as') ?? 'ops@svaan.local';
    if (!db) { console.error('TRIZEL_TEST_DB (or --db) required'); process.exit(1); }
    const pg = (await import('pg')).default;
    const client = new pg.Client({ database: db });
    await client.connect();
    const u = (await client.query(`select id from auth.users where email=$1`, [asEmail])).rows[0];
    if (!u) { console.error(`no auth.users row for ${asEmail}; seed the database first (scripts/seed-demo.sql)`); process.exit(1); }
    // The tenant is named, never inferred: a user who belongs to several would otherwise get whichever came first.
    const accountArg = val('--account');
    if (!accountArg) {
      const mine = (await client.query(
        `select a.id, a.slug from public.accounts_memberships m join public.accounts a on a.id = m.account_id where m.user_id = $1 order by a.slug`, [u.id])).rows;
      console.error(`--account <uuid|slug> is required: a run drains ONE tenant and this CLI does not pick one. ${asEmail} is a member of: ${mine.map((a: { id: string; slug: string | null }) => `${a.slug ?? '-'} (${a.id})`).join(', ') || 'no team account'}`);
      process.exit(1);
    }
    const account = (await client.query(`select id, slug from public.accounts where id::text = $1 or slug = $1`, [accountArg])).rows[0];
    if (!account) { console.error(`no account with id or slug "${accountArg}"`); process.exit(1); }
    const accountId: string = account.id;
    const tx = makeSessionTx(client, u.id);
    const log = (s: RunSummary) => console.log(`${new Date().toISOString()}  outbox account=${account.slug ?? accountId} claimed=${s.claimed} processed=${s.processed} preAlerts=${s.preAlertsCreated} dispatches=${s.dispatchesCreated} skipped=${s.skippedCreated} sent=${s.sent} failed=${s.failed} held=${s.held} unclaimed=${s.unclaimed} preAlertSent=${s.preAlertSentEmitted} dead=${s.deadLettered}${s.heldReasons.length ? ` heldBecause=${JSON.stringify(s.heldReasons)}` : ''}${s.errors.length ? ` errors=${JSON.stringify(s.errors.slice(0, 3))}` : ''}`);
    if (once) { log(await runOutboxOnce(tx, { accountId })); await client.end(); return; }
    console.log(`outbox processor · db=${db} · as=${asEmail} · account=${account.slug ?? accountId} · every ${interval}ms · adapters send NOTHING unless deliberately wired`);
    for (;;) { log(await runOutboxOnce(tx, { accountId })); await new Promise((r) => setTimeout(r, interval)); }
  })().catch((e) => { console.error(e); process.exit(1); });
