-- Simplify vendor rate card access with helper functions

-- Drop existing function if it exists with different signature
DROP FUNCTION IF EXISTS public.is_vendor_for_account(uuid, uuid);

-- Create a helper function to check if a user is a vendor for a specific shipper account
CREATE OR REPLACE FUNCTION public.is_vendor_for_account(
  check_account_id uuid,
  check_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM public.vendor_relationships vr
    JOIN public.accounts va ON va.id = vr.vendor_account_id
    WHERE vr.shipper_account_id = check_account_id
    AND va.primary_owner_user_id = check_user_id
    AND vr.vendor_status = 'active'
  );
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.is_vendor_for_account(uuid, uuid) TO authenticated;

-- Create a helper function to check if a user can manage vendor rate cards
CREATE OR REPLACE FUNCTION public.can_manage_vendor_rate_card(
  check_rate_card_id uuid,
  check_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 
    FROM public.rate_cards rc
    JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
    JOIN public.accounts va ON va.id = vr.vendor_account_id
    WHERE rc.id = check_rate_card_id
    AND va.primary_owner_user_id = check_user_id
    AND vr.vendor_status = 'active'
  );
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.can_manage_vendor_rate_card(uuid, uuid) TO authenticated;

-- Drop existing complex policies
DROP POLICY IF EXISTS "rate_card_lane_pairs_select" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_insert" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_update" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_delete" ON public.rate_card_lane_pairs;

DROP POLICY IF EXISTS "rate_card_charges_select" ON public.rate_card_charges;
DROP POLICY IF EXISTS "rate_card_charges_insert" ON public.rate_card_charges;
DROP POLICY IF EXISTS "rate_card_charges_update" ON public.rate_card_charges;
DROP POLICY IF EXISTS "rate_card_charges_delete" ON public.rate_card_charges;

-- Create simplified policies for rate_card_lane_pairs

-- SELECT: Users can view lane pairs for their accounts OR if they're the vendor
CREATE POLICY "lane_pairs_select" ON public.rate_card_lane_pairs
FOR SELECT TO authenticated 
USING (
  public.has_role_on_account(account_id)
  OR 
  public.can_manage_vendor_rate_card(rate_card_id)
);

-- INSERT: Users can insert lane pairs if they have permission OR are the vendor
CREATE POLICY "lane_pairs_insert" ON public.rate_card_lane_pairs
FOR INSERT TO authenticated 
WITH CHECK (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  public.can_manage_vendor_rate_card(rate_card_id)
);

-- UPDATE: Users can update lane pairs if they have permission OR are the vendor
CREATE POLICY "lane_pairs_update" ON public.rate_card_lane_pairs
FOR UPDATE TO authenticated 
USING (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  public.can_manage_vendor_rate_card(rate_card_id)
)
WITH CHECK (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  public.can_manage_vendor_rate_card(rate_card_id)
);

-- DELETE: Users can delete lane pairs if they have permission OR are the vendor (and rate card is not approved)
CREATE POLICY "lane_pairs_delete" ON public.rate_card_lane_pairs
FOR DELETE TO authenticated 
USING (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  (
    public.can_manage_vendor_rate_card(rate_card_id)
    AND EXISTS (
      SELECT 1 FROM public.rate_cards 
      WHERE id = rate_card_lane_pairs.rate_card_id 
      AND approval_status IN ('draft', 'submitted', 'rejected')
    )
  )
);

-- Create simplified policies for rate_card_charges

-- SELECT: Users can view charges for their accounts OR if they're the vendor
CREATE POLICY "charges_select" ON public.rate_card_charges
FOR SELECT TO authenticated 
USING (
  public.has_role_on_account(account_id)
  OR 
  EXISTS (
    SELECT 1 FROM public.rate_card_lane_pairs lp
    WHERE lp.id = lane_pair_id
    AND public.can_manage_vendor_rate_card(lp.rate_card_id)
  )
);

-- INSERT: Users can insert charges if they have permission OR are the vendor
CREATE POLICY "charges_insert" ON public.rate_card_charges
FOR INSERT TO authenticated 
WITH CHECK (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  EXISTS (
    SELECT 1 FROM public.rate_card_lane_pairs lp
    WHERE lp.id = lane_pair_id
    AND public.can_manage_vendor_rate_card(lp.rate_card_id)
  )
);

-- UPDATE: Users can update charges if they have permission OR are the vendor
CREATE POLICY "charges_update" ON public.rate_card_charges
FOR UPDATE TO authenticated 
USING (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  EXISTS (
    SELECT 1 FROM public.rate_card_lane_pairs lp
    WHERE lp.id = lane_pair_id
    AND public.can_manage_vendor_rate_card(lp.rate_card_id)
  )
)
WITH CHECK (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  EXISTS (
    SELECT 1 FROM public.rate_card_lane_pairs lp
    WHERE lp.id = lane_pair_id
    AND public.can_manage_vendor_rate_card(lp.rate_card_id)
  )
);

-- DELETE: Users can delete charges if they have permission OR are the vendor (and rate card is not approved)
CREATE POLICY "charges_delete" ON public.rate_card_charges
FOR DELETE TO authenticated 
USING (
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  OR
  EXISTS (
    SELECT 1 FROM public.rate_card_lane_pairs lp
    JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
    WHERE lp.id = lane_pair_id
    AND public.can_manage_vendor_rate_card(lp.rate_card_id)
    AND rc.approval_status IN ('draft', 'submitted', 'rejected')
  )
);

-- Handle weight brackets if the table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_name = 'rate_card_weight_brackets'
  ) THEN
    -- Drop existing policies
    DROP POLICY IF EXISTS "weight_brackets_select" ON public.rate_card_weight_brackets;
    DROP POLICY IF EXISTS "weight_brackets_insert" ON public.rate_card_weight_brackets;
    DROP POLICY IF EXISTS "weight_brackets_update" ON public.rate_card_weight_brackets;
    DROP POLICY IF EXISTS "weight_brackets_delete" ON public.rate_card_weight_brackets;

    -- SELECT
    CREATE POLICY "weight_brackets_select" ON public.rate_card_weight_brackets
    FOR SELECT TO authenticated 
    USING (
      public.has_role_on_account(account_id)
      OR 
      EXISTS (
        SELECT 1 FROM public.rate_card_charges c
        JOIN public.rate_card_lane_pairs lp ON c.lane_pair_id = lp.id
        WHERE c.id = charge_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
      )
    );

    -- INSERT
    CREATE POLICY "weight_brackets_insert" ON public.rate_card_weight_brackets
    FOR INSERT TO authenticated 
    WITH CHECK (
      public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      EXISTS (
        SELECT 1 FROM public.rate_card_charges c
        JOIN public.rate_card_lane_pairs lp ON c.lane_pair_id = lp.id
        WHERE c.id = charge_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
      )
    );

    -- UPDATE
    CREATE POLICY "weight_brackets_update" ON public.rate_card_weight_brackets
    FOR UPDATE TO authenticated 
    USING (
      public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      EXISTS (
        SELECT 1 FROM public.rate_card_charges c
        JOIN public.rate_card_lane_pairs lp ON c.lane_pair_id = lp.id
        WHERE c.id = charge_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
      )
    )
    WITH CHECK (
      public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      EXISTS (
        SELECT 1 FROM public.rate_card_charges c
        JOIN public.rate_card_lane_pairs lp ON c.lane_pair_id = lp.id
        WHERE c.id = charge_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
      )
    );

    -- DELETE
    CREATE POLICY "weight_brackets_delete" ON public.rate_card_weight_brackets
    FOR DELETE TO authenticated 
    USING (
      public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
      OR
      EXISTS (
        SELECT 1 FROM public.rate_card_charges c
        JOIN public.rate_card_lane_pairs lp ON c.lane_pair_id = lp.id
        JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
        WHERE c.id = charge_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
        AND rc.approval_status IN ('draft', 'submitted', 'rejected')
      )
    );
  END IF;
END $$;

-- Add comment explaining the simplified approach
COMMENT ON FUNCTION public.is_vendor_for_account IS 'Check if a user is an active vendor for a specific shipper account';
COMMENT ON FUNCTION public.can_manage_vendor_rate_card IS 'Check if a user can manage a specific vendor rate card';