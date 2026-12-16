-- Fix submit_rate_card_for_approval function to include account_id

CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
    p_rate_card_id UUID,
    p_approvers JSONB DEFAULT '[]'::jsonb
) 
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rate_card RECORD;
    v_result JSONB;
    v_approval_id UUID;
    v_has_permission BOOLEAN;
    v_approver JSONB;
    v_account_id UUID;
BEGIN
    -- Check if rate card exists
    SELECT * INTO v_rate_card
    FROM rate_cards
    WHERE id = p_rate_card_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card not found'
        );
    END IF;
    
    -- Check if rate card is in draft status
    IF v_rate_card.approval_status != 'draft' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card must be in draft status to submit for approval'
        );
    END IF;
    
    -- Check permissions
    v_has_permission := has_permission(auth.uid(), v_rate_card.account_id, 'rate_cards.manage');
    
    -- Also check vendor account if applicable
    IF NOT v_has_permission AND v_rate_card.vendor_account_id IS NOT NULL THEN
        v_has_permission := has_permission(auth.uid(), v_rate_card.vendor_account_id, 'rate_cards.manage');
    END IF;
    
    IF NOT v_has_permission THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'You do not have permission to submit this rate card for approval'
        );
    END IF;
    
    -- Determine the account_id for approvals
    -- For LSP-assigned cards, use the customer account (where approvers are)
    -- For regular cards, use the rate card's account
    IF v_rate_card.vendor_account_id IS NOT NULL AND v_rate_card.vendor_account_id != v_rate_card.account_id THEN
        v_account_id := v_rate_card.account_id; -- Customer account for LSP-assigned cards
    ELSE
        v_account_id := v_rate_card.account_id; -- Regular cards
    END IF;
    
    -- Update rate card status
    UPDATE rate_cards
    SET 
        approval_status = 'pending_approval',
        submitted_at = now(),
        updated_by = auth.uid()
    WHERE id = p_rate_card_id;
    
    -- Create approval records if approvers provided
    IF jsonb_array_length(p_approvers) > 0 THEN
        FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
        LOOP
            -- Generate approval token
            v_approval_id := gen_random_uuid();
            
            INSERT INTO rate_card_approvals (
                rate_card_id,
                account_id,
                approval_type,
                approver_email,
                approver_name,
                approval_role,
                approval_sequence,
                is_final_approver,
                approval_status,
                approval_token,
                token_expires_at,
                created_by
            ) VALUES (
                p_rate_card_id,
                v_account_id,
                'submitted',
                v_approver->>'email',
                v_approver->>'name',
                v_approver->>'role',
                (v_approver->>'sequence')::integer,
                (v_approver->>'is_final')::boolean,
                'pending',
                v_approval_id,
                now() + interval '30 days',
                auth.uid()
            );
        END LOOP;
    END IF;
    
    v_result := jsonb_build_object(
        'success', true,
        'message', 'Rate card submitted for approval successfully',
        'rate_card_id', p_rate_card_id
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
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(UUID, JSONB) TO authenticated;

-- Add helpful comment
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submit rate card for approval with proper account_id handling for LSP-assigned cards';