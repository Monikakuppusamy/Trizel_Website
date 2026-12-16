-- =====================================================
-- FIX: Ownership triggers overwrite account_id to vendor_account_id
--
-- ROOT CAUSE (iterated multiple times):
-- The BEFORE INSERT triggers on lane_pairs and charges set
-- account_id = rate_card.vendor_account_id. For vendor-submitted
-- rate cards (where rc.account_id = shipper, rc.vendor_account_id = vendor),
-- this makes lane pairs and charges invisible to the shipper via RLS.
--
-- FIX: Use rc.account_id (the rate card's owner) instead of
-- rc.vendor_account_id. This way:
--   - Shipper-owned cards: account_id = shipper → shipper reads via RLS ✓
--   - LSP-owned cards: account_id = lsp → LSP reads via RLS ✓
--   - Vendors still read via rc.vendor_account_id fallback in SELECT policies ✓
--
-- ALSO: Backfill existing lane pairs and charges that were incorrectly
-- set to vendor_account_id when they should match rc.account_id.
-- =====================================================

-- 1. Fix the lane pair trigger
CREATE OR REPLACE FUNCTION public.ensure_correct_lane_pair_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_rate_card RECORD;
BEGIN
    SELECT id, account_id, vendor_account_id INTO v_rate_card
    FROM public.rate_cards
    WHERE id = NEW.rate_card_id;

    -- Always sync lane pair ownership with the rate card's account
    -- (the shipper for vendor-submitted cards, the LSP for LSP-owned cards)
    IF v_rate_card.account_id IS NOT NULL THEN
        NEW.account_id := v_rate_card.account_id;
    END IF;

    RETURN NEW;
END;
$function$;

-- 2. Fix the charge trigger
CREATE OR REPLACE FUNCTION public.ensure_correct_charge_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_rc_account_id uuid;
BEGIN
    -- Get the rate card's account_id via the lane pair
    SELECT rc.account_id INTO v_rc_account_id
    FROM public.rate_card_lane_pairs lp
    JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
    WHERE lp.id = NEW.lane_pair_id;

    -- Sync charge ownership with the rate card's account
    IF v_rc_account_id IS NOT NULL THEN
        NEW.account_id := v_rc_account_id;
    END IF;

    RETURN NEW;
END;
$function$;

-- 3. Backfill: fix existing lane pairs where account_id = vendor_account_id
--    but should be rc.account_id
UPDATE public.rate_card_lane_pairs lp
SET account_id = rc.account_id
FROM public.rate_cards rc
WHERE lp.rate_card_id = rc.id
  AND rc.vendor_account_id IS NOT NULL
  AND lp.account_id = rc.vendor_account_id
  AND lp.account_id != rc.account_id;

-- 4. Backfill: fix existing charges where account_id doesn't match rc.account_id
UPDATE public.rate_card_charges rcc
SET account_id = rc.account_id
FROM public.rate_card_lane_pairs lp
JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
WHERE rcc.lane_pair_id = lp.id
  AND rcc.account_id != rc.account_id
  AND rc.vendor_account_id IS NOT NULL;
