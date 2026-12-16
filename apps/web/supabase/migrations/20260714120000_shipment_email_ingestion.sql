-- ============================================================================
-- Shipment email ingestion — Phase 1 (plumbing)
--
-- Adds the ability to route an inbound email to the correct processor and to
-- track shipment-CSV/XLSX imports that arrive by email. Designed to be additive
-- and non-disruptive to the existing invoice email pipeline:
--   * incoming_emails.entity_type defaults to 'invoice', so every existing row
--     and every email that predates prefix-routing keeps its current behaviour.
--   * No existing type/enum/policy is modified.
--
-- Rollback: see supabase/rollbacks/20260630120000_shipment_email_ingestion.down.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Route inbound emails by type (invoice vs shipment).
--    text + CHECK (not an enum) so the column can be dropped cleanly on rollback.
-- ----------------------------------------------------------------------------
alter table public.incoming_emails
  add column if not exists entity_type text not null default 'invoice'
    constraint incoming_emails_entity_type_check
    check (entity_type in ('invoice', 'shipment'));

comment on column public.incoming_emails.entity_type is
  'Which processor handles this email, derived from the recipient local-part prefix (e.g. "invoices+" vs "shipment+"). Defaults to invoice for backward compatibility.';

create index if not exists idx_incoming_emails_entity_type
  on public.incoming_emails (entity_type);

-- ----------------------------------------------------------------------------
-- 2. Shipment email import tracking.
--    One row per inbound shipment email: provides idempotency (unique
--    incoming_email_id), the sender-of-record for audit ("from whom the mail
--    came"), the outcome summary, and rejection/error detail.
-- ----------------------------------------------------------------------------
create table if not exists public.shipment_email_imports (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts (id) on delete cascade not null,
  -- Unique => the cron processor can never double-process the same email even
  -- if the webhook is redelivered.
  incoming_email_id uuid references public.incoming_emails (id) on delete cascade not null unique,
  -- The verbatim From address, kept even when the sender is not a platform user.
  sender text,
  attachment_file_name text,
  status text not null default 'pending'
    constraint shipment_email_imports_status_check
    check (status in ('pending', 'processing', 'processed', 'failed', 'rejected')),
  -- Why an email was rejected (allow-list / auth / format) — distinct from a
  -- processing error.
  rejection_reason text,
  error_message text,
  -- Aggregated outcome (updateCount/createCount/skipCount/errorCount/unmatchedCount/...).
  summary jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  processed_at timestamptz
);

comment on table public.shipment_email_imports is
  'Tracks shipment CSV/XLSX imports that arrive by email: idempotency key, sender-of-record for audit, and the processing outcome.';

create index if not exists idx_shipment_email_imports_account_id
  on public.shipment_email_imports (account_id);
create index if not exists idx_shipment_email_imports_status
  on public.shipment_email_imports (status);

-- ----------------------------------------------------------------------------
-- 3. RLS — account members may read their own import history; only the
--    service_role (the cron processor / admin client) may write.
-- ----------------------------------------------------------------------------
alter table public.shipment_email_imports enable row level security;

create policy "shipment_email_imports_select_own_account"
  on public.shipment_email_imports
  for select
  to authenticated
  using (public.has_role_on_account(account_id));

create policy "shipment_email_imports_service_role_all"
  on public.shipment_email_imports
  for all
  using (auth.role() = 'service_role');

-- ----------------------------------------------------------------------------
-- 4. updated_at maintenance — reuse the existing trigger function created by
--    the email ingestion schema migration.
-- ----------------------------------------------------------------------------
create trigger set_shipment_email_imports_updated_at
  before update on public.shipment_email_imports
  for each row
  execute function public.set_current_timestamp_updated_at();
