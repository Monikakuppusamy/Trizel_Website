-- Migration: Fix Vendor Rate Card Upload RLS Policies
-- This migration updates RLS policies to allow vendors with active vendor_relationships
-- to upload rate cards (create carriers, lane pairs, and charges) to shipper accounts

-- =====================================================
-- 1. FIX CARRIERS INSERT POLICY
-- Allow vendors with active vendor_relationships to create carriers
-- =====================================================

DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;

CREATE POLICY "carriers_insert" ON public.carriers
FOR INSERT TO authenticated
WITH CHECK (
    -- Super admins can always insert
    public.is_super_admin()
    OR
    -- Vendors with active vendor_relationship can insert carriers
    -- (needed for CSV rate card upload to create new carriers)
    EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        WHERE vr.vendor_account_id IN (
            SELECT account_id FROM public.accounts_memberships
            WHERE user_id = auth.uid()
        )
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "carriers_insert" ON public.carriers IS
'Allows super admins and vendors with active vendor relationships to create carriers. Vendors need this for CSV rate card uploads.';

-- =====================================================
-- 2. FIX RATE_CARD_LANE_PAIRS INSERT POLICY
-- Allow vendors with active vendor_relationships to insert lane pairs
-- to shipper accounts they have relationships with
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
        WHERE vr.vendor_account_id IN (
            SELECT am.account_id FROM public.accounts_memberships am
            WHERE am.user_id = auth.uid()
        )
        AND vr.shipper_account_id = account_id
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs IS
'Allows users with direct account access or vendors with active vendor relationships to insert lane pairs. Vendors can insert to shipper accounts they have relationships with.';

-- =====================================================
-- 3. FIX RATE_CARD_CHARGES INSERT POLICY
-- Allow vendors with active vendor_relationships to insert charges
-- to shipper accounts they have relationships with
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
        WHERE vr.vendor_account_id IN (
            SELECT am.account_id FROM public.accounts_memberships am
            WHERE am.user_id = auth.uid()
        )
        AND vr.shipper_account_id = account_id
        AND vr.vendor_status = 'active'
    )
);

COMMENT ON POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges IS
'Allows users with direct account access or vendors with active vendor relationships to insert charges. Vendors can insert to shipper accounts they have relationships with.';

-- =====================================================
-- VERIFICATION COMMENTS
-- =====================================================

-- After applying this migration, vendors with active vendor_relationships should be able to:
-- 1. Create new carriers during CSV upload (if carrier doesn't exist)
-- 2. Insert lane pairs to shipper accounts they have relationships with
-- 3. Insert charges to shipper accounts they have relationships with

-- Existing access patterns preserved:
-- - Super admins can still insert carriers
-- - Users with direct account access can still insert lane pairs and charges
-- - LSPs can still manage their own rate cards
