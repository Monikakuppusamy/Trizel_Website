-- Fix process_rate_card_approval function overloading issue
-- This migration ensures only one version of the function exists

-- Drop all existing versions of the function
DROP FUNCTION IF EXISTS public.process_rate_card_approval(uuid, character varying, text);
DROP FUNCTION IF EXISTS public.process_rate_card_approval(uuid, text, text);
DROP FUNCTION IF EXISTS public.process_rate_card_approval(p_approval_token uuid, p_action character varying, p_comments text);
DROP FUNCTION IF EXISTS public.process_rate_card_approval(p_approval_token uuid, p_action text, p_comments text);

-- Create a single version with consistent parameter types
CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
    p_approval_token uuid,
    p_action text,
    p_comments text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_approval record;
    v_rate_card_id uuid;
    v_is_final_approval boolean;
    v_all_approved boolean;
BEGIN
    -- Get approval record
    SELECT * INTO v_approval
    FROM public.rate_card_approvals
    WHERE approval_token = p_approval_token
    AND approval_status = 'pending';
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Invalid or already processed approval token'
        );
    END IF;
    
    v_rate_card_id := v_approval.rate_card_id;
    
    -- Update approval record
    IF p_action = 'approve' THEN
        UPDATE public.rate_card_approvals
        SET 
            approval_status = 'approved',
            approved_at = NOW(),
            comments = p_comments
        WHERE id = v_approval.id;
    ELSIF p_action = 'reject' THEN
        UPDATE public.rate_card_approvals
        SET 
            approval_status = 'rejected',
            rejected_at = NOW(),
            rejection_reason = p_comments,
            comments = p_comments
        WHERE id = v_approval.id;
    ELSE
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Invalid action. Must be "approve" or "reject"'
        );
    END IF;
    
    -- Check if this was the final approval
    v_is_final_approval := v_approval.is_final_approver;
    
    -- Check if all approvals are complete
    SELECT NOT EXISTS (
        SELECT 1 
        FROM public.rate_card_approvals
        WHERE rate_card_id = v_rate_card_id
        AND approval_status = 'pending'
    ) INTO v_all_approved;
    
    -- Update rate card status based on approval
    IF p_action = 'reject' THEN
        -- Any rejection rejects the rate card
        UPDATE public.rate_cards
        SET 
            approval_status = 'rejected',
            updated_by = v_approval.approver_user_id
        WHERE id = v_rate_card_id;
    ELSIF v_is_final_approval OR v_all_approved THEN
        -- Final approval or all approvals complete
        UPDATE public.rate_cards
        SET 
            approval_status = 'approved',
            is_active = true,
            updated_by = v_approval.approver_user_id
        WHERE id = v_rate_card_id;
    END IF;
    
    RETURN jsonb_build_object(
        'success', true,
        'message', CASE 
            WHEN p_action = 'approve' THEN 'Rate card approved successfully'
            ELSE 'Rate card rejected'
        END,
        'is_final', v_is_final_approval OR v_all_approved
    );
    
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'success', false,
        'error', SQLERRM
    );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.process_rate_card_approval(uuid, text, text) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.process_rate_card_approval(uuid, text, text) IS 'Process rate card approval or rejection using approval token';