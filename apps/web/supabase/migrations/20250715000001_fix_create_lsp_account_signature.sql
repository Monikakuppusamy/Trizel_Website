-- Fix create_lsp_account function signature to match application usage
-- The application expects (account_name, account_email) but we have (vendor_account_id, lsp_details)

-- Drop existing function if exists with different signature
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

-- Create function with the signature the application expects
CREATE OR REPLACE FUNCTION public.create_lsp_account(
    account_name text,
    account_email text
)
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_user_email text;
    v_vendor_account record;
    v_new_account public.accounts;
    v_lsp_email text;
    v_slug text;
BEGIN
    -- Get current user
    v_user_id := auth.uid();
    
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    
    -- Get user email
    SELECT email INTO v_user_email
    FROM auth.users
    WHERE id = v_user_id;
    
    -- Check if user already has an LSP account
    IF EXISTS (
        SELECT 1 FROM public.accounts
        WHERE primary_owner_user_id = v_user_id
        AND account_type = 'lsp'
    ) THEN
        RAISE EXCEPTION 'User already has an LSP account';
    END IF;
    
    -- Find vendor account and relationship if user is a vendor
    SELECT 
        a.*,
        vr.vendor_name,
        vr.vendor_code,
        vr.primary_contact_email,
        vr.primary_contact_phone,
        vr.primary_contact_name,
        vr.vendor_data,
        a.public_data
    INTO v_vendor_account
    FROM public.accounts a
    LEFT JOIN public.vendor_relationships vr ON vr.vendor_account_id = a.id
    WHERE a.primary_owner_user_id = v_user_id
    AND a.is_personal_account = true
    AND EXISTS (
        SELECT 1 FROM public.vendor_relationships vr2
        WHERE vr2.vendor_account_id = a.id
    );
    
    -- Use provided email or generate one
    v_lsp_email := COALESCE(
        NULLIF(account_email, ''),
        'lsp+' || LOWER(REPLACE(account_name, ' ', '')) || '@lsp.trizel.ai'
    );
    
    -- Ensure email is unique
    WHILE EXISTS (SELECT 1 FROM public.accounts WHERE email = v_lsp_email) LOOP
        v_lsp_email := SPLIT_PART(v_lsp_email, '@', 1) || 
                       '+' || EXTRACT(EPOCH FROM NOW())::text || 
                       '@' || SPLIT_PART(v_lsp_email, '@', 2);
    END LOOP;
    
    -- Generate slug
    v_slug := kit.slugify(account_name);
    
    -- Insert new LSP account
    INSERT INTO public.accounts (
        name,
        email,
        slug,
        account_type,
        is_personal_account,
        primary_owner_user_id,
        created_by,
        public_data
    ) VALUES (
        account_name,
        v_lsp_email,
        v_slug,
        'lsp',
        false,
        v_user_id,
        v_user_id,
        CASE 
            WHEN v_vendor_account IS NOT NULL THEN
                jsonb_build_object(
                    'converted_from_vendor', v_vendor_account.id,
                    'converted_at', NOW(),
                    'vendor_data', jsonb_build_object(
                        'name', v_vendor_account.name,
                        'email', v_vendor_account.email,
                        'account_id', v_vendor_account.id
                    )
                )
            ELSE '{}'::jsonb
        END
    ) RETURNING * INTO v_new_account;
    
    -- Create LSP profile with required fields (use vendor data if available)
    -- Use INSERT ... ON CONFLICT to handle existing profiles
    INSERT INTO public.lsp_profiles (
        account_id,
        legal_name,
        tax_id,
        freight_modes,
        service_types,
        website_url,
        regions_covered,
        created_at,
        last_modified
    ) VALUES (
        v_new_account.id,
        account_name,  -- Use the provided account name as legal name
        COALESCE(
            v_vendor_account.public_data->>'tax_id',
            v_vendor_account.vendor_data->>'tax_id',
            'PENDING'
        ),
        ARRAY['sea', 'air']::text[],  -- Default freight modes
        ARRAY['freight_forwarding']::text[],  -- Default service type
        v_vendor_account.public_data->>'website',
        COALESCE(
            v_vendor_account.public_data->'regions',
            '[]'::jsonb
        ),
        NOW(),
        NOW()
    )
    ON CONFLICT (account_id) DO UPDATE SET
        last_modified = NOW();
    
    -- If user is a vendor, link vendor account to LSP
    IF v_vendor_account IS NOT NULL THEN
        INSERT INTO public.lsp_vendors (
            lsp_account_id,
            vendor_account_id,
            vendor_code,
            relationship_type,
            created_by
        ) VALUES (
            v_new_account.id,
            v_vendor_account.id,
            'V' || RIGHT(v_vendor_account.id::text, 6),
            'partner',
            v_user_id
        );
        
        -- Update vendor relationships to point to LSP
        UPDATE public.vendor_relationships
        SET 
            lsp_account_id = v_new_account.id,
            updated_at = NOW()
        WHERE vendor_account_id = v_vendor_account.id;
        
        -- Transfer vendor rate cards to LSP
        UPDATE public.rate_cards
        SET 
            account_id = v_new_account.id,
            vendor_account_id = v_new_account.id,
            last_modified = NOW()
        WHERE vendor_account_id = v_vendor_account.id
        AND vendor_relationship_id IS NULL;
    END IF;
    
    RETURN v_new_account;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.create_lsp_account(text, text) IS 'Creates an LSP account for the current user with the given name and email';

-- Fix permissions for has_custom_permission function if it exists
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc 
        WHERE proname = 'has_custom_permission' 
        AND pronamespace = 'public'::regnamespace
    ) THEN
        GRANT EXECUTE ON FUNCTION public.has_custom_permission(uuid, uuid, public.app_permissions) TO authenticated;
    END IF;
END $$;

-- Fix rate_cards RLS policies for LSP rate card assignment
-- Drop conflicting policies first
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_insert" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can manage rate cards for their accounts" ON public.rate_cards;

-- Create consolidated RLS policies for rate_cards
-- SELECT: Users can view rate cards they have access to
CREATE POLICY "rate_cards_select" ON public.rate_cards
FOR SELECT TO authenticated
USING (
  -- User can see rate cards in their account
  public.has_role_on_account(account_id) 
  OR
  -- User can see rate cards in accounts where they are the vendor
  public.has_role_on_account(vendor_account_id)
  OR
  -- User can see rate cards through vendor relationships
  EXISTS (
    SELECT 1 
    FROM public.vendor_relationships vr
    WHERE vr.id = rate_cards.vendor_relationship_id
    AND (
      public.has_role_on_account(vr.vendor_account_id)
      OR public.has_role_on_account(vr.shipper_account_id)
    )
  )
);

-- INSERT: Users can insert rate cards with proper permissions
CREATE POLICY "rate_cards_insert" ON public.rate_cards
FOR INSERT TO authenticated
WITH CHECK (
  -- Can insert if user has permission in the account
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- LSP can create rate cards for customers (when vendor_account_id is their account)
  public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage')
  OR
  -- Vendor can create rate cards for their relationships
  (
    vendor_relationship_id IS NOT NULL
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND public.has_role_on_account(vr.vendor_account_id)
    )
  )
);

-- UPDATE: Users can update rate cards with proper permissions
CREATE POLICY "rate_cards_update" ON public.rate_cards
FOR UPDATE TO authenticated
USING (
  -- Can update if user has permission
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- LSP can update rate cards where they are the vendor
  public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage')
  OR
  -- Vendor can update their own rate cards
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status IN ('draft', 'rejected')
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND public.has_role_on_account(vr.vendor_account_id)
    )
  )
)
WITH CHECK (
  -- Same conditions for WITH CHECK
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage')
  OR
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status IN ('draft', 'rejected')
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND public.has_role_on_account(vr.vendor_account_id)
    )
  )
);

-- DELETE: Users can delete rate cards with proper permissions
CREATE POLICY "rate_cards_delete" ON public.rate_cards
FOR DELETE TO authenticated
USING (
  -- Can delete if user has permission
  public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
  OR
  -- LSP can delete rate cards where they are the vendor
  public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage')
  OR
  -- Vendor can delete their draft rate cards
  (
    vendor_relationship_id IS NOT NULL
    AND approval_status = 'draft'
    AND EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = vendor_relationship_id
      AND public.has_role_on_account(vr.vendor_account_id)
    )
  )
);

-- Fix dismiss_rate_card_notifications function to use dismissed column
CREATE OR REPLACE FUNCTION dismiss_rate_card_notifications()
RETURNS TRIGGER AS $$
BEGIN
  -- When a rate card's approval status changes, dismiss related notifications
  IF TG_OP = 'UPDATE' AND OLD.approval_status != NEW.approval_status THEN
    -- Dismiss notifications for the rate card
    UPDATE public.notifications
    SET 
      dismissed = true
    WHERE related_entity = 'rate_cards'
    AND related_entity_id = NEW.id
    AND dismissed = false;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Fix dismiss_approval_notifications function to use dismissed column
CREATE OR REPLACE FUNCTION dismiss_approval_notifications()
RETURNS TRIGGER AS $$
BEGIN
  -- When an approval is processed, dismiss notifications for that user
  IF TG_OP = 'UPDATE' AND OLD.approval_status = 'pending' AND NEW.approval_status IN ('approved', 'rejected') THEN
    -- Dismiss notifications for the approver
    UPDATE public.notifications
    SET 
      dismissed = true
    WHERE related_entity = 'rate_cards'
    AND related_entity_id = NEW.rate_card_id
    AND user_id = NEW.approver_user_id
    AND dismissed = false;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- First, drop the existing submit_rate_card_for_approval function to recreate it without link_text
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Recreate submit_rate_card_for_approval without link_text column
CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_vendor_relationship_id uuid;
  v_shipper_account_id uuid;
  v_rate_card_name text;
  v_vendor_name text;
  v_vendor_account_id uuid;
  v_approval_id uuid;
  v_approver jsonb;
  v_user_id uuid;
  v_email_sent boolean := false;
  v_token uuid;
  v_result jsonb;
  v_is_lsp_assigned boolean;
  v_created_by uuid;
  v_current_user uuid;
  v_approval_count int;
BEGIN
  v_current_user := auth.uid();
  
  -- Get rate card details
  SELECT 
    rc.vendor_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    rc.vendor_account_id,
    rc.created_by,
    CASE 
      WHEN rc.vendor_relationship_id IS NULL AND rc.vendor_account_id IS NOT NULL 
      THEN true 
      ELSE false 
    END as is_lsp_assigned
  INTO 
    v_vendor_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_account_id,
    v_created_by,
    v_is_lsp_assigned
  FROM public.rate_cards rc
  WHERE rc.id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Handle vendor name
  IF v_is_lsp_assigned THEN
    SELECT name INTO v_vendor_name
    FROM public.accounts
    WHERE id = v_vendor_account_id;
  ELSE
    SELECT vr.vendor_name
    INTO v_vendor_name
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id;
  END IF;

  IF v_vendor_name IS NULL THEN
    v_vendor_name := 'Unknown Vendor';
  END IF;

  -- Update vendor_name in rate_cards table
  UPDATE public.rate_cards 
  SET vendor_name = v_vendor_name
  WHERE id = p_rate_card_id;

  -- Verify permissions
  -- Allow submission if user is:
  -- 1. A member of the shipper account, OR
  -- 2. The creator of the rate card (vendor/LSP submitting their own rate card), OR
  -- 3. A member of the vendor account (LSP users submitting rate cards they created)
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = v_shipper_account_id
    AND am.user_id = v_current_user
  ) 
  AND v_created_by != v_current_user 
  AND NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.account_id = v_vendor_account_id
    AND am.user_id = v_current_user
  ) THEN
    RAISE EXCEPTION 'You do not have permission to submit rate cards for approval';
  END IF;

  -- Verify draft status
  IF NOT EXISTS (
    SELECT 1 FROM public.rate_cards 
    WHERE id = p_rate_card_id 
    AND approval_status = 'draft'
  ) THEN
    RAISE EXCEPTION 'Only draft rate cards can be submitted for approval';
  END IF;

  -- Update rate card status
  UPDATE public.rate_cards 
  SET 
    approval_status = 'pending_approval',
    submitted_at = now(),
    approval_metadata = CASE 
      WHEN p_approvers IS NOT NULL THEN jsonb_build_object('approvers', p_approvers)
      ELSE NULL
    END
  WHERE id = p_rate_card_id;

  -- Handle approvers
  IF p_approvers IS NOT NULL THEN
    v_approval_count := 0;
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      -- Extract approver details from JSON
      v_user_id := NULLIF(v_approver->>'user_id', '')::uuid;
      
      -- Create approval record
      INSERT INTO public.rate_card_approvals (
        rate_card_id,
        account_id,
        approver_user_id,
        approver_email,
        approver_name,
        approval_role,
        approval_sequence,
        is_final_approver,
        approval_status,
        created_at,
        created_by
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_user_id,
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        COALESCE((v_approver->>'sequence')::integer, v_approval_count + 1),
        COALESCE((v_approver->>'is_final')::boolean, false),
        'pending',
        now(),
        v_current_user
      ) RETURNING id INTO v_approval_id;
      
      v_approval_count := v_approval_count + 1;
    END LOOP;
  END IF;

  -- Create internal notifications (without link_text)
  INSERT INTO public.notifications (
    account_id,
    user_id,
    type,
    channel,
    title,
    body,
    link,
    related_entity,
    related_entity_id
  )
  SELECT 
    v_shipper_account_id,
    am.user_id,
    'info'::public.notification_type,
    'in_app'::public.notification_channel,
    'New Rate Card Approval Request',
    format('%s has submitted rate card "%s" for approval', v_vendor_name, v_rate_card_name),
    format('/home/%s/rate-cards/%s', 
      (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
      p_rate_card_id
    ),
    'rate_cards',
    p_rate_card_id
  FROM public.accounts_memberships am
  JOIN public.role_permissions rp ON rp.role = am.account_role
  WHERE am.account_id = v_shipper_account_id
  AND rp.permission = 'rate_cards.approve'::public.app_permissions
  AND am.user_id != v_current_user
  ON CONFLICT DO NOTHING;

  -- Return result
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_count', COALESCE(v_approval_count, 0),
    'message', 'Rate card submitted for approval successfully'
  );
  
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$;

-- Grant execute permission on submit_rate_card_for_approval
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) TO authenticated;

-- Fix notify_rate_card_approval function to only use existing columns
CREATE OR REPLACE FUNCTION public.notify_rate_card_approval()
RETURNS TRIGGER AS $$
BEGIN
  -- Notify the rate card creator when their rate card is approved/rejected
  IF NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval' THEN
    INSERT INTO public.notifications (
      user_id,
      account_id,
      type,
      channel,
      title,
      body,
      link,
      related_entity,
      related_entity_id
    )
    VALUES (
      NEW.created_by,
      NEW.account_id,
      'approval_response'::public.notification_type,
      'in_app'::public.notification_channel,
      CASE 
        WHEN NEW.approval_status = 'approved' THEN 'Rate Card Approved'
        ELSE 'Rate Card Rejected'
      END,
      format('Your rate card "%s" has been %s', 
        NEW.rate_card_name,
        NEW.approval_status
      ),
      format('/home/%s/rate-cards/%s', 
        (SELECT slug FROM public.accounts WHERE id = NEW.account_id),
        NEW.id
      ),
      'rate_cards',
      NEW.id
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Ensure the trigger exists with correct conditions
DROP TRIGGER IF EXISTS notify_rate_card_approval_trigger ON public.rate_cards;
CREATE TRIGGER notify_rate_card_approval_trigger
  AFTER UPDATE OF approval_status ON public.rate_cards
  FOR EACH ROW
  WHEN (NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval')
  EXECUTE FUNCTION public.notify_rate_card_approval();