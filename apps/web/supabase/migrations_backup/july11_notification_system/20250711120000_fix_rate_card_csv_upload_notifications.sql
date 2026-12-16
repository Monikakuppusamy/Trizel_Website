-- Fix rate card CSV upload notification issue
-- Ensure notifications only go to explicitly added approvers, not the entire team

-- First, check if the column exists and rename if needed
DO $$ 
BEGIN
  -- Check if updated_at column exists and rename it to last_modified
  IF EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'rate_cards' 
    AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE public.rate_cards RENAME COLUMN updated_at TO last_modified;
  END IF;
  
  -- Ensure last_modified column exists
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'rate_cards' 
    AND column_name = 'last_modified'
  ) THEN
    ALTER TABLE public.rate_cards ADD COLUMN last_modified timestamptz DEFAULT now();
  END IF;
END $$;

-- Drop the old submit_rate_card_for_approval function if it exists
DROP FUNCTION IF EXISTS public.submit_rate_card_for_approval(uuid, jsonb);

-- Create a new version that doesn't automatically create notifications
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
BEGIN
  -- Get rate card details
  SELECT 
    rc.vendor_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    vr.vendor_name,
    vr.vendor_account_id
  INTO 
    v_vendor_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_name,
    v_vendor_account_id
  FROM public.rate_cards rc
  JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
  WHERE rc.id = p_rate_card_id;

  IF v_vendor_relationship_id IS NULL THEN
    RAISE EXCEPTION 'Rate card not found or not associated with a vendor relationship';
  END IF;

  -- Verify the current user is the vendor
  IF NOT EXISTS (
    SELECT 1 
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id
    AND vr.vendor_account_id = (
      SELECT id FROM public.accounts 
      WHERE primary_owner_user_id = auth.uid()
      AND is_personal_account = true
    )
  ) THEN
    RAISE EXCEPTION 'Only the vendor can submit rate cards for approval';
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
        approver_user_id
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approver->>'email',
        v_approver->>'name',
        COALESCE(v_approver->>'role', 'approver'),
        COALESCE((v_approver->>'sequence')::int, 1),
        COALESCE((v_approver->>'is_final')::boolean, false),
        'pending',
        v_token,
        v_user_id
      )
      RETURNING id INTO v_approval_id;

      -- Create notification only for users who exist in the system
      IF v_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          account_id,
          user_id,
          notification_type,
          title,
          body,
          link,
          data
        ) VALUES (
          v_shipper_account_id,
          v_user_id,
          'rate_card_approval_request',
          'New rate card requires your approval',
          format('New rate card "%s" from %s requires your approval', v_rate_card_name, v_vendor_name),
          format('/home/%s/rate-cards/%s', 
            (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
            p_rate_card_id
          ),
          jsonb_build_object(
            'rate_card_id', p_rate_card_id,
            'rate_card_name', v_rate_card_name,
            'vendor_name', v_vendor_name,
            'approval_id', v_approval_id
          )
        );
      END IF;

      -- Queue email for external approvers or users without accounts
      IF v_user_id IS NULL THEN
        INSERT INTO public.email_queue (
          to_email,
          template_id,
          template_data,
          subject,
          priority
        ) VALUES (
          v_approver->>'email',
          'rate_card_approval_request',
          jsonb_build_object(
            'approver_name', v_approver->>'name',
            'rate_card_name', v_rate_card_name,
            'vendor_name', v_vendor_name,
            'approval_link', format('%s/approve/rate-card?token=%s', 
              current_setting('app.base_url', true),
              v_token
            )
          ),
          format('Rate Card Approval Request: %s', v_rate_card_name),
          'high'
        );
        
        v_email_sent := true;
      END IF;
    END LOOP;
  END IF;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_status', CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN 'under_review' 
      ELSE 'submitted' 
    END,
    'approvers_added', COALESCE(jsonb_array_length(p_approvers), 0),
    'message', CASE 
      WHEN p_approvers IS NULL OR jsonb_array_length(p_approvers) = 0 
      THEN 'Rate card submitted. Please add approvers to begin the approval process.'
      ELSE 'Rate card submitted for approval'
    END
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) IS 
'Submit a rate card for approval. If approvers are provided, creates approval records and sends notifications only to those specific approvers. If no approvers are provided, just updates the status to submitted.';