-- Fix submit_rate_card_for_approval to handle LSP-assigned rate cards

CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
  v_email_sent boolean;
  v_token uuid;
  v_result jsonb;
  v_is_lsp_assigned boolean;
BEGIN
  -- Get rate card details
  SELECT 
    rc.vendor_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    rc.vendor_account_id,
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
    v_is_lsp_assigned
  FROM public.rate_cards rc
  WHERE rc.id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Handle LSP-assigned rate cards differently
  IF v_is_lsp_assigned THEN
    -- For LSP-assigned rate cards, get vendor info from accounts table
    SELECT name INTO v_vendor_name
    FROM public.accounts
    WHERE id = v_vendor_account_id;
    
    -- Verify the current user owns the vendor account (LSP account)
    IF NOT EXISTS (
      SELECT 1 
      FROM public.accounts
      WHERE id = v_vendor_account_id
      AND primary_owner_user_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Only the vendor/LSP can submit rate cards for approval';
    END IF;
  ELSE
    -- Original logic for vendor relationship-based rate cards
    IF v_vendor_relationship_id IS NULL THEN
      RAISE EXCEPTION 'Rate card not found or not associated with a vendor';
    END IF;
    
    -- Get vendor info from relationship
    SELECT 
      vr.vendor_name,
      vr.vendor_account_id
    INTO 
      v_vendor_name,
      v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id;
    
    -- Verify the current user is the vendor
    IF NOT EXISTS (
      SELECT 1 
      FROM public.vendor_relationships vr
      WHERE vr.id = v_vendor_relationship_id
      AND vr.vendor_account_id IN (
        SELECT id FROM public.accounts 
        WHERE primary_owner_user_id = auth.uid()
      )
    ) THEN
      RAISE EXCEPTION 'Only the vendor can submit rate cards for approval';
    END IF;
  END IF;

  -- Update rate card status
  UPDATE public.rate_cards
  SET 
    approval_status = CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN 'under_review' 
      ELSE 'submitted' 
    END,
    last_modified = now()
  WHERE id = p_rate_card_id;

  -- Only create approvals and notifications if approvers are provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    -- Delete any existing approvals for this rate card
    DELETE FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id;

    -- Create approval records for each approver
    FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
    LOOP
      -- Generate a unique token for this approval
      v_token := gen_random_uuid();
      
      -- Try to find user by email
      SELECT id INTO v_user_id
      FROM public.accounts
      WHERE email = v_approver->>'email'
      AND is_personal_account = true;

      -- Create approval record
      INSERT INTO public.rate_card_approvals (
        rate_card_id,
        account_id,
        approver_email,
        approver_name,
        approval_role,
        approval_sequence,
        is_final_approver,
        approval_status,
        approval_token,
        approver_user_id,
        created_at
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        (v_approver->>'sequence')::int,
        (v_approver->>'is_final')::boolean,
        'pending',
        v_token,
        v_user_id,
        now()
      ) RETURNING id INTO v_approval_id;

      -- Create notification if approver is a user in the system
      IF v_user_id IS NOT NULL THEN
        -- Check if the approver is a member of the shipper account
        IF EXISTS (
          SELECT 1 FROM public.accounts_memberships
          WHERE account_id = v_shipper_account_id
          AND user_id = v_user_id
        ) THEN
          -- Internal approver - create notification
          INSERT INTO public.notifications (
            account_id,
            user_id,
            type,
            title,
            message,
            data,
            created_at
          ) VALUES (
            v_shipper_account_id,
            v_user_id,
            'rate_card_approval_request',
            'New Rate Card Approval Request',
            format('%s has submitted rate card %s for your approval', v_vendor_name, v_rate_card_name),
            jsonb_build_object(
              'rate_card_id', p_rate_card_id,
              'rate_card_name', v_rate_card_name,
              'vendor_name', v_vendor_name,
              'approval_id', v_approval_id,
              'approval_token', v_token
            ),
            now()
          );
        ELSE
          -- External approver - add to email queue
          INSERT INTO public.email_queue (
            to_email,
            subject,
            template_id,
            template_data,
            status,
            created_at
          ) VALUES (
            v_approver->>'email',
            format('Rate Card Approval Request - %s', v_rate_card_name),
            'rate_card_approval_request',
            jsonb_build_object(
              'approver_name', v_approver->>'name',
              'vendor_name', v_vendor_name,
              'rate_card_name', v_rate_card_name,
              'approval_token', v_token::text,
              'rate_card_id', p_rate_card_id::text
            ),
            'pending',
            now()
          );
        END IF;
      ELSE
        -- External approver (no account) - add to email queue
        INSERT INTO public.email_queue (
          to_email,
          subject,
          template_id,
          template_data,
          status,
          created_at
        ) VALUES (
          v_approver->>'email',
          format('Rate Card Approval Request - %s', v_rate_card_name),
          'rate_card_approval_request',
          jsonb_build_object(
            'approver_name', v_approver->>'name',
            'vendor_name', v_vendor_name,
            'rate_card_name', v_rate_card_name,
            'approval_token', v_token::text,
            'rate_card_id', p_rate_card_id::text
          ),
          'pending',
          now()
        );
      END IF;
    END LOOP;
  END IF;

  -- Create notification for vendor
  INSERT INTO public.notifications (
    account_id,
    user_id,
    type,
    title,
    message,
    data,
    created_at
  ) VALUES (
    v_vendor_account_id,
    auth.uid(),
    'rate_card_submitted',
    'Rate Card Submitted',
    format('Rate card %s has been submitted for approval', v_rate_card_name),
    jsonb_build_object(
      'rate_card_id', p_rate_card_id,
      'rate_card_name', v_rate_card_name,
      'shipper_account_id', v_shipper_account_id
    ),
    now()
  );

  -- Return success with details
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_status', (
      SELECT approval_status FROM public.rate_cards WHERE id = p_rate_card_id
    ),
    'approvals_created', (
      SELECT count(*) FROM public.rate_card_approvals WHERE rate_card_id = p_rate_card_id
    )
  );

EXCEPTION
  WHEN OTHERS THEN
    -- Log the error
    RAISE LOG 'Error in submit_rate_card_for_approval: %', SQLERRM;
    -- Re-raise the exception
    RAISE;
END;
$$;

-- Add comment explaining the enhancement
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit a rate card for approval. Handles both vendor relationship-based rate cards and LSP-assigned rate cards.';