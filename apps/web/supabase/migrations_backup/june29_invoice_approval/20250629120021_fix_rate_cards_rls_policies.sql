-- Fix RLS policies for rate_cards table to properly handle INSERT operations

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can manage rate cards for their accounts" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can manage their rate cards" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can update their rate cards" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can delete their rate cards" ON public.rate_cards;

-- Create separate policies for each operation

-- SELECT: Users can view rate cards for their accounts
CREATE POLICY "rate_cards_select" ON public.rate_cards
    FOR SELECT TO authenticated 
    USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- INSERT: Users can insert rate cards if they have permission for the target account
CREATE POLICY "rate_cards_insert" ON public.rate_cards
    FOR INSERT TO authenticated 
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- UPDATE: Users can update rate cards if they have permission
CREATE POLICY "rate_cards_update" ON public.rate_cards
    FOR UPDATE TO authenticated 
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    )
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- DELETE: Users can delete rate cards if they have permission
CREATE POLICY "rate_cards_delete" ON public.rate_cards
    FOR DELETE TO authenticated 
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Also fix rate_card_lane_pairs policies
DROP POLICY IF EXISTS "Users can view rate card lane pairs for their accounts" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "Users can manage rate card lane pairs for their accounts" ON public.rate_card_lane_pairs;

-- SELECT: Users can view lane pairs for rate cards they can access
CREATE POLICY "rate_card_lane_pairs_select" ON public.rate_card_lane_pairs
    FOR SELECT TO authenticated 
    USING (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

-- INSERT: Users can insert lane pairs for rate cards they manage
CREATE POLICY "rate_card_lane_pairs_insert" ON public.rate_card_lane_pairs
    FOR INSERT TO authenticated 
    WITH CHECK (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
    );

-- UPDATE: Users can update lane pairs for rate cards they manage
CREATE POLICY "rate_card_lane_pairs_update" ON public.rate_card_lane_pairs
    FOR UPDATE TO authenticated 
    USING (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
    )
    WITH CHECK (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
    );

-- DELETE: Users can delete lane pairs for rate cards they manage
CREATE POLICY "rate_card_lane_pairs_delete" ON public.rate_card_lane_pairs
    FOR DELETE TO authenticated 
    USING (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
    );

-- Check if rate_card_charge_mappings table exists before creating policies
DO $$
BEGIN
    -- Only create policies if the table exists
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'rate_card_charge_mappings'
    ) THEN
        -- Drop existing policies if they exist
        DROP POLICY IF EXISTS "Users can view charge mappings for their rate cards" ON public.rate_card_charge_mappings;
        DROP POLICY IF EXISTS "Users can manage charge mappings for their rate cards" ON public.rate_card_charge_mappings;

        -- SELECT: Users can view charge mappings for rate cards they can access
        CREATE POLICY "rate_card_charge_mappings_select" ON public.rate_card_charge_mappings
            FOR SELECT TO authenticated 
            USING (
                rate_card_id IN (
                    SELECT id FROM public.rate_cards 
                    WHERE account_id IN (
                        SELECT account_id FROM public.accounts_memberships 
                        WHERE user_id = auth.uid()
                    )
                )
            );

        -- INSERT: Users can insert charge mappings for rate cards they manage
        CREATE POLICY "rate_card_charge_mappings_insert" ON public.rate_card_charge_mappings
            FOR INSERT TO authenticated 
            WITH CHECK (
                rate_card_id IN (
                    SELECT id FROM public.rate_cards 
                    WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
                )
            );

        -- UPDATE: Users can update charge mappings for rate cards they manage
        CREATE POLICY "rate_card_charge_mappings_update" ON public.rate_card_charge_mappings
            FOR UPDATE TO authenticated 
            USING (
                rate_card_id IN (
                    SELECT id FROM public.rate_cards 
                    WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
                )
            )
            WITH CHECK (
                rate_card_id IN (
                    SELECT id FROM public.rate_cards 
                    WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
                )
            );

        -- DELETE: Users can delete charge mappings for rate cards they manage
        CREATE POLICY "rate_card_charge_mappings_delete" ON public.rate_card_charge_mappings
            FOR DELETE TO authenticated 
            USING (
                rate_card_id IN (
                    SELECT id FROM public.rate_cards 
                    WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
                )
            );
    END IF;
END $$;