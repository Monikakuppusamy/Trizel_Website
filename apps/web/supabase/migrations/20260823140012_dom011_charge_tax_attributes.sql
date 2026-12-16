-- 011 · FIN-06 · tax attributes per charge code (SAC, GST rate, disbursement flag)
-- Finance lane, first of the 011-019 range reserved by nerv/SESSIONS.md rule 5.
--
-- docs/01 §13.2 maps the domestic charge codes (FREIGHT, PICKUP, MATHADI ...) to SAC codes
-- and a GST treatment. The platform's own catalogue, public.charge_codes, is a GLOBAL table
-- keyed by an INTEGER code (1024 "THC Origin", 2003 "Base Rate" ...) with no SAC, no rate and
-- no disbursement flag, and BLK-05 forbids altering platform tables. So the attributes live
-- in a domestic EXTENSION table keyed by the text charge code, per account (tenants can
-- re-rate a code without a release). ADR-011 records the choice.
--
-- The GST rate is DATA on each row (numeric percent). The 18 appears exactly once: as the
-- seeded value of tenant_config key gst.default_rate_pct, read by the seed function below.
-- No function, service or route carries a literal rate (REQ-PLT-06).
--
-- ASM labels (docs/14): the config keys seeded by seed_default_finance_config carry the demo
-- assumptions ASM-04..ASM-08 as VALUES; each is the documented swap point.

-- The demo sign-in resolves a persona from field_personas (010). Finance staff issue
-- invoices from the desktop, not the field app, so they get their own persona value.
-- Additive on an SVaaN-owned enum (not a platform type); the field command catalogue simply
-- grants a finance persona no commands.
alter type public.field_persona add value if not exists 'finance';

create table if not exists public.charge_tax_attributes (
  id                      uuid primary key default extensions.uuid_generate_v4(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  charge_code             text not null,                    -- FREIGHT | PICKUP | MATHADI ... (docs/01 §13.2)
  display_name            text not null,
  sac_code                text,                             -- null only for a disbursement
  gst_rate_pct            numeric(5,2) not null,            -- percent; 0 for a disbursement
  is_disbursement         boolean not null default false,   -- pass-through, outside taxable value and GP revenue
  platform_charge_code_id uuid references public.charge_codes(id),   -- optional link to the platform catalogue
  is_active               boolean not null default true,
  sort_order              int not null default 0,
  created_at              timestamptz not null default now(),
  last_modified           timestamptz not null default now(),
  unique (account_id, charge_code),
  constraint charge_tax_attributes_code_upper check (charge_code = upper(charge_code) and length(charge_code) between 2 and 32),
  constraint charge_tax_attributes_rate_range check (gst_rate_pct >= 0 and gst_rate_pct <= 100),
  -- docs/01 §13.2: a disbursement carries no SAC and 0% GST; a taxable line must carry a SAC
  constraint charge_tax_attributes_disbursement_shape
    check ((is_disbursement and gst_rate_pct = 0 and sac_code is null) or (not is_disbursement and sac_code is not null))
);
comment on table public.charge_tax_attributes is
  'FIN-06 · per-account tax attributes of the domestic charge codes (docs/01 §13.2). Extension table: the platform catalogue public.charge_codes is global, integer-keyed and untouched (BLK-05, ADR-011).';

create index if not exists charge_tax_attributes_account_active_idx
  on public.charge_tax_attributes (account_id, is_active, sort_order);

alter table public.charge_tax_attributes enable row level security;
create policy "charge_tax_attributes_select_policy" on public.charge_tax_attributes
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "charge_tax_attributes_insert_policy" on public.charge_tax_attributes
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "charge_tax_attributes_update_policy" on public.charge_tax_attributes
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "charge_tax_attributes_delete_policy" on public.charge_tax_attributes
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.charge_tax_attributes to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- Finance configuration defaults for one account. Idempotent (on conflict do nothing), so an
-- operator's later change survives a re-seed. Every value is a demo assumption or a default
-- the services read through the ConfigService; none is compiled into code.
create or replace function public.seed_default_finance_config(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_rows integer;
begin
  insert into public.tenant_config (account_id, key, value) values
    (p_account_id, 'gst.default_rate_pct',        '18'::jsonb),                      -- docs/01 §13.3 slab; the only place 18 is written
    (p_account_id, 'gst.gsp',                     '"none"'::jsonb),                  -- ASM-08: IRN-ready payload, no GSP
    (p_account_id, 'invoice.number_format',       '"BLIS/INV/{fy}/{seq5}"'::jsonb),  -- per account + financial year
    (p_account_id, 'invoice.trigger',             '"pod_received"'::jsonb),          -- ASM-06
    (p_account_id, 'invoice.consolidation',       '"calendar_month"'::jsonb),        -- ASM-06
    (p_account_id, 'invoice.drawdown_basis',      '"grand_total"'::jsonb),           -- what an issued invoice draws from the PO
    -- FIN-1B / FIN-10 (wave 5). A credit note takes a CONSECUTIVE SERIAL OF ITS OWN under the GST
    -- rules; sharing the invoice counter would put gaps in the invoice series. ar.credit_days is
    -- the payment term the AR tracker ages against, customer-overridable.
    (p_account_id, 'credit_note.number_format',   '"BLIS/CRN/{fy}/{seq5}"'::jsonb),
    (p_account_id, 'ar.credit_days',              '30'::jsonb),
    (p_account_id, 'po.consumption_trigger',      '"invoice_issued"'::jsonb),        -- ASM-05
    (p_account_id, 'po.exhaustion_behaviour',     '"continue_hold_billing"'::jsonb), -- ASM-07
    (p_account_id, 'gp.late_cost_policy',         '"restate"'::jsonb)                -- ASM-04
  on conflict (account_id, key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
comment on function public.seed_default_finance_config(uuid) is
  'FIN lane · seeds the finance config keys (GST default rate, invoice numbering, ASM-04..08 values) for one account. Idempotent.';
grant execute on function public.seed_default_finance_config(uuid) to authenticated, service_role;

-- docs/01 §13.2 charge catalogue for one account. The GST rate comes from the account's
-- gst.default_rate_pct row; an account without that row cannot be seeded (fails loudly rather
-- than writing a number nobody configured).
create or replace function public.seed_default_charge_tax_attributes(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rate numeric(5,2);
  v_rows integer;
begin
  select (value #>> '{}')::numeric into v_rate
  from public.tenant_config where account_id = p_account_id and key = 'gst.default_rate_pct';
  if v_rate is null then
    raise exception 'seed_default_charge_tax_attributes: account % has no gst.default_rate_pct in tenant_config; run seed_default_finance_config first', p_account_id
      using errcode = 'FN003';
  end if;

  insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct, is_disbursement, sort_order) values
    (p_account_id, 'FREIGHT',     'Air freight',                '996531', v_rate, false, 10),
    (p_account_id, 'DUE_CARRIER', 'Due carrier',                '996531', v_rate, false, 20),
    (p_account_id, 'DELIVERY',    'Delivery',                   '996531', v_rate, false, 30),
    (p_account_id, 'TRANSPORT',   'Transport',                  '996531', v_rate, false, 40),
    (p_account_id, 'PICKUP',      'Pickup',                     '996532', v_rate, false, 50),
    (p_account_id, 'HALTING',     'Halting',                    '996532', v_rate, false, 60),
    (p_account_id, 'DOCKET',      'Docket',                     '996763', v_rate, false, 70),
    (p_account_id, 'HANDLING',    'Handling',                   '996763', v_rate, false, 80),
    (p_account_id, 'PACKING',     'Packing',                    '996763', v_rate, false, 90),
    (p_account_id, 'LOADING',     'Loading',                    '996763', v_rate, false, 100),
    (p_account_id, 'FORKLIFT',    'Forklift',                   '996763', v_rate, false, 110),
    (p_account_id, 'OTHER',       'Other charges',              '996763', v_rate, false, 120),
    (p_account_id, 'MATHADI',     'Mathadi (disbursement)',     null,     0,      true,  900)
  on conflict (account_id, charge_code) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
comment on function public.seed_default_charge_tax_attributes(uuid) is
  'FIN-06 · seeds the docs/01 §13.2 SAC map for one account at the account''s configured default GST rate. Idempotent. Raises FN003 when gst.default_rate_pct is not configured.';
grant execute on function public.seed_default_charge_tax_attributes(uuid) to authenticated, service_role;
