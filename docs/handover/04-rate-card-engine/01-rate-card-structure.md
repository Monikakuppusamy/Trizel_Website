# Rate Card Structure

## What Is a Rate Card?

A rate card defines agreed pricing between an LSP (Logistics Service Provider) or vendor and a shipper for logistics services across specific trade lanes. It is the "contract" that invoices are validated against.

A rate card contains:
- **Metadata** -- name, ID, effective dates, base currency, approval status
- **Lane pairs** -- specific origin-to-destination routes with container/transport details
- **Charges** -- individual pricing items (freight, handling, documentation) attached to each lane pair
- **Summaries** -- pre-calculated totals per lane pair for fast comparison

## Data Model

### Entity Relationship Diagram

```mermaid
erDiagram
    rate_cards ||--o{ rate_card_lane_pairs : "has many"
    rate_card_lane_pairs ||--o{ rate_card_charges : "has many"
    rate_card_lane_pairs ||--|| rate_card_summaries : "has one"
    rate_cards ||--o{ rate_card_customer_assignments : "assigned to"
    rate_card_customer_assignments }o--|| accounts : "customer"
    rate_card_charges }o--o| charge_codes : "references"
    rate_card_lane_pairs }o--o| carriers : "shipped by"
    rate_card_lane_pairs }o--o| transport_modes : "via"
    rate_card_lane_pairs }o--o| container_sizes : "sized"
    rate_card_lane_pairs }o--o| service_types : "typed"
    rate_cards }o--|| accounts : "owned by (account_id)"
    rate_cards }o--o| accounts : "created by (vendor_account_id)"
    rate_cards ||--o{ rate_card_approvals : "approval chain"
    rate_cards ||--o{ rate_card_comments : "discussion"
```

### `rate_cards` -- Main Entity

The top-level record. One rate card groups one or more lane pairs.

| Column | Type | Description |
|--------|------|-------------|
| `id` | uuid | Primary key |
| `account_id` | uuid | Owner account (shipper) |
| `vendor_account_id` | uuid | Vendor/LSP that created the rate card (nullable) |
| `rate_card_id` | varchar(100) | Human-readable ID (e.g., `LSP-MAERSK-20250113-001`) |
| `rate_card_name` | varchar(255) | Display name |
| `base_currency` | varchar(3) | Base currency for totals (default USD) |
| `carrier_id` | uuid | FK to global `carriers` table |
| `effective_from` | date | Start of validity |
| `effective_to` | date | End of validity |
| `is_active` | boolean | Soft-delete flag |
| `approval_status` | text | One of: `draft`, `submitted`, `approved`, `rejected`, `revision_requested` |
| `submitted_at` | timestamptz | When submitted for approval |
| `approved_at` | timestamptz | When final approval was granted |
| `approval_notes` | text | Notes from approvers |
| `vendor_relationship_id` | uuid | FK to `vendor_relationships` |
| `version_number` | integer | Version counter (starts at 1) |
| `parent_rate_card_id` | uuid | Self-referential FK for version chains |
| `is_latest_version` | boolean | Whether this is the current version |
| `supplier_code` | varchar | Vendor's internal supplier code |
| `forwarder_name` | varchar | Forwarder display name |

**Unique constraint**: `(account_id, rate_card_id)` -- each human-readable ID is unique within an account.

**Schema file**: `apps/web/supabase/schemas/50-inaudit-core.sql` (original), evolved via migrations.

### `rate_card_lane_pairs` -- Service Scope-Based Lanes

Each lane pair represents a specific route with container and transport details. The `service_scope` enum determines which location fields are required.

| Column | Type | Description |
|--------|------|-------------|
| `id` | uuid | Primary key |
| `account_id` | uuid | Owner account |
| `rate_card_id` | uuid | FK to parent rate card |
| `service_scope` | enum | `DOOR_TO_DOOR`, `DOOR_TO_PORT`, `PORT_TO_PORT`, `PORT_TO_DOOR` |
| `origin_location_code` | varchar(10) | UNLOCODE for origin city/location |
| `port_of_loading_code` | varchar(10) | UNLOCODE for POL (always required) |
| `port_of_discharge_code` | varchar(10) | UNLOCODE for POD (always required) |
| `delivery_location_code` | varchar(10) | UNLOCODE for delivery location |
| `carrier_id` | uuid | FK to `carriers` |
| `service_type_id` | uuid | FK to `service_types` |
| `transport_mode_id` | uuid | FK to `transport_modes` |
| `container_type_id` | uuid | FK to `container_types` |
| `container_size_id` | uuid | FK to `container_sizes` |
| `effective_from` | date | Lane-level effective start |
| `effective_to` | date | Lane-level effective end |
| `lane_valid_from` | date | Lane validity start (for precedence selection) |
| `lane_valid_to` | date | Lane validity end (for precedence selection) |
| `lane_type` | text | `spot` or `regular` (affects precedence) |
| `transit_time_days` | integer | Expected transit time |
| `is_active` | boolean | Soft-delete flag |

**Schema file**: `apps/web/supabase/migrations/20250619120000_rate_card_schema_redesign.sql`

#### Service Scope Location Requirements

```mermaid
graph LR
    subgraph DOOR_TO_DOOR
        A1[Origin] --> A2[POL] --> A3[POD] --> A4[Delivery]
    end
    subgraph DOOR_TO_PORT
        B1[Origin] --> B2[POL] --> B3[POD]
    end
    subgraph PORT_TO_PORT
        C1[POL] --> C2[POD]
    end
    subgraph PORT_TO_DOOR
        D1[POL] --> D2[POD] --> D3[Delivery]
    end
```

| Service Scope | Origin Required | POL Required | POD Required | Delivery Required |
|---------------|:-:|:-:|:-:|:-:|
| DOOR_TO_DOOR | Yes | Yes | Yes | Yes |
| DOOR_TO_PORT | Yes | Yes | Yes | No |
| PORT_TO_PORT | No | Yes | Yes | No |
| PORT_TO_DOOR | No | Yes | Yes | Yes |

These constraints are enforced via database CHECK constraints on the `rate_card_lane_pairs` table.

### `rate_card_charges` -- Per Lane Pair Pricing

Each charge is a single pricing line item attached to a specific lane pair.

| Column | Type | Description |
|--------|------|-------------|
| `id` | uuid | Primary key |
| `account_id` | uuid | Owner account |
| `lane_pair_id` | uuid | FK to `rate_card_lane_pairs` |
| `charge_code_id` | uuid | FK to `charge_codes` master data |
| `charge_name` | varchar(100) | Display name (custom or from code) |
| `charge_amount` | decimal(12,2) | Amount in charge currency |
| `charge_currency` | varchar(3) | Currency of this charge |
| `charge_segment` | varchar(10) | `ORG`, `PTP`, `DEST`, or `MGMT` |
| `exchange_rate_to_base` | decimal(10,6) | Conversion rate to base currency |
| `base_currency_amount` | decimal(12,2) | Amount in rate card base currency |
| `minimum_charge` | decimal(12,2) | Floor amount |
| `maximum_charge` | decimal(12,2) | Ceiling amount |
| `apply_per_container` | boolean | Whether charge applies per container |
| `is_active` | boolean | Soft-delete flag |
| `is_mandatory` | boolean | Whether charge is always applied |
| `unit_of_measurement_id` | uuid | FK to `units_of_measurement` |

**Schema file**: `apps/web/supabase/migrations/20250619120000_rate_card_schema_redesign.sql`

### `rate_card_summaries` -- Pre-Calculated Totals

One summary per lane pair, auto-updated via triggers when charges change.

| Column | Type | Description |
|--------|------|-------------|
| `lane_pair_id` | uuid | FK to lane pair (unique) |
| `origin_charges_total` | decimal(12,2) | Sum of ORG segment charges |
| `ptp_charges_total` | decimal(12,2) | Sum of PTP segment charges |
| `destination_charges_total` | decimal(12,2) | Sum of DEST segment charges |
| `management_charges_total` | decimal(12,2) | Sum of MGMT segment charges |
| `grand_total_amount` | decimal(12,2) | Grand total in base currency |
| `base_currency` | varchar(3) | Currency of totals |
| `total_charges_count` | integer | Number of active charges |

### `charge_codes` -- Master Reference Data

Global lookup table for standardized charge codes.

| Column | Type | Description |
|--------|------|-------------|
| `charge_code` | integer | Numeric code (e.g., 1001, 1002) |
| `charge_name` | varchar(255) | e.g., "Cargo Rehandling" |
| `charge_display_name` | varchar(300) | e.g., "1001 - Cargo Rehandling" |
| `segment` | varchar(10) | ORG, PTP, DEST, or MGMT |
| `category` | varchar(100) | e.g., "Handling and Storage" |
| `sub_category` | varchar(200) | More specific categorization |
| `unit_of_measurement` | varchar(10) | M3, CNT, %, EA, DAY, HRS, DOC, KG |
| `is_active` | boolean | Whether code is currently in use |

**Schema file**: `apps/web/supabase/migrations/20250617120006_charge_codes_schema.sql`

### `rate_card_customer_assignments` -- Shipper Mapping

Maps rate cards to specific shipper/customer accounts. Created when an LSP assigns their rate card to one or more customers.

| Column | Type | Description |
|--------|------|-------------|
| `rate_card_id` | uuid | FK to rate card |
| `customer_account_id` | uuid | FK to shipper account |
| `assigned_by` | uuid | User who made the assignment |
| `is_active` | boolean | Whether assignment is active |

**Unique constraint**: `(rate_card_id, customer_account_id)`.

**Schema file**: `apps/web/supabase/migrations/20250714000000_consolidated_lsp_account_management.sql`

## Charge Segments

Charges are classified into four segments representing where in the logistics chain they apply:

| Segment | Code | Description | Typical Charges |
|---------|------|-------------|-----------------|
| Origin | `ORG` | Charges at the origin location | Terminal handling origin (THC), inland transport pickup, warehouse handling |
| Port-to-Port | `PTP` | Freight charges between ports | Ocean freight, BAF (bunker adjustment), CAF (currency adjustment), PSS (peak season surcharge) |
| Destination | `DEST` | Charges at the destination | Terminal handling destination, customs clearance, delivery, local transport |
| Management | `MGMT` | Administrative/overhead | Documentation fees, admin charges, insurance, broker fees |

## Transport Modes

Defined as a PostgreSQL enum `public.transport_mode`:

| Value | Description |
|-------|-------------|
| `air` | Air freight |
| `sea` | Sea freight (most common) |
| `road` | Road transport / trucking |
| `rail` | Rail transport |
| `multimodal` | Combination of transport modes |

## Container Types and Sizes

Container types are defined in the `container_types` table and sizes in `container_sizes`.

Common sizes: `20GP` (20-foot standard), `40GP` (40-foot standard), `40HC` (40-foot high cube), `45HC`, `20RE` (reefer).

Container types enum: `fcl` (Full Container Load), `lcl` (Less-than Container Load), `air_cargo`, `break_bulk`, `ro_ro`.

## RLS Policies

All rate card tables use `has_role_on_account(account_id)` for standard CRUD policies, ensuring users can only access rate cards belonging to their team accounts. The `rate_card_customer_assignments` table has additional policies allowing:

- LSPs to manage assignments for rate cards they own (via `vendor_account_id`)
- Customers to view assignments where they are the `customer_account_id`

## Supporting Tables

| Table | Purpose |
|-------|---------|
| `vendor_charge_code_mappings` | Maps vendor-specific charge codes to Trizel charge codes |
| `vendor_relationships` | Links shipper accounts to their LSP/vendor accounts |
| `rate_matching_rules` | Per-account and per-vendor tolerance configuration |
| `exchange_rates` | Currency exchange rates for multi-currency validation |
| `rate_card_approvals` | Individual approval records in the approval chain |
| `rate_card_comments` | Discussion thread on rate cards between vendor and shipper |
