-- =====================================================
-- PERCENTAGE CHARGE BASE LINKAGE (Phase 3)
--
-- When a charge's UoM is set to %, the user must specify
-- which other charge codes it applies to ("Apply % to").
-- This linkage lives at the charge-usage level (template
-- charges, rate card charges) — NOT on the charge code
-- definition, because charge codes are UoM-independent.
--
-- Design principle: Charge codes identify the ACTIVITY.
-- UoM is applied when the charge is USED in a template
-- or rate card. The same charge code can be % in one
-- template and per-container in another.
-- =====================================================

-- =====================================================
-- STEP 1: Add base_charge_code_ids to charge_template_charges
-- Stores the "Apply % to" linkage for template charges
-- =====================================================

ALTER TABLE public.charge_template_charges
  ADD COLUMN IF NOT EXISTS base_charge_code_ids uuid[]
    DEFAULT '{}';

COMMENT ON COLUMN public.charge_template_charges.base_charge_code_ids IS
  'When UoM = %, lists the charge code IDs that form the calculation base. The % amount is applied to the sum of all base charges. Empty for non-% charges.';

-- =====================================================
-- STEP 2: Add base_charge_code_ids to rate_card_charges
-- Same pattern for rate card lane pair charges
-- =====================================================

ALTER TABLE public.rate_card_charges
  ADD COLUMN IF NOT EXISTS base_charge_code_ids uuid[]
    DEFAULT '{}';

COMMENT ON COLUMN public.rate_card_charges.base_charge_code_ids IS
  'When UoM = %, lists the charge code IDs that form the calculation base. The % amount is applied to the sum of all base charges. Empty for non-% charges.';

-- =====================================================
-- STEP 3: Validation function
-- Checks that % charges have valid base references
-- within the same set of charges (template or rate card)
-- =====================================================

CREATE OR REPLACE FUNCTION public.validate_percentage_charge_bases(
  p_charges jsonb
)
RETURNS TABLE (
  charge_index int,
  error_type text,
  error_message text
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_charge jsonb;
  v_idx int;
  v_uom text;
  v_base_ids uuid[];
  v_base_id uuid;
  v_all_charge_code_ids uuid[];
  v_visited uuid[];
  v_queue uuid[];
  v_current uuid;
  v_charge_code_id uuid;
BEGIN
  -- Collect all charge_code_ids in the set
  SELECT COALESCE(array_agg(
    (elem->>'charge_code_id')::uuid
  ), '{}')
  INTO v_all_charge_code_ids
  FROM jsonb_array_elements(p_charges) elem
  WHERE elem->>'charge_code_id' IS NOT NULL;

  -- Check each charge
  FOR v_idx IN 0..jsonb_array_length(p_charges) - 1 LOOP
    v_charge := p_charges->v_idx;
    v_uom := v_charge->>'uom';
    v_charge_code_id := (v_charge->>'charge_code_id')::uuid;

    -- Skip non-% charges (check both '%' and 'PCT')
    IF v_uom NOT IN ('%', 'PCT') OR v_charge_code_id IS NULL THEN
      CONTINUE;
    END IF;

    -- Get base_charge_code_ids
    SELECT COALESCE(array_agg(val::uuid), '{}')
    INTO v_base_ids
    FROM jsonb_array_elements_text(
      COALESCE(v_charge->'base_charge_code_ids', '[]'::jsonb)
    ) val;

    -- Rule 1: Must have at least one base
    IF array_length(v_base_ids, 1) IS NULL OR array_length(v_base_ids, 1) = 0 THEN
      charge_index := v_idx;
      error_type := 'missing_base';
      error_message := 'Percentage charge must specify at least one base charge in "Apply % to"';
      RETURN NEXT;
      CONTINUE;
    END IF;

    -- Rule 2: All bases must exist in the same charge set
    FOREACH v_base_id IN ARRAY v_base_ids LOOP
      IF NOT (v_base_id = ANY(v_all_charge_code_ids)) THEN
        charge_index := v_idx;
        error_type := 'base_not_in_set';
        error_message := format('Base charge %s is not present in this template/rate card', v_base_id);
        RETURN NEXT;
      END IF;
    END LOOP;

    -- Rule 3: Circular dependency detection (within this charge set)
    -- Check if following the base chain leads back to this charge
    v_visited := ARRAY[v_charge_code_id];
    v_queue := v_base_ids;

    WHILE array_length(v_queue, 1) > 0 LOOP
      v_current := v_queue[1];
      v_queue := v_queue[2:];

      IF v_current = v_charge_code_id THEN
        charge_index := v_idx;
        error_type := 'circular_dependency';
        error_message := 'Circular dependency detected — this charge references a base that eventually references back to itself';
        RETURN NEXT;
        EXIT;
      END IF;

      IF v_current = ANY(v_visited) THEN
        CONTINUE;
      END IF;

      v_visited := array_append(v_visited, v_current);

      -- Find if v_current is also a % charge in this set with its own bases
      FOR v_charge IN SELECT elem FROM jsonb_array_elements(p_charges) elem
        WHERE (elem->>'charge_code_id')::uuid = v_current
        AND elem->>'uom' IN ('%', 'PCT')
      LOOP
        SELECT COALESCE(array_agg(val::uuid), '{}')
        INTO v_base_ids
        FROM jsonb_array_elements_text(
          COALESCE(v_charge->'base_charge_code_ids', '[]'::jsonb)
        ) val;

        v_queue := v_queue || v_base_ids;
      END LOOP;
    END LOOP;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_percentage_charge_bases(jsonb) TO authenticated;

COMMENT ON FUNCTION public.validate_percentage_charge_bases IS
  'Validates % charges within a charge set (template or rate card). Checks: base linkage exists, bases are present in the set, no circular dependencies.';
