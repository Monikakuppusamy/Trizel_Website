# Event contracts · the catalogue every lane publishes against

**Owner:** TRZ-SVC lane (SVC-01 publisher, AT-SVC-003) · **22 Aug 2026** · authoritative for wave-1 lanes (FIN, WEB-OPS, SVC).
**Code:** `packages/domain/src/events.ts` (`EVENT_TYPES`, `EVENT_PAYLOADS`, `publishEvent`). **Storage:** `apps/web/supabase/migrations/20260823140009_dom008_domain_events.sql` (the table and `emit_domain_event`), extended by `20260823200004_dom112_domain_event_version.sql` (the `version` column and the function's ninth argument).
**Consumer:** `packages/domain/src/outboxProcessor.ts` (notification engine). Other consumers (projections, reports) read the same rows.

## 1 · Rules (ADR-008, docs/05 §4.3-4.4, docs/06 §3.3)

1. **Same transaction.** `publishEvent(tx, event)` runs on the caller's transaction and never commits it. The mutation and the event commit together or not at all. Use it from server actions and command handlers; the demo API's `emit()` is the same call (`public.emit_domain_event`).
2. **`correlation_id` is required** on every event. For command-driven events it is the command's `operation_id`; for derived events it is the triggering event's `correlation_id` (PRE_ALERT_SENT carries the AssignMAWB operation id, transitively).
3. **Append-only.** Corrections are new events (`WEIGHT_CORRECTED`, `GP_RESTATED`), never rewrites. `domain_events` has no UPDATE/DELETE grant; `outbox` allows UPDATE of its bookkeeping columns only (`processed_at`, `attempts`, `last_error`) and refuses changes to `event_id`/`account_id` by trigger (migration 022).
4. **Consumers are idempotent.** Outbox delivery is at-least-once. The notification engine dedupes on `notification_dispatches.dedupe_key` and on `pre_alerts (account_id, master_shipment_id, mawb_number)`.
5. **Entity grain is part of the contract.** `entity_type` ∈ `booking | lr | master_shipment | spend_authorisation | invoice`. An event published against the wrong grain is refused by the publisher.
6. **Payloads are open objects.** Every schema is `z.looseObject`: the fields below are the minimum; extra keys pass through untouched. Money is `number` in INR with `currency: "INR"` stated; instants are ISO-8601 strings; ids are uuids.
7. **Every event carries the schema `version` of its payload** (Solution Architecture v0.3 §9.2; `public.domain_events.version`, dom112). A whole number from 1, defaulting to 1, written with the event and never changed afterwards (rule 3: the table is append-only). It versions the payload of ONE event type. When a producer changes `MAWB_ASSIGNED` in a way an existing consumer cannot read (a field renamed or removed, a type or unit changed, a value given a new meaning) it publishes the new shape as `version: 2`, and every row already written stays `1`. Adding an optional field is not a new version (rule 6: payloads are open). A consumer reads `(event_type, version)` together. `publishEvent` takes an optional `version` and validates it before touching the database; a producer that does not say gets 1, as does any SQL that calls `emit_domain_event` without a ninth argument. The outbox consumer is handed the version of every row it claims, but **today every event is version 1 and no handler branches on it, so the first producer to publish a version 2 must first teach the consumers of that event type to branch.** Not to be confused with `server_version` in the sync API, which is `domain_events.id`.

## 2 · Names

The 20 docs/05 §4.4 names are all accepted. Three are docs-era spellings of events the build names after the schema it has (`spend_authorisations`, ASM-05 "invoice ISSUED consumes the PO"); they are **aliases**, normalised to the canonical name on publish so a stored `event_type` has exactly one spelling:

| docs/05 name (alias) | Canonical (stored) | Why |
|---|---|---|
| `PO_THRESHOLD_REACHED` | `SPEND_THRESHOLD_REACHED` | table is `spend_authorisations` (migration 001) |
| `PO_EXHAUSTED` | `SPEND_EXHAUSTED` | same |
| `INVOICE_GENERATED` | `INVOICE_ISSUED` | ASM-05 / docs/14: the PO-consuming state is *issued* |

Extensions beyond docs/05 (already emitted by the demo API, or named for wave 1): `CUSTOMER_REFS_UPDATED`, `POD_RECEIVED`, `WEIGHT_CORRECTED`, `GP_RESTATED`, `VEHICLE_NUMBER_NOTIFICATION`.

## 3 · Contracts · one row per event

Producer lane in **bold** is the one that must follow the row. "today" = what `packages/demo-api/server.ts` emits now.

| Event | entity_type | Producer | Payload (minimum) | Notification engine routes to |
|---|---|---|---|---|
| `BOOKING_CREATED` | booking | **WEB-OPS** CreateBooking (AT-OPS-007) | `booking_id, customer_id, requested_at, notes?` | nothing |
| `LR_CREATED` | lr | seed today; **WEB-OPS** draft LR | `lr_number, booking_id?, customer_id?` (seed emits `{seed:true}`) | nothing |
| `LR_ASSIGNED` | lr | **WEB-OPS** AssignDriver (AT-CRIT-002) | `lr_number, driver_id, driver_name, driver_phone?, vehicle_id, vehicle_number, vehicle_type?, planned_pickup_at?` | vehicle-number notification → customer `ops` contact (docs/01 §19 "Booking confirmed + vehicle assigned": email + in-app). The customer's notice carries the vehicle number and the driver's first name only; `driver_phone` stays internal (1A-NOT-010, OQ-137, #450) |
| `VEHICLE_NUMBER_NOTIFICATION` | lr | **WEB-OPS** when the vehicle is changed or the notice is re-sent (REQ-OPS-12) | `lr_number, vehicle_number, driver_name?, driver_phone?, reason: assignment \| vehicle_changed \| resend` | same renderer as LR_ASSIGNED, own config row |
| `DRIVER_NOTIFIED` | lr | push adapter (AT-SVC-009, not built) | `driver_id, channel: "push", device_id?` | nothing |
| `PICKUP_STARTED` | lr | mobile (not emitted today) | `{}` | nothing |
| `PICKUP_COMPLETED` | lr | today (ConfirmPickup) | `lr_id, actual_pieces, actual_gross_weight, picked_up_at, customer_refs[]` | nothing in 1A default config (docs/01 §19 lists it: add a config row per customer to enable) |
| `CUSTOMER_REFS_UPDATED` | lr | today | `customer_refs[]` | nothing |
| `WEIGHT_UPDATED` | lr | today | `source: driver \| airport \| airline, kg, chargeable, divisor` | nothing |
| `WEIGHT_CORRECTED` | lr | **WEB-OPS** correction | `field, previous, corrected, reason` | nothing |
| `AIRPORT_RECEIVED` | lr | today (ConfirmAirportArrival) | `airport_weight?` | nothing |
| `MASTER_SHIPMENT_CREATED` | master_shipment | TRZ-MAS · ops `CreateMasterShipment` | `master_shipment_id, mode` (+ `flight_number, carrier_id, carrier_name, origin_code, destination_code, etd, eta`) | nothing · the flight being booked is not a customer-facing milestone |
| `MAWB_ASSIGNED` | master_shipment | `public.assign_mawb` (migration 089), reached from the field `AssignMAWB` and the ops `AssignMAWB` | `master_shipment_id, mawb_number` | nothing (PRE_ALERT_GENERATED carries the document trigger) |
| `PRE_ALERT_GENERATED` | **lr today** (one per linked LR, payload `{mawb}`) · master_shipment per template B.2 (`master_shipment_id, mawb_number, house_record_ids[]`) | today (AssignMAWB), WEB-OPS later | either grain | **pre-alert**: grouped per (master, MAWB) into ONE `pre_alerts` document; email to each customer with LRs on the master (body scoped to that customer's LRs) and to the destination agent(s) for the master's destination (full document) |
| `PRE_ALERT_SENT` | master_shipment | **SVC** processor | `pre_alert_id, reference, mawb_number, house_record_ids[], recipients[{dispatch_id, channel, role, status}], sent_at` (no address: events are readable by every seat of the tenant, so the address stays on the dispatch row; events stored before TRZ-297 carried `recipient` and were redacted by `20260823200129_dom189_redact_pre_alert_event_recipients.sql`) | nothing (portal/DSR read it) |
| `FLIGHT_DEPARTED` / `FLIGHT_ARRIVED` | master_shipment | **WEB-OPS** control tower | `master_shipment_id, mawb_number, flight_number, atd` / `… ata` | nothing in 1A |
| `DELIVERY_STARTED` | lr | mobile (not emitted today) | `{}` | nothing |
| `DELIVERY_COMPLETED` | lr | today (ConfirmDelivery) | `lr_id, delivered_at, recipient_name` | milestone → per config (`ops` contact, email + in_app seeded) |
| `POD_CAPTURED` | lr | today (CapturePOD) | `photo_operation_id` | milestone → per config (in_app seeded) |
| `POD_RECEIVED` | lr | today (MarkPODReceived) | `lr_id, pod_received_date` | milestone → per config (email seeded) |
| `INVOICE_ISSUED` (alias `INVOICE_GENERATED`) | invoice | **FIN** | `invoice_id, invoice_number, invoice_type: individual \| consolidated, customer_id, lr_numbers[], mawb_numbers[], po_number?, spend_authorisation_id?, subtotal, tax_total, grand_total, currency: "INR", issued_at, irn_status?` | invoice notice → customer `finance` contact (email) |
| `PO_CONSUMED` | spend_authorisation | **FIN** drawdown ledger | `spend_authorisation_id, customer_id, po_number, invoice_id, amount, consumed_total, remaining, currency` | nothing |
| `SPEND_THRESHOLD_REACHED` (alias `PO_THRESHOLD_REACHED`) | spend_authorisation | **FIN** | `spend_authorisation_id, customer_id, po_number, authorised_amount, consumed_amount, consumed_pct, threshold_pct, currency: "INR", triggered_by?: {invoice_id, invoice_number}` | spend alert → customer `finance` contact AND the tenant finance contact (`tenant_config` key `notifications.tenant_finance_contact`) · both email |
| `SPEND_EXHAUSTED` (alias `PO_EXHAUSTED`) | spend_authorisation | **FIN** | as above minus `threshold_pct`, plus `behaviour: "continue_hold_billing"` (ASM-07) | same two recipients |
| `GP_RESTATED` | lr | **FIN** (ASM-04) | `previous_gp, restated_gp, cost_line_id?, reason` | nothing |
| `BOOKING_DECLINED` | booking | **WEB-OPS** DeclineBooking | `booking_id, customer_id, reason, po_number?` | nothing in 1A (the reason is customer-facing: a config row per customer enables it) |
| `BOOKING_CONVERTED` | booking | **WEB-OPS** CreateDraftLR | `booking_id, lr_id, lr_number` | nothing |
| `LR_LINKED_TO_MASTER` | lr | **WEB-OPS** LinkToMaster (ASM-02) | `lr_number, master_shipment_id, flight_number?, mawb_number?, previous_master_shipment_id?, previous_flight_number?, rerouted` | nothing |
| `TRUCK_DEPARTED` | lr | **WEB-OPS** DepartForAirport (docs/01 §8 step 5) | `lr_number, from, to, note` | milestone → per config (`ops` + `destination_agent` contacts, in_app seeded — docs/01 §19 "In transit to airport": airport team, ops) |
| `LR_CLOSED` | lr | **WEB-OPS** CloseLR | `lr_number, closed_at?` | nothing |
| `INVOICE_SUBMITTED` | invoice | **FIN2** provisionService (FIN-10) | `invoice_id, invoice_number, customer_id, submission_date, reference?` | nothing |
| `INVOICE_COURIERED` | invoice | **FIN2** provisionService | `invoice_id, invoice_number, customer_id, courier_date, courier_vendor?, courier_reference?` | nothing |
| `PAYMENT_RECEIVED` | invoice | **FIN2** provisionService | `invoice_id, invoice_number, customer_id, receipt_id, receipt_date, method, reference?, amount, amount_paise, paid_total_paise, outstanding_paise, settled, currency: "INR"` | nothing |
| `PAYMENT_REVERSED` | invoice | **FIN2** provisionService (a bounced cheque) | as above, minus `settled` | nothing |
| `INVOICE_SETTLED` | invoice | **FIN2** provisionService, when the balance reaches zero | `invoice_id, invoice_number, customer_id, settled_on, grand_total_paise, paid_paise, credited_paise, currency` | nothing |
| `CREDIT_NOTE_DRAFTED` | credit_note | **FIN2** creditNoteService (FIN-1B) | `credit_note_id, invoice_id, invoice_number, customer_id, scope: full \| partial, reason_code, grand_total_paise, currency` | nothing |
| `CREDIT_NOTE_ISSUED` | credit_note | **FIN2** creditNoteService | `credit_note_id, credit_note_number, credit_note_date, invoice_id, invoice_number, customer_id, scope, reason_code, gst_type, taxable, tax_total, grand_total, currency: "INR", po_number?, drawdown_reversed_paise, documents_withdrawn, lrs_released[]` | nothing today; this is the row a "credit note raised" notice would route on |
| `PO_CREDIT_RESTORED` | spend_authorisation | **FIN2** `reverse_spend_drawdown()` (017) | `spend_authorisation_id, customer_id, po_number, invoice_id, credit_note_id, amount, consumed_total, remaining, currency, balance_before_paise, balance_after_paise, ledger_id, reactivated, still_exhausted_because?` | nothing today; the mirror of `PO_CONSUMED`, and the natural companion to the spend alert |
| `LR_BILLING_REVERSED` | lr | **FIN2** creditNoteService, one per LR a FULL credit note releases | `invoice_id, invoice_number, credit_note_id, credit_note_number, customer_id, status_after, lr_number?, from?, to?, note?, transition_reason?: credit_note_reversal` | nothing |

**WEB-OPS extensions (22 Aug).** The five rows above are the ops desktop's own steps; docs/05 §4.4 has
no name for any of them (they are docs/01 §8 steps 1-2, 5 and 13). Registered in
`packages/domain/src/events.ts` per §1 rule 5 before being published. Four of them route nowhere
today; `TRUCK_DEPARTED` is the exception (AT-DECA-007, 25 Aug): it is routed through the same
milestone machinery as `PICKUP_COMPLETED`/`DELIVERY_COMPLETED`, per the docs/01 §19 row that named
it ("In transit to airport" · airport team, ops · in-app).

**FIN2 extensions (23 Aug).** The ten rows above are wave 5's: the submission lifecycle FIN-10
records, the money FIN-10 receives, and the credit note FIN-1B raises. None of them appears in
docs/05 §4.4 and **none of them routes anywhere today**, so adding them cannot change what the
notification engine sends. Two are named here because they are the ones a customer would expect to
be told about and a config row would enable without any further work: `CREDIT_NOTE_ISSUED` (a
correction to an invoice they hold) and `PO_CREDIT_RESTORED` (the mirror of the `PO_CONSUMED` /
`SPEND_THRESHOLD_REACHED` pair the finance contact already receives). `customer_id` is on every one
of them for exactly that reason.

**LR_INVOICED and LR_BILLING_REVERSED say how the LR moved (TRZ-178, 16 Oct 2026).** `LR_INVOICED` is
the FIN lane's one event per LR on an issued invoice. It is not in docs/05 §4.4, has no row above, and
routes nowhere. Its payload is `invoice_id, invoice_number, customer_id, invoice_type, currency,
grand_total, grand_total_paise`, and since TRZ-178 also `lr_number, from, to, note, transition_reason,
invoice_trigger`. `house_records.status` is a projection and these events are where its history
lives, so both events now carry `from`, `to`, `note` and `transition_reason`, the names the ops
desktop's step events already use. `transition_reason` is `invoice_issued` or `credit_note_reversal`:
audit codes defined by the billing path in `packages/domain/src/lrStateMachine.ts`, not statuses and
not customer-facing vocabulary. `invoice_trigger` is the tenant's `invoice.trigger` (ASM-06), carried
because `delivered -> invoiced` is legal only when it is `delivered`. On `LR_BILLING_REVERSED` the five
new fields (`lr_number, from, to, note, transition_reason`) are present only when the LR actually
moved; an LR that had been closed since is left closed, and its event carries `status_after: closed`
alone. All of this is additive (§1 rules 6 and 7): no existing field changed, so no `version` bump.

**Grain note for `FLIGHT_DEPARTED` / `FLIGHT_ARRIVED`.** They are master_shipment events, so the ops
desktop publishes them against the master even when the operator moved a single LR; the LRs that
actually moved ride in `house_record_ids[]`. The LR detail screen therefore reads its timeline as
"events on this LR, plus master events for the flight it is on" rather than expecting a per-LR row.

`customer_id` in FIN payloads is **required**: the engine resolves notification configs by customer, and `spend_authorisations.customer_id` is only a fallback for spend events (invoices have no table yet).

## 4 · What the notification engine guarantees (SVC-02/04)

- Routing is per customer: `notification_configs (customer_id, event_type, channel, contact_ids, enabled)`; recipients are `customer_contacts` of that customer (`ops | finance | destination_agent | shipper`). A config that resolves to no active contact produces one `skipped` dispatch row with the reason, so silence is visible (docs/06 §8 "wrong-and-quiet").
- One `pre_alerts` row per master per MAWB; dispatches dedupe per (pre-alert, channel, recipient), so an agent shared by two customers gets one document. `PRE_ALERT_SENT` is emitted once per document, after its dispatches were attempted and at least one succeeded.
- Adapters: `DemoSink` (records the attempt on the dispatch row, sends nothing), `InAppSink` (the dispatch row is the in-app notification), `ResendAdapter` (typed; throws `not wired` unless `RESEND_API_KEY` + `RESEND_FROM` are set, which waits on AT-DEV-003). No session of this build sets the key.
- Processor identity: runs as an authenticated account session (RLS in force, never service-role). **A run drains ONE named tenant.** `runOutboxOnce(tx, { accountId })` requires the tenant's uuid and rejects a missing or malformed one before it issues a statement: there is no default and no "every tenant this session can see". The claim (`for update of o skip locked`) selects only outbox rows whose `outbox.account_id` and `domain_events.account_id` are both that tenant, and the two bookkeeping updates repeat the `account_id` predicate, so a session that is a member of several tenants drains one per run. Naming a tenant widens nothing: the session must still be able to see and update the rows, so a tenant it is not a member of drains nothing. `POST /svc/outbox/run` (personas operations/supervisor) names the session's own account and reads nothing from the request. The CLI takes `--account <uuid|slug>` and does not pick a tenant for you: `npx tsx packages/domain/src/outboxProcessor.ts --once --as ops@svaan.local --account broekman-demo`. A scheduled drain (AT-DECC-021) therefore has to run once per tenant. **Not covered by that name:** the send and finalise stages of the same run, which still pick up queued dispatches and generated pre-alerts by status under RLS alone.
- Send stage and the dispatch gate (TRZ-202): a run calls a channel adapter only for a queued or failed dispatch its session can update. Before any adapter is called the pass locks its candidates (`for update skip locked`, which applies the UPDATE policy: the dom124 gate asks for `notifications.dispatch`), sends the ones that come back, and reports the rest in the run summary as `unclaimed` (hidden from the session by the gate, or held or already recorded by another run), untouched. `POST /svc/outbox/run` asks for `notifications.dispatch` itself, after the persona check, and answers 403 naming it before anything is claimed. The processor does not rely on that: a session whose role lacks the permission on a dispatch it can see (a seat that belongs to a second tenant, or a caller other than the route) sends nothing for that dispatch and counts it in `unclaimed`: a seat refused everywhere sees `sent: 0` and `unclaimed: N`, and a seat that is rightful on its own tenant and refused on a second sends the first tenant's dispatches and reports the second's (SG-06). Both outcome updates (`sent`, `failed`) return the row and the pass reads it: a mark that changes no row on a dispatch that is still queued or failed stops the run with `DispatchMarkRefusedError` (HTTP 500 from the route), because the adapter has already been called. Delivery stays at-least-once: the lock is released before the adapter is called, so two runs can still send the same dispatch. The stage's per-channel window is not scoped to the named tenant either, so a tenant the session is refused on can fill it (`sendBatchPerChannel`, default 200) and keep the session's own dispatches in that channel out.
