-- Support for shared rate cards provided by LSPs
-- This allows rate cards to be either account-specific or shared (global)

-- Step 1: Make account_id nullable to support shared rate cards
ALTER TABLE public.rate_cards 
ALTER COLUMN account_id DROP NOT NULL;

-- Step 2: Add a flag to indicate if a rate card is shared/global
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS is_shared BOOLEAN DEFAULT false;

-- Step 3: Add provider information for shared rate cards
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS provider_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS provider_code VARCHAR(50);

-- Step 4: Update the unique constraint to handle shared rate cards
ALTER TABLE public.rate_cards 
DROP CONSTRAINT IF EXISTS rate_cards_account_id_rate_card_id_key;

-- Create a new unique constraint that considers shared rate cards
CREATE UNIQUE INDEX rate_cards_unique_constraint ON public.rate_cards (
    COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid),
    rate_card_id,
    COALESCE(provider_code, '')
);

-- Step 5: Update RLS policies to handle shared rate cards
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can manage rate cards for their accounts" ON public.rate_cards;

-- New policy: Users can view their own rate cards OR shared rate cards
CREATE POLICY "Users can view rate cards" ON public.rate_cards
    FOR SELECT TO authenticated 
    USING (
        -- User can see their account's rate cards
        (account_id IS NOT NULL AND account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        ))
        OR
        -- User can see shared rate cards
        (is_shared = true)
    );

-- New policy: Users can only manage their own account's rate cards
CREATE POLICY "Users can manage their rate cards" ON public.rate_cards
    FOR INSERT TO authenticated 
    WITH CHECK (
        account_id IS NOT NULL 
        AND public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

CREATE POLICY "Users can update their rate cards" ON public.rate_cards
    FOR UPDATE TO authenticated 
    USING (
        account_id IS NOT NULL 
        AND public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    )
    WITH CHECK (
        account_id IS NOT NULL 
        AND public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

CREATE POLICY "Users can delete their rate cards" ON public.rate_cards
    FOR DELETE TO authenticated 
    USING (
        account_id IS NOT NULL 
        AND public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Step 6: Create a function to import shared rate cards
CREATE OR REPLACE FUNCTION public.import_shared_rate_card(
    p_rate_card_data jsonb,
    p_provider_name text,
    p_provider_code text
)
RETURNS public.rate_cards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rate_card public.rate_cards;
BEGIN
    -- Check if user has permission to import shared rate cards
    -- For now, any authenticated user can import shared rate cards
    -- You might want to restrict this to specific roles
    
    INSERT INTO public.rate_cards (
        rate_card_id,
        account_id,
        is_shared,
        provider_name,
        provider_code,
        carrier_id,
        service_type_id,
        lane_pair_id,
        transport_mode_id,
        agreement_type_id,
        unit_of_measurement_id,
        currency_id,
        charge,
        transit_time_days,
        demurrage_origin_days,
        detention_origin_days,
        demurrage_destination_days,
        detention_destination_days,
        comments,
        created_by
    )
    VALUES (
        p_rate_card_data->>'rate_card_id',
        NULL, -- No account_id for shared rate cards
        true, -- Mark as shared
        p_provider_name,
        p_provider_code,
        (p_rate_card_data->>'carrier_id')::uuid,
        (p_rate_card_data->>'service_type_id')::uuid,
        (p_rate_card_data->>'lane_pair_id')::uuid,
        (p_rate_card_data->>'transport_mode_id')::uuid,
        (p_rate_card_data->>'agreement_type_id')::uuid,
        (p_rate_card_data->>'unit_of_measurement_id')::uuid,
        (p_rate_card_data->>'currency_id')::uuid,
        (p_rate_card_data->>'charge')::decimal,
        (p_rate_card_data->>'transit_time_days')::int,
        (p_rate_card_data->>'demurrage_origin_days')::int,
        (p_rate_card_data->>'detention_origin_days')::int,
        (p_rate_card_data->>'demurrage_destination_days')::int,
        (p_rate_card_data->>'detention_destination_days')::int,
        p_rate_card_data->>'comments',
        auth.uid()
    )
    ON CONFLICT (COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid), rate_card_id, COALESCE(provider_code, ''))
    DO UPDATE SET
        carrier_id = EXCLUDED.carrier_id,
        service_type_id = EXCLUDED.service_type_id,
        lane_pair_id = EXCLUDED.lane_pair_id,
        transport_mode_id = EXCLUDED.transport_mode_id,
        charge = EXCLUDED.charge,
        updated_by = auth.uid(),
        last_modified = current_timestamp
    RETURNING * INTO v_rate_card;
    
    RETURN v_rate_card;
END;
$$;

-- Step 7: Create a function to copy shared rate cards to an account
CREATE OR REPLACE FUNCTION public.copy_shared_rate_card_to_account(
    p_shared_rate_card_id uuid,
    p_target_account_id uuid
)
RETURNS public.rate_cards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_source_card public.rate_cards;
    v_new_card public.rate_cards;
BEGIN
    -- Check permission
    IF NOT public.has_permission(auth.uid(), p_target_account_id, 'rate_cards.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to manage rate cards for this account';
    END IF;
    
    -- Get the shared rate card
    SELECT * INTO v_source_card
    FROM public.rate_cards
    WHERE id = p_shared_rate_card_id
    AND is_shared = true;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Shared rate card not found';
    END IF;
    
    -- Copy to the target account
    INSERT INTO public.rate_cards (
        rate_card_id,
        account_id,
        is_shared,
        carrier_id,
        service_type_id,
        lane_pair_id,
        transport_mode_id,
        agreement_type_id,
        unit_of_measurement_id,
        currency_id,
        charge,
        transit_time_days,
        demurrage_origin_days,
        detention_origin_days,
        demurrage_destination_days,
        detention_destination_days,
        comments,
        created_by
    )
    VALUES (
        v_source_card.rate_card_id || '_' || p_target_account_id, -- Make unique for account
        p_target_account_id,
        false, -- Not shared anymore
        v_source_card.carrier_id,
        v_source_card.service_type_id,
        v_source_card.lane_pair_id,
        v_source_card.transport_mode_id,
        v_source_card.agreement_type_id,
        v_source_card.unit_of_measurement_id,
        v_source_card.currency_id,
        v_source_card.charge,
        v_source_card.transit_time_days,
        v_source_card.demurrage_origin_days,
        v_source_card.detention_origin_days,
        v_source_card.demurrage_destination_days,
        v_source_card.detention_destination_days,
        'Copied from shared rate card: ' || v_source_card.provider_name,
        auth.uid()
    )
    RETURNING * INTO v_new_card;
    
    RETURN v_new_card;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.import_shared_rate_card TO authenticated;
GRANT EXECUTE ON FUNCTION public.copy_shared_rate_card_to_account TO authenticated;

-- Add comments
COMMENT ON COLUMN public.rate_cards.is_shared IS 'Indicates if this rate card is shared across all accounts (provided by LSP)';
COMMENT ON COLUMN public.rate_cards.provider_name IS 'Name of the LSP provider for shared rate cards';
COMMENT ON COLUMN public.rate_cards.provider_code IS 'Code of the LSP provider for shared rate cards';