-- Fix the update_linked_charges_on_template_change trigger
-- Remove reference to non-existent last_modified column

CREATE OR REPLACE FUNCTION public.update_linked_charges_on_template_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Only update charges in DRAFT rate cards automatically
    -- Approved cards will be handled through manual UI selection
    UPDATE rate_card_charges rcc
    SET 
        charge_amount = NEW.amount,
        charge_currency = NEW.currency,
        charge_code = NEW.charge_code,
        updated_by = NEW.updated_by
        -- Remove last_modified = NOW() as this column doesn't exist
    FROM rate_card_lane_pairs rclp
    JOIN rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rcc.lane_pair_id = rclp.id
    AND rc.approval_status = 'draft';  -- Only update draft cards
    
    RETURN NEW;
END;
$$;

-- The trigger itself doesn't need to be recreated as it's already pointing to this function