-- =====================================================
-- Fix Rate Card Charges for "Other" charge codes
-- Date: July 31, 2025
-- 
-- This migration fixes the issue with "Other" charges by:
-- 1. Removing the incorrect validation function
-- 2. Updating the approach for "Other" charges
-- =====================================================

-- Drop the existing trigger and function that's causing the error
DROP TRIGGER IF EXISTS validate_charge_uniqueness_trigger ON public.rate_card_charges;
DROP FUNCTION IF EXISTS public.validate_charge_code_uniqueness();

-- For "Other" charges, we'll rely on the UI to handle the uniqueness
-- Since we don't have a charge_name column, we can't validate uniqueness of "Other" charges at the DB level
-- The unique index on (lane_pair_id, charge_code_id, uom) will still prevent exact duplicates

-- Add a comment to explain the limitation
COMMENT ON TABLE public.rate_card_charges IS 'Charges for rate card lane pairs. Note: "Other" charges (charge_code = 9999) can be duplicated with the same UOM since we cannot differentiate them without a charge_name column.';

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_card_charges TO authenticated;

-- =====================================================
-- Alternative approach: Add a description field that can be used for "Other" charges
-- =====================================================

-- Check if charge_description column exists, if not add it
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'rate_card_charges'
        AND column_name = 'charge_description'
    ) THEN
        ALTER TABLE public.rate_card_charges
        ADD COLUMN charge_description TEXT;
        
        COMMENT ON COLUMN public.rate_card_charges.charge_description IS 'Description of the charge, especially useful for "Other" charge types';
    END IF;
END $$;

-- Create a new validation function that uses charge_description for "Other" charges
CREATE OR REPLACE FUNCTION public.validate_charge_code_uniqueness_v2()
RETURNS TRIGGER
LANGUAGE plpgsql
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
    
    -- For "Other" charges, we check uniqueness by description + uom
    IF v_is_other_charge THEN
        -- Only validate if description is provided
        IF NEW.charge_description IS NOT NULL AND NEW.charge_description != '' THEN
            SELECT COUNT(*)
            INTO v_count
            FROM public.rate_card_charges rcc
            WHERE rcc.lane_pair_id = NEW.lane_pair_id
              AND rcc.charge_code_id = NEW.charge_code_id
              AND rcc.charge_description = NEW.charge_description
              AND COALESCE(rcc.uom, '') = COALESCE(NEW.uom, '')
              AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);
              
            IF v_count > 0 THEN
                RAISE EXCEPTION 'An "Other" charge with the same description and UOM already exists for this lane pair';
            END IF;
        END IF;
    END IF;
    
    -- The unique index will handle standard charges automatically
    
    RETURN NEW;
END;
$$;

-- Create trigger for validation
CREATE TRIGGER validate_charge_uniqueness_v2_trigger
    BEFORE INSERT OR UPDATE ON public.rate_card_charges
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_charge_code_uniqueness_v2();

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.validate_charge_code_uniqueness_v2() TO authenticated, service_role;

-- =====================================================
-- Migration Notes:
-- 
-- Since rate_card_charges doesn't have a charge_name column,
-- we're using the charge_description field to differentiate
-- "Other" charges. The UI should populate this field with
-- the custom charge name when "Other" is selected.
-- =====================================================