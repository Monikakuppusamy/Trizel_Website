# Pre-Alert Document Template and Event Flow Spec

**Task:** AT-CRIT-005 (SVC-04)
**Source:** `01-requirement-baseline.md` §16 (Pre-alert and DSR), cross-referenced against §5.1, §6.2, §7, §19; `05-domain-and-data-architecture.md` §4.3-4.4 (event model), §6.2 (`master_shipments` / `house_records` field list), §7 (party model)

## What the spec establishes

> "**Pre-alert** is auto-generated the moment the MAWB number is entered, drawn from the master shipment and its linked LRs, and dispatched to the customer and the destination agent." · `01` §16

> "**MAWB finalisation is an event, not a field update:** entering the MAWB number must automatically generate and dispatch the pre-alert." · `05` §7

> "`Capture once → generate many` is a functional requirement here, not an architectural preference. No separate data entry is permitted for the DSR [or the pre-alert]." · `01` §16

The pre-alert is therefore a **derived document**, not a form anyone fills in. Every field below is sourced, not entered.

---

## Part A · Document template

### A.1 Document header

| Field | Source |
|---|---|
| Pre-alert reference / document ID | Generated at creation |
| Generated at (timestamp) | `PRE_ALERT_GENERATED` event timestamp |
| Status | `GENERATED` \| `SENT` (see Part B) |
| MAWB number | `master_shipments.mawb_number` |

### A.2 Master shipment block (one per pre-alert)

Per `05-domain-and-data-architecture.md` §6.2, `master_shipments` carries: `mawb_number`, `carrier_id`, `flight_number`, `origin_location_id`/`destination_location_id`, `mode`, `etd`/`atd`/`eta`/`ata`, `mawb_assigned_at`.

| Field | Source |
|---|---|
| Mode | `master_shipments.mode` |
| Carrier / airline | `master_shipments.carrier_id` → `carriers` |
| Flight number | `master_shipments.flight_number` |
| Origin (city, airport code) | `master_shipments.origin_location_id` → `locations` |
| Destination (city, airport code) | `master_shipments.destination_location_id` → `locations` |
| ETD / ATD | `master_shipments.etd` / `.atd` |
| ETA / ATA | `master_shipments.eta` / `.ata` |
| MAWB assigned at | `master_shipments.mawb_assigned_at` |

### A.3 Linked LR block (repeating · one per LR linked to this master shipment)

Per `01-requirement-baseline.md` §6.2 (nine LR field sections) and §5.1 (mode-specific mandatory fields):

| Field | Source | Note |
|---|---|---|
| LR number | `house_records.lr_number` (BLIS numbering) | Header section |
| LR date | `house_records.lr_date` (per header section, §6.2.1) | |
| Consignor · name, address, PIN, GSTIN | `house_records.consignor_*` | Parties section |
| Consignee · name, address, PIN, GSTIN | `house_records.consignee_*` | Parties section |
| Pieces | Cargo section | |
| Gross weight · declared | `house_records.gross_weight_declared` | See weight-authority boundary below |
| Gross weight · actual | `house_records.gross_weight_actual` | See weight-authority boundary below |
| Volumetric weight | `house_records.volumetric_weight` | |
| Chargeable weight | `house_records.chargeable_weight` | See weight-authority boundary below |
| Commodity, packaging | Cargo section | |
| Customer invoice numbers | Customer references section | |
| E-Way Bill number(s) | Customer references section · manual entry, no OCR in Phase 1A (§6.2.4, §21) | |
| Part numbers / quantities | Customer references section | |
| Payment mode | `house_records` payment mode field · `PREPAID` / `TO_BE_BILLED` / `TO_PAY` (§6.3) | |
| Special flags · SFR number | Special flags section, ZF Commercial only (§6.2.9) | Include only when set |

**Weight-authority boundary.** §6.2 lists both declared and actual gross weight as distinct captured fields, and `08-decision-register.md` `Q-06` leaves open which weight is authoritative for billing. This template shows both values as captured, unlabelled as to which one governs billing. **BOUNDARY · `Q-06` not encoded here.** Do not render one weight as "the" weight on the pre-alert document until `Q-06` is answered; showing both avoids silently picking a side.

### A.4 Recipients (per §16, §19)

| Recipient | Channel(s) · Phase 1A |
|---|---|
| Customer | Email *(WhatsApp is listed in `01` §19 for this event but is excluded from Phase 1A per §21 · see the note there: "Phase 1A must therefore either degrade WhatsApp to manual, or hide the channel." This template does not resolve that; it only records Email as the confirmed Phase-1A channel.)* |
| Destination agent | Email |

Recipients and channels are configurable per customer (§19: "Configurable per customer: event, recipients, channels"). The table above states the Phase 1A default channel set, not a hard-coded recipient list · actual recipients/channels for a given pre-alert are resolved from that customer's notification configuration at dispatch time.

---

## Part B · Event flow spec

Event vocabulary source: `05-domain-and-data-architecture.md` §4.4 · `MAWB_ASSIGNED · PRE_ALERT_GENERATED · PRE_ALERT_SENT`.

```
MAWB entered on master shipment
        │
        ▼
  MAWB_ASSIGNED  (entity: master_shipment)
        │  triggers, same transaction / same outbox write
        ▼
  PRE_ALERT_GENERATED  (entity: master_shipment)
        │  outbox consumer: notification dispatch
        ▼
  dispatch attempt per configured recipient/channel
        │
        ├─ success ──► PRE_ALERT_SENT  (entity: master_shipment, one per recipient/channel or batched · see open note below)
        │
        └─ failure ──► retried via outbox; NO PRE_ALERT_SENT event until a dispatch actually succeeds
```

### B.1 `MAWB_ASSIGNED`

- **Fires when:** the MAWB number is entered/finalised on a `master_shipments` record. Per `05` §7, this is modelled as an event, not a plain field update · the write to `mawb_number` and the emission of this event happen together.
- **Entity:** `master_shipment`
- **Payload (minimum):** `master_shipment_id`, `mawb_number`, `assigned_at`, `actor` (who entered it), `device`/`source`.

### B.2 `PRE_ALERT_GENERATED`

- **Fires when:** immediately following `MAWB_ASSIGNED`, the system assembles the pre-alert document (Part A) from the master shipment and every `house_record` currently linked to it.
- **Entity:** `master_shipment` (the document spans multiple LRs, so it is not scoped to a single `house_record`)
- **Payload (minimum):** `master_shipment_id`, `mawb_number`, `generated_at`, the list of `house_record_id`s included in this snapshot, a reference/version identifier for the generated document, `correlation_id` shared with the triggering `MAWB_ASSIGNED` event.
- **Why a snapshot list of LR ids, not a live join:** `05` §4.3 requires events to be immutable and the operational record to be reconstructable historically. If an LR is added to or removed from the master shipment after the pre-alert is generated, the original `PRE_ALERT_GENERATED` event must still show which LRs it was actually built from at that moment · not whatever the master shipment's LR set looks like when someone queries it later.

### B.3 Dispatch

- The notification-dispatch consumer (the outbox pattern per `06-platform-architecture.md` §3, §3.4) picks up `PRE_ALERT_GENERATED` and sends the document to the recipients/channels resolved from that customer's notification configuration (§19), Phase 1A channel set per A.4 above.
- **Idempotency is mandatory here per `06` §3.3:** "Every consumer must be idempotent. Event `E-123` processed, retried, detected as already processed, no duplicate side effect." A retried dispatch attempt must not re-send an already-delivered pre-alert to the same recipient.

### B.4 `PRE_ALERT_SENT`

- **Fires when:** a dispatch attempt is confirmed delivered (or accepted by the sending provider · Resend, per `06` §5.1) for a given recipient/channel.
- **Entity:** `master_shipment`
- **Payload (minimum):** `master_shipment_id`, `recipient`, `channel`, `delivery_status`, `sent_at`, `correlation_id` linking back to the `PRE_ALERT_GENERATED` event (and transitively to `MAWB_ASSIGNED`).
- **Open modelling note (not a client question, an implementation detail left for the build):** whether `PRE_ALERT_SENT` is one event per recipient/channel or one batched event covering all recipients is not specified in the source docs. One-per-recipient is recommended, because it lets a partial-failure case (customer email delivered, destination-agent email bounced) show up as one `PRE_ALERT_SENT` and one still-retrying dispatch, rather than an all-or-nothing status that obscures which recipient actually got the document.
- **Failure handling:** per `06-platform-architecture.md` §8's own framing · *"Instrument for wrong-and-quiet, not just for crashed"* · a failed dispatch must be visible (failed-event count, per the observability additions listed in `06` §8), not just silently retried into the void. No `PRE_ALERT_SENT` event is written for a failed attempt; the absence of that event for longer than the expected retry window is itself the signal to alert on.

### B.5 Correction / re-issue after the fact

The event vocabulary in `05` §4.4 does not include a `PRE_ALERT_REGENERATED` or equivalent. What happens if the MAWB number is corrected, or an LR is added to/removed from a master shipment, **after** a pre-alert has already been generated and sent is not specified anywhere in the read documents.

**BOUNDARY · not encoded here.** This template does not invent a re-issue rule. If this scenario needs handling before Phase 1A ships, it should be raised as a build-time decision (in the shape of `08-decision-register.md`'s `DEC-xx` entries), not assumed from this document.

## Boundary summary

- **`Q-04`/`Q-05`** (LR grain; whether one LR can span two master shipments) are not encoded. This template assumes the current baseline stated in `05` §4.1/§7 · one master shipment, many linked LRs, each LR linked to one master shipment · because that is what the schema blueprint currently builds against. If `Q-04`/`Q-05` are answered differently, the "linked LR" join described in §A.3 and the `house_record_id` list in §B.2 must be revisited.
- **`Q-06`** (billing-weight authority) is not encoded · see the weight-authority boundary note in §A.3.
- No other open question (`Q-07`..`Q-12`) is touched by this document.
