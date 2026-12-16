-- 012 · FIN-01/FIN-02/FIN-03 inputs · the money on an LR
--   lr_charge_lines  sell side (what the customer is billed)      docs/01 §9, §11, §13.2
--   lr_cost_lines    buy side  (what Broekman pays vendors)        docs/01 §10, §11
--
-- Amounts are INTEGER PAISE (bigint). A rupee figure on screen is amount_paise / 100. Rates are
-- paise per unit; quantity is numeric (kg to 3 dp, or 1 for per-shipment charges). No float
-- money anywhere in the chain: invoice tax is computed on these integers with gst.ts basis points.
--
-- The SAC and disbursement flag are SNAPSHOTTED onto the charge line from charge_tax_attributes
-- when the line is added (so GP, which excludes disbursements, reads the line alone). The GST
-- RATE is resolved at invoice generation, not here: the rate in force when the invoice is raised
-- is the one that applies.
--
-- Cost lines are internal to the LSP (docs/01 §10 hard constraint, CONF-07). They share the
-- tenant's RLS like every other table; the customer projection (ADR-007, TRZ-PORTAL lane) must
-- never select from this table.
--
-- ASM-04 (docs/14): a cost line that arrives after the LR is invoiced is flagged is_late and the
-- service restates GP with a GP_RESTATED event. No provision is raised (gp.late_cost_policy).

create table if not exists public.lr_charge_lines (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid not null references public.house_records(id) on delete cascade,
  line_no          int not null,
  charge_code      text not null,                      -- must exist in charge_tax_attributes for the account
  description      text not null,
  sac_code         text,                               -- snapshot from charge_tax_attributes; null for a disbursement
  is_disbursement  boolean not null default false,     -- snapshot; excluded from GP revenue (docs/01 §11)
  quantity         numeric(12,3) not null default 1,
  unit             text not null default 'SHIPMENT',   -- KG | SHIPMENT | PIECE | DOC | HOUR | OTHER
  rate_paise       bigint not null,
  amount_paise     bigint not null,
  currency         char(3) not null default 'INR',
  is_auto_rated    boolean not null default false,     -- docs/01 §9 step 5
  override_reason  text,                               -- docs/01 §9 step 6: an override must be logged
  rate_source      text,                               -- e.g. 'seed', 'manual', later 'rate_card:<id>@v<n>'
  created_by       uuid references auth.users(id),
  created_at       timestamptz not null default now(),
  last_modified    timestamptz not null default now(),
  unique (house_record_id, line_no),
  constraint lr_charge_lines_quantity_positive check (quantity > 0),
  constraint lr_charge_lines_rate_nonneg check (rate_paise >= 0),
  constraint lr_charge_lines_amount_nonneg check (amount_paise >= 0),
  constraint lr_charge_lines_inr_only check (currency = 'INR'),   -- Phase 1A is domestic
  constraint lr_charge_lines_unit check (unit in ('KG','SHIPMENT','PIECE','DOC','HOUR','OTHER')),
  constraint lr_charge_lines_disbursement_no_sac check (not is_disbursement or sac_code is null)
);
comment on table public.lr_charge_lines is
  'Sell-side charge lines of an LR in integer paise (docs/01 §9/§11/§13.2). SAC + disbursement flag snapshotted from charge_tax_attributes; GST rate applied at invoice time.';
create index if not exists lr_charge_lines_account_lr_idx on public.lr_charge_lines (account_id, house_record_id, line_no);

alter table public.lr_charge_lines enable row level security;
create policy "lr_charge_lines_select_policy" on public.lr_charge_lines
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_charge_lines_insert_policy" on public.lr_charge_lines
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_charge_lines_update_policy" on public.lr_charge_lines
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_charge_lines_delete_policy" on public.lr_charge_lines
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.lr_charge_lines to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.lr_cost_lines (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid not null references public.house_records(id) on delete cascade,
  line_no          int not null,
  cost_code        text not null,                      -- AIR_FREIGHT | PICKUP_TRANSPORT | DELIVERY_TRANSPORT | INTERBRANCH | HANDLING | OTHER
  description      text not null,
  quantity         numeric(12,3) not null default 1,
  unit             text not null default 'SHIPMENT',
  rate_paise       bigint not null,
  amount_paise     bigint not null,
  currency         char(3) not null default 'INR',
  carrier_id       uuid references public.carriers(id),   -- airline, when the vendor is a carrier
  vendor_name      text,                                  -- transporter / provider (no domestic vendor master yet: AT-COM-012)
  vendor_reference text,                                  -- vendor bill / AWB reference
  incurred_on      date,
  is_late          boolean not null default false,        -- ASM-04: arrived after the LR was invoiced
  created_by       uuid references auth.users(id),
  created_at       timestamptz not null default now(),
  last_modified    timestamptz not null default now(),
  unique (house_record_id, line_no),
  constraint lr_cost_lines_quantity_positive check (quantity > 0),
  constraint lr_cost_lines_rate_nonneg check (rate_paise >= 0),
  constraint lr_cost_lines_amount_nonneg check (amount_paise >= 0),
  constraint lr_cost_lines_inr_only check (currency = 'INR'),
  constraint lr_cost_lines_unit check (unit in ('KG','SHIPMENT','PIECE','DOC','HOUR','OTHER')),
  constraint lr_cost_lines_code check (cost_code in ('AIR_FREIGHT','PICKUP_TRANSPORT','DELIVERY_TRANSPORT','INTERBRANCH','HANDLING','OTHER'))
);
comment on table public.lr_cost_lines is
  'Buy-side cost lines of an LR in integer paise (docs/01 §10/§11). INTERNAL to the LSP: never reachable from the customer projection (CONF-07). is_late marks ASM-04 restatements.';
create index if not exists lr_cost_lines_account_lr_idx on public.lr_cost_lines (account_id, house_record_id, line_no);

alter table public.lr_cost_lines enable row level security;
create policy "lr_cost_lines_select_policy" on public.lr_cost_lines
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_cost_lines_insert_policy" on public.lr_cost_lines
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_cost_lines_update_policy" on public.lr_cost_lines
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_cost_lines_delete_policy" on public.lr_cost_lines
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.lr_cost_lines to authenticated, service_role;
