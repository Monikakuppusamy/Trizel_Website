-- =====================================================
-- Create migration utility tables and enable RLS
--
-- migration_conflicts and migration_log were created
-- during the QA → Prod data migration (April 2026).
-- Creating them in Dev/QA for consistency and enabling
-- RLS on all environments. Service role only —
-- no policies = all non-service-role access blocked.
-- =====================================================

-- -----------------------------------------------------
-- 1. migration_conflicts
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS public.migration_conflicts (
  id                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  migration_run_at   timestamp with time zone          DEFAULT now(),
  table_name         text                     NOT NULL,
  conflict_key       text                     NOT NULL,
  conflict_value     text                     NOT NULL,
  qa_record          jsonb                    NOT NULL,
  prod_record        jsonb                    NOT NULL,
  resolution_status  text                              DEFAULT 'pending'::text,
  resolved_by        text,
  resolved_at        timestamp with time zone,
  notes              text,
  run_id             uuid,
  PRIMARY KEY (id)
);

ALTER TABLE public.migration_conflicts ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------
-- 2. migration_log
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS public.migration_log (
  id               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  run_id           uuid                     NOT NULL,
  logged_at        timestamp with time zone          DEFAULT now(),
  level            text                     NOT NULL,
  step             text                     NOT NULL,
  message          text                     NOT NULL,
  rows_inserted    integer,
  rows_conflicted  integer,
  rows_skipped     integer,
  error_detail     text,
  PRIMARY KEY (id)
);

ALTER TABLE public.migration_log ENABLE ROW LEVEL SECURITY;