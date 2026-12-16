-- Fix rate card access for vendors
-- Vendors should be able to create and manage rate cards for their relationship with shippers

-- First, let's drop the existing policies to recreate them with vendor support
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_insert" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

-- SELECT: Users can view rate cards for their accounts OR vendor rate cards
CREATE POLICY "rate_cards_select" ON public.rate_cards
    FOR SELECT TO authenticated 
    USING (
        -- Regular account members can see their account's rate cards
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR 
        -- Vendors can see rate cards for their vendor relationships
        vendor_relationship_id IN (
            SELECT vr.id 
            FROM public.vendor_relationships vr
            JOIN public.accounts va ON va.id = vr.vendor_account_id
            WHERE va.primary_owner_user_id = auth.uid()
        )
    );

-- INSERT: Users can insert rate cards if they have permission OR are vendors
CREATE POLICY "rate_cards_insert" ON public.rate_cards
    FOR INSERT TO authenticated 
    WITH CHECK (
        -- Regular users with rate_cards.manage permission
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        -- Vendors can create rate cards for their relationships
        (
            vendor_relationship_id IS NOT NULL
            AND vendor_relationship_id IN (
                SELECT vr.id 
                FROM public.vendor_relationships vr
                JOIN public.accounts va ON va.id = vr.vendor_account_id
                WHERE va.primary_owner_user_id = auth.uid()
                AND vr.vendor_status = 'active'
            )
            -- Ensure the account_id matches the shipper from the relationship
            AND account_id IN (
                SELECT shipper_account_id 
                FROM public.vendor_relationships 
                WHERE id = vendor_relationship_id
            )
        )
    );

-- UPDATE: Users can update rate cards if they have permission OR are the vendor
CREATE POLICY "rate_cards_update" ON public.rate_cards
    FOR UPDATE TO authenticated 
    USING (
        -- Regular users with rate_cards.manage permission
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        -- Vendors can update their own rate cards
        (
            vendor_relationship_id IS NOT NULL
            AND vendor_relationship_id IN (
                SELECT vr.id 
                FROM public.vendor_relationships vr
                JOIN public.accounts va ON va.id = vr.vendor_account_id
                WHERE va.primary_owner_user_id = auth.uid()
            )
        )
    )
    WITH CHECK (
        -- Same as USING clause
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        (
            vendor_relationship_id IS NOT NULL
            AND vendor_relationship_id IN (
                SELECT vr.id 
                FROM public.vendor_relationships vr
                JOIN public.accounts va ON va.id = vr.vendor_account_id
                WHERE va.primary_owner_user_id = auth.uid()
            )
        )
    );

-- DELETE: Users can delete rate cards if they have permission OR are the vendor
CREATE POLICY "rate_cards_delete" ON public.rate_cards
    FOR DELETE TO authenticated 
    USING (
        -- Regular users with rate_cards.manage permission
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        -- Vendors can delete their own rate cards (if not approved)
        (
            vendor_relationship_id IS NOT NULL
            AND approval_status IN ('draft', 'submitted', 'rejected')
            AND vendor_relationship_id IN (
                SELECT vr.id 
                FROM public.vendor_relationships vr
                JOIN public.accounts va ON va.id = vr.vendor_account_id
                WHERE va.primary_owner_user_id = auth.uid()
            )
        )
    );

-- Also update the vendor role to ensure it has the right permissions for rate cards
-- Note: This doesn't grant them rate_cards.manage, but they can still manage their own via RLS
INSERT INTO public.role_permissions (role, permission)
VALUES 
    ('vendor', 'rate_cards.view')
ON CONFLICT (role, permission) DO NOTHING;