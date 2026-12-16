-- First check what roles exist and add permissions only for existing roles

-- Add rate card permissions to existing roles
DO $$
DECLARE
  v_role RECORD;
  v_permission app_permissions;
BEGIN
  -- Loop through existing roles
  FOR v_role IN SELECT name FROM roles
  LOOP
    -- For owner and admin-like roles, grant all permissions
    IF v_role.name IN ('owner', 'admin', 'super_admin') THEN
      FOREACH v_permission IN ARRAY ARRAY[
        'rate_cards.view'::app_permissions,
        'rate_cards.manage'::app_permissions,
        'rate_cards.approve'::app_permissions
      ]
      LOOP
        INSERT INTO role_permissions (role, permission)
        VALUES (v_role.name, v_permission)
        ON CONFLICT (role, permission) DO NOTHING;
      END LOOP;
    -- For member-like roles, grant view and manage
    ELSIF v_role.name IN ('member', 'lsp', 'vendor') THEN
      FOREACH v_permission IN ARRAY ARRAY[
        'rate_cards.view'::app_permissions,
        'rate_cards.manage'::app_permissions
      ]
      LOOP
        INSERT INTO role_permissions (role, permission)
        VALUES (v_role.name, v_permission)
        ON CONFLICT (role, permission) DO NOTHING;
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- Also fix the submit_rate_card_for_approval function to be more flexible
-- It should check if the user is the creator OR has manage permission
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
  v_created_by uuid;
  v_current_user uuid;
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

  -- Handle LSP-assigned rate cards differently
  IF v_is_lsp_assigned THEN
    -- For LSP-assigned rate cards, get vendor name from accounts table
    SELECT name INTO v_vendor_name
    FROM public.accounts
    WHERE id = v_vendor_account_id;
  ELSE
    -- For regular vendor rate cards, get vendor name from vendor_relationships
    SELECT vr.vendor_name
    INTO v_vendor_name
    FROM public.vendor_relationships vr
    WHERE vr.id = v_vendor_relationship_id;
  END IF;

  -- Default vendor name if not found
  IF v_vendor_name IS NULL THEN
    v_vendor_name := 'Unknown Vendor';
  END IF;

  -- Verify the current user has permission to submit this rate card
  -- Allow if user is the creator OR has manage permission OR is account owner
  IF NOT (
    v_current_user = v_created_by OR
    public.has_permission(v_current_user, v_shipper_account_id, 'rate_cards.manage') OR
    public.is_account_owner(v_shipper_account_id) OR
    EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.account_id = v_shipper_account_id
      AND am.user_id = v_current_user
    )
  ) THEN
    RAISE EXCEPTION 'You do not have permission to submit rate cards for approval';
  END IF;

  -- Verify the rate card is in draft status
  IF NOT EXISTS (
    SELECT 1 FROM public.rate_cards 
    WHERE id = p_rate_card_id 
    AND approval_status = 'draft'
  ) THEN
    RAISE EXCEPTION 'Only draft rate cards can be submitted for approval';
  END IF;

  -- Update rate card status to pending_approval
  UPDATE public.rate_cards 
  SET 
    approval_status = 'pending_approval',
    submitted_at = now(),
    approval_metadata = CASE 
      WHEN p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 
      THEN jsonb_build_object('approvers', p_approvers)
      ELSE approval_metadata 
    END,
    approval_type = CASE 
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
            body,
            link_url,
            link_text,
            related_entity,
            related_entity_id
          ) VALUES (
            v_shipper_account_id,
            v_user_id,
            'info'::notification_type,
            'New Rate Card Approval Request',
            format('%s has submitted rate card %s for your approval', v_vendor_name, v_rate_card_name),
            format('/home/%s/rate-cards/%s', 
              (SELECT slug FROM public.accounts WHERE id = v_shipper_account_id),
              p_rate_card_id
            ),
            'Review Rate Card',
            'rate_cards',
            p_rate_card_id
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
              'approval_link', format('%s/approve?token=%s&type=rate_card', 
                current_setting('app.base_url', true), 
                v_token
              ),
              'rate_card_details', jsonb_build_object(
                'lanes', (SELECT count(*) FROM public.rate_card_lane_pairs WHERE rate_card_id = p_rate_card_id),
                'effective_from', (SELECT effective_from FROM public.rate_cards WHERE id = p_rate_card_id),
                'effective_to', (SELECT effective_to FROM public.rate_cards WHERE id = p_rate_card_id)
              )
            ),
            'pending',
            now()
          );
          v_email_sent := true;
        END IF;
      ELSE
        -- External approver not in system - add to email queue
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
            'approval_link', format('%s/approve?token=%s&type=rate_card', 
              current_setting('app.base_url', true), 
              v_token
            ),
            'rate_card_details', jsonb_build_object(
              'lanes', (SELECT count(*) FROM public.rate_card_lane_pairs WHERE rate_card_id = p_rate_card_id),
              'effective_from', (SELECT effective_from FROM public.rate_cards WHERE id = p_rate_card_id),
              'effective_to', (SELECT effective_to FROM public.rate_cards WHERE id = p_rate_card_id)
            )
          ),
          'pending',
          now()
        );
        v_email_sent := true;
      END IF;
    END LOOP;
  END IF;

  -- Prepare result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'status', 'pending_approval',
    'approvers_notified', COALESCE(jsonb_array_length(p_approvers), 0),
    'emails_queued', CASE WHEN v_email_sent THEN true ELSE false END,
    'is_lsp_assigned', v_is_lsp_assigned
  );

  RETURN v_result;
END;
$$;

-- Create a helpful debug function
CREATE OR REPLACE FUNCTION debug_current_user_info()
RETURNS TABLE (
  user_id uuid,
  email text,
  accounts jsonb
)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT 
    auth.uid() as user_id,
    (SELECT email FROM auth.users WHERE id = auth.uid()) as email,
    jsonb_agg(
      jsonb_build_object(
        'account_id', am.account_id,
        'account_name', a.name,
        'account_slug', a.slug,
        'role', am.account_role,
        'is_owner', a.primary_owner_user_id = auth.uid(),
        'permissions', (
          SELECT jsonb_agg(rp.permission)
          FROM role_permissions rp
          WHERE rp.role = am.account_role
        )
      )
    ) as accounts
  FROM accounts_memberships am
  JOIN accounts a ON a.id = am.account_id
  WHERE am.user_id = auth.uid()
  GROUP BY am.user_id;
$$;

GRANT EXECUTE ON FUNCTION debug_current_user_info() TO authenticated;