-- =====================================================
-- Rate Card Charge Enhancements Migration
-- Date: July 31, 2025
-- 
-- This migration implements three enhancements:
-- 1. Allow multiple charge codes with same code but different UOM
-- 2. Add "Other" charge code option with free text
-- 3. Enable multi-carrier selection for lane pairs (UI only, no DB changes needed)
-- =====================================================

-- =====================================================
-- 1. Create "Other" charge code entry
-- =====================================================
INSERT INTO public.charge_codes (
    id,
    charge_code,
    charge_name,
    charge_display_name,
    description,
    segment,
    category,
    sub_category,
    is_active,
    sort_order,
    created_at,
    updated_at
) VALUES (
    gen_random_uuid(),
    9999, -- Using 9999 as the code for "Other"
    'Other Charge',
    '9999 - Other Charge',
    'Custom charge not in standard list - use charge name to specify',
    'MGMT', -- Default to management segment, but can be overridden
    'Other',
    'Custom',
    true,
    999, -- Sort at the end
    NOW(),
    NOW()
) ON CONFLICT (charge_code) DO NOTHING;

-- =====================================================
-- 2. Remove any existing unique constraints on charge_code_id only
-- =====================================================
-- First, check and drop any existing constraints that might conflict
DO $$
BEGIN
    -- Drop constraint if it exists
    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'unique_lane_pair_charge_code'
    ) THEN
        ALTER TABLE public.rate_card_charges
        DROP CONSTRAINT unique_lane_pair_charge_code;
    END IF;
    
    -- Drop any existing indexes that might conflict
    IF EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE indexname = 'unique_lane_pair_charge_standard'
    ) THEN
        DROP INDEX unique_lane_pair_charge_standard;
    END IF;
    
    IF EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE indexname = 'unique_lane_pair_charge_other'
    ) THEN
        DROP INDEX unique_lane_pair_charge_other;
    END IF;
END $$;

-- =====================================================
-- 3. Drop existing functions and triggers if they exist
-- =====================================================
DROP TRIGGER IF EXISTS validate_charge_uniqueness_trigger ON public.rate_card_charges;
DROP FUNCTION IF EXISTS public.validate_charge_code_uniqueness();
DROP FUNCTION IF EXISTS public.is_other_charge_code(UUID);

-- =====================================================
-- 4. Create function to identify "Other" charge codes
-- =====================================================
CREATE OR REPLACE FUNCTION public.is_other_charge_code(p_charge_code_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
    -- We check if the charge_code_id belongs to charge_code 9999
    -- This is a simplified approach that assumes the ID won't change
    SELECT EXISTS (
        SELECT 1 
        FROM public.charge_codes 
        WHERE id = p_charge_code_id 
        AND charge_code = 9999
    );
$$;

-- =====================================================
-- 5. Create unique constraints using a different approach
-- =====================================================

-- For standard charges: unique on lane_pair + charge_code + uom
-- We'll handle "Other" charges separately in the trigger
CREATE UNIQUE INDEX unique_lane_pair_charge_standard 
ON public.rate_card_charges (lane_pair_id, charge_code_id, COALESCE(uom, ''))
WHERE charge_code_id IS NOT NULL;

-- =====================================================
-- 6. Create helper function to validate charge uniqueness
-- =====================================================
CREATE OR REPLACE FUNCTION public.validate_charge_code_uniqueness()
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
    
    -- For "Other" charges, check uniqueness by charge_name + uom
    IF v_is_other_charge THEN
        SELECT COUNT(*)
        INTO v_count
        FROM public.rate_card_charges rcc
        JOIN public.charge_codes cc ON cc.id = rcc.charge_code_id
        WHERE rcc.lane_pair_id = NEW.lane_pair_id
          AND cc.charge_code = 9999
          AND rcc.charge_name = NEW.charge_name
          AND COALESCE(rcc.uom, '') = COALESCE(NEW.uom, '')
          AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);
          
        IF v_count > 0 THEN
            RAISE EXCEPTION 'An "Other" charge with the same name and UOM already exists for this lane pair';
        END IF;
    END IF;
    
    -- The unique index will handle standard charges automatically
    
    RETURN NEW;
END;
$$;

-- Create trigger for validation
CREATE TRIGGER validate_charge_uniqueness_trigger
    BEFORE INSERT OR UPDATE ON public.rate_card_charges
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_charge_code_uniqueness();

-- =====================================================
-- 7. Add indexes for performance
-- =====================================================
-- Check if charge_name column exists before creating index
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'rate_card_charges'
        AND column_name = 'charge_name'
    ) THEN
        CREATE INDEX IF NOT EXISTS idx_rate_card_charges_charge_name 
        ON public.rate_card_charges(charge_name);
    END IF;
END $$;

-- Create an index to help identify "Other" charges quickly
CREATE INDEX IF NOT EXISTS idx_charge_codes_charge_code_9999
ON public.charge_codes(id)
WHERE charge_code = 9999;

-- =====================================================
-- 8. Grant necessary permissions
-- =====================================================
GRANT EXECUTE ON FUNCTION public.is_other_charge_code(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_charge_code_uniqueness() TO authenticated, service_role;

-- =====================================================
-- 9. Add helpful comments
-- =====================================================
COMMENT ON FUNCTION public.is_other_charge_code(UUID) IS 'Checks if a charge_code_id belongs to the "Other" charge code (9999)';
COMMENT ON FUNCTION public.validate_charge_code_uniqueness() IS 'Validates charge uniqueness - standard charges by code+uom, "Other" charges by name+uom';

-- =====================================================
-- Migration Notes:
-- 
-- For Enhancement #3 (Multi-carrier selection):
-- No database changes are needed. The UI will handle creating
-- multiple lane pair records, one for each selected carrier.
-- The existing schema already supports this pattern.
-- =====================================================