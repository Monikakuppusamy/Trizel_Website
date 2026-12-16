-- =====================================================================
-- Completes the revert of PR #366/#367 (feature/shipment-emailprocessing),
-- which was reverted at the application/migration-file level (PR #371) but
-- never had its actual database schema changes undone.
--
-- The original migration (20260630120000_shipment_email_ingestion.sql) and
-- its rollback script (supabase/rollbacks/20260630120000_shipment_email_ingestion.down.sql)
-- were both deleted by the revert, so this migration re-creates that rollback
-- as a proper, tracked migration -- restoring the schema to its pre-feature
-- state. Content is unchanged from the original rollback script.
--
-- NOTE: this migration only cleans up the schema. It does NOT fix the
-- "remote migration version not found locally" CI error for
-- 20260630120000 -- that requires running, against the target project:
--   supabase migration repair --status reverted 20260630120000
-- =====================================================================

-- Drop the shipment email import tracking table (its trigger, policies and
-- indexes drop with it).
drop table if exists public.shipment_email_imports;

-- Remove inbound email routing column + its index/constraint.
drop index if exists public.idx_incoming_emails_entity_type;

alter table public.incoming_emails
  drop constraint if exists incoming_emails_entity_type_check;

alter table public.incoming_emails
  drop column if exists entity_type;
