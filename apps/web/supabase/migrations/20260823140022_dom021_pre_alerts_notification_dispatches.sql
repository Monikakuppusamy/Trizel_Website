-- 021 · SVC-04 (AT-OPS-012) pre-alert documents + SVC-02 (AT-SVC-007) notification dispatches
--
-- pre_alerts · ONE row per master shipment per MAWB assignment (unique index below): the document of
-- docs/pre-alert-template.md Part A at MASTER grain (header + master block + one block per linked LR).
-- house_record_ids is the snapshot the document was built from (template B.2: reconstructable later,
-- never a live join after the fact). status generated -> sent; sent_at is set when PRE_ALERT_SENT is
-- emitted, once per document. Today's producer emits PRE_ALERT_GENERATED per LR; the processor folds
-- those into this one row (source_event_ids).
--
-- notification_dispatches · one row per (recipient, channel) attempt, carrying the subject/body THAT
-- recipient was sent (a customer's copy of a pre-alert is scoped to its own LRs; the destination
-- agent's copy is the whole document). dedupe_key is the idempotency anchor (docs/06 §3.3 "every consumer
-- must be idempotent"): a retried outbox row or a second processor run hits the unique index and creates
-- nothing. status queued -> sent | failed (retried up to the processor's max attempts) | skipped (a config
-- resolved to no reachable contact: silence made visible, docs/06 §8).
-- outbox_id and event_id are the same number on this schema (outbox.event_id is its primary key); both are
-- kept because the task contract names both and a later outbox with its own surrogate key keeps working.

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='dispatch_status' and n.nspname='public') then
    create type public.dispatch_status as enum ('queued','sent','failed','skipped');
  end if;
end $$;

create table if not exists public.pre_alerts (
  id                  uuid primary key default extensions.uuid_generate_v4(),
  account_id          uuid not null references public.accounts(id) on delete cascade,
  master_shipment_id  uuid not null references public.master_shipments(id) on delete cascade,
  mawb_number         text not null,
  reference           text not null,                         -- PA/{yy}/{seq6}, per tenant (template A.1 "document ID")
  status              text not null default 'generated' check (status in ('generated','sent')),
  generated_at        timestamptz not null default now(),
  sent_at             timestamptz,
  house_record_ids    uuid[] not null default '{}',          -- snapshot (template B.2)
  source_event_ids    bigint[] not null default '{}',        -- the PRE_ALERT_GENERATED rows folded into this document
  correlation_id      uuid,                                  -- the AssignMAWB operation id, carried forward to PRE_ALERT_SENT
  rendered_subject    text not null,
  rendered_body       text not null,                         -- master grain: every linked LR
  created_at          timestamptz not null default now(),
  last_modified       timestamptz not null default now(),
  constraint pre_alerts_mawb_chk check (length(trim(mawb_number)) > 0),
  constraint pre_alerts_sent_chk check (status <> 'sent' or sent_at is not null),
  unique (account_id, master_shipment_id, mawb_number)
);
comment on table public.pre_alerts is
  'SVC-04 · the derived pre-alert document (docs/pre-alert-template.md), one per master shipment per MAWB. Never entered by hand: capture once, generate many (docs/01 §16).';

create unique index if not exists pre_alerts_account_reference_uniq on public.pre_alerts (account_id, reference);
create index if not exists pre_alerts_account_status_idx on public.pre_alerts (account_id, status, generated_at);

alter table public.pre_alerts enable row level security;
create policy "pre_alerts_select_policy" on public.pre_alerts
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "pre_alerts_insert_policy" on public.pre_alerts
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "pre_alerts_update_policy" on public.pre_alerts
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "pre_alerts_delete_policy" on public.pre_alerts
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.pre_alerts to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.notification_dispatches (
  id                  uuid primary key default extensions.uuid_generate_v4(),
  account_id          uuid not null references public.accounts(id) on delete cascade,
  outbox_id           bigint not null references public.outbox(event_id) on delete cascade,
  event_id            bigint not null references public.domain_events(id) on delete cascade,
  event_type          text not null,
  entity_type         text not null,
  entity_id           uuid not null,
  customer_id         uuid references public.customer_relationships(id) on delete set null,
  master_shipment_id  uuid references public.master_shipments(id) on delete set null,
  house_record_id     uuid references public.house_records(id) on delete set null,
  pre_alert_id        uuid references public.pre_alerts(id) on delete set null,
  config_id           uuid references public.notification_configs(id) on delete set null,
  contact_id          uuid references public.customer_contacts(id) on delete set null,
  channel             public.notification_channel not null,
  recipient           text not null,                         -- email address, or the in-app principal
  recipient_name      text,
  recipient_role      text not null check (recipient_role in ('customer','finance','destination_agent','shipper','tenant_finance','none')),
  kind                text not null check (kind in ('pre_alert','milestone','vehicle_assignment','spend_alert','invoice_notice')),
  dedupe_key          text not null,
  status              public.dispatch_status not null default 'queued',
  rendered_subject    text not null,
  rendered_body       text not null,
  attempts            int not null default 0,
  sent_at             timestamptz,
  provider            text,                                  -- demo_sink | in_app | resend
  provider_message_id text,
  error               text,
  created_at          timestamptz not null default now(),
  last_modified       timestamptz not null default now(),
  constraint notification_dispatches_sent_chk check (status <> 'sent' or sent_at is not null),
  unique (account_id, dedupe_key)
);
comment on table public.notification_dispatches is
  'SVC-02 · one row per recipient per channel per event (or per pre-alert document). The rendered body is what that recipient was sent. Idempotent on dedupe_key.';

create index if not exists notification_dispatches_account_status_idx on public.notification_dispatches (account_id, status, created_at);
create index if not exists notification_dispatches_account_lr_idx on public.notification_dispatches (account_id, house_record_id) where house_record_id is not null;
create index if not exists notification_dispatches_account_prealert_idx on public.notification_dispatches (account_id, pre_alert_id) where pre_alert_id is not null;
create index if not exists notification_dispatches_account_event_idx on public.notification_dispatches (account_id, event_id);

alter table public.notification_dispatches enable row level security;
create policy "notification_dispatches_select_policy" on public.notification_dispatches
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_dispatches_insert_policy" on public.notification_dispatches
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_dispatches_update_policy" on public.notification_dispatches
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "notification_dispatches_delete_policy" on public.notification_dispatches
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.notification_dispatches to authenticated, service_role;
