-- =====================================================
-- Update Rate Card Charges Uniqueness to Include Currency
-- Date: February 19, 2026
--
-- Problem: The same charge code can legitimately appear in multiple currency
-- segments (e.g., charge 2023 in CNY and charge 2023 in AUD). The v3 trigger
-- rejects the second insert because it only checks (lane_pair_id, charge_code_id, uom).
--
-- Fix: Include charge_currency in the uniqueness tuple:
-- - Regular charges: unique on (lane_pair_id, charge_code_id, uom, charge_currency)
-- - "Other" charges (9999): unique on (lane_pair_id, charge_code_id, description, uom, charge_currency)
-- =====================================================

-- Drop the v3 trigger and function
DROP TRIGGER IF EXISTS validate_charge_uniqueness_v3_trigger ON public.rate_card_charges;
DROP FUNCTION IF EXISTS public.validate_charge_code_uniqueness_v3();

-- Create v4 with charge_currency in uniqueness check
CREATE OR REPLACE FUNCTION public.validate_charge_code_uniqueness_v4()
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
        -- For "Other" charges, check uniqueness by (lane_pair_id, description, uom, charge_currency)
        SELECT COUNT(*)
        INTO v_count
        FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = NEW.lane_pair_id
          AND rcc.charge_code_id = NEW.charge_code_id
          AND COALESCE(rcc.charge_description, '') = COALESCE(NEW.charge_description, '')
          AND COALESCE(rcc.uom, 'per container') = COALESCE(NEW.uom, 'per container')
          AND COALESCE(rcc.charge_currency, 'USD') = COALESCE(NEW.charge_currency, 'USD')
          AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

        IF v_count > 0 THEN
            RAISE EXCEPTION 'Duplicate charge: An "Other" charge with the same description (%), UOM (%), and currency (%) already exists for this lane pair',
                NEW.charge_description, NEW.uom, NEW.charge_currency;
        END IF;
    ELSE
        -- For regular charges, check uniqueness by (lane_pair_id, charge_code_id, uom, charge_currency)
        -- This allows same charge code with different currencies (e.g., 2023 in CNY and 2023 in AUD)
        SELECT COUNT(*)
        INTO v_count
        FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = NEW.lane_pair_id
          AND rcc.charge_code_id = NEW.charge_code_id
          AND COALESCE(rcc.uom, 'per container') = COALESCE(NEW.uom, 'per container')
          AND COALESCE(rcc.charge_currency, 'USD') = COALESCE(NEW.charge_currency, 'USD')
          AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

        IF v_count > 0 THEN
            RAISE EXCEPTION 'Duplicate charge: Charge code with the same UOM (%) and currency (%) already exists for this lane pair',
                NEW.uom, NEW.charge_currency;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Create the new trigger
CREATE TRIGGER validate_charge_uniqueness_v4_trigger
    BEFORE INSERT OR UPDATE ON public.rate_card_charges
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_charge_code_uniqueness_v4();

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.validate_charge_code_uniqueness_v4() TO authenticated, service_role;
