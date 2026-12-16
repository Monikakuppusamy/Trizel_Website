-- Demo track · PLT-04 server-resolved field personas + SVC-03 document store
--
-- field_personas: the SERVER's answer to "who is this user on this account". The
-- device never asserts a persona (REQ-SEC-03); the demo API resolves it from here.
-- demo_secret_hash exists ONLY so the demo API can sign users in without Supabase
-- Auth; it is replaced by Supabase Auth on landing and must never ship to production.
create type public.field_persona as enum ('driver','airport','delivery','supervisor','operations');

create table if not exists public.field_personas (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  persona          public.field_persona not null,
  display_name     text not null,
  demo_username    text,                    -- DEMO ONLY
  demo_secret_hash text,                    -- DEMO ONLY · sha256 hex
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (account_id, user_id),
  unique (demo_username)
);
create index if not exists field_personas_account_idx on public.field_personas (account_id, persona);
alter table public.field_personas enable row level security;
create policy "field_personas_select_policy" on public.field_personas for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "field_personas_insert_policy" on public.field_personas for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "field_personas_update_policy" on public.field_personas for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "field_personas_delete_policy" on public.field_personas for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.field_personas to authenticated, service_role;

-- Documents: POD photos retained under the LR's access control. bytea is fine for
-- the demo; production moves bytes to Supabase Storage and keeps this as metadata.
create table if not exists public.lr_documents (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid not null references public.house_records(id) on delete cascade,
  kind             text not null default 'pod_photo' check (kind in ('pod_photo','signature','other')),
  operation_id     uuid not null unique,    -- the photo_operation_id: idempotency + linkage to CapturePOD
  content_type     text not null default 'image/jpeg',
  byte_size        int not null,
  bytes            bytea not null,
  captured_at      timestamptz not null default now(),
  uploaded_by      uuid references auth.users(id),
  device_id        text
);
create index if not exists lr_documents_account_lr_idx on public.lr_documents (account_id, house_record_id);
alter table public.lr_documents enable row level security;
create policy "lr_documents_select_policy" on public.lr_documents for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_documents_insert_policy" on public.lr_documents for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert on table public.lr_documents to authenticated, service_role;

-- Photo upload staging (chunks arrive over time, across app restarts)
create table if not exists public.photo_upload_staging (
  operation_id     uuid primary key,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid references public.house_records(id) on delete cascade,
  total_bytes      int not null,
  received_bytes   int not null default 0,
  parts            bytea not null default ''::bytea,
  complete         boolean not null default false,
  updated_at       timestamptz not null default now()
);
alter table public.photo_upload_staging enable row level security;
create policy "photo_upload_staging_select_policy" on public.photo_upload_staging for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "photo_upload_staging_insert_policy" on public.photo_upload_staging for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "photo_upload_staging_update_policy" on public.photo_upload_staging for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "photo_upload_staging_delete_policy" on public.photo_upload_staging for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.photo_upload_staging to authenticated, service_role;
