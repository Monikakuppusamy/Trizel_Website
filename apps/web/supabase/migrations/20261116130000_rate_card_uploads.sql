-- =====================================================
-- TRZ-356 · a rate-card upload keeps its file, records a status per upload and per card, and can be resumed
--
-- WHAT WAS THERE. The live upload (fastUploadRateCardsAction) built the first two cards of a file inside the
-- request and started the rest in a promise nobody awaited, which swallowed every error. The uploaded file was
-- parsed in the browser and never reached the server, nothing recorded which cards were built, and a run that was
-- cut off could not be told from a finished one, or run again without duplicating the cards it had built.
--
-- WHAT THIS ADDS
--   public.rate_card_uploads       one row per uploaded file: where the file is kept, the account the cards are
--                                  written to, how the uploader is related to it, and the outcome
--                                  (pending, processing, completed, partial, failed) with the counts.
--   public.rate_card_upload_items  one row per card in the file: the parsed card, its status (pending,
--                                  processing, succeeded, failed), attempts, the last error and the rate card it
--                                  built. A run builds every item that has not succeeded; a resume runs the same.
--   storage bucket rate-card-uploads   private, 10 MiB, CSV and Excel. Path {account_id}/{upload_id}/{file name},
--                                  so kit.get_storage_path_account_id(name) names the account, as the other
--                                  buckets do.
--   public.can_upload_rate_cards_to(account)   who may upload into an account: a member of it, or a user whose
--                                  team or personal account is an active vendor of it (vendor_relationships), the
--                                  same two routes the rate_cards and rate_card_lane_pairs insert policies admit
--                                  (20251126045515).
--
-- WHO SEES WHAT. The uploader and the staff of the account see an upload, its cards and its file. "Staff" is a
-- seat on the account whose role is not an outside party's: public.trz_outside_party_role (dom080) names the outside
-- roles (customer, vendor, partner, subcontractor and the shipper_* roles) and public.trz_outside_party_accounts
-- (dom150) lists the accounts on which the caller holds one, so a guest seat on the account reads and updates
-- nothing it did not upload itself. The uploads hold a customer's rate-card file and its records, which a guest seat
-- on the same host is not entitled to (isolation-convention section 2.2 and the dom150 header). Only someone who may
-- upload into the account may create an upload; the uploader or a staff seat updates statuses (the processing runs
-- as the user who started it, or a staff seat who resumes it), and only the status columns are granted for UPDATE, so
-- an update cannot move a row to another account, uploader, file or card. Nobody deletes rows: an upload is history,
-- and it goes with its account (on delete cascade). TRUNCATE is revoked from anon and authenticated.
--
-- The restriction is written into each permissive policy and not as a restrictive companion policy (dom150's
-- shape for the domestic tables), because the uploader's own rows must stay readable to the uploader even when the
-- uploader is a guest seat on the host: a restrictive policy would hide them too. The predicate is dom150's
-- InitPlan, evaluated once per statement. An account the caller holds no outside seat on is never in the list, and
-- the caller's own personal account is never in it, so a staff seat and a personal account read as before.
--
-- DECIDED 17 Nov 2026 (Sai): an uploader whose seat or vendor relationship on the account has ended may not write the
-- status of its old uploads. The uploader branch of the update policy therefore also requires can_upload_rate_cards_to
-- (USING and WITH CHECK); the staff branch is unchanged. The read carve-out (uploaded_by = auth.uid()) is kept, so a
-- former uploader still reads what it uploaded.
--
-- REVERSE: docs/migrations-rollback/20261116130000_rate_card_uploads.down.sql. Nothing else references these
-- objects, so dropping them restores the previous state; files already kept in the bucket are removed with it.
-- =====================================================

create or replace function public.can_upload_rate_cards_to(p_account uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    public.has_role_on_account(p_account)
    or exists (
      select 1
        from public.vendor_relationships vr
       where vr.shipper_account_id = p_account
         and vr.vendor_status = 'active'
         and (vr.vendor_account_id = (select auth.uid())
              or vr.vendor_account_id in (
                   select am.account_id from public.accounts_memberships am where am.user_id = (select auth.uid())))),
    false);
$$;

comment on function public.can_upload_rate_cards_to(uuid) is
  'TRZ-356. True when the caller may upload rate cards into account p_account: a member of it, or an active vendor of it through the caller''s team or personal account (as the rate_cards insert policies admit). SECURITY INVOKER.';

revoke all on function public.can_upload_rate_cards_to(uuid) from public, anon;
grant execute on function public.can_upload_rate_cards_to(uuid) to authenticated, service_role;

create table if not exists public.rate_card_uploads (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts (id) on delete cascade,
  uploaded_by     uuid references auth.users (id) on delete set null default auth.uid(),
  file_name       text not null check (length(file_name) between 1 and 255),
  file_path       text,
  status          text not null default 'pending'
                  check (status in ('pending', 'processing', 'completed', 'partial', 'failed')),
  -- How the uploader is related to the account (vendor_relationship_id, vendor_account_id,
  -- partner_relationship_id) and the review flags the parser raised, as the card builder needs them.
  context         jsonb not null default '{}'::jsonb,
  total_cards     integer not null default 0 check (total_cards >= 0),
  succeeded_cards integer not null default 0 check (succeeded_cards >= 0),
  failed_cards    integer not null default 0 check (failed_cards >= 0),
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  completed_at    timestamptz,
  -- Where the file is kept is always {account_id}/{id}/{file name}, the path convention the bucket policies read
  -- (kit.get_storage_path_account_id): a row cannot name a file under another account or another upload.
  constraint rate_card_uploads_file_path_prefix check (
    file_path is null
    or (starts_with(file_path, account_id::text || '/' || id::text || '/')
        and length(file_path) > length(account_id::text || '/' || id::text || '/'))
  )
);

comment on table public.rate_card_uploads is
  'TRZ-356. One row per uploaded rate-card file: where it is kept, the account it writes to and the outcome.';

create index if not exists ix_rate_card_uploads_account on public.rate_card_uploads (account_id, created_at desc);

create table if not exists public.rate_card_upload_items (
  id           uuid primary key default gen_random_uuid(),
  upload_id    uuid not null references public.rate_card_uploads (id) on delete cascade,
  card_index   integer not null check (card_index >= 0),
  card_name    text not null,
  payload      jsonb not null,
  status       text not null default 'pending'
               check (status in ('pending', 'processing', 'succeeded', 'failed')),
  attempts     integer not null default 0 check (attempts >= 0),
  last_error   text,
  rate_card_id uuid references public.rate_cards (id) on delete set null,
  updated_at   timestamptz not null default now(),
  unique (upload_id, card_index)
);

comment on table public.rate_card_upload_items is
  'TRZ-356. One row per card in an uploaded file: the parsed card, its status, attempts, the last error and the rate card it built.';

create index if not exists ix_rate_card_upload_items_upload on public.rate_card_upload_items (upload_id, status);

alter table public.rate_card_uploads enable row level security;
alter table public.rate_card_upload_items enable row level security;

-- Stock Supabase gives every new public table ALL privileges for anon and authenticated through default privileges, so
-- the column-only UPDATE grant below holds only if everything is withdrawn first. Without this revoke an uploader could
-- update account_id, uploaded_by, context, created_at (and an item's payload and upload_id) on its own row.
revoke all on table public.rate_card_uploads from public, anon, authenticated;
revoke all on table public.rate_card_upload_items from public, anon, authenticated;
grant select, insert on table public.rate_card_uploads to authenticated;
grant select, insert on table public.rate_card_upload_items to authenticated;
-- UPDATE only on the columns a run changes: an update cannot move a row to another account, uploader, file or card.
grant update (status, total_cards, succeeded_cards, failed_cards, last_error, updated_at, completed_at)
  on table public.rate_card_uploads to authenticated;
grant update (status, attempts, last_error, rate_card_id, updated_at)
  on table public.rate_card_upload_items to authenticated;
grant select, insert, update, delete on table public.rate_card_uploads to service_role;
grant select, insert, update, delete on table public.rate_card_upload_items to service_role;
revoke truncate on table public.rate_card_uploads from anon, authenticated;
revoke truncate on table public.rate_card_upload_items from anon, authenticated;

-- ── rate_card_uploads ───────────────────────────────────────────────────────────

create policy rate_card_uploads_read on public.rate_card_uploads
  for select to authenticated using (
    uploaded_by = (select auth.uid())
    or (public.has_role_on_account(account_id)
        and not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  );

-- has_role_on_account is named although can_upload_rate_cards_to includes it: the RLS coverage audit reads every
-- permissive policy for the canonical has_role_on_account + (select auth.uid()) pattern.
create policy rate_card_uploads_insert on public.rate_card_uploads
  for insert to authenticated with check (
    uploaded_by = (select auth.uid())
    and (public.has_role_on_account(account_id) or public.can_upload_rate_cards_to(account_id))
  );

create policy rate_card_uploads_update on public.rate_card_uploads
  for update to authenticated
  using (
    (uploaded_by = (select auth.uid()) and public.can_upload_rate_cards_to(account_id))
    or (public.has_role_on_account(account_id)
        and not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  )
  with check (
    (uploaded_by = (select auth.uid()) and public.can_upload_rate_cards_to(account_id))
    or (public.has_role_on_account(account_id)
        and not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  );

-- ── rate_card_upload_items: visible and writable through their upload ───────────

create policy rate_card_upload_items_read on public.rate_card_upload_items
  for select to authenticated using (
    exists (select 1 from public.rate_card_uploads u
             where u.id = upload_id
               and (u.uploaded_by = (select auth.uid())
                    or (public.has_role_on_account(u.account_id)
                        and not (u.account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))))
  );

create policy rate_card_upload_items_insert on public.rate_card_upload_items
  for insert to authenticated with check (
    exists (select 1 from public.rate_card_uploads u
             where u.id = upload_id
               and u.uploaded_by = (select auth.uid())
               and public.can_upload_rate_cards_to(u.account_id))
  );

create policy rate_card_upload_items_update on public.rate_card_upload_items
  for update to authenticated
  using (
    exists (select 1 from public.rate_card_uploads u
             where u.id = upload_id
               and (u.uploaded_by = (select auth.uid())
                    or (public.has_role_on_account(u.account_id)
                        and not (u.account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))))
  )
  with check (
    exists (select 1 from public.rate_card_uploads u
             where u.id = upload_id
               and public.can_upload_rate_cards_to(u.account_id))
  );

-- ── the bucket ──────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'rate-card-uploads',
  'rate-card-uploads',
  false,
  10485760,
  array[
    'text/csv',
    'text/plain',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

create policy rate_card_uploads_storage_select on storage.objects
  for select to authenticated using (
    bucket_id = 'rate-card-uploads'
    and (owner = (select auth.uid())
         or (public.has_role_on_account(kit.get_storage_path_account_id(name))
             and not (kit.get_storage_path_account_id(name)
                      = any (((select public.trz_outside_party_accounts()))::uuid[]))))
  );

create policy rate_card_uploads_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'rate-card-uploads'
    and public.can_upload_rate_cards_to(kit.get_storage_path_account_id(name))
  );
