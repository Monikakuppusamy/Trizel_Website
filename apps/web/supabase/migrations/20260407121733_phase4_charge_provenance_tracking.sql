-- =====================================================
-- PHASE 4: CHARGE PROVENANCE TRACKING
--
-- Adds override detection columns to rate_card_charges
-- so the system knows when a template-linked charge has
-- been manually edited (UC-4.2) and which fields changed.
--
-- The existing columns (charge_template_id, original_template_id,
-- is_template_linked, template_snapshot, template_version_id)
-- already track provenance origin (UC-4.1). This migration
-- adds the override layer on top.
-- =====================================================

-- =====================================================
-- STEP 1: Add override tracking columns
-- =====================================================

ALTER TABLE public.rate_card_charges
  ADD COLUMN IF NOT EXISTS is_overridden BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.rate_card_charges
  ADD COLUMN IF NOT EXISTS overridden_at TIMESTAMPTZ;

ALTER TABLE public.rate_card_charges
  ADD COLUMN IF NOT EXISTS overridden_fields TEXT[] DEFAULT '{}';

COMMENT ON COLUMN public.rate_card_charges.is_overridden IS
  'True when a template-linked charge has been manually edited. Prevents template propagation from overwriting negotiated rates (UC-4.2, UC-5.2).';

COMMENT ON COLUMN public.rate_card_charges.overridden_at IS
  'Timestamp of when the charge was first manually overridden.';

COMMENT ON COLUMN public.rate_card_charges.overridden_fields IS
  'List of field names that were changed from the template values (e.g., charge_amount, charge_currency, uom).';

-- Constraint: overridden_at must be set when is_overridden is true
ALTER TABLE public.rate_card_charges
  ADD CONSTRAINT chk_override_timestamp CHECK (
    is_overridden = false OR overridden_at IS NOT NULL
  );

-- =====================================================
-- STEP 2: Index for querying overridden charges
-- Used by Phase 5 propagation to skip overridden charges
-- =====================================================

CREATE INDEX idx_rcc_template_override
  ON public.rate_card_charges (charge_template_id, is_overridden)
  WHERE is_template_linked = true;

CREATE INDEX idx_rcc_original_template
  ON public.rate_card_charges (original_template_id)
  WHERE original_template_id IS NOT NULL;

-- =====================================================
-- STEP 3: Trigger to auto-detect overrides
--
-- On UPDATE of a template-linked charge, compares the
-- new values against template_snapshot.original_values.
-- If any tracked field differs, sets is_overridden = true.
-- =====================================================

CREATE OR REPLACE FUNCTION public.trigger_detect_charge_override()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_snapshot jsonb;
  v_original jsonb;
  v_changed_fields text[] := '{}';
BEGIN
  -- Only check template-linked charges
  IF NOT COALESCE(NEW.is_template_linked, false) THEN
    RETURN NEW;
  END IF;

  -- Get original values from template_snapshot
  v_snapshot := NEW.template_snapshot;
  IF v_snapshot IS NULL THEN
    RETURN NEW;
  END IF;

  v_original := v_snapshot->'original_values';
  IF v_original IS NULL THEN
    RETURN NEW;
  END IF;

  -- Compare tracked fields against original template values
  IF v_original->>'charge_amount' IS NOT NULL
     AND NEW.charge_amount IS DISTINCT FROM (v_original->>'charge_amount')::numeric THEN
    v_changed_fields := array_append(v_changed_fields, 'charge_amount');
  END IF;

  IF v_original->>'charge_currency' IS NOT NULL
     AND NEW.charge_currency IS DISTINCT FROM v_original->>'charge_currency' THEN
    v_changed_fields := array_append(v_changed_fields, 'charge_currency');
  END IF;

  IF v_original->>'uom' IS NOT NULL
     AND NEW.uom IS DISTINCT FROM v_original->>'uom' THEN
    v_changed_fields := array_append(v_changed_fields, 'uom');
  END IF;

  IF v_original->>'charge_segment' IS NOT NULL
     AND NEW.charge_segment IS DISTINCT FROM v_original->>'charge_segment' THEN
    v_changed_fields := array_append(v_changed_fields, 'charge_segment');
  END IF;

  -- Set override flags if any fields changed
  IF array_length(v_changed_fields, 1) > 0 THEN
    NEW.is_overridden := true;
    NEW.overridden_fields := v_changed_fields;
    IF OLD.is_overridden = false OR OLD.overridden_at IS NULL THEN
      NEW.overridden_at := now();
    END IF;
  ELSE
    -- Values match template again (user reverted) — clear override
    NEW.is_overridden := false;
    NEW.overridden_at := NULL;
    NEW.overridden_fields := '{}';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.trigger_detect_charge_override IS
  'Auto-detects when a template-linked rate card charge is manually edited. Compares current values against template_snapshot.original_values and sets is_overridden accordingly.';

CREATE TRIGGER trg_detect_charge_override
  BEFORE UPDATE OF charge_amount, charge_currency, uom, charge_segment
  ON public.rate_card_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_detect_charge_override();
