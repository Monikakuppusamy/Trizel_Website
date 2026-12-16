-- 070 · AT-COM-001 (TRZ-GST, wave 7) · a customer's GST identity as REAL, CONSTRAINED COLUMNS.
-- Lane range 070-073 (nerv/SESSIONS.md rule 5). Conventions: domestic/docs/isolation-convention.md
-- (account_id column, four-verb RLS, tenant-leading indexes, grants after policies).
--
-- WHY · until today the recipient block of a tax invoice lived in
-- `public.customer_relationships.customer_data`, a free-form JSONB written by a SEED SCRIPT
-- (scripts/seed-demo-fin.sql, scripts/seed-demo-doc.sql, scripts/seed-demo-fin2.sql). That file's
-- own comment states the problem: "A tax invoice without a recipient GSTIN is not a tax invoice."
-- A JSONB blob cannot refuse a fifteen-character string that is not a GSTIN, cannot refuse a PAN
-- that disagrees with the GSTIN that embeds it, and cannot be indexed per tenant. So Trizel printed
-- something SHAPED like a tax invoice and could not issue one. This migration promotes that block
-- to columns a bad value cannot enter.
--
-- WHERE · a NEW domestic table, not new columns on `customer_relationships`. Three reasons, all
-- checkable:
--   1. `customer_relationships` is a PLATFORM table (20250719000001_create_customer_relationships.sql)
--      whose tenant column is `lsp_account_id`. The convention this programme is held to requires
--      `account_id uuid references public.accounts(id) on delete cascade NOT NULL`; adding a second
--      NOT NULL tenant column to that table breaks every platform INSERT that does not know about it
--      — 20250719000003 (the sync trigger), 20260331000001, 20260331000002 and 20251207111328 all
--      insert into it and none would supply the value.
--   2. The domestic set already extends that entity this way: `customer_contacts` and
--      `notification_configs` (dom020) are separate tables carrying their own `account_id` and a
--      `customer_id` FK. This is the third, not a new idea.
--   3. GST identity is per-tenant data about a counterparty, and a counterparty can be a customer of
--      two LSPs on this platform with a different billing arrangement to each. One row per
--      (account_id, customer_id) says that; a column on the shared relationship row does not.
--
-- RULE 9 · this file references only objects created by LOWER ranges: `public.accounts` (platform),
-- `public.customer_relationships` (platform, 2025-07-19). Nothing above 070 is touched.
--
-- BOUNDARY · Q-04..Q-12 are not encoded here. Whether the supplier's own GSTIN stays in
-- `tenant_config` is TRZ-CFG's question (range 074-077), not this file's.

-- ─────────────────────────────────────────────────────────────────────────────
-- The statutory state-code table, as a function, so a CHECK can use it.
--
-- These are constants of Indian GST law, not tenant configuration: '33' IS Tamil Nadu for every
-- account on the platform. The list is character-for-character the one the print model already
-- resolves names with (packages/domain/src/gstStateCodes.ts) — 01-24, 26, 27, 29-38 — so the
-- database and the renderer cannot disagree about whether a state name is known. 25 (Daman and Diu)
-- and 28 (undivided Andhra Pradesh) are absent from both: they were merged and bifurcated
-- respectively and are not issued on a new registration.
create or replace function public.gst_state_code(p_state text)
returns text
language sql
immutable
parallel safe
as $$
  select case
    when p_state is null then null
    when btrim(p_state) ~ '^[0-9]{2}$' then
      (select c from (values ('01'),('02'),('03'),('04'),('05'),('06'),('07'),('08'),('09'),('10'),
                            ('11'),('12'),('13'),('14'),('15'),('16'),('17'),('18'),('19'),('20'),
                            ('21'),('22'),('23'),('24'),('26'),('27'),('29'),('30'),('31'),('32'),
                            ('33'),('34'),('35'),('36'),('37'),('38')) v(c) where c = btrim(p_state))
    else
      (select code from (values
        ('jammu and kashmir','01'),('himachal pradesh','02'),('punjab','03'),('chandigarh','04'),
        ('uttarakhand','05'),('haryana','06'),('delhi','07'),('rajasthan','08'),('uttar pradesh','09'),
        ('bihar','10'),('sikkim','11'),('arunachal pradesh','12'),('nagaland','13'),('manipur','14'),
        ('mizoram','15'),('tripura','16'),('meghalaya','17'),('assam','18'),('west bengal','19'),
        ('jharkhand','20'),('odisha','21'),('chhattisgarh','22'),('madhya pradesh','23'),('gujarat','24'),
        ('dadra and nagar haveli and daman and diu','26'),('maharashtra','27'),('karnataka','29'),('goa','30'),
        ('lakshadweep','31'),('kerala','32'),('tamil nadu','33'),('puducherry','34'),
        ('andaman and nicobar islands','35'),('telangana','36'),('andhra pradesh','37'),('ladakh','38')
      ) v(name, code) where name = lower(btrim(p_state)))
  end
$$;
comment on function public.gst_state_code(text) is
  'GST state code for a state NAME or an already-valid 2-digit code; null when unknown. Statutory constants, mirrors packages/domain/src/gstStateCodes.ts so the CHECK and the renderer agree.';

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.customer_tax_identities (
  id                uuid primary key default extensions.uuid_generate_v4(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  customer_id       uuid not null references public.customer_relationships(id) on delete cascade,

  -- The name that must appear on the invoice. Nullable: falls back to customer_relationships.customer_name,
  -- because a trading name and a registered legal name are not always the same string.
  legal_name        text,

  -- THE GSTIN, in its real grammar. Fifteen characters is NOT the constraint; this is:
  --   [0-9]{2}  state code, cross-checked below against state_of_supply
  --   [A-Z]{5}[0-9]{4}[A-Z]  the ten-character PAN of the registered person
  --   [1-9A-Z]  entity number: how many registrations this PAN holds in this state
  --   Z         literal, reserved by the format
  --   [0-9A-Z]  the check character
  -- Nullable, deliberately: an UNREGISTERED customer legitimately has no GSTIN. What must never
  -- happen is a TAX INVOICE being issued to one silently, and that is enforced in the generator
  -- (packages/domain/src/documentService.ts), which refuses rather than printing a blank field.
  gstin             text,
  pan               text,

  billing_address   text not null,
  billing_city      text,
  billing_pin       text,

  -- STATE OF SUPPLY · the place of supply for this customer. For transportation of goods to a
  -- REGISTERED person this is the recipient's registered location (IGST Act s.12(8)(a)), which is
  -- why it must agree with the state code embedded in the GSTIN, and why the cross-check below is
  -- a constraint rather than a warning.
  state_of_supply   text not null,

  -- Generated, not stored by a caller: nobody can put '27' beside 'Tamil Nadu'.
  state_code        text generated always as (public.gst_state_code(state_of_supply)) stored,

  registration_type text not null default 'regular',
  -- Whether this customer is billed one invoice per shipment or one per period. Promoted from the
  -- JSONB's `invoice_format`; NOTHING READS IT YET (invoiceService decides kind from the caller),
  -- and it is carried here rather than dropped because it is the customer's billing identity and
  -- dropping it would strand the seed's value.
  invoice_format    text not null default 'individual',

  created_at        timestamptz not null default now(),
  last_modified     timestamptz not null default now(),

  constraint customer_tax_identities_one_per_customer unique (account_id, customer_id),

  constraint customer_tax_identities_gstin_chk check (
    gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  constraint customer_tax_identities_pan_chk check (
    pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  -- The GSTIN CONTAINS the PAN. Two columns that disagree is a data-entry error no format check
  -- would catch, and it is the error that produces an invoice the GST portal rejects.
  constraint customer_tax_identities_gstin_embeds_pan_chk check (
    gstin is null or pan is null or substring(gstin from 3 for 10) = pan),
  -- The GSTIN's leading two digits are the state of registration, which for a registered recipient
  -- IS the place of supply.
  constraint customer_tax_identities_gstin_state_chk check (
    gstin is null or substring(gstin from 1 for 2) = public.gst_state_code(state_of_supply)),
  -- An unknown state name has no GST state code, so the invoice could not carry a place-of-supply
  -- code. Refuse it at write time instead of emitting a document with a blank Pos.
  constraint customer_tax_identities_state_known_chk check (
    public.gst_state_code(state_of_supply) is not null),
  constraint customer_tax_identities_pin_chk check (
    billing_pin is null or billing_pin ~ '^[1-9][0-9]{5}$'),
  constraint customer_tax_identities_address_chk check (length(btrim(billing_address)) > 0),
  constraint customer_tax_identities_registration_type_chk check (
    registration_type in ('regular','composition','unregistered','sez','overseas')),
  constraint customer_tax_identities_invoice_format_chk check (
    invoice_format in ('individual','consolidated')),
  -- A 'regular' registration without a GSTIN is a contradiction: that IS the registration number.
  constraint customer_tax_identities_registered_has_gstin_chk check (
    registration_type <> 'regular' or gstin is not null)
);

comment on table public.customer_tax_identities is
  'AT-COM-001 · the recipient block of a tax invoice, as columns. Replaces customer_relationships.customer_data as the source of truth for GSTIN/PAN/billing address/state of supply; packages/domain/src/invoiceService.ts printModel() reads this table and nothing else.';
comment on column public.customer_tax_identities.state_of_supply is
  'Place of supply for this customer (IGST Act s.12(8)(a) · location of the registered recipient). Drives the CGST/SGST vs IGST decision when compared with the supplier state; see docs/adr for the open question against docs/01 §13.1, which specifies the route rule instead.';
comment on column public.customer_tax_identities.state_code is
  'Generated from state_of_supply. The e-invoice BuyerDtls.Pos / BuyerDtls.Stcd value.';

-- Tenant-leading, per docs/isolation-convention.md §3.
create index if not exists customer_tax_identities_account_customer_idx
  on public.customer_tax_identities (account_id, customer_id);
create index if not exists customer_tax_identities_account_state_idx
  on public.customer_tax_identities (account_id, state_of_supply);
create unique index if not exists customer_tax_identities_account_gstin_idx
  on public.customer_tax_identities (account_id, gstin) where gstin is not null;

alter table public.customer_tax_identities enable row level security;
create policy "customer_tax_identities_select_policy" on public.customer_tax_identities
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_tax_identities_insert_policy" on public.customer_tax_identities
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_tax_identities_update_policy" on public.customer_tax_identities
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_tax_identities_delete_policy" on public.customer_tax_identities
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

grant select, insert, update, delete on table public.customer_tax_identities to authenticated, service_role;
