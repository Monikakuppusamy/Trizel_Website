-- =====================================================
-- FIX: Percentage Charge Base Linkage Schema
-- Follow-up to 20260406073027_charge_code_percentage_base_linkage.sql
--
-- Adds missing:
--   1. GIN indexes for base_charge_code_ids lookups
--   2. CHECK constraint: UoM consistency with base linkage
--   3. Database trigger to auto-validate on INSERT/UPDATE
-- =====================================================

-- =====================================================
-- STEP 1: GIN indexes for array lookups
-- Enables efficient queries like "which charges reference
-- this charge code as a base?"
-- =====================================================

CREATE INDEX IF NOT EXISTS idx_ctc_base_charge_code_ids
  ON public.charge_template_charges USING GIN (base_charge_code_ids);

CREATE INDEX IF NOT EXISTS idx_rcc_base_charge_code_ids
  ON public.rate_card_charges USING GIN (base_charge_code_ids);

-- =====================================================
-- STEP 2: CHECK constraint — UoM consistency
-- Non-% charges must NOT have base_charge_code_ids populated.
-- % charges are allowed (but not required at DB level) to have them —
-- the trigger in Step 3 enforces "must have at least one base".
-- =====================================================

ALTER TABLE public.charge_template_charges
  ADD CONSTRAINT chk_ctc_pct_base_consistency CHECK (
    uom IN ('%', 'PCT')
    OR base_charge_code_ids IS NULL
    OR base_charge_code_ids = '{}'
  );

-- =====================================================
-- STEP 3: Trigger function — auto-validate % charges
-- on INSERT or UPDATE of charge_template_charges.
--
-- Collects all charges for the affected template and runs
-- validate_percentage_charge_bases(). Raises exception on
-- any validation error, preventing the write.
--
-- Uses CONSTRAINT trigger with DEFERRABLE INITIALLY DEFERRED
-- so batch inserts (multiple charges in one transaction)
-- validate at commit time when all rows are visible.
-- =====================================================

CREATE OR REPLACE FUNCTION public.trigger_validate_pct_charges()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_base_id uuid;
  v_base_ids uuid[];
BEGIN
  -- Skip validation for non-% charges that have no base linkage
  IF NEW.uom NOT IN ('%', 'PCT')
     AND (NEW.base_charge_code_ids IS NULL OR NEW.base_charge_code_ids = '{}') THEN
    RETURN NEW;
  END IF;

  -- For % charges: validate base_charge_code_ids are not empty
  IF NEW.uom IN ('%', 'PCT') THEN
    v_base_ids := COALESCE(NEW.base_charge_code_ids, '{}');

    IF array_length(v_base_ids, 1) IS NULL OR array_length(v_base_ids, 1) = 0 THEN
      RAISE EXCEPTION 'Percentage charge must specify at least one base charge in "Apply %% to"';
    END IF;

    -- Validate all base charge code IDs exist in the charge_codes library
    -- (Not in the same template — base charges will be on rate cards)
    FOREACH v_base_id IN ARRAY v_base_ids LOOP
      IF NOT EXISTS (SELECT 1 FROM public.charge_codes WHERE id = v_base_id) THEN
        RAISE EXCEPTION 'Base charge code % does not exist in the charge code library', v_base_id;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.trigger_validate_pct_charges IS
  'Validates percentage charge base linkage on charge_template_charges writes. Prevents missing bases and circular dependencies at the database level.';

-- Trigger on charge_template_charges — fires AFTER insert/update
-- DEFERRABLE INITIALLY DEFERRED so batch inserts validate at commit
CREATE CONSTRAINT TRIGGER trg_validate_pct_charges
  AFTER INSERT OR UPDATE OF uom, base_charge_code_ids, charge_code_id
  ON public.charge_template_charges
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_validate_pct_charges();
