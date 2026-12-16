-- Fix rate card lane pairs and charges visibility for assigned customers
-- This migration updates the RLS policies to allow customers to see lane pairs and charges
-- for rate cards that have been assigned to them by LSPs

-- Drop existing SELECT policies (keep INSERT/UPDATE/DELETE as they are)
DROP POLICY IF EXISTS "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_charges_select_policy" ON public.rate_card_charges;

-- Create new SELECT policy for lane pairs that considers rate card ownership
CREATE POLICY "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    -- Direct access: User has role on the account that owns the lane pairs
    public.has_role_on_account(account_id)
    OR
    -- Assigned access: Lane pairs belong to a rate card that user can see
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND (
            -- User has role on the account the rate card is assigned to
            public.has_role_on_account(rc.account_id)
            OR
            -- User is a vendor with relationship to this rate card
            EXISTS (
                SELECT 1 FROM public.vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT am.account_id 
                    FROM public.accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
            )
            OR
            -- User has role on the vendor account (for LSP rate cards)
            (rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id))
        )
    )
);

-- Create new SELECT policy for charges with same logic
CREATE POLICY "rate_card_charges_select_policy" ON public.rate_card_charges
FOR SELECT TO authenticated
USING (
    -- Direct access: User has role on the account that owns the charges
    public.has_role_on_account(account_id)
    OR
    -- Assigned access: Charges belong to a lane pair that user can see
    EXISTS (
        SELECT 1 
        FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND (
            -- User has role on the account the rate card is assigned to
            public.has_role_on_account(rc.account_id)
            OR
            -- User is a vendor with relationship to this rate card
            EXISTS (
                SELECT 1 FROM public.vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT am.account_id 
                    FROM public.accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
            )
            OR
            -- User has role on the vendor account (for LSP rate cards)
            (rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id))
        )
    )
);

-- Add comment to document the policy change
COMMENT ON POLICY "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs IS 
'Allows users to view lane pairs if they have access to the account that owns them OR if they have access to the rate card (through assignment or vendor relationship)';

COMMENT ON POLICY "rate_card_charges_select_policy" ON public.rate_card_charges IS 
'Allows users to view charges if they have access to the account that owns them OR if they have access to the associated rate card (through assignment or vendor relationship)';