-- ============================================================================
-- ROLLBACK for 20260630120000_shipment_email_ingestion.sql
--
-- Reverses Phase 1 of shipment email ingestion. Safe and complete: it only
-- drops objects this migration created and the entity_type column it added.
-- The shared trigger function public.set_current_timestamp_updated_at() is
-- intentionally NOT dropped — it is owned by the email ingestion schema
-- migration and is still used by incoming_emails.
--
-- Run manually against the target database to undo the migration, e.g.:
--   psql "$DATABASE_URL" -f supabase/rollbacks/20260630120000_shipment_email_ingestion.down.sql
-- ============================================================================

-- 2/3/4. Drop the shipment email import tracking table (its trigger, policies
--        and indexes drop with it).
drop table if exists public.shipment_email_imports;

-- 1. Remove inbound email routing column + its index/constraint.
drop index if exists public.idx_incoming_emails_entity_type;

alter table public.incoming_emails
  drop constraint if exists incoming_emails_entity_type_check;

alter table public.incoming_emails
  drop column if exists entity_type;
