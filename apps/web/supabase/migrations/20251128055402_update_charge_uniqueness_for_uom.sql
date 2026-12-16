-- =====================================================
-- Update Rate Card Charges Uniqueness Constraint
-- Date: November 28, 2025
--
-- This migration updates the uniqueness validation for rate card charges to:
-- 1. Allow same charge code to appear multiple times with DIFFERENT UOMs
-- 2. Reject same charge code + same UOM for the same lane pair
-- 3. Continue handling "Other" charges (9999) with description + UOM uniqueness
--
-- Example: 1014 (Per Container), 1014 (Per BL), 1014 (Per CBM) - ALL ACCEPTED
-- Example: 1014 (Per Container), 1014 (Per Container) - REJECTED (duplicate)
-- =====================================================

-- Drop the existing trigger first (created in 20250731053449_add_charge_name_column.sql)
DROP TRIGGER IF EXISTS validate_charge_uniqueness_v2_trigger ON public.rate_card_charges;
DROP FUNCTION IF EXISTS public.validate_charge_code_uniqueness_v2();

-- Create the new uniqueness validation function
-- This version checks uniqueness on (lane_pair_id, charge_code_id, uom) tuple
CREATE OR REPLACE FUNCTION public.validate_charge_code_uniqueness_v3()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_is_other_charge BOOLEAN;
    v_count INTEGER;
BEGIN
    -- Check if this is an "Other" charge (charge_code = 9999)
    SELECT EXISTS (
        SELECT 1
        FROM public.charge_codes
        WHERE id = NEW.charge_code_id
        AND charge_code = 9999
    ) INTO v_is_other_charge;

    IF v_is_other_charge THEN
        -- For "Other" charges, check uniqueness by (lane_pair_id, description, uom)
        -- "Other" charges are differentiated by their description (vendor charge name)
        SELECT COUNT(*)
        INTO v_count
        FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = NEW.lane_pair_id
          AND rcc.charge_code_id = NEW.charge_code_id
          AND COALESCE(rcc.charge_description, '') = COALESCE(NEW.charge_description, '')
          AND COALESCE(rcc.uom, 'per container') = COALESCE(NEW.uom, 'per container')
          AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

        IF v_count > 0 THEN
            RAISE EXCEPTION 'Duplicate charge: An "Other" charge with the same description (%) and UOM (%) already exists for this lane pair',
                NEW.charge_description, NEW.uom;
        END IF;
    ELSE
        -- For regular charges, check uniqueness by (lane_pair_id, charge_code_id, uom)
        -- This allows same charge code with different UOMs (e.g., 1014 Per Container AND 1014 Per BL)
        SELECT COUNT(*)
        INTO v_count
        FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = NEW.lane_pair_id
          AND rcc.charge_code_id = NEW.charge_code_id
          AND COALESCE(rcc.uom, 'per container') = COALESCE(NEW.uom, 'per container')
          AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

        IF v_count > 0 THEN
            RAISE EXCEPTION 'Duplicate charge: Charge code with the same UOM (%) already exists for this lane pair',
                NEW.uom;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Create the new trigger
CREATE TRIGGER validate_charge_uniqueness_v3_trigger
    BEFORE INSERT OR UPDATE ON public.rate_card_charges
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_charge_code_uniqueness_v3();

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.validate_charge_code_uniqueness_v3() TO authenticated, service_role;

-- =====================================================
-- Migration Notes:
--
-- Previous behavior:
-- - Uniqueness was on (lane_pair_id, charge_code_id) only
-- - Same charge code was rejected even with different UOMs
--
-- New behavior:
-- - Uniqueness is on (lane_pair_id, charge_code_id, uom) tuple
-- - Same charge code with different UOMs is ALLOWED
-- - Same charge code with same UOM is REJECTED
-- - "Other" charges (9999) still check (description, uom) for uniqueness
--
-- Example scenarios:
-- 1. Insert charge code 1014 with UOM "per container" -> SUCCESS
-- 2. Insert charge code 1014 with UOM "per bl" (same lane pair) -> SUCCESS
-- 3. Insert charge code 1014 with UOM "per cbm" (same lane pair) -> SUCCESS
-- 4. Insert charge code 1014 with UOM "per container" again -> REJECTED (duplicate)
-- =====================================================
