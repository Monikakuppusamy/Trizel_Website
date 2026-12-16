-- 020 · SVC-02 (AT-SVC-006) · customer contacts + per-customer notification configuration
-- Services lane range 020-029 (nerv/SESSIONS.md rule 5). Conventions: docs/isolation-convention.md
-- (account_id column, four-verb RLS, tenant-leading indexes, grants after policies).
--
-- WHY · docs/01 §19: "Configurable per customer: event, recipients, channels". docs/pre-alert-template.md
-- A.4: the pre-alert goes to the customer AND the destination agent, "resolved from that customer's
-- notification configuration at dispatch time". docs/15 row 9 found NO entity modelling a destination
-- agent and NO notification_configs table; both land here.
--
-- DESTINATION AGENT · a customer contact of kind 'destination_agent', optionally pinned to the airport
-- it serves (location_id). The processor includes an agent only when the master shipment's destination
-- matches its location (or the agent has none), so the Mumbai-lane agent sees Mumbai pre-alerts only.
-- CHANNELS · email | in_app. WHATSAPP is deliberately absent: the WhatsApp Business API is excluded
-- from Phase 1A (docs/01 §21); the enum is additive if that changes. "Messaging" in the proposal
-- therefore means a manual WhatsApp copy of the rendered email body (docs/15 row 12).
-- CONTACT IDS · notification_configs.contact_ids is a uuid[] (the task's "contact ids"). No FK exists on
-- array elements; the processor only honours ids that resolve to an ACTIVE contact of the SAME customer
-- and account, so a stale id degrades to a visible 'skipped' dispatch, never to a leak.
-- BOUNDARY · Q-04..Q-12 not encoded. DEC-13's recommended position (per-customer event/channel/
-- recipient config) is adopted for the demo; customer self-service editing (proposal P5) is not decided here.

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='contact_kind' and n.nspname='public') then
    create type public.contact_kind as enum ('ops','finance','destination_agent','shipper');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='notification_channel' and n.nspname='public') then
    create type public.notification_channel as enum ('email','in_app');
  end if;
end $$;

create table if not exists public.customer_contacts (
  id            uuid primary key default extensions.uuid_generate_v4(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  customer_id   uuid not null references public.customer_relationships(id) on delete cascade,
  kind          public.contact_kind not null,
  name          text not null,
  email         text,
  phone         text,
  location_id   uuid references public.locations(id),   -- destination_agent: the airport it serves; null = every destination
  is_default    boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  last_modified timestamptz not null default now(),
  constraint customer_contacts_reachable_chk check (email is not null or phone is not null),
  constraint customer_contacts_email_chk check (email is null or email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint customer_contacts_name_chk check (length(trim(name)) > 0)
);
comment on table public.customer_contacts is
  'SVC-02 · who a customer''s notifications go to. kind destination_agent (+ location_id) is the proposal''s "destination agent" recipient (docs/15 row 9), modelled here for the first time.';

create index if not exists customer_contacts_account_customer_idx on public.customer_contacts (account_id, customer_id, kind);
create unique index if not exists customer_contacts_one_default_per_kind on public.customer_contacts (account_id, customer_id, kind) where is_default;

alter table public.customer_contacts enable row level security;
create policy "customer_contacts_select_policy" on public.customer_contacts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_contacts_insert_policy" on public.customer_contacts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_contacts_update_policy" on public.customer_contacts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "customer_contacts_delete_policy" on public.customer_contacts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.customer_contacts to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.notification_configs (
  id            uuid primary key default extensions.uuid_generate_v4(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  customer_id   uuid not null references public.customer_relationships(id) on delete cascade,
  event_type    text not null,                              -- canonical name, packages/domain/src/events.ts
  channel       public.notification_channel not null,
  contact_ids   uuid[] not null default '{}',
  enabled       boolean not null default true,
  created_at    timestamptz not null default now(),
  last_modified timestamptz not null default now(),
  constraint notification_configs_event_type_chk check (event_type ~ '^[A-Z][A-Z0-9_]+$'),
  unique (account_id, customer_id, event_type, channel)
);
comment on table public.notification_configs is
  'SVC-02 · per customer: which event, on which channel, to which contacts (docs/01 §19). Resolved by the outbox processor at dispatch time; nothing is hard-coded per customer.';

create index if not exists notification_configs_account_event_idx on public.notification_configs (account_id, event_type) where enabled;

alter table public.notification_configs enable row level security;
create policy "notification_configs_select_policy" on public.notification_configs
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_configs_insert_policy" on public.notification_configs
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_configs_update_policy" on public.notification_configs
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_configs_delete_policy" on public.notification_configs
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.notification_configs to authenticated, service_role;
