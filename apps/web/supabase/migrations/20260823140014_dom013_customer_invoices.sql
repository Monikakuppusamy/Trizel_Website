-- 013 · FIN-07 / FIN-08 · customer (AR) invoices
--   customer_invoices         header: individual (one LR) or consolidated (many LRs of one customer, one period)
--   customer_invoice_lines    one row per charge line, tax split per line (docs/01 §13, docs/05 §6.4)
--   invoice_lr_links          which LRs an invoice covers; an LR is on at most one live invoice
--   invoice_number_counters   per account + Indian financial year; the number is assigned at ISSUE
--
-- The platform's public.invoices is AP email-extraction (docs/04 CONF-01) and is untouched.
-- Money is integer paise throughout (see 012). Tax per line is computed by the domain service
-- through determineGst (gst.ts) from the LR's origin/destination state (docs/01 §13.1); the
-- header stores the resulting gst_type and the route it was decided on.
--
-- Lifecycle: draft (generated from LR data, numberless) -> issued (numbered, PO drawn down,
-- LRs moved to 'invoiced') | cancelled (a DRAFT discarded; cancelling an ISSUED invoice is a
-- credit note, FIN-1B, not built here). ASM-06: eligibility = the LR reached the configured
-- invoice.trigger state; release is a manual act by a user holding invoices.create.
--
-- One invoice, one place of supply: a consolidated invoice covers LRs of one customer, one
-- period AND one origin/destination pair. LRs of the same month to another state go on their
-- own consolidated invoice (partial unique index below).

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='customer_invoice_status' and n.nspname='public') then
    create type public.customer_invoice_status as enum ('draft','issued','cancelled');
  end if;
end $$;

create table if not exists public.customer_invoices (
  id                      uuid primary key default extensions.uuid_generate_v4(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  kind                    public.invoice_type not null,                 -- individual | consolidated (000)
  status                  public.customer_invoice_status not null default 'draft',
  invoice_number          text,                                         -- assigned at issue from invoice.number_format
  financial_year          text,                                         -- '2026-27' (Indian FY, April to March)
  invoice_date            date,                                         -- set at issue (IST calendar date)
  billing_customer_id     uuid not null references public.customer_relationships(id),
  period_start            date,                                         -- consolidated only
  period_end              date,
  origin_state            text not null,
  destination_state       text not null,
  place_of_supply         text not null,                                -- = destination state under the route rule (docs/01 §13.1)
  gst_type                public.gst_type not null,                     -- cgst_sgst | igst
  spend_authorisation_id  uuid references public.spend_authorisations(id),
  po_reference            text,                                         -- snapshot of the PO number printed on the invoice
  currency                char(3) not null default 'INR',
  taxable_paise           bigint not null default 0,                    -- sum of non-disbursement lines
  disbursement_paise      bigint not null default 0,                    -- pass-through lines, 0% GST (Mathadi)
  cgst_paise              bigint not null default 0,
  sgst_paise              bigint not null default 0,
  igst_paise              bigint not null default 0,
  total_tax_paise         bigint not null default 0,
  grand_total_paise       bigint not null default 0,
  total_in_words          text,
  irn                     text,                                         -- null until a GSP is integrated (ASM-08)
  correlation_id          uuid,                                         -- ties the events of one generate/issue together
  issued_at               timestamptz,
  issued_by               uuid references auth.users(id),
  cancelled_at            timestamptz,
  cancel_reason           text,
  notes                   text,
  created_by              uuid references auth.users(id),
  created_at              timestamptz not null default now(),
  last_modified           timestamptz not null default now(),
  constraint customer_invoices_inr_only check (currency = 'INR'),
  constraint customer_invoices_period_shape check (
    (kind = 'consolidated' and period_start is not null and period_end is not null and period_end >= period_start)
    or (kind = 'individual' and period_start is null and period_end is null)),
  constraint customer_invoices_issued_shape check (
    status <> 'issued' or (invoice_number is not null and invoice_date is not null and issued_at is not null)),
  constraint customer_invoices_totals_tie check (
    total_tax_paise = cgst_paise + sgst_paise + igst_paise
    and grand_total_paise = taxable_paise + disbursement_paise + total_tax_paise),
  constraint customer_invoices_gst_type_split check (
    (gst_type = 'igst' and cgst_paise = 0 and sgst_paise = 0) or (gst_type = 'cgst_sgst' and igst_paise = 0))
);
comment on table public.customer_invoices is
  'FIN-07/08 · AR invoice generated from LR charge lines. Draft has no number; issue assigns the number, draws the PO down (ASM-05) and moves the LRs to invoiced. Money in paise.';

create index if not exists customer_invoices_account_status_idx on public.customer_invoices (account_id, status, created_at);
create index if not exists customer_invoices_account_customer_idx on public.customer_invoices (account_id, billing_customer_id, created_at);
create unique index if not exists customer_invoices_account_number_uq on public.customer_invoices (account_id, invoice_number) where invoice_number is not null;
-- one live consolidated invoice per billing party, period and place of supply
create unique index if not exists customer_invoices_one_consolidated_per_period
  on public.customer_invoices (account_id, billing_customer_id, period_start, period_end, origin_state, destination_state)
  where kind = 'consolidated' and status <> 'cancelled';

alter table public.customer_invoices enable row level security;
create policy "customer_invoices_select_policy" on public.customer_invoices
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoices_insert_policy" on public.customer_invoices
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoices_update_policy" on public.customer_invoices
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoices_delete_policy" on public.customer_invoices
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.customer_invoices to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.customer_invoice_lines (
  id                   uuid primary key default extensions.uuid_generate_v4(),
  account_id           uuid not null references public.accounts(id) on delete cascade,
  customer_invoice_id  uuid not null references public.customer_invoices(id) on delete cascade,
  house_record_id      uuid not null references public.house_records(id),
  lr_charge_line_id    uuid references public.lr_charge_lines(id),
  line_no              int not null,
  charge_code          text not null,
  description          text not null,
  sac_code             text,                                 -- docs/01 §13.2; null only for a disbursement
  quantity             numeric(12,3) not null default 1,
  unit                 text not null default 'SHIPMENT',
  rate_paise           bigint not null,
  taxable_paise        bigint not null,                      -- the line amount (for a disbursement: the pass-through amount)
  is_disbursement      boolean not null default false,
  gst_rate_pct         numeric(5,2) not null,                -- the rate applied to THIS line when the invoice was generated
  cgst_paise           bigint not null default 0,
  sgst_paise           bigint not null default 0,
  igst_paise           bigint not null default 0,
  line_total_paise     bigint not null,
  created_at           timestamptz not null default now(),
  unique (customer_invoice_id, line_no),
  -- docs/05 §6.4: a disbursement line carries no GST (docs/01 §13.2, Mathadi)
  constraint disbursement_zero_gst check (not is_disbursement or gst_rate_pct = 0),
  constraint customer_invoice_lines_disbursement_zero_tax check (not is_disbursement or (cgst_paise = 0 and sgst_paise = 0 and igst_paise = 0)),
  constraint customer_invoice_lines_taxable_needs_sac check (is_disbursement or sac_code is not null),
  constraint customer_invoice_lines_total_tie check (line_total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  constraint customer_invoice_lines_nonneg check (taxable_paise >= 0 and cgst_paise >= 0 and sgst_paise >= 0 and igst_paise >= 0 and rate_paise >= 0 and quantity > 0)
);
comment on table public.customer_invoice_lines is
  'One row per invoiced charge line with its SAC and per-line tax split (docs/01 §13.2/§13.3). disbursement_zero_gst is the docs/05 §6.4 control.';
create index if not exists customer_invoice_lines_account_invoice_idx on public.customer_invoice_lines (account_id, customer_invoice_id, line_no);
create index if not exists customer_invoice_lines_account_lr_idx on public.customer_invoice_lines (account_id, house_record_id);

alter table public.customer_invoice_lines enable row level security;
create policy "customer_invoice_lines_select_policy" on public.customer_invoice_lines
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoice_lines_insert_policy" on public.customer_invoice_lines
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoice_lines_update_policy" on public.customer_invoice_lines
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_invoice_lines_delete_policy" on public.customer_invoice_lines
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.customer_invoice_lines to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.invoice_lr_links (
  id                   uuid primary key default extensions.uuid_generate_v4(),
  account_id           uuid not null references public.accounts(id) on delete cascade,
  customer_invoice_id  uuid not null references public.customer_invoices(id) on delete cascade,
  house_record_id      uuid not null references public.house_records(id),
  created_at           timestamptz not null default now(),
  unique (customer_invoice_id, house_record_id),
  -- an LR is on at most one live invoice; cancelling a draft removes its links
  unique (account_id, house_record_id)
);
comment on table public.invoice_lr_links is
  'Which LRs an invoice covers. Individual = one row; consolidated = many. (account_id, house_record_id) unique: an LR cannot be billed twice.';
create index if not exists invoice_lr_links_account_invoice_idx on public.invoice_lr_links (account_id, customer_invoice_id);

alter table public.invoice_lr_links enable row level security;
create policy "invoice_lr_links_select_policy" on public.invoice_lr_links
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_lr_links_insert_policy" on public.invoice_lr_links
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_lr_links_update_policy" on public.invoice_lr_links
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_lr_links_delete_policy" on public.invoice_lr_links
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.invoice_lr_links to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.invoice_number_counters (
  account_id      uuid not null references public.accounts(id) on delete cascade,
  financial_year  text not null,
  last_seq        int not null default 0,
  last_modified   timestamptz not null default now(),
  primary key (account_id, financial_year)
);
comment on table public.invoice_number_counters is
  'Per account + Indian financial year sequence behind invoice.number_format. Bumped inside the issue transaction (row lock), so issued numbers are gapless per FY.';

alter table public.invoice_number_counters enable row level security;
create policy "invoice_number_counters_select_policy" on public.invoice_number_counters
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_number_counters_insert_policy" on public.invoice_number_counters
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_number_counters_update_policy" on public.invoice_number_counters
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "invoice_number_counters_delete_policy" on public.invoice_number_counters
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.invoice_number_counters to authenticated, service_role;

-- Atomic "next number" for one account + FY. Security invoker: RLS applies, so a caller can
-- only bump their own account's counter.
create or replace function public.next_invoice_seq(p_account_id uuid, p_financial_year text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_seq integer;
begin
  insert into public.invoice_number_counters (account_id, financial_year, last_seq)
  values (p_account_id, p_financial_year, 1)
  on conflict (account_id, financial_year) do update
    set last_seq = public.invoice_number_counters.last_seq + 1, last_modified = now()
  returning last_seq into v_seq;
  return v_seq;
end $$;
grant execute on function public.next_invoice_seq(uuid, text) to authenticated, service_role;
