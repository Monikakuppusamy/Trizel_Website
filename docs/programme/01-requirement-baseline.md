# 01 — Requirement Baseline

**Version:** 1.0 · 18 August 2026
**Status:** BASELINE — this is the binding statement of what must be delivered
**Sources merged:** `trizel_lsp_domestic_scope.md` (client, richer) + `Trizel_LSP(broekman)SvaanTech_Scope_Brief_v1.docx` (client, delivery version). The two were the same requirement in two formats and agree substantively; where the markdown carried more detail, the markdown is used.

> **Authority:** Level 2. This document says *what must be built*. It says nothing about *how*, and nothing here should be read as a claim that any of it exists. For how, see `05`–`07`. For what exists, see `03`.

---

## 1. Objective

Replace CargoWise and all manual processes — handwritten LRs, WhatsApp pre-alerts, Excel tracking, manual invoicing — with Trizel as Broekman's end-to-end domestic logistics management system.

## 2. Phasing

| Phase | Scope | Target |
|---|---|---|
| **1A — Pilot** | Domestic Air, A2A and D2D, full operational workflow | Early Q4 2026 |
| **1B** | Surface FTL/PTL, Train, Coastal | Post 1A go-live |
| **2** | International Ocean FCL/LCL, International Air, Customs | Separate scoping |

> **Architecture constraint, stated by the client:** all five transport modes must be representable in the data model and schema from Phase 1A. Only domestic air is *activated* operationally in Phase 1A.

## 3. Stated technology context

The client's own scope names the target stack: **Supabase (PostgreSQL, Auth, Realtime, Storage), Vercel, Resend, Sentry**, with an offline-first mobile application. This matches the existing Trizel platform. `REPORTED` — and materially relevant to open decision `DEC-02` in doc 08, because no client document contemplates a separate backend in another language.

---

## 4. Core data model — the two-level structure

Every shipment has exactly two levels, regardless of mode:

```
master_shipments            MAWB / job level — one per flight, vehicle or vessel movement
    └── house_records       LR level — one per shipper in the consolidation
            ├── lr_charge_lines     sell charges
            ├── lr_cost_lines       buy costs
            ├── lr_customer_refs    customer invoice nos, part nos, E-Way Bills
            └── lr_packages         package-level dimensions
```

Related aggregates:

```
customers → rate_cards (sell) · finance_pos (spend authorisation) · house_records (via billing_customer_id)
vendors   → vendor_rates (buy)
master_shipments → house_records[] · pre_alerts[]
finance_pos → po_invoice_links[]   one link per invoice drawdown
```

> The client supplied proposed DDL for ten tables. It is preserved in **Appendix A** and is explicitly **not adopted** — it carries no tenant column on any table, which would be a fatal defect in a multi-tenant platform. See `CONF-04` in doc 04.

---

## 5. Service modes and chargeable weight

Mode is set at Master Shipment level and inherited by all child LRs.

| Mode | Code | Volumetric divisor |
|---|---|---|
| Airport to Airport | `AIR_A2A` | 6,000 |
| Door to Door | `AIR_D2D` | 6,000 |
| Surface FTL | `ROAD_FTL` | 5,000 |
| Surface PTL | `ROAD_PTL` | 4,000 |
| Train | `RAIL` | ÷ 28,000 then × 4 |
| Coastal | `SEA` | 1,000,000 (CBM) |

Volumetric = L × B × H × pieces ÷ divisor.

```
chargeable_weight = MAX(gross_weight_actual, volumetric_weight)
```

Recalculated whenever actual gross weight or any dimension changes. **Gross actual takes precedence over gross declared for billing.**

### 5.1 Mode-specific mandatory fields

| Field | A2A | D2D | FTL | PTL | Rail | Sea |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Airline name | ✓ | ✓ | | | | |
| Flight number | ✓ | ✓ | | | | |
| MAWB number | ✓ | ✓ | | | | |
| Vehicle number | | ✓ | ✓ | ✓ | | |
| Vehicle type | | | ✓ | ✓ | | |
| Train name / number | | | | | ✓ | |
| Vessel name / container | | | | | | ✓ |
| Delivery date | | ✓ | ✓ | ✓ | ✓ | ✓ |
| POD | | ✓ | ✓ | ✓ | ✓ | ✓ |

> A2A requires no delivery date and no POD. This is a real operational distinction, not an omission.

---

## 6. Digital LR — the operational core

### 6.1 Lifecycle — twelve states

```
DRAFT → ASSIGNED → PICKED_UP → IN_TRANSIT_AIRPORT → AT_AIRPORT
      → DEPARTED → ARRIVED → OUT_FOR_DELIVERY → DELIVERED
      → POD_RECEIVED → INVOICED → CLOSED
```

| State | Trigger |
|---|---|
| Draft | LR created by ops from a booking request |
| Assigned | Driver assigned and notified on mobile |
| Picked Up | Driver marks pickup complete with timestamp, on mobile |
| In Transit to Airport | Truck departure confirmed |
| At Airport | Airport team confirms truck arrival |
| Departed | ETD recorded / flight departs |
| Arrived | ETA/ATA recorded at destination |
| Out for Delivery | Delivery team collects from destination airport or CFS |
| Delivered | Delivery team marks delivery complete on mobile |
| POD Received | POD photograph uploaded on mobile |
| Invoiced | Customer invoice raised against this LR |
| Closed | Invoice paid and PO updated |

**Every transition must record timestamp, actor and optional note.** This is the audit spine of the whole system.

### 6.2 LR field specification — nine sections

1. **Header** — LR number (system-generated, **BLIS numbering convention**), LR date, master shipment link, mode, payment mode, status, created by/at
2. **Parties** — consignor and consignee: name, address, PIN, GSTIN
3. **Cargo** — pieces, gross declared, gross actual, dimensions per package type, volumetric, chargeable weight, commodity, packaging
4. **Customer references** — customer invoice numbers, part numbers, quantities, **E-Way Bill numbers** (manual entry; no OCR in Phase 1A)
5. **Transport** — origin/destination city and state, airline, flight, MAWB, vehicle, driver, dates
6. **Charge codes (sell side)** — see §9
7. **Costs (buy side)** — see §10
8. **Insurance**
9. **Special flags** — including **SFR number for ZF Commercial**

### 6.3 Payment modes

`PREPAID` (default) · `TO_BE_BILLED` · `TO_PAY`

---

## 7. Master shipment

One record per flight/vehicle/vessel movement, containing multiple LRs. Carries mode, carrier, flight, route, dates, and **MAWB number**.

**MAWB finalisation is an event, not a field update:** entering the MAWB number must automatically generate and dispatch the pre-alert (§13).

---

## 8. End-to-end workflow

| # | Action | Actor | System behaviour |
|---|---|---|---|
| 1 | Booking request received | Customer (portal) or Ops | Job created |
| 2 | LR draft created | Ops, desktop | LR pre-populated, driver assigned, status → ASSIGNED |
| 3 | Vehicle number shared | System | Auto-notification to customer with vehicle number |
| 4 | Pickup | Driver, mobile, **offline** | Actuals, E-Way Bills, invoice refs; marks Picked Up with timestamp |
| 5 | Truck departs | System | Status → IN_TRANSIT_AIRPORT, airport team notified |
| 6 | Airport team inputs IDG | Airport team | **Manual — no IndiGo integration.** Trizel is the reference source |
| 7 | Airline confirms weight | Airport team, mobile | Actual weight updated, chargeable weight recalculated |
| 8 | MAWB assigned | Airport team | MAWB entered → pre-alert auto-generated |
| 9 | Pre-alert dispatched | System | To customer and destination agent |
| 10 | Departure | Ops / System | ATD recorded, status → DEPARTED |
| 11 | Arrival | Ops / System | ATA recorded, status → ARRIVED |
| 12 | Delivery | Delivery team, mobile | Delivery date, recipient name, POD photo |
| 13 | Invoice raised | Accounts, desktop | Invoice auto-generated from LR charges, GST applied, PO balance updated |

---

## 9. Rate cards — sell side

Broekman's agreed sell rates per customer, per mode, per lane. **Auto-applied to LR charge lines on LR creation** where the customer has a contractual rate card.

Rate line dimensions: charge code · origin · destination (either may be null = applies to all) · weight slab (`min_weight`/`max_weight`) · rate · unit (`PER_KG` | `PER_SHIPMENT` | `PER_HOUSE_BILL` | `PERCENTAGE`) · minimum charge · currency.

**Auto-application logic:**
1. Find active rate card matching customer + mode + effective date
2. Match route on origin/destination, treating null as wildcard
3. Match slab where `chargeable_weight` falls between min and max
4. `amount = MAX(chargeable_weight × rate, minimum_charge)`
5. Create charge lines flagged `is_auto_rated`
6. **Any line may be overridden by a user; the override must be logged**

Customers see their approved rate card read-only through the portal.

## 10. Partner network — buy side

Vendor buy rates for airlines, pickup transporters, delivery transporters, interbranch providers and other service providers, with validity windows. Auto-applied to LR cost lines on creation.

> **Hard constraint: buy-side information is internal to Broekman and must never be exposed to customers.** This is a security requirement, not a UI preference. See `CONF-07` in doc 04.

---

## 11. Gross profit

GP is **derived, never stored**.

```
revenue_per_lr      = SUM(lr_charge_lines.amount) WHERE NOT is_disbursement
total_cost_per_lr   = SUM(lr_cost_lines.amount)
gross_profit_per_lr = revenue_per_lr − total_cost_per_lr
gp_pct_per_lr       = gross_profit_per_lr / revenue_per_lr × 100
```

Note that **disbursements (Mathadi) are excluded from revenue** — this matters, because it means GP revenue and invoice grand-total are deliberately different numbers.

**Roll-up dimensions:** per LR · master shipment · customer · mode · route (origin+destination city) · airline/vendor · period (day/week/month/quarter/year).

GP visibility is configured per persona: management sees aggregate, ops sees per-job, finance sees per-period.

---

## 12. Finance PO

A blanket customer purchase order authorising a total spend. **Explicitly not a merchandise PO** — it is a spend authorisation that every Broekman invoice draws down.

**Fields:** customer, PO number, authorised amount, effective date, expiry date, status (`ACTIVE` | `EXHAUSTED` | `EXPIRED` | `SUPERSEDED`), alert threshold percentage (default 80).

**Business rules, as specified:**
- Only one `ACTIVE` PO per customer at any time
- `remaining_balance = authorised_amount − SUM(drawdowns)`
- At the alert threshold, notify customer finance contact and Broekman accounts
- At zero or below, status → `EXHAUSTED` and **block further invoicing** until a new PO is entered
- PO number prints on every invoice to that customer
- SFR number (ZF Commercial only) captured per LR and printed on invoice

> `OPEN` — the rules say invoicing is blocked at exhaustion but say nothing about **operations**. Whether a shipment may still be booked and moved against an exhausted PO is unanswered. Tracked as `Q-10` in doc 08.

---

## 13. GST

### 13.1 Determination

```
IF origin_state == destination_state:   CGST + SGST   (each = rate ÷ 2)
ELSE:                                   IGST          (= full rate)
```

### 13.2 SAC codes, auto-applied per charge line

| Charge code | SAC | Treatment |
|---|---|---|
| `FREIGHT`, `DUE_CARRIER`, `DELIVERY`, `TRANSPORT` | 996531 | Standard |
| `PICKUP`, `HALTING` | 996532 | Standard |
| `DOCKET`, `HANDLING`, `PACKING`, `LOADING`, `FORKLIFT`, `OTHER` | 996763 | Standard |
| `MATHADI` | — | **Disbursement · 0% GST · separate line** |

### 13.3 Invoice tax summary

Taxable amount (excluding disbursements) → IGST @ 18% *or* CGST @ 9% + SGST @ 9% → total GST → grand total.

All invoices must be **IRN-ready** for e-invoicing compliance.

> `OPEN` — "IRN-ready" is a payload shape, not an integration. Whether Phase 1A files with a GSP is unanswered. Tracked as `Q-11`.

---

## 14. Customer invoicing

| Format | Use | Coverage |
|---|---|---|
| Individual | Standard per-shipment billing | One LR |
| Consolidated | Selected customers, Broekman's prescribed format | Many LRs |

Generated automatically from LR charge data.

**Mandatory invoice content:** Broekman GSTIN, PAN, LUT, CIN · customer GSTIN and PAN · state of supply · IRN · MAWB · LR numbers · charge lines · SAC per line · GST split · finance PO number · SFR number where applicable · customer invoice references · E-Way Bill numbers · grand total in words.

## 15. Provision report and AR tracking

Live submission tracker, ageing, outstanding balances.

---

## 16. Pre-alert and DSR

**Pre-alert** is auto-generated the moment the MAWB number is entered, drawn from the master shipment and its linked LRs, and dispatched to the customer and the destination agent.

**Daily Status Report** is auto-generated from the same live operational data. It replaces the WhatsApp pre-alert and the manual spreadsheet.

> **`Capture once → generate many` is a functional requirement here, not an architectural preference.** No separate data entry is permitted for the DSR. This is the requirement that makes an event spine mandatory rather than optional — see doc 06.

---

## 17. Customer portal

Booking request submission · live shipment tracking through all lifecycle stages · document access (LR, MAWB, tax invoice, POD) · finance view (invoice history, outstanding, PO balance) · notification preferences.

Operates against the same underlying shipment and financial data as the internal platform — **but through a projection that cannot expose buy-side cost or GP.**

---

## 18. Mobile application

### 18.1 Offline-first is non-negotiable

Stated reason: industrial estates, factory premises and domestic airports in India frequently have no connectivity.

- All LRs assigned to the user are downloaded on last sync
- **All data entry works with no network**
- Sync queue stored locally and visible to the user
- Auto-sync on reconnect
- Sync indicator always visible: online / offline / syncing
- POD photos queued and uploaded on reconnect

**Client-specified conflict rule:** last-write-wins on non-critical fields; **flag for manual review on weight and billing fields.** *(This is broadly compatible with the server-authoritative model in doc 07, but the two must be reconciled explicitly — see `DEC-06`.)*

### 18.2 Driver module — at pickup

*My Pickups Today* → LR list with number, customer, pickup address, planned time, status badge.
*LR Detail* → pre-populated data plus editable actual pieces and actual gross weight; a repeating section per customer invoice received capturing invoice number, **E-Way Bill number (manual)**, part numbers and quantities; `Confirm Pickup` records timestamp, sets `PICKED_UP`, queues sync.

### 18.3 Delivery module — at destination

*My Deliveries Today* → assigned LRs.
*Delivery Confirmation* → consignee read-only, actual delivery date, recipient name, POD photo capture; `Confirm Delivery` sets `DELIVERED` and queues the photo.
*POD Received* → marked once the signed document is physically in hand.

### 18.4 Airport module — at airport

*Arrivals Today* → master shipments expected, click through to LRs.
*Weight Confirmation* → per-LR airline-confirmed actual gross weight, chargeable weight recalculated and displayed; `Confirm Arrival` sets `AT_AIRPORT`.
*MAWB Entry* → entering the MAWB triggers pre-alert generation.

---

## 19. Notifications

Configurable per customer: event, recipients, channels (`EMAIL` | `IN_APP` | `WHATSAPP`).

| Event | Recipients | Channels |
|---|---|---|
| Booking confirmed + vehicle assigned | Customer | Email, in-app |
| Pickup complete | Customer, ops | Email, in-app |
| In transit to airport | Airport team, ops | In-app |
| MAWB assigned / pre-alert | Customer, destination agent | Email, WhatsApp |
| Delivery complete, POD, invoice raised, PO threshold | Per configuration | Per configuration |

> **Note the tension:** `WHATSAPP` is in the channel enum, but WhatsApp Business API is excluded from Phase 1A (§21). Phase 1A must therefore either degrade WhatsApp to manual, or hide the channel. Tracked as a build-time gap.

---

## 20. Reports — thirteen

**Operational (8):** booking register · DSR · shipment status · POD pending · invoice submission · and related.
**Financial (5):** gross profit · customer revenue · transporter cost · PO utilisation · consolidated invoice.

All must support filtering, export and scheduling.

## 21. Phase 1A exclusions — do not silently expand

- IndiGo IDG integration *(airport team enters manually)*
- WhatsApp Business API
- E-Way Bill OCR *(manual entry only)*
- International freight
- Customs
- Surface, rail and coastal **operational activation** *(schema support is still required)*

## 22. User types

Ops · accounts · drivers · airport team · delivery team · management · customers.
Each requires a distinct role with distinct permissions. **Drivers, airport and delivery teams are field roles with no desktop analogue in the current platform.**

## 23. Work packages — the client's own estimation frame

The client asked for effort in person-days split Design | Development | Testing across twenty packages: core data model · digital LR desktop · master shipment · rate card · vendor rates · GP engine · finance PO · GST engine · customer invoicing · pre-alert · provision/AR · customer portal · notification engine · driver mobile · delivery mobile · airport mobile · offline sync architecture · 13 reports · user management and RBAC · DSR auto-generation.

**Target go-live: early Q4 2026 (October).** See `02` for the effort response and `04` for the feasibility assessment.

---

## Appendix A — Client-proposed DDL (NOT ADOPTED)

The client's scope carried proposed SQL for ten tables: `rate_cards`, `rate_card_lines`, `vendors`, `vendor_rates`, `finance_pos`, `po_invoice_links`, `customer_invoices`, `invoice_lr_links`, `provision_entries`, `notification_configs`.

**Status: reference only, not adopted.** Two reasons:

1. **No tenant or account column on any of the ten tables.** In a multi-tenant platform this is a fatal defect, and retrofitting isolation onto live GST invoices — statutory records under six-year retention — is a compliance event, not a refactor.
2. The names collide with existing Trizel tables (`rate_cards`, `vendors`) whose shape is not yet known, because no engineer has yet read the schema.

The **business rules** encoded in that DDL are authoritative and are captured above. The **table shapes** are superseded by `05`, which cannot be finalised until the repository audit runs.

The original DDL is preserved verbatim in `_archive/2026-08-18-superseded/trizel_lsp_domestic_scope.md`.
