-- 015 · COM-02 / COM-03 · the rate catalogue · TRZ-COM lane (015-019, nerv/SESSIONS.md rule 5)
--
--   customer_rate_cards            sell side, the agreed card per customer + mode   docs/01 §9
--   customer_rate_lines            the rate line: charge code · lane · basis · window
--   vendor_rates                   buy side, per partner vendor                     docs/01 §10
--   partner_vendors                the partner network master (airlines, transporters, interbranch)
--   domestic_rate_weight_brackets  the weight slabs, shared by both sides
--
-- WHY THIS EXISTS. The Malvin -> Broekman proposal promises "charges auto-populate from the rate
-- card. No manual calculation", and the same for vendor buy rates. Until this migration an
-- operator typed every line of `lr_charge_lines` by hand (docs/15 rows 3 and 4: NOT STARTED).
--
-- WHY NOT THE PLATFORM'S RATE CARD. `public.rate_cards` + `rate_card_lane_pairs` +
-- `rate_card_charges` + `rate_card_weight_brackets` exist and were read line by line in
-- `docs/rate-card-delta-spec.md`. They are marketplace- and ocean-shaped: a card belongs to a
-- VENDOR account and is assigned to customer ACCOUNTS through a junction table, and every charge
-- hangs off a lane pair whose `port_of_loading_code`/`port_of_discharge_code` are NOT NULL on
-- every row, so a domestic wildcard lane cannot be expressed. Altering those columns would
-- corrupt every existing ocean row, and BLK-05 forbids altering platform tables at all. ADR-012
-- records the decision; `platform_rate_card_id` is the optional join for the day the two
-- catalogues converge, exactly as `charge_tax_attributes.platform_charge_code_id` is (ADR-011).
--
-- MONEY IS INTEGER PAISE (bigint) throughout, as migration 012 established. A percentage is
-- BASIS POINTS (1 % = 100 bp), as `gst.ts` already does, so no rate is ever a float.
--
-- Q-06 BOUNDARY. Nothing here decides which weight is authoritative for billing. The slab
-- columns match against whatever chargeable weight the SERVER resolves for the LR; the divisor
-- behind that number is the tenant's `volumetric_divisor.*` config (migration 004), never a
-- literal.

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'domestic_rate_basis' and n.nspname = 'public') then
    -- docs/01 §9 names PER_KG | PER_SHIPMENT | PER_HOUSE_BILL | PERCENTAGE. `slab` is the fifth:
    -- the rate is not on the line at all, it comes from the matching weight bracket. It is a
    -- BASIS, not a unit of measure: `units_of_measurement` answers "what is this measured in",
    -- this answers "how do I turn this rate into an amount" (delta spec §3.2).
    create type public.domestic_rate_basis as enum ('per_kg','per_shipment','per_house_bill','slab','percentage');
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- PARTNER NETWORK · the buy-side master (docs/01 §10, proposal module 4)
-- Categories are the four docs/01 §10 names plus `other`; `interbranch` is the one docs/01 adds
-- beyond the proposal's three (docs/15 row 4 · superset, harmless).
create table if not exists public.partner_vendors (
  id             uuid primary key default extensions.uuid_generate_v4(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  vendor_code    text not null,
  vendor_name    text not null,
  category       text not null,
  carrier_id     uuid references public.carriers(id),      -- set when the partner IS a platform carrier (airline)
  contact_email  text,
  contact_phone  text,
  gstin          text,
  is_active      boolean not null default true,
  notes          text,
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  last_modified  timestamptz not null default now(),
  unique (account_id, vendor_code),
  constraint partner_vendors_category check (category in ('airline','pickup_transport','delivery_transport','interbranch','other')),
  constraint partner_vendors_code_shape check (vendor_code = upper(vendor_code) and length(vendor_code) between 2 and 32)
);
comment on table public.partner_vendors is
  'COM-02 · the partner network (docs/01 §10): airlines, pickup and delivery transporters, interbranch providers. INTERNAL to the LSP; a customer must never reach it (CONF-07, REQ-SEC-04).';
create index if not exists partner_vendors_account_category_idx on public.partner_vendors (account_id, category, is_active);

alter table public.partner_vendors enable row level security;
create policy "partner_vendors_select_policy" on public.partner_vendors
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "partner_vendors_insert_policy" on public.partner_vendors
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "partner_vendors_update_policy" on public.partner_vendors
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "partner_vendors_delete_policy" on public.partner_vendors
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.partner_vendors to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- SELL SIDE · the card (docs/01 §9 step 1: "find active rate card matching customer + mode +
-- effective date"). The customer is a ROW in this tenant's customer list, not a separate
-- account: `customer_relationships` is what the whole domestic build bills to (house_records
-- .billing_customer_id, spend_authorisations.customer_id). The delta spec §3.1 recommended
-- `public.customers`; no such table exists anywhere in the export.
create table if not exists public.customer_rate_cards (
  id                    uuid primary key default extensions.uuid_generate_v4(),
  account_id            uuid not null references public.accounts(id) on delete cascade,
  customer_id           uuid not null references public.customer_relationships(id) on delete cascade,
  card_code             text not null,
  card_name             text not null,
  mode                  public.transport_mode not null,          -- per customer, per mode (docs/01 §9)
  currency              char(3) not null default 'INR',
  effective_from        date not null default current_date,
  effective_to          date,                                    -- null = open ended
  is_active             boolean not null default true,
  platform_rate_card_id uuid references public.rate_cards(id),    -- optional link, ADR-012
  approved_by           uuid references auth.users(id),
  approved_at           timestamptz,
  notes                 text,
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default now(),
  last_modified         timestamptz not null default now(),
  unique (account_id, card_code),
  constraint customer_rate_cards_inr_only check (currency = 'INR'),
  constraint customer_rate_cards_code_shape check (length(card_code) between 2 and 48),
  constraint customer_rate_cards_window check (effective_to is null or effective_to >= effective_from)
);
comment on table public.customer_rate_cards is
  'COM-03 · a customer''s agreed sell rates for one transport mode over one validity window (docs/01 §9). The customer sees this read-only in the portal; the buy side never appears on it.';
create index if not exists customer_rate_cards_account_customer_idx
  on public.customer_rate_cards (account_id, customer_id, mode, is_active, effective_from);

alter table public.customer_rate_cards enable row level security;
create policy "customer_rate_cards_select_policy" on public.customer_rate_cards
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_cards_insert_policy" on public.customer_rate_cards
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_cards_update_policy" on public.customer_rate_cards
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_cards_delete_policy" on public.customer_rate_cards
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.customer_rate_cards to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- SELL SIDE · the rate line. docs/01 §9: "charge code · origin · destination (either may be null
-- = applies to all) · weight slab · rate · unit · minimum charge · currency".
--
-- `charge_code` is TEXT and must exist in `charge_tax_attributes` for the account, exactly as
-- `lr_charge_lines.charge_code` does (migration 012 / ADR-011); the service refuses an unknown
-- code so a typo cannot reach an invoice. A null origin or destination is a WILDCARD, which is
-- the dimension `rate_card_lane_pairs` structurally cannot express (delta spec §3.3).
--
-- effective_from/effective_to are NULLABLE here and mean "inherit the card's window". The
-- resolver works on the INTERSECTION of card and line windows, so "narrower validity beats
-- wider" is decided on the window that actually applies.
create table if not exists public.customer_rate_lines (
  id                     uuid primary key default extensions.uuid_generate_v4(),
  account_id             uuid not null references public.accounts(id) on delete cascade,
  rate_card_id           uuid not null references public.customer_rate_cards(id) on delete cascade,
  charge_code            text not null,
  origin_location_id     uuid references public.locations(id),   -- null = applies to all origins
  destination_location_id uuid references public.locations(id),  -- null = applies to all destinations
  rate_basis             public.domestic_rate_basis not null,
  rate_paise             bigint,                                 -- paise per unit; null for slab / percentage
  percent_bp             int,                                    -- basis points; percentage only
  percent_of_charge_code text,                                   -- the charge this percentage is OF; percentage only
  minimum_charge_paise   bigint,                                 -- docs/01 §9 step 4: amount = MAX(qty x rate, minimum)
  effective_from         date,                                   -- null = inherit the card
  effective_to           date,
  is_active              boolean not null default true,
  notes                  text,
  created_by             uuid references auth.users(id),
  created_at             timestamptz not null default now(),
  last_modified          timestamptz not null default now(),
  constraint customer_rate_lines_code_shape check (charge_code = upper(charge_code) and length(charge_code) between 2 and 32),
  constraint customer_rate_lines_rate_nonneg check (rate_paise is null or rate_paise >= 0),
  constraint customer_rate_lines_minimum_nonneg check (minimum_charge_paise is null or minimum_charge_paise >= 0),
  constraint customer_rate_lines_percent_range check (percent_bp is null or (percent_bp >= 0 and percent_bp <= 100000)),
  constraint customer_rate_lines_window check (effective_to is null or effective_from is null or effective_to >= effective_from),
  -- one shape per basis: a money basis carries a rate, a slab carries none (the brackets do),
  -- a percentage carries basis points AND the charge code it is a percentage of.
  constraint customer_rate_lines_basis_shape check (
    (rate_basis in ('per_kg','per_shipment','per_house_bill')
       and rate_paise is not null and percent_bp is null and percent_of_charge_code is null)
    or (rate_basis = 'slab'
       and rate_paise is null and percent_bp is null and percent_of_charge_code is null)
    or (rate_basis = 'percentage'
       and rate_paise is null and percent_bp is not null and percent_of_charge_code is not null)
  )
);
comment on table public.customer_rate_lines is
  'COM-03 · one agreed sell rate: charge code x lane (null = wildcard) x basis x validity (docs/01 §9). Amounts are integer paise; a percentage is basis points.';
create index if not exists customer_rate_lines_account_card_idx
  on public.customer_rate_lines (account_id, rate_card_id, charge_code, is_active);
-- An EXACT duplicate (same card, code, lane and start date) is a data-entry error, not an
-- ambiguity for the resolver to report: refuse it at the source. The sentinel uuid stands in for
-- "wildcard" because null never equals null in a unique index.
create unique index if not exists customer_rate_lines_no_exact_duplicate
  on public.customer_rate_lines (
    rate_card_id, charge_code,
    coalesce(origin_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(destination_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(effective_from, '0001-01-01'::date));

alter table public.customer_rate_lines enable row level security;
create policy "customer_rate_lines_select_policy" on public.customer_rate_lines
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_lines_insert_policy" on public.customer_rate_lines
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_lines_update_policy" on public.customer_rate_lines
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_rate_lines_delete_policy" on public.customer_rate_lines
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.customer_rate_lines to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- BUY SIDE · vendor contracted rates with validity windows (docs/01 §10). No header table: a
-- vendor IS the grouping a buy rate belongs to, whereas a sell rate belongs to a CARD the
-- customer is shown as a document. `cost_code` is the value that lands on
-- `lr_cost_lines.cost_code` (migration 012), so a rate can only produce a cost line the cost
-- table already accepts.
--
-- HARD CONSTRAINT (docs/01 §10, CONF-07, REQ-SEC-04): everything in this table is internal to
-- Broekman and must never be reachable from a customer-facing path. Proven by
-- migrations/tests/com_buyside_confidentiality.test.sql and
-- packages/domain/tests/buySideConfidentiality.test.ts, not by intention.
create table if not exists public.vendor_rates (
  id                      uuid primary key default extensions.uuid_generate_v4(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  vendor_id               uuid not null references public.partner_vendors(id) on delete cascade,
  cost_code               text not null,
  mode                    public.transport_mode,                  -- null = every mode
  origin_location_id      uuid references public.locations(id),   -- null = wildcard
  destination_location_id uuid references public.locations(id),   -- null = wildcard
  rate_basis              public.domestic_rate_basis not null,
  rate_paise              bigint,
  percent_bp              int,
  percent_of_cost_code    text,
  minimum_charge_paise    bigint,
  currency                char(3) not null default 'INR',
  effective_from          date not null default current_date,
  effective_to            date,
  is_active               boolean not null default true,
  contract_reference      text,
  notes                   text,
  created_by              uuid references auth.users(id),
  created_at              timestamptz not null default now(),
  last_modified           timestamptz not null default now(),
  constraint vendor_rates_inr_only check (currency = 'INR'),
  constraint vendor_rates_cost_code check (cost_code in ('AIR_FREIGHT','PICKUP_TRANSPORT','DELIVERY_TRANSPORT','INTERBRANCH','HANDLING','OTHER')),
  constraint vendor_rates_rate_nonneg check (rate_paise is null or rate_paise >= 0),
  constraint vendor_rates_minimum_nonneg check (minimum_charge_paise is null or minimum_charge_paise >= 0),
  constraint vendor_rates_percent_range check (percent_bp is null or (percent_bp >= 0 and percent_bp <= 100000)),
  constraint vendor_rates_window check (effective_to is null or effective_to >= effective_from),
  constraint vendor_rates_basis_shape check (
    (rate_basis in ('per_kg','per_shipment','per_house_bill')
       and rate_paise is not null and percent_bp is null and percent_of_cost_code is null)
    or (rate_basis = 'slab'
       and rate_paise is null and percent_bp is null and percent_of_cost_code is null)
    or (rate_basis = 'percentage'
       and rate_paise is null and percent_bp is not null and percent_of_cost_code is not null)
  )
);
comment on table public.vendor_rates is
  'COM-04 · vendor contracted buy rates with validity windows (docs/01 §10). INTERNAL: buy-side information must never be exposed to customers (CONF-07, REQ-SEC-04).';
create index if not exists vendor_rates_account_cost_code_idx
  on public.vendor_rates (account_id, cost_code, vendor_id, is_active, effective_from);
-- Two partial indexes rather than one: `mode::text` is only STABLE, not IMMUTABLE, so a
-- coalesce over the enum cannot be indexed. Splitting on `mode is null` keeps the same rule
-- (an all-modes rate and a mode-specific rate are different rows) with immutable expressions.
create unique index if not exists vendor_rates_no_exact_duplicate
  on public.vendor_rates (
    vendor_id, cost_code, mode,
    coalesce(origin_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(destination_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    effective_from)
  where mode is not null;
create unique index if not exists vendor_rates_no_exact_duplicate_all_modes
  on public.vendor_rates (
    vendor_id, cost_code,
    coalesce(origin_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(destination_location_id, '00000000-0000-0000-0000-000000000000'::uuid),
    effective_from)
  where mode is null;

alter table public.vendor_rates enable row level security;
create policy "vendor_rates_select_policy" on public.vendor_rates
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vendor_rates_insert_policy" on public.vendor_rates
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vendor_rates_update_policy" on public.vendor_rates
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vendor_rates_delete_policy" on public.vendor_rates
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.vendor_rates to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- WEIGHT SLABS · one table, two possible parents (exactly one, enforced).
--
-- `public.rate_card_weight_brackets` already does this job for the platform and is the single
-- largest reuse win the delta spec found (§1.4) - but its `charge_id` is NOT NULL against
-- `rate_card_charges`, so re-pointing it at a domestic rate line means ALTERing a platform table
-- (BLK-05: forbidden). The spec explicitly allows minting the equivalent instead (§3.4).
--
-- INTERVALS ARE HALF-OPEN: a bracket matches when weight >= weight_from_kg and (weight_to_kg is
-- null or weight < weight_to_kg). IATA slab labels ("+45", "+100") mean "45 and above", so the
-- lower bound is inclusive; the upper bound must then be exclusive or 45.0 kg would match two
-- brackets. Two brackets that still overlap are an AMBIGUITY the resolver reports by name, never
-- a silent pick.
create table if not exists public.domestic_rate_weight_brackets (
  id                    uuid primary key default extensions.uuid_generate_v4(),
  account_id            uuid not null references public.accounts(id) on delete cascade,
  customer_rate_line_id uuid references public.customer_rate_lines(id) on delete cascade,
  vendor_rate_id        uuid references public.vendor_rates(id) on delete cascade,
  bracket_name          text,                                     -- 'MIN', '+45', '+100', '+250' ...
  weight_from_kg        numeric(10,3) not null,
  weight_to_kg          numeric(10,3),                            -- null = open-ended top slab
  rate_paise            bigint not null,                          -- paise per kg inside this slab
  minimum_charge_paise  bigint,                                   -- overrides the line's minimum when set
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  last_modified         timestamptz not null default now(),
  constraint domestic_rate_weight_brackets_one_parent
    check (num_nonnulls(customer_rate_line_id, vendor_rate_id) = 1),
  constraint domestic_rate_weight_brackets_range
    check (weight_from_kg >= 0 and (weight_to_kg is null or weight_to_kg > weight_from_kg)),
  constraint domestic_rate_weight_brackets_rate_nonneg check (rate_paise >= 0),
  constraint domestic_rate_weight_brackets_minimum_nonneg check (minimum_charge_paise is null or minimum_charge_paise >= 0)
);
comment on table public.domestic_rate_weight_brackets is
  'COM-03/COM-04 · weight slabs for a domestic sell rate line or a vendor buy rate (exactly one parent). Half-open intervals: [weight_from_kg, weight_to_kg).';
create index if not exists domestic_rate_weight_brackets_account_sell_idx
  on public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, weight_from_kg);
create index if not exists domestic_rate_weight_brackets_account_buy_idx
  on public.domestic_rate_weight_brackets (account_id, vendor_rate_id, weight_from_kg);

alter table public.domestic_rate_weight_brackets enable row level security;
create policy "domestic_rate_weight_brackets_select_policy" on public.domestic_rate_weight_brackets
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "domestic_rate_weight_brackets_insert_policy" on public.domestic_rate_weight_brackets
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "domestic_rate_weight_brackets_update_policy" on public.domestic_rate_weight_brackets
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "domestic_rate_weight_brackets_delete_policy" on public.domestic_rate_weight_brackets
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.domestic_rate_weight_brackets to authenticated, service_role;
