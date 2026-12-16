# 05 — Domain and Data Architecture

**Version:** 1.0 · 18 August 2026
**Status:** PROPOSED — pre-schema-freeze
**Consolidates:** the retired domain model, database schema, data architecture and data-model mapping documents, which overlapped heavily and disagreed on the isolation column.

> **Nothing here is a table until the repository audit runs.** §6 cannot be completed without it. Every entity below is a *concept* with an intended shape, not a migration.

---

## 1. The one rule that governs this document

> **DO NOT DESIGN THE NEW DATABASE IN ISOLATION.**

```
CURRENT TRIZEL SCHEMA → CURRENT APPLICATION USAGE → BROEKMAN REQUIREMENTS
    → GAP ANALYSIS → TARGET DOMAIN MODEL → MIGRATION DESIGN → IMPLEMENTATION
```

We are currently at step three, attempting step five. That is the whole of `04`'s RED verdict expressed as a sequence.

---

## 2. Domain principles

1. **One domain model.** Broekman is a *configuration and capability* of Trizel, not a parallel system. Never create `broekman_customers`, `broekman_users`, `broekman_accounts`.
2. **Extend before duplicating.** If a concept exists, extend it. If it exists but is semantically wrong, create a new one and say why — do not bend it.
3. **Capture once, reuse everywhere.** A fact is entered by the person closest to it, once, and every output derives from it. This is a client requirement, not a preference (`01` §16).
4. **Status is not history.** See §4.3.
5. **Derive, don't store, what can be recomputed.** GP is the canonical example.
6. **Mode must not be hard-coded into LR logic.** Phase 1A activates air, but the model carries five modes. Branching on mode inside business logic is how the road/rail/coastal phases become rewrites.
7. **Generalise from reality, not prediction.** Two live modes justify an abstraction. One does not.

---

## 3. Tenancy — the decision that gates everything

### 3.1 The conflict

`CONF-04`. The retired documents specified three different isolation columns and the client's own DDL specified none. The platform uses Makerkit team accounts with RLS already written against them.

### 3.2 Recommended position — `DEC-01`

**Reuse the existing account model as the isolation boundary.** Adopt whatever column the platform already uses (reported as account-scoped) and inherit the RLS helper functions that are already proven in production.

Rationale:
- New tables inherit working policies instead of needing a parallel policy set
- Every join between a domestic table and an existing one (rate cards, charge codes, locations, documents) stays inside one isolation scheme
- It is reversible: adding a tenant layer *above* accounts later is a migration; unpicking two competing schemes after go-live is not

**Do not proceed on this recommendation until the repository audit confirms the actual column name, the helper functions and their coverage.**

### 3.3 Non-negotiables regardless of which column wins

- Every tenant-scoped business record carries an **explicit** isolation column. Never rely on relationship traversal to establish ownership.
- RLS is a **security boundary**, not an optimisation. Test SELECT, INSERT, UPDATE and DELETE for cross-tenant access.
- Server derives tenant context from the authenticated session. **The client never asserts its own tenant.**
- Indexes lead with tenant context — `(account, status, created_at)`, never `(status)` alone. See `03` §8 for why this is not theoretical.

---

## 4. Core operational domain

### 4.1 The shape

```
Booking                     customer request, portal or ops-created
   └── Master Shipment      one flight / vehicle / vessel movement · carries MAWB
          └── LR            one per shipper in the consolidation
                 ├── Cargo lines / packages
                 ├── Customer references     invoice nos, part nos, E-Way Bills
                 ├── Sell charges
                 ├── Buy costs
                 ├── Transport legs
                 └── Events                  append-only
```

**A Master Shipment is not an LR.** It is the movement; the LR is the consignment. Conflating them is the most common modelling error available here.

### 4.2 Transport Leg — the abstraction worth keeping

A Transport Leg represents **one physical movement segment**:

```
Leg 1   Factory  → Airport      pickup
Leg 2   Airport  → Airport      flight
Leg 3   Airport  → Customer     last-mile delivery
```

This is why A2A and D2D can share one model rather than forking: A2A simply has no leg 1 and no leg 3. Without it, an origin/destination pair cannot represent pickup, airport transfer, flight, last-mile and interbranch movement — and every mode added later becomes a special case.

**Keep this.** It is the single best piece of future-proofing in the retired architecture, and it costs almost nothing in Phase 1A.

### 4.3 Status versus Event — mandatory distinction

| | Meaning |
|---|---|
| **Status** | Current state. One field. `PICKED_UP` |
| **Event** | Something that happened. Append-only. `LR_CREATED`, `DRIVER_ASSIGNED`, `PICKUP_STARTED`, `WEIGHT_UPDATED`, `PICKUP_COMPLETED` |

**The system must never use one status field as the historical record.** The client requires every transition to record timestamp, actor and note (`01` §6.1), and the DSR and pre-alert both derive from history rather than current state.

**Events are immutable.** A mistake is corrected by appending a correcting event — `WEIGHT_UPDATED` then `WEIGHT_CORRECTED` — never by rewriting history. This is what makes the operational record defensible when a customer disputes a weight or a charge.

### 4.4 Event vocabulary

```
BOOKING_CREATED · LR_CREATED · LR_ASSIGNED · DRIVER_NOTIFIED
PICKUP_STARTED · PICKUP_COMPLETED · WEIGHT_UPDATED · AIRPORT_RECEIVED
MAWB_ASSIGNED · PRE_ALERT_GENERATED · PRE_ALERT_SENT
FLIGHT_DEPARTED · FLIGHT_ARRIVED · DELIVERY_STARTED · DELIVERY_COMPLETED
POD_CAPTURED · INVOICE_GENERATED · PO_CONSUMED
PO_THRESHOLD_REACHED · PO_EXHAUSTED
```

Event record shape: isolation column · entity type · entity id · event type · actor · device · timestamp · source · correlation id · payload.

`correlation_id` is what lets you answer "show me everything that happened to this consignment, across LR, master shipment, invoice and PO." Do not omit it.

---

## 5. Reuse, extend, new — the single consolidated matrix

This replaces the three contradictory matrices in the retired set. **`VERIFY` means the platform overview says it exists but the deployed schema has not been confirmed — which is currently true of everything marked REUSE or EXTEND.**

| Domain | Decision | Note |
|---|---|---|
| Account / tenant | **REUSE + VERIFY** | Do not create Broekman-specific account tables |
| Users / memberships | **REUSE** | |
| Roles / permissions | **EXTEND** | Add driver, airport, delivery, accounts, management |
| Customer | **EXTEND** | Add GSTIN, PAN, billing contact, notification config |
| Vendor / partner | **EXTEND** | Airlines, pickup, delivery, interbranch |
| Reference data | **REUSE** | No Broekman-specific reference tables |
| Location / lane | **EXTEND** | Domestic city/airport/state without breaking ocean LOCODE lanes |
| Transport mode | **EXTEND** | Add `AIR_A2A`, `AIR_D2D`; carry road/rail/sea in the enum |
| Service type | **CONFIGURE** | |
| Rate card | **EXTEND** | Weight-break pricing for air reportedly exists — **verify first, it may be the largest reuse win available** |
| Charge codes / templates | **REUSE + EXTEND** | Add SAC mapping and disbursement flag |
| Vendor buy rates | **EXTEND** | |
| **Booking** | **NEW / VERIFY** | Check for any existing booking, RFQ or job-request domain before creating |
| **Master shipment / MAWB** | **NEW** | Do **not** force MAWB into MBL |
| **LR** | **NEW** | Do **not** model LR as Container |
| **Transport leg** | **NEW** | |
| **Cargo, packages, customer refs** | **NEW** | |
| **Vehicle, driver, assignment** | **NEW** | |
| **Operational events** | **NEW** | Becomes a platform primitive, not a Broekman feature |
| Sell charges on LR | **EXTEND** | |
| Buy costs on LR | **EXTEND** | |
| **GP** | **NEW — derived** | |
| **Finance PO / spend authorisation** | **NEW** | Renamed to avoid collision with the existing PO domain |
| **PO drawdown ledger** | **NEW** | Append-only |
| GST | **EXTEND** | Tax jurisdiction/type/rate structure exists; determination logic and SAC do not |
| **Customer invoice (AR)** | **NEW** | See `CONF-01`. Do not couple to InAudit `invoices` |
| **POD** | **NEW** | |
| Documents | **EXTEND** | Add domestic document types; reuse the versioned polymorphic store |
| Notifications | **EXTEND** | Add per-customer event/channel/recipient configuration |
| **Reporting projections** | **NEW** | |
| Ocean shipment | **DO NOT TOUCH** | See `CONF-02` |
| InAudit | **DO NOT TOUCH** | Different direction of trade |
| Canonical `Movement` model | **DEFER to 1B** | Generalise from two live modes, not one |

---

## 6. Schema blueprint — WRITTEN 19 August 2026

**Status:** DRAFT-1, written against the real repository. `BLK-07` cleared.
**Evidence:** `trizel-ai-develop` · 183 tables · 498 migrations · 629 RLS policies, all inspected.

### 6.0 Conventions this blueprint obeys — taken from the codebase, not invented

Every rule below was read out of existing migrations. New tables must match, or they will not
compose with the 629 policies already in place.

| Convention | Actual repository form |
|---|---|
| Primary key | `id uuid default extensions.uuid_generate_v4() primary key` |
| **Isolation column** | `account_id uuid references public.accounts(id) on delete cascade not null` |
| Timestamp | `last_modified timestamptz default current_timestamp not null` |
| Enum | `create type public.<name> as enum ('lower_snake', …)` |
| Naming | `snake_case`, plural tables, `public` schema |
| **RLS policy** | one policy per verb, named `<table>_<verb>_policy` (below) |

**The canonical policy, copied verbatim from `rate_card_lane_pairs`:**

```sql
CREATE POLICY "<table>_select_policy" ON public.<table>
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );
```

`account_id = auth.uid()` covers personal accounts; `has_role_on_account()` covers team accounts.
Repeat for `INSERT` (`WITH CHECK`), `UPDATE`, `DELETE`. Available helpers, by usage:
`has_permission` (87), `is_account_owner` (55), `has_role_on_account` (47).

> ⚠ **Do not write `tenant_id`.** It appears zero times in 183 tables. A new table using it inherits
> no policy and joins nothing.

### 6.1 What we REUSE — verified present, do not recreate

| Need | Existing table | Note |
|---|---|---|
| Airports, cities | `locations` | `location_code varchar(10)` commented **"IATA/ICAO/UN-LOCODE"** — domestic airports fit as-is |
| Countries | `countries` | |
| Airlines, transporters | `carriers` | |
| Modes | `transport_modes` + enum `('air','sea','road','rail','multimodal')` | **Extend the enum, do not replace** |
| Service types | `service_types` | A2A / D2D become rows |
| Currencies, Incoterms, UOM | `currencies`, `inco_terms`, `units_of_measurement` | |
| Charge catalogue | `charge_codes`, `rate_card_charges`, `charge_templates` (+15 template tables) | Richer than expected |
| Sell rates | `rate_cards`, `rate_card_lane_pairs`, `rate_card_charge_mappings` | |
| **Air weight breaks** | `weight_breaks` | *"Weight break points for air freight pricing"* — **the single largest reuse win** |
| Lanes | `lane_pairs` | Ocean-shaped; extend for domestic city pairs |
| Vendor markup | `partner_charge_code_markups`, `vendor_charge_code_mappings` | |
| Documents | `shipment_documents` | Polymorphic pattern to follow |
| Tax config | tax jurisdiction/type/rate tables | Config only — **no GST logic** |

### 6.2 What we ADD — 14 new tables

Grouped by migration order. Every one carries `account_id` and the four policies from §6.0.

**Migration 1 · enums** *(additive only — never `DROP TYPE`)*

```sql
create type public.lr_status as enum (
  'draft','assigned','picked_up','in_transit_airport','at_airport','departed',
  'arrived','out_for_delivery','delivered','pod_received','invoiced','closed');
create type public.payment_mode as enum ('prepaid','to_be_billed','to_pay');
create type public.gst_type     as enum ('cgst_sgst','igst');
create type public.invoice_type as enum ('individual','consolidated');
create type public.spend_authorisation_status as enum ('active','exhausted','expired','superseded'); -- name reconciled 22-Aug: migration 001 shipped this form first
create type public.leg_kind    as enum ('pickup','line_haul','delivery','interbranch');
-- extend, don't replace:
alter type public.transport_mode add value if not exists 'air_a2a';
alter type public.transport_mode add value if not exists 'air_d2d';
```

**Migration 2 · operational spine**

| Table | Purpose | Key columns beyond `id`/`account_id`/`last_modified` |
|---|---|---|
| `bookings` | Customer request, portal or ops | `customer_id`→customers, `requested_at`, `status`, `notes` |
| `master_shipments` | One flight movement | `mawb_number`, `carrier_id`→carriers, `flight_number`, `origin_location_id`/`destination_location_id`→locations, `mode`, `etd/atd/eta/ata`, `mawb_assigned_at` |
| `house_records` | **The LR** | `lr_number` (BLIS), `master_shipment_id`, `booking_id`, `billing_customer_id`, `consignor_*`, `consignee_*`, `mode`, `payment_mode`, `status public.lr_status`, `origin_state`, `destination_state`, `gross_weight_declared/actual`, `volumetric_weight`, `chargeable_weight`, `sfr_number` |
| `lr_packages` | Dimensions per package type | `house_record_id`, `pieces`, `length_cm`,`breadth_cm`,`height_cm` |
| `lr_customer_refs` | Repeating capture at pickup | `house_record_id`, `customer_invoice_number`, `e_way_bill_number`, `part_numbers text[]`, `quantities int[]` |
| `transport_legs` | One physical segment | `house_record_id`, `leg_kind`, `sequence`, `from_location_id`, `to_location_id`, `vehicle_id`, `driver_id` |
| `drivers` | | `full_name`, `phone`, `licence_number`, `user_id` (nullable — links to a login) |
| `vehicles` | | `vehicle_number`, `vehicle_type` |

**Migration 3 · events** *(append-only — no `UPDATE`/`DELETE` policy at all)*

`domain_events` — `entity_type`, `entity_id`, `event_type`, `actor_user_id`, `device_id`,
`occurred_at`, `source`, `correlation_id`, `payload jsonb`.
Plus `outbox` — `event_id`, `processed_at`, `attempts`, `last_error`.

**Migration 4 · financial**

| Table | Purpose | Note |
|---|---|---|
| `lr_charge_lines` | Sell side | `charge_code_id`→`charge_codes`, `sac_code`, `is_disbursement`, `amount`, `is_auto_rated`, `override_reason`, `rate_card_id`, **`rate_card_version`** (historical reproducibility) |
| `lr_cost_lines` | Buy side | `vendor_id`, `cost_category`, `amount` — **never customer-readable** |
| `spend_authorisations` | Finance PO · **renamed** | `customer_id`, `po_number`, `authorised_amount`, `effective_date`, `expiry_date`, `status`, `alert_threshold_pct` |
| `spend_drawdown_ledger` | **Append-only** | `spend_authorisation_id`, `customer_invoice_id`, `amount_drawn`, `direction ('draw'\|'reverse')` |
| `customer_invoices` | **AR — new domain** | `invoice_number`, `invoice_type`, `billing_customer_id`, `place_of_supply`, `gst_type`, `taxable_amount`, `cgst/sgst/igst_amount`, `grand_total`, `irn`, `spend_authorisation_id` |
| `customer_invoice_lines` | | `charge_code_id`, `sac_code`, `amount`, `gst_rate`, `is_disbursement` |
| `invoice_lr_links` | Consolidated invoicing | `customer_invoice_id`, `house_record_id` |

> **`spend_drawdown_ledger` has no balance column by design.** Balance is
> `authorised_amount − SUM(draws) + SUM(reversals)`. A stored balance drifts, and this is a
> financial control.

**Migration 5 · mobile server-side**

`devices` (`device_id`, `user_id`, `platform`, `app_version`, `last_seen_at`, `revoked_at`) ·
`processed_operations` (`operation_id` PK, `result jsonb`, `processed_at`) — the server half of
idempotency, verified necessary by the spike.

### 6.3 Indexes — every one leads with `account_id`

The `03` §8 incident (UUID PK + `ORDER BY id` under RLS going quadratic, 8-second timeout,
**silent empty results**) is why this is not optional.

```sql
create index on public.house_records (account_id, status, created_at);
create unique index on public.house_records (account_id, lr_number);
create index on public.house_records (account_id, master_shipment_id);
create index on public.domain_events (account_id, entity_type, entity_id, occurred_at);
create index on public.domain_events (account_id, occurred_at);          -- pull-sync cursor
create index on public.spend_drawdown_ledger (account_id, spend_authorisation_id);
create index on public.lr_charge_lines (account_id, house_record_id);
```

### 6.4 Constraints that encode business rules

```sql
-- one ACTIVE spend authorisation per customer (01 §12)
create unique index on public.spend_authorisations (account_id, customer_id)
  where status = 'active';

-- chargeable weight is never below actual (01 §5)
alter table public.house_records
  add constraint chargeable_gte_actual
  check (chargeable_weight >= coalesce(gross_weight_actual, 0));

-- LR number unique per tenant, not globally
-- (see unique index in 6.3)

-- a disbursement line carries no GST (01 §13.2, mathadi)
alter table public.customer_invoice_lines
  add constraint disbursement_zero_gst
  check (not is_disbursement or gst_rate = 0);
```

### 6.5 Migration order

```
1  enums                 (no dependencies)
2  operational spine     (needs enums, locations, carriers, customers)
3  events + outbox       (needs account_id only — can run parallel to 2)
4  financial             (needs 2 + charge_codes + customers)
5  mobile server-side    (needs 2)
```

Each is independently reversible. Nothing in 1–5 alters an existing table except
`ALTER TYPE … ADD VALUE`, which is additive and safe.

### 6.6 What must happen BEFORE migration 1

1. **`BLK-05` — resolve the duplicate schema generation.** `50-inaudit-core.sql` and
   `52-inaudit-core-fixed.sql` both define `purchase_orders`. Adding foreign keys onto an ambiguous
   baseline means nobody can answer "which definition is live?" when a migration fails at go-live.
2. **`BLK-06` — rotate the committed Gemini credential.**
3. ~~Run the 498 existing migrations from scratch~~ — ✅ **DONE 22 Aug. 493/498 applied, zero repo
   defects**; the 5 failures are `pg_cron`/`pgsodium` absent from local PostgreSQL. Result: 158
   tables, 429 policies, 156/158 RLS-enabled. See `04` §2.1. **The blueprint above is no longer
   theoretical** — it targets a schema that demonstrably builds.

### 6.7 Still blocked on the client — do not guess these

| Blocked | Question | Consequence of guessing |
|---|---|---|
| `house_records` grain | `Q-04` — LR per consignor-consignee pair, per booking, or per vehicle movement? | Wrong grain = rebuild the keystone table |
| `house_records.master_shipment_id` | `Q-05` — can one LR span two master shipments? | FK vs join table. Expensive to change after data exists |
| Weight authority | `Q-06` | Wrong revenue |
| GP finality | `Q-07` | Wrong margin reporting |
| Drawdown trigger | `Q-08` — issued, accepted or paid? | Wrong ledger semantics |

**`Q-04` and `Q-05` are the two that must be answered before migration 2 is written.** Everything
else in this blueprint can proceed without them.

---

## 7. Party model

**A user is not a customer.** A user is a person or account identity; a customer is a commercial relationship. Conflating them breaks the portal, the billing model and the notification routing simultaneously.

| Concept | Definition |
|---|---|
| Customer | The commercial entity receiving Broekman's service. Legal name, GSTIN, PAN, billing address, state, contacts, notification config |
| Billing customer | The party actually invoiced for an LR — **not necessarily the consignor** |
| Consignor / consignee | Parties on the consignment. May or may not be customers |
| Vendor | Airline, pickup transporter, delivery transporter, interbranch provider |
| Partner | LSP-to-LSP relationship |

The distinction between *billing customer* and *consignor* is load-bearing for invoicing and for the customer portal's visibility rules. Get it explicit in the schema.

---

## 8. Financial data lineage

Every rupee must be explainable end to end:

```
Rate card version → rate rule matched → charge line (auto-rated flag, override + reason)
    → LR revenue (excluding disbursements)
    → invoice line (SAC, GST split) → invoice → PO drawdown ledger entry → PO balance

Vendor rate → cost line → LR cost → GP = revenue − cost
```

**Required properties:**
- Which rate card **version** produced a charge, retained after that version expires
- Whether a line was auto-rated or overridden, by whom, and why
- Which invoice consumed which portion of which PO, as a ledger entry rather than a computed balance
- GP recomputable at any historical point from stored charges and costs

> Historical reproducibility is not optional here. A customer disputing an invoice from four months ago must be answerable from the record, not from today's rate card.
