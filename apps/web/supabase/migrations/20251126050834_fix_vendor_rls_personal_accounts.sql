-- Migration: Fix Vendor RLS Policies for Personal Accounts
-- This migration updates RLS policies to handle the case where vendor_account_id
-- is a personal account (where account_id = user_id directly)
--
-- Issue: The previous migration checked vendor_account_id via accounts_memberships,
-- but personal accounts don't appear there the same way. When a vendor relationship
-- uses a personal account as vendor_account_id, we need to check auth.uid() directly.

-- =====================================================
-- 1. FIX CARRIERS INSERT POLICY
-- =====================================================

DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;

CREATE POLICY "carriers_insert" ON public.carriers
FOR INSERT TO authenticated
WITH CHECK (
    -- Super admins can always insert
    public.is_super_admin()
    OR
    -- Vendors with active vendor_relationship can insert carriers
    EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        WHERE (
            -- Check for team accounts (vendor_account_id in user's team memberships)
            vr.vendor_account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = auth.uid()
            )
            OR
            -- Check for personal accounts (vendor_account_id equals user's personal account)
            vr.vendor_account_id = auth.uid()
        )
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "carriers_insert" ON public.carriers IS
'Allows super admins and vendors with active vendor relationships to create carriers. Supports both team and personal vendor accounts.';

-- =====================================================
-- 2. FIX RATE_CARD_LANE_PAIRS INSERT POLICY
-- =====================================================

DROP POLICY IF EXISTS "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs
FOR INSERT TO authenticated
WITH CHECK (
    -- Direct account access (LSPs and shippers can insert to their own accounts)
    public.has_role_on_account(account_id)
    OR
    -- Vendor relationship access: User's vendor account has active relationship with shipper account
    EXISTS (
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
        AND vr.shipper_account_id = account_id
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs IS
'Allows users with direct account access or vendors with active vendor relationships to insert lane pairs. Supports both team and personal vendor accounts.';

-- =====================================================
-- 3. FIX RATE_CARD_CHARGES INSERT POLICY
-- =====================================================

DROP POLICY IF EXISTS "rate_card_charges_insert_policy" ON public.rate_card_charges;

CREATE POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges
FOR INSERT TO authenticated
WITH CHECK (
    -- Direct account access (LSPs and shippers can insert to their own accounts)
    public.has_role_on_account(account_id)
    OR
    -- Vendor relationship access: User's vendor account has active relationship with shipper account
    EXISTS (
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
        AND vr.shipper_account_id = account_id
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges IS
'Allows users with direct account access or vendors with active vendor relationships to insert charges. Supports both team and personal vendor accounts.';

-- =====================================================
-- 4. FIX RATE_CARDS INSERT POLICY
-- Need to ensure rate_cards table also allows vendor inserts
-- =====================================================

DROP POLICY IF EXISTS "rate_cards_insert_policy" ON public.rate_cards;

CREATE POLICY "rate_cards_insert_policy" ON public.rate_cards
FOR INSERT TO authenticated
WITH CHECK (
    -- Direct account access
    public.has_role_on_account(account_id)
    OR
    -- Vendor relationship access
    EXISTS (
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
        AND vr.shipper_account_id = account_id
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "rate_cards_insert_policy" ON public.rate_cards IS
'Allows users with direct account access or vendors with active vendor relationships to insert rate cards. Supports both team and personal vendor accounts.';

-- =====================================================
-- VERIFICATION COMMENTS
-- =====================================================

-- After applying this migration, vendors should be able to upload rate cards whether:
-- 1. Their vendor_account_id is a team account (found via accounts_memberships)
-- 2. Their vendor_account_id is a personal account (equals auth.uid())
--
-- The key fix is adding: OR vr.vendor_account_id = auth.uid()
-- This handles personal accounts where user_id = account_id
