-- Fix RLS policies for LSP rate card creation
-- LSPs need to create rate cards where account_id is the customer's account
-- and vendor_account_id is the LSP's account

-- Drop existing policies to recreate them
DROP POLICY IF EXISTS "rate_cards_insert" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

-- INSERT: Allow users to create rate cards for their accounts or as vendors
CREATE POLICY "rate_cards_insert" ON public.rate_cards
    FOR INSERT TO authenticated
    WITH CHECK (
        -- Users can create rate cards for accounts they have permission on
        (
            public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
        OR
        -- Vendors can create rate cards through vendor relationships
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
        -- LSPs can create rate cards for customer accounts (multi-customer assignment)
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

-- SELECT: Allow users to see rate cards they have access to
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
        -- Vendors can see their own rate cards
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

-- UPDATE: Allow users to update rate cards they have permission for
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
        -- LSPs can update rate cards they created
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

-- DELETE: Allow users to delete rate cards they have permission for (only drafts)
CREATE POLICY "rate_cards_delete" ON public.rate_cards
    FOR DELETE TO authenticated
    USING (
        approval_status = 'draft'
        AND (
            -- Users can delete rate cards for accounts they have permission on
            (
                public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
            )
            OR
            -- Vendors can delete their draft rate cards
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
            -- LSPs can delete draft rate cards they created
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
    );

-- Also ensure RLS policies exist for rate_card_customer_assignments table
-- LSPs can create assignments for their rate cards
DROP POLICY IF EXISTS "assignments_insert" ON public.rate_card_customer_assignments;
CREATE POLICY "assignments_insert" ON public.rate_card_customer_assignments
    FOR INSERT TO authenticated
    WITH CHECK (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- LSPs can view their assignments
DROP POLICY IF EXISTS "assignments_select" ON public.rate_card_customer_assignments;
CREATE POLICY "assignments_select" ON public.rate_card_customer_assignments
    FOR SELECT TO authenticated
    USING (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR
        customer_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- LSPs can update their assignments
DROP POLICY IF EXISTS "assignments_update" ON public.rate_card_customer_assignments;
CREATE POLICY "assignments_update" ON public.rate_card_customer_assignments
    FOR UPDATE TO authenticated
    USING (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    )
    WITH CHECK (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- LSPs can delete their assignments
DROP POLICY IF EXISTS "assignments_delete" ON public.rate_card_customer_assignments;
CREATE POLICY "assignments_delete" ON public.rate_card_customer_assignments
    FOR DELETE TO authenticated
    USING (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );