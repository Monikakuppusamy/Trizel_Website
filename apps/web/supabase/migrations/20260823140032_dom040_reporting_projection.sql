-- TRZ-RPT · 040 · the reporting projection (RPT-01, AT-WEBQ-009)
--
-- WHY A PROJECTION AT ALL. docs/06 §6.2 and the incident in docs/03 §8 decide this, not preference:
-- a report is a wide, multi-join, date-ranged scan, and that is exactly the query shape that went
-- quadratic under RLS on the live platform (commit 479012b5) and then FAILED SILENTLY — an empty
-- result set, not an error. Reports therefore read a purpose-built, pre-joined, pre-summed read
-- model, and never an operational table. `20260823140035_dom043_report_touching_guard.sql` turns that
-- sentence into a test that fails when someone breaks it.
--
--     domain_events → rpt_consume_events() (041) → these tables → the 13 report views (042)
--
-- ── What is different from the PORTAL projection (034) ──────────────────────────────────────────
-- 034 exists to keep a CUSTOMER away from the LSP's data, so it has exactly one writer and no
-- write grant at all. This projection is the LSP's own staff reading the LSP's own numbers: the
-- reader and the writer are the same tenant. So it takes the ordinary four-policy template from
-- docs/isolation-convention.md §2 verbatim, on the ordinary `account_id`, and the projector (041)
-- runs SECURITY INVOKER as the operator's session with RLS in force. There is no privilege
-- crossing here to defend, and inventing a definer function would create one where none is needed.
--
-- ── Isolation ───────────────────────────────────────────────────────────────────────────────────
-- `account_id` is the LSP's account (the tenant that carried the shipment), never the customer's.
-- Every table: four policies, grants to authenticated + service_role, and a cross-tenant pgTAP
-- assertion in migrations/tests/rpt_reports.test.sql that a second LSP account sees zero rows in
-- every one of the 13 reports.
--
-- ── No FK into an operational table ─────────────────────────────────────────────────────────────
-- `source_*` columns are plain uuids, for ADR-007's reason: PostgREST embeds declared relationships
-- automatically, so a declared FK is a query path whether or not anyone writes it. Referential
-- integrity to the source is the projector's job, which is the normal contract for a read model.
-- The only FK on these tables is to public.accounts, which the isolation convention requires verbatim.
--
-- ── Indexes ─────────────────────────────────────────────────────────────────────────────────────
-- docs/03 §8 lesson 1, applied from day zero: every high-volume table gets a deliberate
-- (account_id, <date>, id) index rather than paging on an unsortable uuid primary key.
--
-- ── Money ───────────────────────────────────────────────────────────────────────────────────────
-- Integer paise throughout, exactly as the invoice chain (012/013) established after
-- `5708 + 1000.44 = 6708.4400000000005`. Percentages are numeric and nullable: GP% at zero revenue
-- is undefined, never 0 and never Infinity (packages/domain/src/grossProfit.ts is the authority).
--
-- ── RANGE ORDER (nerv/SESSIONS.md rule 9) ───────────────────────────────────────────────────────
-- This file creates TABLES only and references no operational column at migration time, so it
-- applies from empty whatever 050+ adds later. The projector (041) reads house_records.picked_up_at
-- (migration 050) and is a FUNCTION for that reason: a plpgsql body resolves at CALL time. The same
-- reference inside a view is what cost migration 022 a clean-room run.

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · SHIPMENT FACTS · one row per LR
--     Feeds: Booking, DSR, Shipment, POD Pending, Shipment Profile, Gross Profit, Customer Revenue.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_shipment_facts (
  id                        uuid primary key default extensions.uuid_generate_v4(),
  account_id                uuid not null references public.accounts(id) on delete cascade,
  source_house_record_id    uuid not null,                    -- no FK, by design

  -- identity
  lr_number                 text not null,
  lr_date                   date,
  pickup_date               date,
  source_created_at         timestamptz not null,
  created_date_ist          date not null,                    -- IST calendar day the LR was created

  -- where it came from (the booking request, when there was one)
  booking_id                uuid,                             -- no FK, by design
  booking_source            text,                             -- 'portal' | 'ops' | null
  booking_status            text,
  booking_requested_at      timestamptz,
  po_number                 text,                             -- the customer's PO quoted on the booking

  -- who it is for
  customer_id               uuid,                             -- customer_relationships.id; no FK, by design
  customer_code             text,
  customer_name             text,

  -- what it is
  mode                      text not null,
  payment_mode              text,
  status                    text not null,
  is_open                   boolean not null default true,    -- not yet closed
  consignor_name            text,
  consignee_name            text,
  commodity                 text,

  -- route
  origin_code               text,
  origin_city               text,
  origin_state              text,
  destination_code          text,
  destination_city          text,
  destination_state         text,
  route                     text,                             -- 'MAA-BOM' when both codes are known

  -- the flight it rides
  master_shipment_id        uuid,                             -- no FK, by design
  mawb_number               text,
  flight_number             text,
  mawb_assigned_at          timestamptz,
  etd                       timestamptz,
  atd                       timestamptz,
  eta                       timestamptz,
  ata                       timestamptz,

  -- cargo
  declared_pieces           integer,
  gross_weight_declared     numeric(12,3),
  gross_weight_actual       numeric(12,3),
  airport_weight            numeric(12,3),
  airline_confirmed_weight  numeric(12,3),
  volumetric_weight         numeric(12,3),
  chargeable_weight         numeric(12,3),

  -- the customer's own references, carried through for the DSR (docs/01 §14.1)
  customer_invoice_refs     text[] not null default '{}',
  e_way_bill_numbers        text[] not null default '{}',

  -- milestones
  picked_up_at              timestamptz,
  delivered_at              timestamptz,
  pod_received_at           timestamptz,
  recipient_name            text,
  closed_at                 timestamptz,
  pod_pending               boolean not null default false,   -- delivered, no POD yet
  pod_pending_hours         numeric(10,2),                    -- as at projection time

  -- money (integer paise; grossProfit.ts is the definition of every one of these)
  revenue_paise             bigint not null default 0,        -- non-disbursement charge lines
  disbursement_paise        bigint not null default 0,        -- pass-through, excluded from revenue
  cost_paise                bigint not null default 0,
  gross_profit_paise        bigint not null default 0,
  gross_profit_pct          numeric(8,4),                     -- null at zero revenue, never 0, never Infinity
  charge_line_count         integer not null default 0,
  cost_line_count           integer not null default 0,

  -- billing
  invoice_id                uuid,                             -- no FK, by design
  invoice_number            text,
  invoice_date              date,
  invoice_status            text,                             -- draft | issued | cancelled | null
  invoice_kind              text,                             -- individual | consolidated | null
  is_invoiced               boolean not null default false,

  -- the pre-alert on its master
  pre_alert_reference       text,
  pre_alert_status          text,
  pre_alert_sent_at         timestamptz,

  -- activity
  last_event_type           text,
  last_event_at             timestamptz,
  activity_date_ist         date,
  period_month              date,                             -- first day of the LR's month, for trends

  projected_at              timestamptz not null default now(),
  constraint rpt_shipment_facts_source_uq unique (account_id, source_house_record_id),
  constraint rpt_shipment_facts_gp_ties check (gross_profit_paise = revenue_paise - cost_paise)
);
comment on table public.rpt_shipment_facts is
  'RPT-01 · reporting projection at LR grain. Read model: reports read this, never house_records (docs/06 §6.2, docs/03 §8). Written only by public.rpt_project_shipment (041).';

create index if not exists rpt_shipment_facts_account_created_idx on public.rpt_shipment_facts (account_id, created_date_ist, id);
create index if not exists rpt_shipment_facts_account_lrdate_idx  on public.rpt_shipment_facts (account_id, lr_date, id);
create index if not exists rpt_shipment_facts_account_cust_idx    on public.rpt_shipment_facts (account_id, customer_id, lr_date);
create index if not exists rpt_shipment_facts_account_status_idx  on public.rpt_shipment_facts (account_id, status, lr_date);
create index if not exists rpt_shipment_facts_account_period_idx  on public.rpt_shipment_facts (account_id, period_month, customer_id);
create index if not exists rpt_shipment_facts_account_pod_idx     on public.rpt_shipment_facts (account_id, pod_pending, delivered_at);
create unique index if not exists rpt_shipment_facts_account_lr_uq on public.rpt_shipment_facts (account_id, lr_number);

alter table public.rpt_shipment_facts enable row level security;
create policy "rpt_shipment_facts_select_policy" on public.rpt_shipment_facts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_shipment_facts_insert_policy" on public.rpt_shipment_facts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_shipment_facts_update_policy" on public.rpt_shipment_facts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_shipment_facts_delete_policy" on public.rpt_shipment_facts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_shipment_facts to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · INVOICE FACTS · one row per customer invoice
--     Feeds: Invoice Submission, Outstanding, Customer Billing, Consolidated Invoice, PO Utilisation.
--
--     SUBMISSION AND PAYMENT COME FROM FIN-10, WHICH NOW EXISTS. When this file was written the
--     client scope §15.1 tracker had no owner, so submission_status was derived from
--     customer_invoices.status alone (draft→PENDING, issued→SUBMITTED, cancelled→CANCELLED),
--     COURIERED and PAID were unreachable, and paid_paise was always 0 — named here as the swap
--     point so the arithmetic would already be right on the day a payment record appeared.
--     Wave 5 (TRZ-FIN2) built it and this is that swap, made exactly where it was promised:
--       submission_status  public.provision_submission_status(), from the recorded act in
--                          public.provision_entries (018), the credit notes (017) and the receipts.
--                          All six values are reachable; CREDITED is the one the client's own
--                          vocabulary lacked, because it had no credit note.
--       paid_paise         sum of public.invoice_receipts, receipts less reversals. Partial payment
--                          is several rows, so a half-paid invoice ages on what is still owed.
--       credited_paise     issued credit notes against the invoice, which reduce what is owed
--                          without reducing what was billed.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_invoice_facts (
  id                          uuid primary key default extensions.uuid_generate_v4(),
  account_id                  uuid not null references public.accounts(id) on delete cascade,
  source_customer_invoice_id  uuid not null,                  -- no FK, by design

  invoice_number              text,
  invoice_date                date,
  financial_year              text,
  kind                        text not null,                  -- individual | consolidated
  status                      text not null,                  -- draft | issued | cancelled

  customer_id                 uuid,
  customer_code               text,
  customer_name               text,

  period_start                date,
  period_end                  date,
  origin_state                text,
  destination_state           text,
  place_of_supply             text,
  gst_type                    text,

  taxable_paise               bigint not null default 0,
  disbursement_paise          bigint not null default 0,
  cgst_paise                  bigint not null default 0,
  sgst_paise                  bigint not null default 0,
  igst_paise                  bigint not null default 0,
  total_tax_paise             bigint not null default 0,
  grand_total_paise           bigint not null default 0,

  spend_authorisation_id      uuid,                            -- no FK, by design
  po_reference                text,

  lr_count                    integer not null default 0,
  lr_numbers                  text[] not null default '{}',

  -- submission tracking · FIN-10 (migration 018) is the source. Until wave 5 built it these five
  -- columns were derived from the invoice status alone, courier_date and payment_date were always
  -- null and paid_paise was always 0. They are now read from public.provision_entries and
  -- public.invoice_receipts, and CREDITED joins the vocabulary because credit notes (017) exist:
  -- an invoice reversed in full is not PAID, is not PENDING, and must not be chased.
  submission_state            text,                            -- pending | submitted | couriered (the RECORDED act)
  submission_status           text not null,                   -- PENDING | SUBMITTED | COURIERED | PAID | CREDITED | CANCELLED
  submission_date             date,
  courier_date                date,
  payment_date                date,                            -- the date the balance reached zero
  due_date                    date,                            -- invoice_date + ar.credit_days
  credited_paise              bigint not null default 0,       -- issued credit notes against this invoice
  paid_paise                  bigint not null default 0,       -- receipts less reversals
  outstanding_paise           bigint not null default 0,
  days_outstanding            integer,
  ageing_bucket               text,                            -- 0-30 | 31-60 | 61-90 | 90+ | not-issued

  issued_at                   timestamptz,
  cancelled_at                timestamptz,
  source_created_at           timestamptz not null,
  report_date                 date not null,                   -- invoice_date when issued, else the created IST day
  period_month                date,
  projected_at                timestamptz not null default now(),
  constraint rpt_invoice_facts_source_uq unique (account_id, source_customer_invoice_id),
  constraint rpt_invoice_facts_totals_tie check (
    total_tax_paise = cgst_paise + sgst_paise + igst_paise
    and grand_total_paise = taxable_paise + disbursement_paise + total_tax_paise),
  -- an invoice that has not been issued owes nothing, whatever its face value says; everything
  -- else must tie, net of credit notes and receipts, and never below zero
  constraint rpt_invoice_facts_outstanding_tie check (
    case when status <> 'issued' then outstanding_paise = 0
         else outstanding_paise = greatest(0, grand_total_paise - credited_paise - paid_paise) end),
  constraint rpt_invoice_facts_submission_vocab check (
    submission_status in ('PENDING','SUBMITTED','COURIERED','PAID','CREDITED','CANCELLED'))
);
comment on table public.rpt_invoice_facts is
  'RPT-01 · reporting projection at customer-invoice grain. submission_status is computed by public.provision_submission_status() from the tracker (018), the credit notes (017) and the receipts; every one of its six values is reachable.';

create index if not exists rpt_invoice_facts_account_date_idx  on public.rpt_invoice_facts (account_id, report_date, id);
create index if not exists rpt_invoice_facts_account_cust_idx  on public.rpt_invoice_facts (account_id, customer_id, report_date);
create index if not exists rpt_invoice_facts_account_stat_idx  on public.rpt_invoice_facts (account_id, submission_status, report_date);
create index if not exists rpt_invoice_facts_account_po_idx    on public.rpt_invoice_facts (account_id, spend_authorisation_id);

alter table public.rpt_invoice_facts enable row level security;
create policy "rpt_invoice_facts_select_policy" on public.rpt_invoice_facts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_facts_insert_policy" on public.rpt_invoice_facts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_facts_update_policy" on public.rpt_invoice_facts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_facts_delete_policy" on public.rpt_invoice_facts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_invoice_facts to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · INVOICE × LR FACTS · the multi-LR breakdown a consolidated invoice needs
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_invoice_lr_facts (
  id                          uuid primary key default extensions.uuid_generate_v4(),
  account_id                  uuid not null references public.accounts(id) on delete cascade,
  source_customer_invoice_id  uuid not null,                  -- no FK, by design
  source_house_record_id      uuid not null,                  -- no FK, by design

  invoice_number              text,
  invoice_date                date,
  invoice_kind                text not null,
  invoice_status              text not null,
  customer_id                 uuid,
  customer_code               text,
  customer_name               text,

  lr_number                   text not null,
  lr_date                     date,
  mode                        text,
  route                       text,
  origin_code                 text,
  destination_code            text,
  consignor_name              text,
  consignee_name              text,
  declared_pieces             integer,
  chargeable_weight           numeric(12,3),

  taxable_paise               bigint not null default 0,
  disbursement_paise          bigint not null default 0,
  tax_paise                   bigint not null default 0,
  line_total_paise            bigint not null default 0,

  report_date                 date not null,
  period_month                date,
  projected_at                timestamptz not null default now(),
  constraint rpt_invoice_lr_facts_uq unique (account_id, source_customer_invoice_id, source_house_record_id)
);
comment on table public.rpt_invoice_lr_facts is
  'RPT-01 · one row per (invoice, LR) pair. The Consolidated Invoice report is a header from rpt_invoice_facts plus these lines.';

create index if not exists rpt_invoice_lr_facts_account_date_idx on public.rpt_invoice_lr_facts (account_id, report_date, id);
create index if not exists rpt_invoice_lr_facts_account_inv_idx  on public.rpt_invoice_lr_facts (account_id, source_customer_invoice_id);

alter table public.rpt_invoice_lr_facts enable row level security;
create policy "rpt_invoice_lr_facts_select_policy" on public.rpt_invoice_lr_facts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_lr_facts_insert_policy" on public.rpt_invoice_lr_facts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_lr_facts_update_policy" on public.rpt_invoice_lr_facts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_invoice_lr_facts_delete_policy" on public.rpt_invoice_lr_facts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_invoice_lr_facts to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 4 · COST FACTS · one row per LR cost line
--     Feeds: Transporter Cost ("cost per vendor per mode and route", client scope §19.3).
--     BUY-SIDE, CONF-07: these rows are LSP-internal. account_id is the LSP's, the customer holds no
--     role on it, and nothing in the customer portal (034) reads this table. The negative proof is
--     migrations/tests/com_buyside_confidentiality.test.sql extended in rpt_reports.test.sql.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_cost_facts (
  id                        uuid primary key default extensions.uuid_generate_v4(),
  account_id                uuid not null references public.accounts(id) on delete cascade,
  source_lr_cost_line_id    uuid not null,                    -- no FK, by design
  source_house_record_id    uuid not null,                    -- no FK, by design

  lr_number                 text not null,
  lr_date                   date,
  customer_id               uuid,
  customer_code             text,
  customer_name             text,

  vendor_id                 uuid,                             -- no FK, by design
  vendor_code               text,
  vendor_name               text,                             -- the transporter/airline actually paid
  vendor_category           text,
  carrier_name              text,

  cost_code                 text not null,
  description               text,
  mode                      text,
  origin_code               text,
  destination_code          text,
  route                     text,

  quantity                  numeric(12,3),
  unit                      text,
  rate_paise                bigint,
  amount_paise              bigint not null default 0,
  rate_source               text,
  is_late                   boolean not null default false,
  incurred_on               date,

  report_date               date not null,                    -- incurred_on when known, else the LR date
  period_month              date,
  projected_at              timestamptz not null default now(),
  constraint rpt_cost_facts_source_uq unique (account_id, source_lr_cost_line_id)
);
comment on table public.rpt_cost_facts is
  'RPT-01 · reporting projection at cost-line grain (buy side, CONF-07 · LSP-internal). Feeds the Transporter Cost report.';

create index if not exists rpt_cost_facts_account_date_idx   on public.rpt_cost_facts (account_id, report_date, id);
create index if not exists rpt_cost_facts_account_vendor_idx on public.rpt_cost_facts (account_id, vendor_name, report_date);
create index if not exists rpt_cost_facts_account_lr_idx     on public.rpt_cost_facts (account_id, source_house_record_id);

alter table public.rpt_cost_facts enable row level security;
create policy "rpt_cost_facts_select_policy" on public.rpt_cost_facts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_cost_facts_insert_policy" on public.rpt_cost_facts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_cost_facts_update_policy" on public.rpt_cost_facts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_cost_facts_delete_policy" on public.rpt_cost_facts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_cost_facts to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 5 · PO FACTS · one row per blanket purchase order (spend authorisation)
--     Feeds: PO Utilisation. Consumed is the sum of the append-only spend_drawdown_ledger (014),
--     never a stored balance — the ledger is the authority and this row is its cache.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_po_facts (
  id                            uuid primary key default extensions.uuid_generate_v4(),
  account_id                    uuid not null references public.accounts(id) on delete cascade,
  source_spend_authorisation_id uuid not null,                -- no FK, by design

  po_number                     text not null,
  customer_id                   uuid,
  customer_code                 text,
  customer_name                 text,

  authorised_paise              bigint not null default 0,
  consumed_paise                bigint not null default 0,
  remaining_paise               bigint not null default 0,
  utilisation_pct               numeric(8,4),                 -- null when authorised is zero
  alert_threshold_pct           integer,
  threshold_reached             boolean not null default false,

  status                        text not null,
  effective_date                date,
  expiry_date                   date,

  drawdown_count                integer not null default 0,
  invoice_count                 integer not null default 0,
  last_drawdown_at              timestamptz,

  report_date                   date not null,                -- effective_date, else the created IST day
  period_month                  date,
  projected_at                  timestamptz not null default now(),
  constraint rpt_po_facts_source_uq unique (account_id, source_spend_authorisation_id),
  constraint rpt_po_facts_remaining_tie check (remaining_paise = authorised_paise - consumed_paise)
);
comment on table public.rpt_po_facts is
  'RPT-01 · reporting projection at PO grain. consumed_paise is the sum of the append-only spend_drawdown_ledger (014); this row is a cache of that ledger, never a second source of truth.';

create index if not exists rpt_po_facts_account_date_idx on public.rpt_po_facts (account_id, report_date, id);
create index if not exists rpt_po_facts_account_cust_idx on public.rpt_po_facts (account_id, customer_id);

alter table public.rpt_po_facts enable row level security;
create policy "rpt_po_facts_select_policy" on public.rpt_po_facts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_po_facts_insert_policy" on public.rpt_po_facts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_po_facts_update_policy" on public.rpt_po_facts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_po_facts_delete_policy" on public.rpt_po_facts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_po_facts to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 6 · PROJECTOR STATE · the cursor over domain_events, per tenant
--     One row per account. `last_event_id` is where rpt_consume_events() (041) resumes. A report
--     that is stale is a visible fact (projected_at, lag_events), not a silent one — the docs/03 §8
--     lesson was that the failure mode of a reporting query is silence.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_projection_state (
  account_id            uuid primary key references public.accounts(id) on delete cascade,
  last_event_id         bigint not null default 0,
  last_full_refresh_at  timestamptz,
  last_incremental_at   timestamptz,
  shipment_rows         integer not null default 0,
  invoice_rows          integer not null default 0,
  invoice_lr_rows       integer not null default 0,
  cost_rows             integer not null default 0,
  po_rows               integer not null default 0,
  last_error            text,
  last_modified         timestamptz not null default now()
);
comment on table public.rpt_projection_state is
  'RPT-01 · per-tenant projector cursor over public.domain_events. AT-WEBQ-009: the projection is event-driven, not a nightly truncate.';

alter table public.rpt_projection_state enable row level security;
create policy "rpt_projection_state_select_policy" on public.rpt_projection_state
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_projection_state_insert_policy" on public.rpt_projection_state
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_projection_state_update_policy" on public.rpt_projection_state
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "rpt_projection_state_delete_policy" on public.rpt_projection_state
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on public.rpt_projection_state to authenticated, service_role;

-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 7 · THE REPORT CATALOGUE · software metadata, not tenant data
--     The 13 reports the proposal names, with the filter each one actually supports. It is a
--     registry in the sense nerv/SESSIONS.md rule 10 asks for: the report index screen, the API
--     dispatcher and the touching-guard all read this ONE list instead of each keeping their own.
--     No account_id: this describes the software, like `weight_breaks` describes physics
--     (docs/isolation-convention.md §5). RLS is on with a read-to-everyone policy so the RLS
--     coverage audit finds a policy, and there is no write policy at all — rows come from 042.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.rpt_report_catalogue (
  report_key      text primary key,
  title           text not null,
  category        text not null check (category in ('operational','financial','management')),
  sort_order      integer not null,
  view_name       text not null,                  -- the projection view this report reads
  grain           text not null,
  summary         text not null,
  source_note     text not null,                  -- where the definition came from, and what was assumed
  filters         text[] not null default '{}',   -- canonical filter keys this report supports
  group_by_keys   text[] not null default '{}',   -- roll-up dimensions, where the report offers them
  measure_columns text[] not null default '{}',   -- columns to render with tabular numerals
  -- The subset of measure_columns that may legitimately be ADDED UP into a footer. Not every number
  -- in a report is additive, and a footer that sums the wrong one is a wrong number presented with
  -- authority: an age in days, a utilisation percentage, a per-group DISTINCT count (the transporter
  -- report's shipment_count) and a value repeated on every line of the same invoice all break under
  -- a sum. Stated per report rather than guessed from the column name.
  total_columns   text[] not null default '{}',
  mono_columns    text[] not null default '{}',   -- identifiers to render in JetBrains Mono
  default_order   text not null,
  created_at      timestamptz not null default now()
);
comment on table public.rpt_report_catalogue is
  'RPT-01 · the 13 reports named in the Malvin → Broekman proposal (Aug 2026) §4.1, with field lists from the client scope §19. Software metadata, deliberately not tenant-scoped.';

alter table public.rpt_report_catalogue enable row level security;
create policy "rpt_report_catalogue_select_policy" on public.rpt_report_catalogue
  for select using (true);
grant select on public.rpt_report_catalogue to authenticated, service_role;
