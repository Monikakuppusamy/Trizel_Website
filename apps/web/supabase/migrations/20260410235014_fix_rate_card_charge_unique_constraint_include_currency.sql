-- RC-24: Fix rate_card_charges unique constraint to include currency.
--
-- Background:
-- The previous unique constraint on rate_card_charges was defined as
--   (lane_pair_id, charge_code_id, COALESCE(uom, ''))
-- which omits currency. A single lane can legitimately have the same charge
-- code in multiple currencies (e.g. origin charges in CNY + port-to-port
-- charges in USD for the same vendor charge code on the same UoM). Under the
-- previous constraint those valid multi-currency lines collided at INSERT.
--
-- PR #167 tried to sidestep the collision by making the CSV parser dedupe on
-- (chargeCode, uom) and silently drop the second occurrence, but that deleted
-- real rate data (see RC-24 in Notion). The correct fix is to extend the
-- constraint so multi-currency entries are first-class, while still catching
-- true duplicates (same code + uom + currency on the same lane).
--
-- This migration drops the old partial unique index and recreates it with
-- currency included in the key, preserving the existing exclusion of charge
-- code 9999 ("Other") which is allowed to repeat per migration
-- 20260115011716_allow_multiple_other_charges_per_lane_pair.sql.

DO $$
DECLARE
    other_charge_code_id uuid;
BEGIN
    -- Look up the UUID for charge code 9999 ("Other")
    SELECT id INTO other_charge_code_id
    FROM public.charge_codes
    WHERE charge_code = 9999;

    -- Drop the old constraint (indexed as unique_lane_pair_charge_standard)
    DROP INDEX IF EXISTS public.unique_lane_pair_charge_standard;

    IF other_charge_code_id IS NOT NULL THEN
        -- Recreate with currency in the key, keeping the 9999 exclusion so
        -- multiple "Other" charges can still exist per lane pair.
        EXECUTE format(
            'CREATE UNIQUE INDEX unique_lane_pair_charge_standard
             ON public.rate_card_charges
             USING btree (
                 lane_pair_id,
                 charge_code_id,
                 COALESCE(uom, ''''::text),
                 COALESCE(charge_currency, ''''::text)
             )
             WHERE (charge_code_id IS NOT NULL AND charge_code_id != %L)',
            other_charge_code_id
        );

        RAISE NOTICE 'Recreated unique_lane_pair_charge_standard with currency in key, excluding charge code 9999 (ID: %)', other_charge_code_id;
    ELSE
        -- Fallback path for environments where charge code 9999 is not seeded.
        -- Creates the constraint without the exclusion clause.
        CREATE UNIQUE INDEX unique_lane_pair_charge_standard
            ON public.rate_card_charges
            USING btree (
                lane_pair_id,
                charge_code_id,
                COALESCE(uom, ''::text),
                COALESCE(charge_currency, ''::text)
            )
            WHERE charge_code_id IS NOT NULL;

        RAISE WARNING 'Charge code 9999 (Other) not found. Created unique_lane_pair_charge_standard without the 9999 exclusion clause.';
    END IF;
END $$;
