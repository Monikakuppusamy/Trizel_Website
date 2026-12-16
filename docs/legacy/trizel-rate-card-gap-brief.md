# Trizel — Rate Card Module: Architecture & Gap Analysis Brief
**For:** Vijay Viswanathan (CTO) · Sanjeev Kumar Badrinath (Developer)  
**From:** Nagi Rangaraj (CEO, Malvin SCM)  
**Date:** April 2026  
**Status:** Phase 1 UAT in progress — use this document to compare against existing build and identify gaps  
**Classification:** Confidential

---

## How to Use This Document

The system is currently in Phase 1 UAT. This brief defines the **intended architecture** for the Rate Card module — including logic, data model, and cross-module relationships. Read each section, compare against what is currently built, and log gaps to the Trizel Issues database in Notion.

Two items are flagged as **[NEW DESIGN REQUIREMENT]** — these are not yet designed and need to be scoped and built:
- Lane-level approval (Section 6a)
- Customer-LSP MCA commercial terms layer (Section 9)

Everything else should exist in some form — the question is whether the current implementation is complete, partial, or diverged from the intended design.

---

## Table of Contents

1. [Purpose & Core Philosophy](#1-purpose--core-philosophy)
2. [Rate Card in the Platform Architecture](#2-rate-card-in-the-platform-architecture)
3. [Charge Code Library](#3-charge-code-library-the-engine)
4. [Lane Pairs & UNLOCODE](#4-lane-pairs--unlocode)
5. [Rate Card Structure & Header](#5-rate-card-structure--header)
6. [Rate Card Lifecycle](#6-rate-card-lifecycle)
7. [Versioning Model](#7-versioning-model)
8. [Charge Templates & Cascading Updates](#8-charge-templates--cascading-rate-updates)
9. [Customer-LSP Master Commercial Agreement (MCA)](#9-customer-lsp-master-commercial-agreement-mca--new-design-requirement)
10. [Extensibility Principles](#10-system-extensibility-principles)
11. [Cross-Module Relationships](#11-cross-module-relationships)

---

## 1. Purpose & Core Philosophy

The Rate Card module is the **commercial engine** of the Trizel platform. Every downstream function — shipment cost calculation, invoice validation, spot quote comparison, and detention risk analysis — derives its financial basis from an approved rate card. It is not a reference document. It is an active, versioned, approval-governed commercial contract rendered in structured data.

### Core Principles

| Principle | Detail |
|-----------|--------|
| Charge Codes are atomic | Every charge on a rate card, invoice, or spot quote must trace back to a Charge Code record |
| **Charge Codes are independent of UoM and Rate** | **A charge code defines WHAT the charge is. The UoM defines HOW it is measured. The rate defines the price per unit of that UoM. These are three independent dimensions. They only come together at the lane charge line level on a rate card — never at the charge code definition level.** |
| Lane Pairs are the geographic dimension | The four-point structure (Origin → POL → POD → Destination) frames all rate application |
| Rate Cards are the assembled product | A rate card is an assembly of one or more lane pairs, each carrying its own charge code set |
| Extensibility is non-negotiable | New charge codes, segments, categories, UOMs, and commercial attributes must be addable by admin without code changes |
| Immutability on approval | Once a rate card is ACTIVE, it cannot be edited. All changes produce a new version. |

### The Charge Value Calculation Model

This is the fundamental calculation that drives every cost figure in the platform:

```
CHARGE CODE  +  UoM  +  RATE  =  CHARGE LINE
     ↓              ↓        ↓
  (what)      (how measured) (price per unit)

VALUE = RATE × QUANTITY (of UoM units moved)
```

**Worked example:**

| Element | Value | Description |
|---------|-------|-------------|
| Charge Code | 3021 — Inland Fuel Surcharge | Defines what the charge is |
| UoM | CNTR | How it is measured — per container |
| Rate | 1,000 | Price per container (in applicable currency) |
| Quantity | 2 | Two containers moved |
| **Value** | **2,000** | **1,000 × 2 = 2,000** |

Currency is handled separately — it is set at the lane charge line level (or inherited from the MCA default currency) and is not part of the charge code definition.

> **Critical design rule for Vijay and Sanjeev:** The charge code record in the database contains only: code, name, description, segment, and category. It does NOT contain a UoM or a rate. Those are assigned when the charge code is applied to a specific lane pair on a rate card — and they can differ across rate cards. This independence is what makes the charge code library reusable and the platform flexible.

---

## 2. Rate Card in the Platform Architecture

```
┌─────────────────────┐     ┌─────────────────────┐
│  CHARGE CODE        │     │  UNLOCODE REGISTRY  │
│  LIBRARY            │     │  Pre-loaded · 5-char │
│  Code·Name·Segment  │     │  Country auto-derived│
│  Category only      │     └──────────┬──────────┘
│  (UoM & Rate set    │                │
│   at lane level)    │                │
└──────────┬──────────┘                │
           │                           │
┌──────────┴───────────────────────────┘
│
▼
┌─────────────────────┐     ┌─────────────────────┐
│  CHARGE TEMPLATES   │────▶│  LANE PAIR           │
│  Country/UNLOCODE   │     │  Org·POL·POD·Dest    │
│  level masters      │     │  Validity·Incoterm   │
│  Validity-based     │     │  N Charge Codes      │
└─────────────────────┘     └──────────┬──────────┘
                                        │
                                        ▼
┌─────────────────────┐     ┌─────────────────────┐
│  CUSTOMER-LSP MCA   │────▶│  RATE CARD           │
│  Master Commercial  │     │  Contracted / Spot   │
│  Agreement          │     │  LSP · Customer      │
│  Pay Terms·Currency │     │  Versioned · Status  │
│  SLA · Credit Days  │     │  MCA governed        │
└─────────────────────┘     └──────────┬──────────┘
                                        │
              ┌─────────────────────────┼─────────────────────────┐
              │                         │                         │
              ▼                         ▼                         ▼
┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐
│  SHIPMENT TRACKING  │  │  INVOICE VALIDATION │  │  SPOT QUOTE / RFQ   │
│  Rate lookup        │  │  Contracted vs      │  │  Spot vs contracted  │
│  Cost estimation    │  │  billed amount      │  │  Best-rate routing   │
│  Detention risk     │  │  Dispute flagging   │  │  Same charge codes   │
└─────────────────────┘  └─────────────────────┘  └─────────────────────┘
```

**Key dependency rule:** All three downstream modules derive their financial basis from approved rate cards. No shipment cost, no invoice validation, and no spot quote comparison is valid without a reference to an active rate card.

---

## 3. Charge Code Library: The Engine

### Design Mandate
The Charge Code library is the atomic foundation of the platform. New codes, segments, and categories must be addable by an admin without any code change.

### 3a. Charge Code Table Structure

| Field | Type | Description | Notes |
|-------|------|-------------|-------|
| `charge_code` | INTEGER PK | Unique numeric identifier (e.g., 1001, 1002) | System-generated sequence, immutable once created |
| `charge_name` | TEXT | Human-readable name (e.g., "Cargo Rehandling") | Appears on rate cards, invoices, customer screens |
| `description` | TEXT | Plain-language definition of when the charge applies | Used in templates and dispute contexts |
| `segment` | ENUM FK | ORG / PTP / DEST / MGMT | References `segments` table — extensible |
| `category` | TEXT FK | Sub-segment (e.g., "Handling and Storage") | References `charge_categories` table — extensible |
| `default_uom` | TEXT FK | Default unit of measure | Can be overridden at rate card lane charge line level |
| `is_active` | BOOLEAN | Available for use in new rate cards | Deactivated codes remain on historical records |
| `created_at` | TIMESTAMPTZ | Auto-set | |

> **Charge Code Independence Rule:** The charge code record defines only WHAT the charge is (code, name, description, segment, category). It carries no UoM and no rate. These are assigned exclusively at the lane charge line level when the charge code is applied to a lane pair on a rate card. The same charge code (e.g., 3021 — Inland Fuel Surcharge) can appear on one rate card as per CNTR at $1,000, and on another rate card as per CBM at $4.50. Both are valid. The charge code itself does not change — only the context in which it is applied. See Section 1 for the full calculation model.

---

### 3b. The Four Segments

| Code | Name | Scope | Example Categories |
|------|------|-------|--------------------|
| **ORG** | Origin | All charges at origin before/during loading | Handling & Storage · Inland Transport · Additional Charge · Documentation · Customs & Compliance |
| **PTP** | Port-to-Port | Ocean freight — vessel leg POL to POD | Ocean Freight · Bunker/Fuel · Port Surcharge · Security · War Risk |
| **DEST** | Destination | Mirror of ORG — all charges at destination after discharge | Handling & Storage · Inland Transport · Customs & Compliance · Delivery |
| **MGMT** | Management | Admin, overhead, and forwarder management charges | Freight Management · File Handling · Compliance · Reporting |

> **Gap Check:** Confirm that `segments` and `charge_categories` are database-backed reference tables, not hardcoded enums in application code.

---

### 3c. Units of Measure — Full Reference

**Phase 1 scope: Sea Freight FCL only.** The UOM set below is the complete and fixed list for Phase 1. New UOMs will be introduced in later phases as additional modes of transport are onboarded (air freight, road freight, rail freight). The UOM reference table must be architected to support this from day one — even though the list itself does not grow in Phase 1.

| Group | Codes |
|-------|-------|
| Container | TEU · FEU · CNTR |
| Volume | CBM · CFT · LTR |
| Weight | KG · MT · LT · TON · LBS |
| Dimension | M · CM · FT · IN |
| Piece | EA · PCS · UNIT · SET · ENTRY |
| Time | DAY · WEEK · HOUR |
| Percentage | PCT |
| Shipment | BL · SHPT · CNSGN |

> **Phase 1 Note:** No new UOMs are to be added in Phase 1. The above set covers all Sea Freight FCL charge types. Do not introduce UOMs for other modes of transport until those segments are formally scoped.

> **Future Phase Note:** When air freight, road freight, or rail freight are onboarded, new UOMs will be added to the reference table by a Trizel admin. Existing UOMs must support soft-delete — deprecated codes remain on all historical records and are removed from the active selection only.

---

## 4. Lane Pairs & UNLOCODE

### What is a Lane Pair?
A lane pair is the **four-point geographic definition** of a freight movement:

```
Origin Location → Port of Loading (POL) → Port of Discharge (POD) → Destination Location
```

Each point is represented by a **UNLOCODE** (five-character code, e.g., `CNSHA` = Shanghai, `AUMEL` = Melbourne). The lane pair is the geographic container into which charge codes are placed with their rates, UOMs, validity, and Incoterm.

### UNLOCODE Structure
```
A U M E L
│ │ └─────  Location code (MEL = Melbourne)
└─┘         Country code (AU = Australia) — auto-derived, first 2 characters
```

The UNLOCODE registry is pre-loaded in the system. `origin_country_code` and `destination_country_code` columns on the lane pair are **auto-populated** from the UNLOCODE — no manual entry.

---

### 4a. Lane Pair Table Structure

| Field | Type | Description |
|-------|------|-------------|
| `lane_pair_id` | UUID PK | Unique identifier |
| `rate_card_id` | UUID FK | Parent rate card |
| `origin_location` | UNLOCODE | Origin warehouse / factory |
| `port_of_loading` | UNLOCODE | Departure port (e.g., CNSHA) |
| `port_of_discharge` | UNLOCODE | Arrival port (e.g., AUMEL) |
| `destination_location` | UNLOCODE | Destination warehouse / build site |
| `origin_country_code` | CHAR(2) | Auto-derived from origin_location first 2 chars |
| `destination_country_code` | CHAR(2) | Auto-derived from destination_location first 2 chars |
| `incoterm` | ENUM | EXW / FOB / CIF / DAP / DDP etc. — set at lane pair level |
| `carrier` | TEXT FK | Shipping line (MSC, Evergreen, COSCO etc.) |
| `validity_from` | DATE | Lane effective date |
| `validity_to` | DATE | Lane expiry date — may be auto-updated on version overlap |
| `status` | ENUM | DRAFT / PENDING / ACTIVE / REJECTED / SUPERSEDED |
| `approved_version_ref` | UUID | Reference to last approved version of this lane — used for fallback on reject |

> **Multi-active lane pair rule:** The same lane pair can appear on multiple active rate cards from the same LSP for different customers — this is normal. If the same LSP and customer have the same lane pair on two active rate cards simultaneously, they must differ in at least one of: carrier, validity dates, or Incoterm. Enforce this uniqueness constraint:  
> `UNIQUE(rate_card_id, origin_location, pol, pod, destination_location, carrier, incoterm, validity_from)`

---

### 4b. Lane Charge Lines (Charge Codes on a Lane Pair)

Each lane pair within a rate card carries its **own independent set of charge codes**. Lane A may have 8 charge codes; Lane B may have 6. This is by design — do not enforce a uniform charge code set across all lanes in a rate card.

| Field | Type | Description |
|-------|------|-------------|
| `lane_charge_id` | UUID PK | Unique charge line |
| `lane_pair_id` | UUID FK | Parent lane pair |
| `charge_code` | INTEGER FK | Reference to charge code library |
| `uom` | TEXT FK | UOM for this charge line — may differ from charge code default |
| `currency` | CHAR(3) | ISO currency code — may be overridden by MCA default currency |
| `rate_amount` | NUMERIC(12,4) | Contracted rate |
| `min_amount` | NUMERIC(12,4) | Minimum charge floor (optional) |
| `notes` | TEXT | Conditions or applicability notes |

---

### 4c. Percentage-Based Charge Handling (PCT UOM) **[IN DEVELOPMENT — Phase 1 Gap]**

Some charge codes are priced as a **percentage of another charge code's value** rather than as a fixed rate. The classic example is an Inland Fuel Surcharge expressed as a percentage of the base ocean freight charge.

The PCT UOM exists in the system but currently has no native mechanism to capture the base charge code it applies to. As a result, LSPs who submit percentage-based charges cannot do so natively — they must manually calculate the actual monetary value and submit it as a fixed rate against a container-based UOM (e.g., CNTR).

**Current workaround (interim, in use with DSV):**
- LSP calculates the actual per-container dollar value from the percentage offline
- Submits the calculated value with UOM = `CNTR` instead of `PCT`
- Trizel uploads and processes it as a fixed rate

**Intended behaviour (to be built):**
A PCT-based charge line must capture two additional fields:

| Field | Type | Description |
|-------|------|-------------|
| `pct_value` | NUMERIC(6,4) | The percentage to apply (e.g., 3.50 for 3.5%) |
| `pct_base_charge_code` | INTEGER FK | The charge code whose computed value this percentage is applied against (e.g., base ocean freight charge code) |

When `uom = PCT`, the system calculates the effective charge amount at runtime as:  
`rate_amount = (pct_value / 100) × resolved_value_of(pct_base_charge_code)`

> **Real-world example:** DSV charge code 3021 (Inland Fuel Surcharge – Import) is priced as a percentage of the ocean freight value. For the 1H March 2026 Lovisa submission, the workaround produced: AU 40HC = AUD 139/CNTR · AU 20GP = AUD 123/CNTR · ZA 40HC = ZAR 1,617/CNTR · ZA 20GP = ZAR 808/CNTR. Once native PCT handling is live, DSV can submit the percentage directly and the system resolves the value automatically.

> **Gap Check:** This is a confirmed in-development gap. Confirm whether `pct_value` and `pct_base_charge_code` columns exist on the `lane_charge_lines` table or whether the schema change is still pending. Once built, the LSP CSV upload template must also be updated to include these two columns for PCT-type charges, with clear field definitions to avoid confusion.

---

### 4d. Event-Triggered & Tiered Charges **[New Scope — Design & Build Required]**

#### Overview

A class of freight charges does not apply at a fixed rate per unit — they are triggered by an operational event and calculated against a tiered tariff structure based on elapsed time (or another unit). The most common examples are detention, demurrage, and port storage — but the framework must support any event-triggered charge type.

These charges are carrier-defined, applied at country or UNLOCODE level (not per individual lane pair), and must be fully resolvable by Trizel when a matching charge appears on an LSP invoice.

---

#### Design Principles

| Principle | Detail |
|-----------|--------|
| Carrier-level tariffs | Tier structures are defined per carrier, not per LSP. When an invoice arrives, Trizel identifies the carrier from the shipment and cross-references the uploaded tariff for that carrier. |
| Geographic scope via lane pair points | Tariffs are scoped at country or UNLOCODE level and resolve against the four UNLOCODE points already captured on the lane pair — no additional geographic data required. |
| Free days from the rate card | The free days threshold (e.g., 0–7 days free) is captured within the tariff tier structure on the rate card — not from the MCA. The MCA `FREE-DAYS-DET` / `FREE-DAYS-DEM` attributes serve as a default or reference only where a rate card tariff is not yet uploaded. |
| Tiered vs flat — charge code level flag | A charge code can be configured as tiered or flat. This is a flag on the charge code (`is_tiered`). When `is_tiered = true`, the system resolves the charge via the tier band table rather than a single rate amount. Users have the flexibility to configure this per charge code. |
| Event trigger types are extensible | All event types (detention, demurrage, storage, waiting time, failed delivery, fumigation etc.) are stored in a reference table — not hardcoded. New event types can be added by a Trizel admin without code changes. |
| Milestone linkage where possible | Trigger events should be connected to shipment tracking milestones wherever possible. Some events are externally reported by the LSP — these are accepted but flagged as unverified until a corresponding milestone can corroborate the date. |
| Same template cascade logic applies | Tier structure updates follow the same charge template cascade and approval flow as regular rate card changes (Section 8). An LSP updating a carrier tariff for AUSYD as POD cascades to all lane pairs with AUSYD as port of discharge. |

---

#### 4d-i. Charge Code Configuration for Tiered Charges

Add `is_tiered` flag to the charge codes table:

| Field | Type | Description |
|-------|------|-------------|
| `is_tiered` | BOOLEAN | When true, this charge code is resolved via tier band lookup, not a flat rate. Default = false. |
| `tier_uom` | TEXT FK | The unit used for tier band boundaries when `is_tiered = true` (e.g., DAY for detention/demurrage). Configurable per charge code. |

> **Gap Check:** Confirm `is_tiered` and `tier_uom` exist on the `charge_codes` table or add as schema change.

---

#### 4d-ii. Carrier Tariff Table

Tier structures are defined at carrier + charge code + geographic scope level — not per individual lane pair. The system resolves the applicable tariff at query time by matching the carrier from the shipment and the relevant geographic point (POL country, POD country, or specific UNLOCODE) from the lane pair.

```sql
CREATE TABLE carrier_tariffs (
  tariff_id          UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  carrier_id         UUID          NOT NULL REFERENCES carriers(carrier_id),
  charge_code        INTEGER       NOT NULL REFERENCES charge_codes(charge_code),
  geo_scope_type     ENUM(
                       'ORIGIN_COUNTRY',
                       'DEST_COUNTRY',
                       'ORIGIN_UNLOCODE',
                       'DEST_UNLOCODE',
                       'POL_UNLOCODE',
                       'POD_UNLOCODE'
                     )             NOT NULL,
  geo_scope_value    TEXT          NOT NULL,    -- e.g. 'AU', 'AUMEL', 'CN'
  free_days          INTEGER       NOT NULL DEFAULT 0,  -- days before tier charges commence
  currency           CHAR(3)       NOT NULL,
  effective_from     DATE          NOT NULL,
  effective_to       DATE,                      -- nullable for open-ended tariffs
  rate_card_id       UUID          NOT NULL REFERENCES rate_cards(rate_card_id),
  created_at         TIMESTAMPTZ   DEFAULT now(),
  UNIQUE(carrier_id, charge_code, geo_scope_type, geo_scope_value, effective_from)
);
```

---

#### 4d-iii. Tier Band Table

Each carrier tariff record has one or more tier bands defining the rate per unit within each range.

```sql
CREATE TABLE carrier_tariff_bands (
  band_id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  tariff_id          UUID          NOT NULL REFERENCES carrier_tariffs(tariff_id),
  band_from          INTEGER       NOT NULL,    -- start of band (inclusive), in tier_uom units
  band_to            INTEGER,                   -- end of band (exclusive). NULL = open-ended last band
  rate_per_unit      NUMERIC(12,4) NOT NULL,    -- charge per unit within this band
  uom                TEXT          NOT NULL REFERENCES uom_types(code),
  UNIQUE(tariff_id, band_from)
);
```

**Example — Carrier MSC, Detention, Destination Country = AU:**

| Band | From | To | Rate | UOM |
|------|------|----|------|-----|
| Free period | 0 | 7 | 0.00 | DAY |
| Band 1 | 7 | 14 | 100.00 | DAY |
| Band 2 | 14 | 20 | 200.00 | DAY |
| Band 3 | 20 | NULL (open) | 350.00 | DAY |

> **Runtime calculation example:** Container returned on Day 18.  
> Free days = 7. Chargeable days = 11.  
> Band 1: Days 7–14 = 7 days × $100 = $700  
> Band 2: Days 14–18 = 4 days × $200 = $800  
> **Expected charge = $1,500**

---

#### 4d-iv. Event Trigger Types (Reference Table)

```sql
CREATE TABLE event_trigger_types (
  event_type_id      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type_code    TEXT          UNIQUE NOT NULL,   -- e.g. 'DETENTION', 'DEMURRAGE', 'STORAGE'
  event_type_name    TEXT          NOT NULL,
  description        TEXT,
  milestone_ref      TEXT,         -- maps to shipment tracking milestone column, e.g. 'empty_return_date'
  is_externally_reported  BOOLEAN  DEFAULT false,     -- true if trigger date comes from LSP, not a Trizel milestone
  is_active          BOOLEAN       DEFAULT true
);
```

**Pre-configured Event Types:**

| Code | Name | Milestone Reference | Externally Reported |
|------|------|---------------------|---------------------|
| `DETENTION` | Container Detention | `empty_return_date` vs free days from `gate_in_date` | No — milestone-derived |
| `DEMURRAGE` | Port Demurrage | `gate_in_date` at destination vs vessel arrival | No — milestone-derived |
| `PORT_STORAGE` | Port Storage | Days at port after discharge | No — milestone-derived |
| `WAITING_TIME` | Waiting / Standby Time | N/A | Yes — LSP-reported |
| `FAILED_DELIVERY` | Failed Delivery Attempt | N/A | Yes — LSP-reported |
| `REDELIVERY` | Re-delivery Charge | N/A | Yes — LSP-reported |
| `FUMIGATION` | Fumigation Hold | N/A | Yes — LSP-reported |
| `QUARANTINE_HOLD` | Quarantine / Biosecurity Hold | N/A | Yes — LSP-reported |
| `REEFER_POWER` | Reefer Power / Monitoring | `gate_in_date` to `empty_return_date` | No — milestone-derived |

> **Extensibility Note:** New event types are added by a Trizel admin to this reference table — no code change required. Where a milestone reference exists, it is used as the authoritative trigger date. Where the trigger is externally reported by the LSP, the date is accepted from the invoice but flagged as unverified in the invoice validation output until a corresponding milestone can corroborate it.

---

#### 4d-v. Invoice Validation Logic for Tiered Charges

When Trizel encounters an event-triggered charge on an LSP invoice, the validation sequence is:

```
STEP 01 — Identify Carrier
Read carrier from the shipment's MBL record.

STEP 02 — Look Up Carrier Tariff
Match: carrier_id + charge_code + geo_scope
  → geo_scope resolved from the shipment's lane pair UNLOCODE points
  → match by POD country, POD UNLOCODE, origin country, or origin UNLOCODE
     depending on the tariff's geo_scope_type
  → filter by tariff effective_from / effective_to covering the shipment date

STEP 03 — Determine Trigger Date
If event_trigger_types.milestone_ref is set:
  → read date from the corresponding shipment tracking milestone
If is_externally_reported = true:
  → read date from the LSP-reported field on the invoice
  → flag as UNVERIFIED in validation output

STEP 04 — Calculate Free Days End Date
free_days_end = trigger_start_date + carrier_tariffs.free_days

STEP 05 — Calculate Elapsed Chargeable Units
elapsed = trigger_end_date - free_days_end_date
If elapsed ≤ 0: no charge expected → flag billed amount as UNEXPECTED CHARGE

STEP 06 — Resolve Tier Bands
For each band in carrier_tariff_bands (ordered by band_from):
  units_in_band = min(elapsed, band.band_to ?? ∞) - band.band_from
  if units_in_band > 0:
    band_charge = units_in_band × band.rate_per_unit

STEP 07 — Sum Expected Charge
expected_charge = SUM(band_charge for all applicable bands)

STEP 08 — Compare Against Billed Amount
If billed_amount = expected_charge (within tolerance): PASS
If billed_amount > expected_charge: FLAG — OVERCHARGE → raise dispute
If billed_amount < expected_charge: FLAG — UNDERCHARGE → notify for review
If no tariff found for carrier + charge code + geo scope: FLAG — NO TARIFF ON FILE
```

> **Note:** Additional validation logic can be added at a later stage as edge cases are encountered in UAT and live operation.

---

#### 4d-vi. LSP Upload & Template

Once a rate card is finalised and reaches ACTIVE status, the LSP must have the facility to upload carrier tariff structures for event-triggered charges. This upload is separate from the main rate card lane pair CSV — it is a tariff upload scoped to a specific carrier, charge code, and geographic scope.

The tariff upload template must include:
- Carrier name / code
- Charge code
- Geographic scope type (ORIGIN_COUNTRY / DEST_COUNTRY / POL_UNLOCODE / POD_UNLOCODE)
- Geographic scope value (e.g., AU, AUMEL)
- Effective from / to dates
- Free days
- Currency
- Tier bands: one row per band with `band_from`, `band_to`, `rate_per_unit`, `uom`

> **Gap Check:** This upload facility does not currently exist. It needs to be designed and built as part of this scope. Confirm whether the carrier tariff tables (`carrier_tariffs`, `carrier_tariff_bands`) exist in the current schema or are net new.

---

## 5. Rate Card Structure & Header

### Rate Card Header Fields

| Field | Type | Description | Notes |
|-------|------|-------------|-------|
| `rate_card_id` | UUID PK | Unique identifier | Immutable |
| `rate_card_name` | TEXT | e.g., "DSV FCL SHA-MEL Contracted 2026" | LSP-defined |
| `rate_card_type` | ENUM | **CONTRACTED** or **SPOT** | Header-level only |
| `lsp_id` | UUID FK | LSP who owns the rate card | e.g., DSV, DP World |
| `customer_id` | UUID FK | Customer this card is issued to | e.g., Lovisa Holdings |
| `version_number` | INTEGER | Monotonically incrementing per lineage | v1 → v2 → v3 |
| `parent_rate_card_id` | UUID FK | Previous version in lineage | NULL for v1 |
| `status` | ENUM | DRAFT → PENDING_APPROVAL → ACTIVE → SUPERSEDED → EXPIRED | |
| `created_by` | UUID FK | LSP user who created it | |
| `submitted_at` | TIMESTAMPTZ | When submitted for approval | |
| `approved_at` | TIMESTAMPTZ | When customer completed approval | |
| `mca_id` | UUID FK | Governing Customer-LSP MCA | Commercial terms applied from MCA |

> **Note on parameters:** Contracted vs Spot is the only designation at rate card header level. All other parameters — carrier, validity, Incoterm, currency — are captured at lane pair and charge code line level. This keeps the header clean and parameters contextually accurate.

### Immutability Rule
> Once a rate card reaches **ACTIVE** status (customer approved), it is **immutable**. No field — rate amounts, UOM, validity dates — can be edited on that version. Any change creates a new version (v+1) which goes through the full approval lifecycle. The ACTIVE version remains live and operational during the approval process for the new version.

---

## 6. Rate Card Lifecycle

### Two Creation Pathways for LSPs
1. **Manual UI entry** — lane-by-lane in the Trizel interface
2. **Bulk CSV upload** — using a Trizel-standardised template

Both pathways converge at the same validation step. The CSV template must mirror the data model: one row per lane-charge combination, with columns for all four UNLOCODE points, charge code, UOM, rate amount, validity, and Incoterm.

### Lifecycle Steps

```
STEP 01          STEP 02          STEP 03          STEP 04          STEP 05
LSP Creates  →   Trizel       →   LSP          →   Customer     →   Rate Card
Draft            Validates        Submits          Reviews          ACTIVE

[LSP User]       [System]         [LSP User]       [Customer]       [System]
Status=DRAFT     Checks:          Status=           Approves /       Approved
No customer      - Valid UNLOCODEs PENDING_         Partially        lanes →
visibility       - Valid charge    APPROVAL         approves /       ACTIVE
                   codes          Locked from       Rejects lanes
                 - No duplicate    LSP edits
                   lane constraint
                 - Valid UOMs
                 - Date logic
                 - Mandatory fields
```

> **Gap Check:** Confirm both creation pathways are implemented. Confirm CSV validation errors are surfaced clearly to the LSP with row-level error detail.

---

### 6a. Lane-Level Approval **[NEW DESIGN REQUIREMENT]**

> **Current Gap:** Customers can currently only approve at rate card level — approve all or reject all. The required behaviour is **partial lane approval**: customer can approve individual lanes, with the rest of the card frozen. This requires design changes to the approval flow and data model.

#### Required Behaviour

| Scenario | What Happens | System Behaviour |
|----------|-------------|------------------|
| Customer approves a lane | Lane status → ACTIVE. Rates operative for that lane. | Other lanes in same rate card unaffected — each lane holds its own status independently. |
| Customer rejects a lane — prior approved version exists | New version of that lane is rejected. Lane falls back to last approved version automatically. | System reinstates `approved_version_ref` lane as ACTIVE. LSP notified. Rejected lane version discarded. |
| Customer rejects a lane — no prior version exists | Lane remains inactive. No fallback available. | Lane status = REJECTED. No rates apply until a revision is approved. LSP notified. |
| LSP revises a rejected lane | LSP edits only the rejected lane(s) and resubmits. Rest of rate card not touched. | System creates targeted resubmission scoped to rejected lanes only. Approved lanes remain frozen. Customer notified for revised lanes only. |

#### Data Model Change Required
- `lane_pairs.status` must be independently trackable per lane (currently may only be at rate card level — confirm)
- `lane_pairs.approved_version_ref` column required — stores UUID of the last successfully approved version of that lane
- Approval UI must support per-lane approve / reject actions with a summary diff view

---

## 7. Versioning Model

### Core Principle
**One new version per rate card** — not per lane pair. When a change is required (manual or via cascading template update), a new version (v+1) is created for the entire rate card. The previous version remains ACTIVE and operational until the new version is customer-approved.

### Validity Timeline

```
                                    Customer
         LSP creates v2             approves v2
         (Mar 1)                    (Apr 1)
              │                         │
──────────────┼─────────────────────────┼─────────────────────────────────▶ time
Jan 1         │Mar 1                    │Apr 1                 Jun 30    Dec 31

[v1 ACTIVE ───────────────────────────────────────────────────────]
                                         ↑ v1 validity_to auto-set to Apr 1
              [v2 PENDING ───────────────]
                                         [v2 ACTIVE ──────────────────────]
```

**Rule:** v1 remains ACTIVE and operational while v2 awaits approval. No double-billing gap or double-active period. System auto-adjusts validity_to on affected lane pairs.

### Versioning Scenarios

| Scenario | Version Behaviour | Validity Resolution |
|----------|------------------|---------------------|
| New version approved, overlaps with active version | Active → SUPERSEDED. New version → ACTIVE. | System auto-sets active version's `validity_to` on affected lanes to one day before new version's `validity_from`. |
| New version approved, future dates only (no overlap) | Active remains ACTIVE until natural expiry. New version activates from its `validity_from`. | Both versions active for different date ranges simultaneously. System selects correct version at query time based on shipment date. |
| Rate card expires (`validity_to` reached) | Status → EXPIRED automatically. | System flags shipments outside any active rate card validity. Pre-expiry alerts sent to customer and LSP (configurable days before). |

> **Gap Check:** Confirm `parent_rate_card_id` lineage chain is implemented. Confirm auto-validity adjustment logic on version overlap. Confirm pre-expiry alerting exists or is on the backlog.

---

## 8. Charge Templates & Cascading Rate Updates

### What is a Charge Template?
A Charge Template is a **reusable master record** maintained by an LSP, defining standard charge rates at a given geographic scope. Templates are not standalone rate cards — they are upstream masters from which charge lines are derived. When published, they cascade into all downstream rate cards that match the template's scope and validity.

### Template Scope Levels

| Scope Level | Example | Applies To |
|-------------|---------|------------|
| Country Level | `CN → AU` | All lanes from China to Australia |
| UNLOCODE Level | `CNSHA → AUMEL` | Specific port pair only |
| Origin Country + Any Destination | `CN → *` | All lanes originating in China |
| Any Origin + Destination Country | `* → AU` | All lanes destined for Australia |
| Charge Code Level (global) | Charge 1004 | All lanes across all geographies where charge 1004 appears |
| Any Combination | `CN → AU + charge 1004` | Fuel surcharge for China–Australia lanes only |

### Cascading Update Flow

```
STEP 01          STEP 02          STEP 03                STEP 04                STEP 05
LSP Updates  →   LSP          →   System Stages      →   Customer           →   Customer
Template         Publishes        New Versions            Notified               Approves

[LSP User]       [LSP User]       [System]               [System → Customer]    [Customer]
Edits charge     Explicit         Identifies all          Diff notification:     Lane-by-lane
rates in         publish          in-scope rate           - Which rate card       or full card
template         action           cards. Creates          - Which lanes          approval.
                 required.        v+1 per affected        - Which charge         Validity
                 NO auto-         rate card.              codes changed          overlap
                 apply.           Existing active         - Old vs new rate      auto-resolved.
                                  version untouched.      - Effective date
                                  Status=PENDING.         - Impact estimate
```

### Explicit Publish Rule
> Template updates do **NOT** auto-apply. The LSP must explicitly publish. Publication triggers the cascade — system stages new versions. **Customer approval is always required** before new rates take effect. A published update with no customer approval leaves the existing approved rate card in force.

### Customer Change Notification — Required Content
When a customer receives a rate change notification, the system must surface:
1. Rate card name and new version number
2. List of affected lanes
3. Per lane: list of changed charge codes with old rate, new rate, UOM, and effective date
4. Calculated financial impact estimate (delta × projected shipment volume where available)
5. Approval deadline (if applicable)

> This is not a generic "rates have changed" notification. It must be a **structured, actionable diff**.

> **Gap Check:** Confirm template scope table structure supports all six scope combinations. Confirm cascade logic correctly identifies in-scope rate cards. Confirm notification content includes old-vs-new rate diff, not just a generic alert.

---

## 9. Customer-LSP Master Commercial Agreement (MCA) **[NEW DESIGN REQUIREMENT]**

### What is the MCA Layer?
The MCA (Master Commercial Agreement — also referred to as SOP or MSA in industry) is a **single governing record per LSP–Customer pair**. It defines the commercial terms that apply across all rate cards between them. It is not a rate card — it is a meta-layer above rate cards. Its terms are inherited by all rate cards under it.

**Key design requirement:** Different charge codes within the same LSP-Customer relationship can carry different commercial attributes — e.g., ocean freight charges on 30-day payment terms and detention charges on 7-day payment terms. The MCA must support attribute assignment at charge code granularity.

---

### 9a. MCA Header Record

| Field | Type | Description |
|-------|------|-------------|
| `mca_id` | UUID PK | Unique MCA identifier |
| `lsp_id` | UUID FK | The LSP party |
| `customer_id` | UUID FK | The customer party |
| `agreement_name` | TEXT | e.g., "Lovisa–DSV MSA 2026" |
| `effective_from` | DATE | MCA start date |
| `effective_to` | DATE | MCA expiry (nullable for open-ended agreements) |
| `default_currency` | CHAR(3) | Default ISO currency for all rate cards under this MCA |
| `status` | ENUM | ACTIVE / SUSPENDED / EXPIRED |

---

### 9b. Configurable Commercial Attributes

Attributes are stored in a **key-value extension table**, not as hard-coded columns. Trizel admins can add new attribute types without code changes. Each attribute has a key, data type, default value, and scope (global to the MCA, or scoped to a specific charge code or category).

#### Pre-Configured Attribute Types

| Key | Attribute Name | Description | Scope |
|-----|---------------|-------------|-------|
| `PAY-TERMS` | Payment Terms | Net days from invoice date. Different values per charge code — e.g., Ocean Freight = 30 days, Detention = 7 days. | Per charge code or global |
| `CREDIT-DAYS` | Credit Days | Days of credit extended to customer. May differ from payment terms where dispute windows apply. | Global or per category |
| `CREDIT-LIMIT` | Credit Limit | Maximum outstanding balance (in default currency) before shipments are flagged. | Global per MCA |
| `DISPUTE-WIN` | Dispute Resolution Window | Days after invoice receipt within which customer must raise a dispute. | Global or per charge code |
| `MIN-CHARGE` | Minimum Charge Threshold | Minimum invoice value or per-charge floor. Applied during invoice validation. | Per charge code |
| `BILL-FREQ` | Billing Frequency | Per shipment, weekly, or monthly. Drives invoice validation scheduling. | Global or per segment |
| `INV-FORMAT` | Invoice Format Requirements | Customer's required invoice format — must include PO number, HBL reference etc. | Global per MCA |
| `LATE-PENALTY` | Late Payment Penalty | Percentage or fixed fee applied to overdue invoices. | Global or per charge code |
| `EARLY-DISC` | Early Payment Discount | Discount rate for early settlement — e.g., 2% if paid within 10 days of 30-day term. | Global or per category |
| `PAY-METHOD` | Preferred Payment Method | EFT, SWIFT, cheque etc. | Global per MCA |
| `INV-DEADLINE` | Invoice Submission Deadline | Days after triggering event (e.g., vessel departure) within which LSP must submit invoice. | Global or per charge code |
| `RATE-REVIEW` | Rate Review Frequency | Agreed review cadence — quarterly, semi-annual, annual. | Global per MCA |
| `SLA-RESP` | SLA Response Time | Hours within which LSP must respond to a rate query or dispute in Trizel. | Global per MCA |
| `ESC-CONTACT` | Escalation Contact | Named escalation contact at the LSP for unresolved disputes. | Global per MCA |
| `FREE-DAYS-DET` | Detention Free Days | Free days before detention charges commence. Referenced by shipment tracking module. | Per lane pair or global |
| `FREE-DAYS-DEM` | Demurrage Free Days | Free days at port before demurrage applies. Feeds shipment tracking detention risk view. | Per lane pair or global |
| `SURCHARGE-FREQ` | Surcharge Review Frequency | How often index-linked surcharges (fuel, BAF, CAF) are reviewed. | Per charge code or category |
| `COMM-CHANNEL` | Preferred Communication Channel | Customer's preferred channel for notifications: in-app, email, or both. | Global per MCA |

---

### 9c. Key-Value Table Schema

```sql
-- MCA attribute types — extensible by Trizel admin, no code change required
CREATE TABLE mca_attribute_types (
  attribute_key    TEXT          PRIMARY KEY,              -- e.g. 'PAY-TERMS', 'CREDIT-DAYS'
  display_name     TEXT          NOT NULL,
  description      TEXT,
  data_type        ENUM('TEXT','INTEGER','NUMERIC','BOOLEAN','DATE') NOT NULL,
  scope_type       ENUM('GLOBAL','PER_CHARGE_CODE','PER_SEGMENT','PER_LANE') NOT NULL DEFAULT 'GLOBAL',
  default_value    TEXT,                                   -- stored as text, cast on read by data_type
  is_active        BOOLEAN       DEFAULT true,
  created_at       TIMESTAMPTZ   DEFAULT now()
);

-- MCA attribute values — one row per MCA × attribute × optional scope reference
CREATE TABLE mca_attributes (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  mca_id           UUID          NOT NULL REFERENCES mcas(mca_id),
  attribute_key    TEXT          NOT NULL REFERENCES mca_attribute_types(attribute_key),
  scope_ref        TEXT,                                   -- charge_code value if scoped, NULL if global
  attribute_value  TEXT          NOT NULL,                 -- stored as text, application casts by data_type
  effective_from   DATE,
  effective_to     DATE,
  updated_at       TIMESTAMPTZ   DEFAULT now(),
  UNIQUE(mca_id, attribute_key, scope_ref, effective_from) -- prevent duplicate entries
);

-- Example: DSV–Lovisa MCA — 30-day terms globally, 7-day for detention (charge 1004)
-- Row 1: mca_id=X, attribute_key='PAY-TERMS', scope_ref=NULL,   attribute_value='30'
-- Row 2: mca_id=X, attribute_key='PAY-TERMS', scope_ref='1004', attribute_value='7'
```

---

## 10. System Extensibility Principles

> **Non-Negotiable Design Requirement:** Every reference list in the system is a database-backed table, not a hardcoded enum in application code. New charge codes, segments, categories, UOMs, lane parameters, Incoterms, and commercial attribute types must all be addable by a Trizel admin through the admin interface — without any code deployment.

| Extension Point | How Extended | Who | Impact on Existing Data |
|-----------------|-------------|-----|------------------------|
| New Charge Code | Admin adds row to `charge_codes` table. Assign segment, category, default UOM. | Trizel Admin | None. Existing rate cards unaffected. New code available immediately. |
| New Segment | Admin adds row to `segments` table. | Trizel Admin | None. Existing charge codes retain their segment. |
| New Category | Admin adds row to `charge_categories` table, linked to a segment. | Trizel Admin | None. Existing charge codes retain their category. |
| New UOM | Admin adds row to `uom_types` table with code, name, data type group, conversion factor. | Trizel Admin | None. New UOM available on all new charge lines. **Not applicable in Phase 1 — no new UOMs until additional transport modes are scoped.** |
| New MCA Attribute Type | Admin adds row to `mca_attribute_types` with key, data type, scope, and default. | Trizel Admin | None. Existing MCAs unaffected until attribute is set on them. |
| New UNLOCODE | Admin adds row to `unlocode_registry`. Country code auto-derived. | Trizel Admin | None. Immediately available for lane pair entry. |
| New Incoterm | Admin adds row to `incoterms` reference table. | Trizel Admin | None. Available on new lane pairs immediately. |
| Deprecate Charge Code | Set `is_active = false`. Soft delete. | Trizel Admin | Historical rate cards, invoices, shipments retain the code. Removed from active selection only. |

---

## 11. Cross-Module Relationships

### 11a. Rate Card ↔ Shipment Tracking

When a shipment is created, the system looks up the applicable active rate card by matching:
- Lane pair (origin → POL → POD → destination)
- Shipment date within lane validity
- Carrier
- Incoterm

The matched rate card drives:
- Expected cost calculation per charge code
- Detention risk view (using `FREE-DAYS-DET` and `FREE-DAYS-DEM` from the MCA)
- Rate card expiry alerts — flags when a shipment's delivery date extends beyond rate card validity

> **Gap Check:** Confirm rate card lookup logic in the shipment module uses all four matching parameters — a match on POL/POD alone is insufficient if carrier or Incoterm differs across active rate cards.

---

### 11b. Rate Card ↔ Invoice Validation

Every LSP invoice received is validated against the active rate card for that shipment's lane pair. The system checks:
- Each charge code on the invoice exists in the rate card for that lane
- The billed rate matches the contracted rate (within tolerance)
- The UOM matches
- Payment terms from MCA `PAY-TERMS` attribute applied per charge code
- Invoice submission deadline (`INV-DEADLINE` from MCA) is observed
- Discrepancies flagged for dispute within the `DISPUTE-WIN` window

**For event-triggered / tiered charges** (detention, demurrage, storage etc.) the validation follows the 8-step sequence defined in Section 4d-v — carrier lookup, geo scope resolution, milestone-derived trigger dates, free days calculation, tier band resolution, and billed vs expected comparison. See Section 4d-v for the full logic.

> **Gap Check (links to MCA):** Many of the invoice validation rules above depend on MCA attributes (`PAY-TERMS`, `DISPUTE-WIN`, `INV-DEADLINE`). Until the MCA layer is built (Section 9), these rules cannot be fully automated. Identify which invoice validation logic is currently hardcoded vs. rate-card-derived.

---

### 11c. Rate Card ↔ Spot Quote / RFQ

When a customer requests a spot quote or runs an RFQ:
- Spot quotes must reference valid charge codes from the same charge code library
- The same lane pair / UNLOCODE framework is used for geographic matching
- System compares spot quote total vs contracted rate card total, surfacing variance per charge code
- Spot rate cards use `rate_card_type = SPOT` — same lifecycle, typically shorter validity

> **Gap Check:** Confirm spot quotes are linked back to the charge code library and not using free-text charge descriptions. Free-text charge descriptions in spot quotes break invoice validation matching downstream.

---

## Summary: Confirmed Gaps to Log in Notion

The following items should be reviewed against the current build and logged to the Trizel Issues database (`2be9a113-20b6-815d-96dc-000b6d245ae4`) with priority levels:

| # | Gap Area | Section | Type | Priority |
|---|----------|---------|------|----------|
| 1 | Lane-level approval — per-lane approve/reject/fallback | 6a | New Design Requirement | High |
| 2 | `approved_version_ref` column on lane pairs for fallback | 6a | Schema change | High |
| 3 | Customer-LSP MCA layer — full design and build | 9 | New Design Requirement | High |
| 4 | `mca_attribute_types` and `mca_attributes` KV tables | 9c | Schema change | High |
| 5 | Invoice validation rules linked to MCA payment terms | 11b | Dependency on MCA | Medium |
| 6 | Segments/categories as DB-backed tables, not hardcoded enums | 3b | Architecture check | Medium |
| 7 | UOM reference table — admin-extensible, soft-delete support | 3c | Architecture check | Medium |
| 8 | `parent_rate_card_id` lineage chain and auto-validity overlap resolution | 7 | Schema/logic check | Medium |
| 9 | Charge template scope table — all six scope combinations | 8 | Feature check | Medium |
| 10 | Customer change notification as structured diff (not generic alert) | 8 | Feature enhancement | Medium |
| 11 | Pre-expiry alerting for rate cards approaching validity_to | 7 | Feature check | Low |
| 12 | CSV upload — row-level validation errors surfaced to LSP | 6 | UX check | Low |
| 13 | Spot quote charge codes linked to library (not free text) | 11c | Architecture check | Medium |
| 14 | PCT UOM — `pct_value` and `pct_base_charge_code` fields on lane charge lines | 4c | In development / schema change | High |
| 15 | LSP CSV upload template update to include PCT columns once built | 4c | Template / UX update | Medium |
| 16 | `is_tiered` and `tier_uom` fields on charge_codes table | 4d | Schema change | High |
| 17 | `carrier_tariffs` table — carrier + charge code + geo scope + free days | 4d | New table — design & build | High |
| 18 | `carrier_tariff_bands` table — tier band ranges and rates | 4d | New table — design & build | High |
| 19 | `event_trigger_types` reference table — extensible, milestone-linked | 4d | New table — design & build | High |
| 20 | Invoice validation logic for tiered charges — 8-step resolution sequence | 4d | New logic — design & build | High |
| 21 | LSP carrier tariff upload facility (separate from lane pair CSV) | 4d | New feature — design & build | High |

---

*Trizel · Malvin SCM Pty Ltd · Confidential · Rate Card Developer Brief v1.0 · April 2026*
