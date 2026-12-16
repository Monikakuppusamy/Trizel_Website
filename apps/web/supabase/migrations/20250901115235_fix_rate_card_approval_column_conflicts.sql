-- Fix process_rate_card_approval function to resolve column name conflicts
-- This fixes the "column v_user_id does not exist" error that occurs for partner rate cards
-- The issue was caused by SELECT a.*, rc.* creating ambiguous column references

CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text,
  p_comments text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_approval record;
  v_next_approval record;
  v_result jsonb;
  v_user_email text;
  v_user_id uuid;
BEGIN
  -- Get current user email (auth.jwt() might not be available for admin client calls)
  BEGIN
    v_user_email := auth.jwt()->>'email';
  EXCEPTION
    WHEN OTHERS THEN
      -- For admin client calls, we don't have a JWT, so skip email validation
      v_user_email := NULL;
  END;

  -- Get the approval record with explicit column selection to avoid conflicts
  -- For admin client calls (no JWT), don't validate email
  IF v_user_email IS NOT NULL THEN
    SELECT 
      -- From rate_card_approvals table (aliased as 'a')
      a.id as approval_id,
      a.rate_card_id,
      a.account_id,
      a.approval_type as approval_approval_type,
      a.approval_status as approval_approval_status,
      a.approver_user_id,
      a.approver_email,
      a.approver_name,
      a.approval_role,
      a.approval_context,
      a.comments as approval_comments,
      a.approved_at as approval_approved_at,
      a.rejected_at as approval_rejected_at,
      a.rejection_reason as approval_rejection_reason,
      a.approval_token,
      a.token_expires_at,
      a.approval_sequence,
      a.is_final_approver,
      a.created_at as approval_created_at,
      a.created_by as approval_created_by,
      a.updated_at as approval_updated_at,
      a.updated_by as approval_updated_by,
      a.email_sent,
      -- From rate_cards table (aliased as 'rc')
      rc.vendor_relationship_id,
      rc.partner_relationship_id,
      rc.vendor_account_id,
      rc.vendor_name,
      rc.approval_status as rate_card_approval_status,
      rc.approval_notes
    INTO v_approval
    FROM rate_card_approvals a
    JOIN rate_cards rc ON rc.id = a.rate_card_id
    WHERE a.approval_token = p_approval_token
    AND a.approver_email = v_user_email
    AND a.approval_status = 'pending';
  ELSE
    -- Admin client path - just validate token and pending status
    SELECT 
      -- From rate_card_approvals table (aliased as 'a')
      a.id as approval_id,
      a.rate_card_id,
      a.account_id,
      a.approval_type as approval_approval_type,
      a.approval_status as approval_approval_status,
      a.approver_user_id,
      a.approver_email,
      a.approver_name,
      a.approval_role,
      a.approval_context,
      a.comments as approval_comments,
      a.approved_at as approval_approved_at,
      a.rejected_at as approval_rejected_at,
      a.rejection_reason as approval_rejection_reason,
      a.approval_token,
      a.token_expires_at,
      a.approval_sequence,
      a.is_final_approver,
      a.created_at as approval_created_at,
      a.created_by as approval_created_by,
      a.updated_at as approval_updated_at,
      a.updated_by as approval_updated_by,
      a.email_sent,
      -- From rate_cards table (aliased as 'rc')
      rc.vendor_relationship_id,
      rc.partner_relationship_id,
      rc.vendor_account_id,
      rc.vendor_name,
      rc.approval_status as rate_card_approval_status,
      rc.approval_notes
    INTO v_approval
    FROM rate_card_approvals a
    JOIN rate_cards rc ON rc.id = a.rate_card_id
    WHERE a.approval_token = p_approval_token
    AND a.approval_status = 'pending';
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- Validate action
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action. Must be approve or reject';
  END IF;

  -- Update approval record
  UPDATE rate_card_approvals
  SET 
    approval_status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
    approved_at = now(),
    comments = p_comments
  WHERE id = v_approval.approval_id;

  -- If rejected, update rate card status and notify vendor
  IF p_action = 'reject' THEN
    UPDATE rate_cards
    SET 
      approval_status = 'rejected',
      approval_notes = p_comments
    WHERE id = v_approval.rate_card_id;

    -- Add rejection comment
    IF p_comments IS NOT NULL THEN
      -- Use auth.uid() if available, otherwise NULL
      BEGIN
        v_user_id := auth.uid();
      EXCEPTION
        WHEN OTHERS THEN
          v_user_id := NULL;
      END;

      INSERT INTO rate_card_comments (
        rate_card_id,
        account_id,
        user_id,
        user_name,
        user_email,
        comment_text,
        comment_type
      ) VALUES (
        v_approval.rate_card_id,
        v_approval.account_id,
        v_user_id,
        v_approval.approver_name,
        v_approval.approver_email,
        p_comments,
        'rejection'
      );
    END IF;

    -- Dismiss any related notifications
    UPDATE notifications
    SET dismissed = true
    WHERE related_entity = 'rate_card'
    AND related_entity_id = v_approval.rate_card_id
    AND dismissed = false;

  ELSE
    -- If approved, check if this is the final approver
    IF v_approval.is_final_approver THEN
      -- Final approval - update rate card status
      UPDATE rate_cards
      SET 
        approval_status = 'approved',
        approved_at = now(),
        approval_notes = p_comments,
        is_active = true  -- Activate the rate card on approval
      WHERE id = v_approval.rate_card_id;

      -- Add approval comment
      IF p_comments IS NOT NULL THEN
        -- Use auth.uid() if available, otherwise NULL
        BEGIN
          v_user_id := auth.uid();
        EXCEPTION
          WHEN OTHERS THEN
            v_user_id := NULL;
        END;

        INSERT INTO rate_card_comments (
          rate_card_id,
          account_id,
          user_id,
          user_name,
          user_email,
          comment_text,
          comment_type
        ) VALUES (
          v_approval.rate_card_id,
          v_approval.account_id,
          v_user_id,
          v_approval.approver_name,
          v_approval.approver_email,
          p_comments,
          'approval'
        );
      END IF;

      -- Dismiss any related notifications
      UPDATE notifications
      SET dismissed = true
      WHERE related_entity = 'rate_card'
      AND related_entity_id = v_approval.rate_card_id
      AND dismissed = false;
    ELSE
      -- Not final approver - update rate card status to under_review
      UPDATE rate_cards
      SET approval_status = 'under_review'
      WHERE id = v_approval.rate_card_id;

      -- Check for next approver
      SELECT *
      INTO v_next_approval
      FROM rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_sequence = v_approval.approval_sequence + 1
      AND approval_status = 'pending';

      -- TODO: Send notification to next approver if exists
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'success', true,
    'action', p_action,
    'rate_card_id', v_approval.rate_card_id,
    'is_final', v_approval.is_final_approver
  );

  RETURN v_result;
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO anon;

-- Add helpful comment
COMMENT ON FUNCTION public.process_rate_card_approval IS 'Process rate card approval/rejection with fixed column name conflicts for partner and vendor rate cards';