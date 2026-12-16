-- Fix trigger functions that reference tables without public. prefix
-- These functions are triggered during rate card versioning operations

-- 1. Fix ensure_correct_lane_pair_ownership - references rate_cards without public.
CREATE OR REPLACE FUNCTION public.ensure_correct_lane_pair_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_rate_card RECORD;
BEGIN
    -- Get the rate card details
    SELECT * INTO v_rate_card
    FROM public.rate_cards
    WHERE id = NEW.rate_card_id;

    -- If this is an LSP-assigned rate card, ensure lane pair is owned by LSP
    IF v_rate_card.vendor_account_id IS NOT NULL THEN
        NEW.account_id := v_rate_card.vendor_account_id;
        RAISE NOTICE 'Setting lane pair account_id to vendor_account_id: %', v_rate_card.vendor_account_id;
    END IF;

    RETURN NEW;
END;
$function$;

-- 2. Fix check_rate_card_charges_changed - needs SET search_path
CREATE OR REPLACE FUNCTION public.check_rate_card_charges_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_rate_card_status text;
BEGIN
    -- Get the rate card status via lane_pair
    SELECT rc.approval_status INTO v_rate_card_status
    FROM public.rate_card_lane_pairs lp
    JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
    WHERE lp.id = NEW.lane_pair_id;

    -- If rate card was approved and charge is being updated, reset to draft
    IF v_rate_card_status = 'approved' AND TG_OP = 'UPDATE' THEN
        -- Check if charge amount or other significant fields changed
        IF NEW.charge_amount IS DISTINCT FROM OLD.charge_amount OR
           NEW.charge_currency IS DISTINCT FROM OLD.charge_currency OR
           NEW.charge_code_id IS DISTINCT FROM OLD.charge_code_id THEN

            UPDATE public.rate_cards rc
            SET approval_status = 'draft',
                approved_at = NULL,
                is_active = false,
                updated_at = now()
            FROM public.rate_card_lane_pairs lp
            WHERE lp.id = NEW.lane_pair_id
            AND rc.id = lp.rate_card_id;

            RAISE NOTICE 'Rate card reset to draft due to charge update';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- 3. Fix ensure_correct_charge_ownership - references rate_card_lane_pairs without public.
CREATE OR REPLACE FUNCTION public.ensure_correct_charge_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_lane_pair RECORD;
BEGIN
    -- Get the lane pair's account_id
    SELECT account_id INTO v_lane_pair
    FROM public.rate_card_lane_pairs
    WHERE id = NEW.lane_pair_id;

    -- Ensure charge has same ownership as lane pair
    IF v_lane_pair.account_id IS NOT NULL THEN
        NEW.account_id := v_lane_pair.account_id;
    END IF;

    RETURN NEW;
END;
$function$;
