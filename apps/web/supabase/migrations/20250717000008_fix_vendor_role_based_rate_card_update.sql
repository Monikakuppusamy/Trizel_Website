-- Fix RLS policy for vendor rate card updates
-- Vendors should be able to update their rate cards based on their role in the shipper account
-- not based on vendor account membership (since vendors don't have separate accounts)

-- Drop existing policy to recreate it
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;

-- Create new policy that correctly handles vendor updates
CREATE POLICY "rate_cards_update" ON public.rate_cards
    FOR UPDATE TO authenticated
    USING (
        -- Users can update rate cards for accounts they have permission on
        (
            public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
        OR
        -- Vendors can update their own rate cards in shipper accounts
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                -- Check if the current user is the vendor for this relationship
                SELECT 1 
                FROM public.vendor_relationships vr
                WHERE vr.id = rate_cards.vendor_relationship_id
                -- vendor_account_id is the vendor's personal account ID which equals their user ID
                AND vr.vendor_account_id = auth.uid()
            )
            AND EXISTS (
                -- Verify the user has vendor role in the shipper account
                SELECT 1 
                FROM public.accounts_memberships am
                WHERE am.user_id = auth.uid()
                AND am.account_id = rate_cards.account_id
                AND am.account_role = 'vendor'
            )
        )
        OR
        -- LSPs can update rate cards they created (where vendor_account_id is their account)
        (
            vendor_account_id IS NOT NULL
            AND vendor_account_id IN (
                SELECT account_id 
                FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM public.accounts 
                WHERE id = vendor_account_id 
                AND account_type = 'lsp'
            )
        )
    )
    WITH CHECK (
        -- Same conditions for UPDATE WITH CHECK
        (
            public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
        OR
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                SELECT 1 
                FROM public.vendor_relationships vr
                WHERE vr.id = rate_cards.vendor_relationship_id
                AND vr.vendor_account_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM public.accounts_memberships am
                WHERE am.user_id = auth.uid()
                AND am.account_id = rate_cards.account_id
                AND am.account_role = 'vendor'
            )
        )
        OR
        (
            vendor_account_id IS NOT NULL
            AND vendor_account_id IN (
                SELECT account_id 
                FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM public.accounts 
                WHERE id = vendor_account_id 
                AND account_type = 'lsp'
            )
        )
    );

-- Also update the SELECT policy to ensure vendors can see their rate cards
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;

CREATE POLICY "rate_cards_select" ON public.rate_cards
    FOR SELECT TO authenticated
    USING (
        -- Users can see rate cards for accounts they are members of
        account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR
        -- Vendors can see their own rate cards through vendor_account_id (for LSP vendors)
        vendor_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- Run the function to fix any missing vendor relationships
-- This ensures existing vendors have proper relationships created
SELECT public.fix_missing_vendor_relationships();