-- Fix RLS policies for vendor rate card updates
-- Vendors should be able to update their own rate cards even when account_id belongs to the shipper

-- Drop existing policies to recreate them with vendor support
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;

-- UPDATE: Allow users to update rate cards they have permission for, including vendors
CREATE POLICY "rate_cards_update" ON public.rate_cards
    FOR UPDATE TO authenticated
    USING (
        -- Users can update rate cards for accounts they have permission on
        (
            public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
        OR
        -- Vendors can update their rate cards through vendor relationships
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                SELECT 1 
                FROM public.vendor_relationships vr
                WHERE vr.id = vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM public.accounts_memberships 
                    WHERE user_id = auth.uid()
                )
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
                WHERE vr.id = vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM public.accounts_memberships 
                    WHERE user_id = auth.uid()
                )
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

-- Also ensure the SELECT policy allows vendors to see their rate cards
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
        -- Vendors can see their own rate cards through vendor_account_id
        vendor_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR
        -- Users can see rate cards through vendor relationships
        EXISTS (
            SELECT 1 
            FROM public.vendor_relationships vr
            WHERE vr.id = vendor_relationship_id
            AND vr.vendor_account_id IN (
                SELECT account_id 
                FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    ); 