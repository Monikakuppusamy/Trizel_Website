# Rate Card Delta Spec · domestic air vs. the existing schema

**Task:** AT-COM-007 (COM-03) · **Status:** BUILD-READY · **Author:** NERV atomic task, 22 Aug 2026
**Method:** every table below was read directly out of `trizel-ai-develop/apps/web/supabase/migrations/`
(574 files). Nothing here is inferred from documentation · file + line is cited for every claim.
Requirement source: `01-requirement-baseline.md` §9 (rate cards, sell side).

---

## 1. What exists today · the real schema, not the client's proposed DDL

The client's Appendix A DDL named `rate_cards` and `rate_card_lines` as two tables. **Neither
matches what is actually deployed.** The live schema is four tables plus two reference tables,
built and rebuilt across at least six migrations between 17 Jun 2025 and 8 Jul 2025. Read them in
this order to understand the shape.

### 1.1 `rate_cards` · the header

Base definition: `20250616120000_inaudit_schema.sql:209-233`. Substantially reshaped by the
redesign migration below.

```sql
create table if not exists public.rate_cards (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    rate_card_id varchar(50) not null,            -- human-readable code
    -- ... demurrage/detention day fields, comments, unique(account_id, rate_card_id)
);
```

Columns added later, all confirmed present via `ALTER TABLE public.rate_cards ADD COLUMN`
statements (file:line):

| Column | Added in | Purpose |
|---|---|---|
| `rate_card_name`, `effective_from`, `effective_to`, `is_active`, `base_currency` | `20250619120000_rate_card_schema_redesign.sql:42-46` | Core header fields doc `01` §9 needs |
| `transport_mode_id` | `20250713120000_rate_card_transport_mode_phase1.sql:18` | Mode scoping |
| `version_number`, `parent_rate_card_id`, `version_reason`, `is_active` | `20250711000000_consolidated_notification_approval_system.sql:583-607` | Versioning chain |
| `is_latest_version`, `version_notes` | `20250715000002_add_is_latest_version_column.sql:11-19` | Versioning |
| `vendor_name`, `approval_metadata`, `approval_type`, `submitted_at`, `created_by` | `20250715000000_consolidated_rate_card_submission_fixes.sql:21-57` | Approval workflow |
| `vendor_account_id`, `vendor_relationship_id`, `approval_status`, `supplier_code` | `20250708130001_link_rate_cards_to_vendors.sql` | See §3.1 · this is the marketplace pattern |

RLS: `alter table public.rate_cards enable row level security` ·
`20250627120003_fix_production_security_issues.sql:48`. Four-verb policies exist (grepped,
present in the export) but were not the acceptance target for this task; the isolation convention
doc covers the pattern generically.

**`rate_card_id`, `is_active`, `effective_from`/`effective_to`** together satisfy "find active rate
card matching customer + mode + effective date" from doc `01` §9 step 1 · mode via
`transport_mode_id`, effective-window via the two date columns · **except the customer part**. See
§3.1.

### 1.2 `rate_card_lane_pairs` · origin/destination, ocean-shaped

`20250619120000_rate_card_schema_redesign.sql:55-119`. This table replaced an earlier, simpler
lane-pair-on-`rate_cards` design in the same migration (the migration literally drops
`rate_card_lane_pairs` and recreates it · line 25).

```sql
CREATE TABLE public.rate_card_lane_pairs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    service_scope public.service_scope NOT NULL,   -- DOOR_TO_DOOR | DOOR_TO_PORT | PORT_TO_PORT | PORT_TO_DOOR
    origin_location_code VARCHAR(10),               -- nullable ONLY for PORT_TO_* scopes
    port_of_loading_code VARCHAR(10) NOT NULL,       -- always required
    port_of_discharge_code VARCHAR(10) NOT NULL,     -- always required
    delivery_location_code VARCHAR(10),              -- nullable ONLY for *_TO_PORT scopes
    carrier_id UUID REFERENCES public.carriers(id),
    service_type_id UUID REFERENCES public.service_types(id),
    transport_mode_id UUID REFERENCES public.transport_modes(id),
    container_type_id UUID REFERENCES public.container_types(id),
    container_size_id UUID REFERENCES public.container_sizes(id),
    effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
    effective_to DATE,
    -- + 4 CHECK constraints enforcing the DOOR_TO_DOOR/PORT_TO_PORT nullability rules
    -- + transit_time_days, demurrage/detention days, is_active, notes, audit fields
);
```

**This table is unambiguously ocean freight shaped.** `port_of_loading_code` and
`port_of_discharge_code` are `NOT NULL` on every row, regardless of scope · there is no
service-scope value that makes both nullable. `container_type_id`/`container_size_id` exist because
ocean rate cards price by container. The four `CHECK` constraints encode POL/POD/origin/delivery
logic that has no domestic-air equivalent (no port of loading exists for a road pickup).

### 1.3 `rate_card_charges` · the charge/rate line

`20250619120000_rate_card_schema_redesign.sql:121-163`. This is the closest existing analogue to
the client's proposed `rate_card_lines`.

```sql
CREATE TABLE public.rate_card_charges (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    lane_pair_id UUID NOT NULL REFERENCES public.rate_card_lane_pairs(id) ON DELETE CASCADE,
    charge_code_id UUID REFERENCES public.charge_codes(id),   -- added later, see below
    charge_name VARCHAR(100) NOT NULL,
    charge_amount DECIMAL(12,2) NOT NULL,
    charge_currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    unit_of_measurement_id UUID REFERENCES public.units_of_measurement(id),
    charge_segment VARCHAR(10) NOT NULL,          -- ORG, PTP, DEST, MGMT
    minimum_charge DECIMAL(12,2),
    maximum_charge DECIMAL(12,2),
    apply_per_container BOOLEAN DEFAULT true,      -- ocean-specific default
    is_active BOOLEAN DEFAULT true,
    -- + exchange_rate_to_base, base_currency_amount, is_mandatory, sort_order, audit fields
);
```

`charge_code_id` was added afterward:
`20250708130001_link_rate_cards_to_vendors.sql:16-17` (`ALTER TABLE public.rate_card_charges ADD
COLUMN IF NOT EXISTS charge_code_id uuid REFERENCES public.charge_codes(id)`).

**Every charge line hangs off `lane_pair_id`, not off the rate card directly.** There is no
way to have an origin/destination-agnostic charge (a flat handling fee that applies regardless of
route) without first creating a lane pair row to hang it from.

### 1.4 `rate_card_weight_brackets` · the actual weight-slab engine

`20250708130001_link_rate_cards_to_vendors.sql:57-108`. **This is the single largest reuse win in
the whole schema** · it already does exactly what doc `01` §9 asks for, for one dimension.

```sql
CREATE TABLE IF NOT EXISTS public.rate_card_weight_brackets (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  charge_id uuid NOT NULL REFERENCES public.rate_card_charges(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  weight_from numeric(10,2) NOT NULL,
  weight_to numeric(10,2),                 -- NULL = unlimited (open-ended top slab)
  rate_per_unit numeric(12,4) NOT NULL,
  minimum_charge numeric(12,2),
  bracket_name varchar(50),                -- e.g. 'MIN', '+45', '+100', '+250', '+500', '+1000'
  is_active boolean DEFAULT true,
  CONSTRAINT valid_weight_range CHECK (weight_from >= 0 AND (weight_to IS NULL OR weight_to > weight_from))
);
```

RLS enabled (`:94`), four policies present but **named `weight_brackets_select` /
`weight_brackets_insert` / `weight_brackets_update` / `weight_brackets_delete`** (`:97-106`) ·
**not** the `<table>_<verb>_policy` naming convention (`rate_card_weight_brackets_select_policy`
etc.) that every other table in the export uses. Flagged as a pre-existing deviation, not
something this task fixes.

Indexes: `idx_weight_brackets_charge` on `(charge_id)` and `idx_weight_brackets_account` on
`(account_id)` · two single-column indexes, not one composite `(account_id, charge_id)`. See
`isolation-convention.md` §3 for the tenant-leading-index rule this doesn't quite follow.

### 1.5 `weight_breaks` · a different table, do not confuse the two

`20250713120000_rate_card_transport_mode_phase1.sql:37-53`. Named almost identically to §1.4 but
**structurally unrelated**:

```sql
CREATE TABLE IF NOT EXISTS public.weight_breaks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    break_name VARCHAR(50) NOT NULL,     -- e.g. 'MIN', '+45', '+100'
    weight_kg DECIMAL(10,2),
    display_order INTEGER
    -- NO account_id
);
```

This is **global reference data** · a lookup list of standard IATA-style breakpoint labels, with
a single `USING (true)` read policy (`:50-52`). It is not a per-account weight-slab pricing table;
`rate_card_weight_brackets` (§1.4) is that table, and it already carries `account_id`,
`weight_from`/`weight_to` and `rate_per_unit` directly rather than pointing at this lookup. Doc `05`
§6.1 cites `weight_breaks` as the "largest reuse win" · the win is real, but it is
`rate_card_weight_brackets` that does the pricing work; `weight_breaks` is at most a label source
for a UI dropdown. **Do not build new pricing logic against `weight_breaks` · it has no rate, no
minimum charge, and no tenant scope.**

### 1.6 Global reference tables the rate line depends on

- `charge_codes` · `20250617120006_charge_codes_schema.sql:6-24`. Global (no `account_id`),
  columns `charge_code`, `charge_name`, `unit_of_measurement` (a free-text string, not an FK ·
  see §3.2), `segment` (ORG/PTP/DEST/MGMT), `category`. No SAC column, no disbursement flag · doc
  `05` §5 already lists this as a separate EXTEND item for the GST work in Migration 4, not part
  of this delta.
- `units_of_measurement` · `20250624120000_uom_management_schema.sql:47-63`. Global, seeded
  values are physical/counting units (`KG`, `TEU`, `CBM`, `PCS`, `DAY`, `PCT`) · see §3.2, this is
  not the same concept as a rate-application basis.

---

## 2. Coverage matrix · doc `01` §9 rate-line dimensions

Doc `01` §9: *"Rate line dimensions: charge code · origin · destination (either may be null =
applies to all) · weight slab (`min_weight`/`max_weight`) · rate · unit (`PER_KG` |
`PER_SHIPMENT` | `PER_HOUSE_BILL` | `PERCENTAGE`) · minimum charge · currency."*

| Dimension | Status | Evidence |
|---|---|---|
| Charge code | **EXISTS** | `rate_card_charges.charge_code_id` → `charge_codes.id`, `20250708130001:16-17` |
| Origin | **EXTEND** | `rate_card_lane_pairs.origin_location_code` exists but is only nullable for two of four `service_scope` values, and always requires a lane-pair row to exist first (§1.2, §3.1) |
| Destination | **EXTEND** | Same table, `delivery_location_code` · same constraint problem |
| Weight slab (min/max) | **EXISTS** | `rate_card_weight_brackets.weight_from`/`weight_to`, `20250708130001:66-67` · open-ended top slab already supported via nullable `weight_to` |
| Rate | **EXISTS** | `rate_card_weight_brackets.rate_per_unit` (weight-based) or `rate_card_charges.charge_amount` (flat), same file / `20250619120000:139` |
| Unit (`PER_KG`\|`PER_SHIPMENT`\|`PER_HOUSE_BILL`\|`PERCENTAGE`) | **NEW** | `rate_card_charges.unit_of_measurement_id` points at a physical-unit catalogue (`KG`, `TEU`, `PCT`…), not a rate-application-basis enum · see §3.2 |
| Minimum charge | **EXISTS** | Both `rate_card_charges.minimum_charge` and `rate_card_weight_brackets.minimum_charge`, `20250619120000:145` and `20250708130001:69` |
| Currency | **EXISTS** | `rate_card_charges.charge_currency` + `exchange_rate_to_base`, `20250619120000:135-138` |

**Net: 5 of 8 dimensions exist and are directly reusable. 2 need extension (origin/destination
wildcard semantics). 1 is genuinely new (rate-application-basis enum).**

---

## 3. The delta · what domestic-air must ADD

### 3.1 Customer linkage · NEW, and the most consequential gap

**There is no `customer_id` column on `rate_cards`, anywhere in the export**, confirmed by
grepping every `ALTER TABLE public.rate_cards ADD COLUMN` statement (§1.1 table · none add a
customer FK) and by the absence of any `public.customers` table at all
(`grep -rn "create table.*public.customers"` returns nothing).

Instead, the existing pattern is a **marketplace model**: a rate card belongs to a vendor account
(`rate_cards.vendor_account_id`, `20250731132641_fix_vendor_account_join_issue.sql:26`) · an LSP
selling into the platform · and is explicitly assigned to one or more customer *accounts* via a
junction table:

```sql
-- 20250714000000_consolidated_lsp_account_management.sql:160-170
CREATE TABLE IF NOT EXISTS public.rate_card_customer_assignments (
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    customer_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    ...
);
```

That model assumes each customer is itself a Trizel tenant (`accounts` row) shopping across
multiple LSPs. **Broekman's requirement is the opposite shape**: one tenant (Broekman), with many
customers who are *data rows*, not separate logins · doc `05` §7 defines Customer as "the
commercial entity receiving Broekman's service," described entirely by fields (GSTIN, PAN, billing
address), with no suggestion any customer needs its own `account_id`.

**This is a schema decision, not one of the blocked client questions (`Q-04`…`Q-12`) · it is safe
to recommend here:** domestic air needs a plain `customer_id uuid references public.customers(id)`
on `rate_cards` (or on a new domestic-scoped rate card table · see §3.4), evaluated within
Broekman's own `account_id`. It should **not** reuse `rate_card_customer_assignments`, which
answers a different question (cross-tenant marketplace visibility) than "which of my own customers
does this rate apply to."

### 3.2 Rate-application-basis enum · NEW

`unit_of_measurement_id` on `rate_card_charges` points at `units_of_measurement`, a catalogue of
physical/counting units · `KG`, `TEU`, `CBM`, `PCS`, `DAY`, `PCT` (seed data,
`20250624120000_uom_management_schema.sql:132-169`). None of those rows mean what doc `01` §9's
`PER_KG` / `PER_SHIPMENT` / `PER_HOUSE_BILL` / `PERCENTAGE` mean: a **rate basis** (how the amount
is computed · per kilogram of chargeable weight, once per shipment, once per house bill, or as a
percentage of another charge), not a unit of physical quantity. `KG` the UOM answers "what is this
number measured in"; `PER_KG` the rate basis answers "how do I turn this rate into an amount."
Conflating them would mean asking "is `KG` a valid rate basis" and getting no principled answer.

**Add:**

```sql
create type public.domestic_rate_basis as enum ('per_kg', 'per_shipment', 'per_house_bill', 'percentage');
```

...as a new column on the domestic rate-line table (§3.4), independent of `unit_of_measurement_id`.

### 3.3 Origin/destination · EXTEND, not reuse `rate_card_lane_pairs` directly

`rate_card_lane_pairs` cannot represent a domestic wildcard lane (both origin and destination
null = applies everywhere) because `port_of_loading_code` and `port_of_discharge_code` are
`NOT NULL` unconditionally (§1.2). Retrofitting nullability onto those two columns would corrupt
every existing ocean lane-pair's meaning (a null POL/POD on an ocean row has no sensible
interpretation). **Do not alter `rate_card_lane_pairs`.**

The correct move is a domestic-scoped lane/route representation (new table or new nullable
columns on a new domestic rate-line table, per §3.4) where `origin_location_id` and
`destination_location_id` are both genuinely nullable, using the existing `locations` table
(doc `05` §6.1 · domestic airports already fit `locations.location_code varchar(10)`, no new
reference table needed for the location side).

### 3.4 Recommended shape · one new table, reusing everything else

```sql
-- NEW
create table public.domestic_rate_card_lines (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    rate_card_id uuid references public.rate_cards(id) on delete cascade not null,   -- REUSE
    customer_id uuid references public.customers(id),                                -- NEW, see 3.1 (nullable = card-wide, if a card is ever not customer-specific)
    charge_code_id uuid references public.charge_codes(id) not null,                  -- REUSE
    origin_location_id uuid references public.locations(id),                          -- NEW, nullable = wildcard
    destination_location_id uuid references public.locations(id),                     -- NEW, nullable = wildcard
    rate_basis public.domestic_rate_basis not null,                                   -- NEW, see 3.2
    rate numeric(12,4) not null,
    minimum_charge numeric(12,2),                                                     -- REUSE the concept
    currency_id uuid references public.currencies(id) not null,                       -- REUSE
    effective_from date not null default current_date,                                -- REUSE the concept
    effective_to date,
    is_active boolean default true,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null
);
-- weight slabs: REUSE rate_card_weight_brackets, re-pointed at this table's rows via a new
-- nullable FK (rate_card_weight_brackets.domestic_rate_card_line_id), OR mint an equivalent
-- domestic_weight_brackets table if attaching to two parents proves awkward in practice ·
-- an implementation choice for the build task, not this spec.
```

Full RLS (four-verb template, tenant-leading indexes) per `isolation-convention.md`. This is one
new table plus one new enum, not a parallel schema · `rate_cards` (header, versioning, approval
workflow), `charge_codes` (catalogue), `currencies`, `locations`, and the weight-bracket mechanism
all carry over unchanged.

---

## 4. Boundary

**`Q-06` (weight authority) and its billing corollary are NOT encoded here.** §3.4's
`rate_card_weight_brackets` reuse matches slabs against "chargeable weight" as an input, but which
weight source (driver-captured actual vs. airline-confirmed) produces that number is Q-06,
unresolved in doc `05` §6.7. This delta spec is agnostic to that answer · the rating mechanism
consumes whatever `chargeable_weight` value the LR eventually resolves to, computed elsewhere.

**`Q-04`/`Q-05` (LR grain, LR↔master-shipment cardinality)** do not touch rate cards at all and
are out of scope for this document.
