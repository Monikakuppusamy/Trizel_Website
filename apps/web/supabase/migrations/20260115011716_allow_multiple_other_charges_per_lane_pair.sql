-- Migration: Allow multiple "Other" (9999) charges per lane pair
--
-- Problem: The unique constraint unique_lane_pair_charge_standard prevents
-- multiple charges with the same charge_code_id per lane pair. When vendor
-- CSV files have unmapped charge codes, they all fall back to the "Other"
-- charge code (9999), causing unique constraint violations.
--
-- Solution: Modify the constraint to exclude charge code 9999, allowing
-- multiple "Other" charges per lane pair while still enforcing uniqueness
-- for all other charge codes.

DO $$
DECLARE
    other_charge_code_id uuid;
BEGIN
    -- Look up the UUID for charge code 9999 ("Other")
    SELECT id INTO other_charge_code_id
    FROM public.charge_codes
    WHERE charge_code = 9999;

    -- If charge code 9999 exists, recreate the constraint excluding it
    IF other_charge_code_id IS NOT NULL THEN
        -- Drop the existing constraint
        DROP INDEX IF EXISTS public.unique_lane_pair_charge_standard;

        -- Recreate the constraint excluding the "Other" charge code
        -- This allows multiple "Other" charges per lane pair while maintaining
        -- uniqueness for all mapped charge codes
        EXECUTE format(
            'CREATE UNIQUE INDEX unique_lane_pair_charge_standard
             ON public.rate_card_charges
             USING btree (lane_pair_id, charge_code_id, COALESCE(uom, ''''::text))
             WHERE (charge_code_id IS NOT NULL AND charge_code_id != %L)',
            other_charge_code_id
        );

        RAISE NOTICE 'Successfully updated unique constraint to exclude charge code 9999 (ID: %)', other_charge_code_id;
    ELSE
        RAISE WARNING 'Charge code 9999 (Other) not found. Constraint not modified.';
    END IF;
END $$;
