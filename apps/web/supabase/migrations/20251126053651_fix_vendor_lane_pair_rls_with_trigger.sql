-- Migration: Fix Vendor Lane Pair RLS Policy with Trigger Interaction
--
-- ROOT CAUSE: The ensure_correct_lane_pair_ownership() trigger modifies account_id
-- to vendor_account_id BEFORE the RLS check runs. This means when a vendor inserts:
--   account_id = shipper_account_id (2683d9ac...)
-- The trigger changes it to:
--   account_id = vendor_account_id (ce4d7620...)
--
-- Then the RLS policy check:
--   vr.shipper_account_id = account_id
-- Fails because shipper_account_id (2683d9ac...) != modified account_id (ce4d7620...)
--
-- SOLUTION: The RLS policy should check against the rate_card's account_id
-- (which is the shipper) rather than the lane_pair's account_id (which gets modified)

-- =====================================================
-- 1. FIX RATE_CARD_LANE_PAIRS INSERT POLICY
-- Check shipper_account_id against rate_card.account_id instead of lane_pair.account_id
-- =====================================================

DROP POLICY IF EXISTS "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "lane_pairs_insert_policy" ON public.rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs
FOR INSERT TO authenticated
WITH CHECK (
    -- Direct account access (for own account inserts)
    public.has_role_on_account(account_id)
    OR
    -- Vendor relationship access via rate_card's account_id (the shipper)
    -- We must check against the rate_card's account_id because the trigger
    -- will modify lane_pair's account_id to vendor_account_id
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE (
                -- Check for team accounts
                vr.vendor_account_id IN (
                    SELECT am.account_id FROM public.accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
                OR
                -- Check for personal accounts
                vr.vendor_account_id = auth.uid()
            )
            -- Check shipper_account_id against the RATE CARD's account_id (not lane pair's)
            AND vr.shipper_account_id = rc.account_id
            AND vr.vendor_status = 'active'
        )
    )
    OR
    -- LSP can insert lane pairs for their assigned rate cards
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND public.has_role_on_account(rc.vendor_account_id)
    )
);

COMMENT ON POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs IS
'Allows lane pair inserts for: 1) direct account access, 2) vendors with active vendor_relationships (checking against rate_card.account_id due to trigger modification), 3) LSPs inserting for their assigned rate cards';

-- =====================================================
-- 2. FIX RATE_CARD_CHARGES INSERT POLICY
-- Same issue: the ensure_correct_charge_ownership trigger modifies account_id
-- =====================================================

DROP POLICY IF EXISTS "rate_card_charges_insert_policy" ON public.rate_card_charges;

CREATE POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges
FOR INSERT TO authenticated
WITH CHECK (
    -- Direct account access
    public.has_role_on_account(account_id)
    OR
    -- Vendor relationship access via lane_pair's rate_card
    EXISTS (
        SELECT 1 FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE (
                vr.vendor_account_id IN (
                    SELECT am.account_id FROM public.accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
                OR
                vr.vendor_account_id = auth.uid()
            )
            -- Check shipper_account_id against the RATE CARD's account_id
            AND vr.shipper_account_id = rc.account_id
            AND vr.vendor_status = 'active'
        )
    )
    OR
    -- LSP can insert charges for their assigned rate cards
    EXISTS (
        SELECT 1 FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND rc.vendor_account_id IS NOT NULL
        AND public.has_role_on_account(rc.vendor_account_id)
    )
);

COMMENT ON POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges IS
'Allows charge inserts for: 1) direct account access, 2) vendors with active vendor_relationships, 3) LSPs inserting for their assigned rate cards';

-- =====================================================
-- VERIFICATION
-- =====================================================

-- After this migration, the RLS policy checks against rate_card.account_id (shipper)
-- instead of lane_pair.account_id (which gets modified by trigger to vendor_account_id)
-- This allows vendors with personal accounts to insert lane pairs and charges
