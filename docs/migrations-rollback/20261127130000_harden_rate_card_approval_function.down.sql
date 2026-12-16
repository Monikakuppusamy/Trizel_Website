/*
 * Rollback for 20261127130000_harden_rate_card_approval_function.sql
 *
 * Written by hand (domestic/scripts/generate-reverse.py covers only domestic dom files).
 *
 * 1. public.process_rate_card_approval(uuid, text, text) is put back to the body it had in
 *    20250901115235_fix_rate_card_approval_column_conflicts.sql: no expiry check, no sequence
 *    check, no rate card status check, the final step taken from the stored is_final_approver flag,
 *    a call with no JWT email decided on the token and a pending status alone.
 *    The trigger rate_cards_close_approval_round and its function public.rate_card_close_round() are
 *    LEFT IN PLACE by this rollback: they only mark still-pending approvals of a card expired when
 *    the card leaves an awaiting state for anything that is not an awaiting state (rejected, approved,
 *    archived, draft or NULL), so tokens of closed
 *    rounds stay refused after the rollback. If they are removed by hand, TOKENS OF CLOSED ROUNDS ARE
 *    VALID AGAIN: the old body does not close a round when an approver rejects, so a pending row left
 *    behind by a rejection (or by the expiry job, which rejects the card and its approvals in two
 *    requests) can approve the card later, over the rejection, if the card is set back to an awaiting
 *    state. Do not remove them without accepting that. Rows already marked expired stay expired (the
 *    old body only reads pending rows, so they are refused). That includes the rows the migration's
 *    one-time backfill expired (pending rows on cards that were not awaiting a decision, or that were
 *    created before a rejection on the same card): the backfill is a data change and is not undone,
 *    on purpose, because each of those rows could approve a card over a rejection.
 *
 * 2. The REVOKE of EXECUTE on process_rate_card_approval from PUBLIC, anon and authenticated is NOT
 *    undone, and service_role keeps it. The only caller in the app is the server action
 *    processRateCardApprovalAction, which uses the admin client (service_role), so the app keeps
 *    working with the old body. Re-granting anon would put the old body back on the public API;
 *    if that is really wanted, run by hand (the old migration granted exactly these two):
 *      GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;
 *      GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO anon;
 *
 * 3. submit_rate_card_for_approval, update_rate_card_approvers and reissue_rate_card_approval_token
 *    are left exactly as this migration made them. Putting the old bodies back would reopen a
 *    cross-tenant submit of a card with no owner branch, let a caller erase decided approvals and
 *    choose the final approver, and drop the "no such card" and "not yours" answers back to different
 *    texts. The previous bodies are in 20260218134018_fix_lsp_assigned_submission_permission.sql
 *    (submit) and 20251209114721_fix_vendor_manage_approvers_permission.sql (update) if one must be
 *    restored by hand, knowing that. The reissue function is new and only service_role can execute it
 *    (a rate_cards.manage holder passes its own check but holds no EXECUTE); remove it by hand if it is not wanted (it has no other dependant).
 *    The old process body above reads the stored is_final_approver flag, which the new submit and
 *    update functions now keep derived from the data, so the two stay consistent.
 *
 * 4. The REVOKE on submit_rate_card_for_approval from PUBLIC and anon, and on
 *    get_rate_card_for_approval from PUBLIC and anon, is not undone for the same reason (a signed-in
 *    user is the only caller of either, and authenticated keeps its grant).
 *
 * CREATE OR REPLACE keeps the owner and the privileges the function has now.
 */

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

COMMENT ON FUNCTION public.process_rate_card_approval IS 'Process rate card approval/rejection with fixed column name conflicts for partner and vendor rate cards';
