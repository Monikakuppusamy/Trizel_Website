-- Blueprint migration 3 · domain_events + outbox (ADR-008, adopted for the demo)
-- APPEND-ONLY: no UPDATE or DELETE policy exists on domain_events, by design.
-- Corrections are new events (WEIGHT_UPDATED, GP_RESTATED), never rewrites.

create table if not exists public.domain_events (
  id              bigserial primary key,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  entity_type     text not null,            -- 'lr' | 'master_shipment' | 'booking' | 'spend_authorisation' | 'invoice'
  entity_id       uuid not null,
  event_type      text not null,            -- vocabulary in docs/05 §4.4
  actor_user_id   uuid references auth.users(id) on delete set null,
  device_id       text,
  occurred_at     timestamptz not null default now(),
  source          text not null default 'web' check (source in ('web','mobile','system')),
  correlation_id  uuid,                     -- the operation_id of the command that caused it
  payload         jsonb not null default '{}'::jsonb
);
comment on table public.domain_events is
  'ADR-008 · append-only event log. Status columns are projections of this; this is the history.';

-- account-leading, then the two ways consumers read it: by entity, and by sequence (pull sync)
create index if not exists domain_events_account_entity_idx on public.domain_events (account_id, entity_type, entity_id, id);
create index if not exists domain_events_account_seq_idx    on public.domain_events (account_id, id);

alter table public.domain_events enable row level security;
create policy "domain_events_select_policy" on public.domain_events
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "domain_events_insert_policy" on public.domain_events
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
-- deliberately NO update/delete policies: append-only is enforced by their absence
grant select, insert on table public.domain_events to authenticated, service_role;
-- bigserial: inserting roles need USAGE on the sequence or every insert fails with
-- "permission denied for sequence" (caught by pgTAP on a from-scratch build).
grant usage, select on sequence public.domain_events_id_seq to authenticated, service_role;

create table if not exists public.outbox (
  event_id     bigint primary key references public.domain_events(id) on delete cascade,
  account_id   uuid not null references public.accounts(id) on delete cascade,
  processed_at timestamptz,
  attempts     int not null default 0,
  last_error   text
);
create index if not exists outbox_unprocessed_idx on public.outbox (account_id, processed_at) where processed_at is null;
alter table public.outbox enable row level security;
create policy "outbox_select_policy" on public.outbox
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "outbox_insert_policy" on public.outbox
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "outbox_update_policy" on public.outbox
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update on table public.outbox to authenticated, service_role;

-- One call writes the event AND its outbox row in the caller's transaction.
create or replace function public.emit_domain_event(
  p_account_id uuid, p_entity_type text, p_entity_id uuid, p_event_type text,
  p_payload jsonb default '{}'::jsonb, p_source text default 'web',
  p_device_id text default null, p_correlation_id uuid default null
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, actor_user_id, device_id, source, correlation_id, payload)
  values (p_account_id, p_entity_type, p_entity_id, p_event_type, auth.uid(), p_device_id, p_source, p_correlation_id, coalesce(p_payload,'{}'::jsonb))
  returning id into v_id;
  insert into public.outbox (event_id, account_id) values (v_id, p_account_id);
  return v_id;
end $$;
grant execute on function public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid) to authenticated, service_role;
