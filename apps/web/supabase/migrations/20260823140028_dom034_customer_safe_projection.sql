-- TRZ-PORTAL · 034 · the customer-safe projection (WEB-03, AT-CRIT-008, CONF-07, REQ-SEC-04)
--
-- ADR-007 decided this shape and this file is that decision as schema: the customer's read surface
-- is a SEPARATE READ MODEL, not a filtered view over the operational tables. Cost, buy rates,
-- vendor identity and gross profit are not filtered out of these tables — they were never put in.
-- The failure mode a reviewer has to defend is therefore "a column does not exist", not "a policy
-- is still correct".
--
-- ── Four properties, each one asserted in migrations/tests/portal_projection.test.sql ────────────
--
-- 1. ISOLATION COLUMN IS THE CUSTOMER'S ACCOUNT. Every table here carries
--    `account_id = customer_relationships.customer_account_id`, so the canonical policy body from
--    docs/isolation-convention.md §2 means exactly "the customer sees its own rows". Nothing else
--    had to be invented, and the reverse holds automatically: because the customer holds no role on
--    the LSP's account, every operational table (house_records, lr_cost_lines, lr_charge_lines,
--    customer_invoices, rate cards, dsr_rows …) is already empty for that session under the
--    policies it already carries. The projection does not create that property; it is what lets the
--    projection be the customer's ONLY surface.
--
-- 2. NO FOREIGN KEY POINTS AT AN OPERATIONAL TABLE. `source_house_record_id`, `source_booking_id`,
--    `customer_relationship_id` and `source_document_id` are plain uuids, deliberately. ADR-007's
--    third argument is that PostgREST embeds declared relationships automatically, so a FK from a
--    customer-readable table into an LSP-owned one is a query path that exists whether or not
--    anyone writes it. Referential integrity to the source is the projector's job (§4), which is
--    the normal contract for a read model. The only FKs here are to public.accounts (isolation, as
--    the convention requires verbatim) and between projection tables.
--
-- 3. THE PROJECTION HAS EXACTLY ONE WRITER. `authenticated` is granted SELECT and nothing else, and
--    only a SELECT policy exists — INSERT/UPDATE/DELETE policies are ABSENT, the same construction
--    domain_events (008) uses for append-only. Writes happen only inside
--    public.refresh_portal_projection() (035), a security-definer function with the relationship
--    check in it. A customer cannot write its own shipment history; nor can an operator, directly.
--    This is a deliberate, documented deviation from the four-policy template in
--    docs/isolation-convention.md §2: that template is for tables an application writes.
--
-- 4. NO MONEY. Not cost, and not price either. The proposal's P4 finance view (invoice history,
--    outstanding, PO balance) is NOT in this lane's scope and no amount column exists here, so the
--    security claim a reviewer has to check is the simple one: this projection carries no monetary
--    column of any kind. When P4 is built it adds SELL-side amounts, from customer_invoices, and it
--    will have to argue its own case at that time.
--
-- Weights ARE here (declared, actual, chargeable). They are the customer's own cargo, they print on
-- the LR and on the invoice the customer receives, and the pre-alert already tells them. They are
-- not buy-side facts.
--
-- RANGE ORDER (nerv/SESSIONS.md rule 9): this file creates TABLES and references no operational
-- column at migration time, so it applies from empty regardless of what 050+ later adds. The
-- projector (035) reads house_records.picked_up_at, created by 050 — a function body is resolved at
-- CALL time, after every range is applied, which is exactly why the projector is a function and not
-- a view. Migration 022 lost a clean-room run to the view version of this mistake.

-- ─────────────────────────────────────────────────────────────────────────────
-- SHIPMENTS · one row per LR the customer is billed for
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_shipments (
  id                        uuid primary key default extensions.uuid_generate_v4(),
  account_id                uuid not null references public.accounts(id) on delete cascade,   -- THE CUSTOMER
  lsp_account_id            uuid not null references public.accounts(id) on delete cascade,   -- who is carrying it
  customer_relationship_id  uuid not null,          -- no FK, by design (see 2 above)
  source_house_record_id    uuid not null,          -- no FK, by design
  -- identity
  lr_number                 text not null,
  lr_date                   date,
  booking_id                uuid,                   -- no FK, by design
  po_number                 text,
  -- where it is
  status                    text not null,          -- the operational status, carried through verbatim
  status_label              text not null,          -- the same fact in the customer's words
  is_active                 boolean not null default true,
  -- what it is
  mode                      text not null,
  payment_mode              text,
  origin_code               text, origin       text,
  destination_code          text, destination  text,
  consignor_name            text,
  consignee_name            text,
  consignee_address         text,
  commodity                 text,
  pieces                    int,
  declared_weight_kg        numeric(10,2),
  actual_weight_kg          numeric(10,2),
  chargeable_weight_kg      numeric(10,2),
  -- the flight (the customer is told this in the pre-alert already)
  flight_number             text,
  mawb_number               text,
  etd timestamptz, atd timestamptz, eta timestamptz, ata timestamptz,
  -- the milestones with a column of their own on the LR
  pickup_date               date,
  picked_up_at              timestamptz,
  delivered_at              timestamptz,
  recipient_name            text,
  pod_received_at           timestamptz,
  -- projection bookkeeping
  last_event_type           text,
  last_event_at             timestamptz,
  source_seq                bigint not null default 0,   -- highest domain_events.id folded in
  projected_at              timestamptz not null default now(),
  created_at                timestamptz not null default now(),
  unique (account_id, source_house_record_id)
);

comment on table public.portal_shipments is
  'ADR-007 customer-safe read model · one row per LR a customer is billed for. account_id is the CUSTOMER account. Deliberately absent: cost lines, buy rates, vendor identity, gross profit, margin, charge lines and every monetary amount. Written only by public.refresh_portal_projection().';
comment on column public.portal_shipments.source_house_record_id is
  'The LR this row was projected from. A plain uuid and NOT a foreign key: a declared relationship into house_records is an embeddable query path from a customer-readable table into an LSP-owned one (ADR-007).';
comment on column public.portal_shipments.chargeable_weight_kg is
  'Billable weight, not a price. The customer sees it on the LR and on their own invoice; it is not a buy-side fact.';

create index if not exists portal_shipments_account_status_idx on public.portal_shipments (account_id, status, last_event_at desc);
create index if not exists portal_shipments_account_active_idx on public.portal_shipments (account_id, is_active, lr_number);
create unique index if not exists portal_shipments_account_lsp_lr_uq on public.portal_shipments (account_id, lsp_account_id, lr_number);

alter table public.portal_shipments enable row level security;
create policy "portal_shipments_select_policy" on public.portal_shipments
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
-- NO insert/update/delete policy: see property 3. Absence, not "using (false)".
grant select on table public.portal_shipments to authenticated;
grant select, insert, update, delete on table public.portal_shipments to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- JOURNEY · the whole plan, not only what has happened, so the screen can show done / now / next
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_shipment_steps (
  id                  uuid primary key default extensions.uuid_generate_v4(),
  account_id          uuid not null references public.accounts(id) on delete cascade,
  portal_shipment_id  uuid not null references public.portal_shipments(id) on delete cascade,
  sequence            int  not null,
  step                text not null,
  label               text not null,          -- plain words, no system vocabulary
  occurred_at         timestamptz,            -- null = not yet, or done before we started recording
  is_done             boolean not null default false,
  source_event_id     bigint,                 -- no FK, by design
  unique (portal_shipment_id, step)
);
comment on table public.portal_shipment_steps is
  'The six customer-facing milestones of every shipment, present whether or not they have happened yet. is_done comes from the LR status, occurred_at from the event that recorded it; a done step with no occurred_at is honest about a fixture or a migration with no event behind it.';
create index if not exists portal_shipment_steps_account_idx on public.portal_shipment_steps (account_id, portal_shipment_id, sequence);

alter table public.portal_shipment_steps enable row level security;
create policy "portal_shipment_steps_select_policy" on public.portal_shipment_steps
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select on table public.portal_shipment_steps to authenticated;
grant select, insert, update, delete on table public.portal_shipment_steps to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- DOCUMENTS · what exists, what does not, and why not
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_documents (
  id                  uuid primary key default extensions.uuid_generate_v4(),
  account_id          uuid not null references public.accounts(id) on delete cascade,
  portal_shipment_id  uuid not null references public.portal_shipments(id) on delete cascade,
  -- 'credit_note' added by 019 (P4): a credit note is a statutory document of the same standing
  -- as the invoice it corrects, and the customer needs both. A row of that kind exists only when a
  -- credit note has actually been raised, so a shipment with none still carries exactly four.
  kind                text not null check (kind in ('lr', 'mawb', 'tax_invoice', 'pod', 'credit_note')),
  title               text not null,
  available           boolean not null default false,
  unavailable_reason  text,                   -- shown to the customer verbatim when available = false
  source_document_id  uuid,                   -- lr_documents.id when there are bytes. No FK, by design
  -- What this row is a document OF, when the kind alone does not say. A shipment has exactly one
  -- lorry receipt and one air waybill, but it can carry several credit notes over time (019), and
  -- two of them awaiting rendering would otherwise be indistinguishable to the unique index below
  -- and the second would vanish into an ON CONFLICT. Null for the kinds that are one per shipment.
  source_reference    text,
  content_type        text,
  byte_size           int,
  issued_at           timestamptz,
  projected_at        timestamptz not null default now(),
  constraint portal_documents_availability_chk
    check ((available and source_document_id is not null) or (not available and unavailable_reason is not null))
);
comment on table public.portal_documents is
  'P3 document access · the four documents the proposal names (LR, MAWB, tax invoice, POD). A row exists for every kind on every shipment, so the portal states plainly what is not yet available and why, instead of hiding it. available=true requires real bytes behind it: nothing here is generated.';
create unique index if not exists portal_documents_shipment_kind_uq
  on public.portal_documents (portal_shipment_id, kind,
                              coalesce(source_document_id, '00000000-0000-0000-0000-000000000000'::uuid),
                              coalesce(source_reference, ''));
create index if not exists portal_documents_account_idx on public.portal_documents (account_id, portal_shipment_id, kind);

alter table public.portal_documents enable row level security;
create policy "portal_documents_select_policy" on public.portal_documents
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select on table public.portal_documents to authenticated;
grant select, insert, update, delete on table public.portal_documents to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- BOOKING REQUESTS · the customer's own submissions, echoed back
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.portal_booking_requests (
  id                        uuid primary key default extensions.uuid_generate_v4(),
  account_id                uuid not null references public.accounts(id) on delete cascade,
  lsp_account_id            uuid not null references public.accounts(id) on delete cascade,
  customer_relationship_id  uuid not null,     -- no FK, by design
  source_booking_id         uuid not null,     -- no FK, by design
  reference                 text not null,     -- derived from the booking id (035): no counter, no shared namespace
  status                    text not null check (status in ('requested', 'converted', 'declined', 'cancelled')),
  status_label              text not null,
  submitted_at              timestamptz not null,
  mode                      text,
  payment_mode              text,
  origin_code               text,
  destination_code          text,
  consignor_name            text,
  consignee_name            text,
  pieces                    int,
  declared_weight_kg        numeric(10,2),
  commodity                 text,
  pickup_date               date,
  po_number                 text,
  refs                      jsonb not null default '[]'::jsonb,   -- the customer's own invoice / E-Way Bill / part rows
  decline_reason            text,
  converted_lr_number       text,
  converted_portal_shipment_id uuid references public.portal_shipments(id) on delete set null,
  projected_at              timestamptz not null default now(),
  unique (account_id, source_booking_id)
);
comment on table public.portal_booking_requests is
  'P1 · the customer''s booking requests as the customer sees them. The request itself lives in public.bookings, owned by the LSP; this is the customer-side echo, so the customer never reads an LSP-owned row and never writes one either (the write path is public.submit_portal_booking, 035).';
create index if not exists portal_booking_requests_account_idx on public.portal_booking_requests (account_id, status, submitted_at desc);

alter table public.portal_booking_requests enable row level security;
create policy "portal_booking_requests_select_policy" on public.portal_booking_requests
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select on table public.portal_booking_requests to authenticated;
grant select, insert, update, delete on table public.portal_booking_requests to service_role;
