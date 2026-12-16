-- Function to handle rate card updates and trigger re-approval
CREATE OR REPLACE FUNCTION kit.handle_rate_card_update_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_old_status text;
    v_significant_change boolean := false;
BEGIN
    -- Get the old approval status
    v_old_status := OLD.approval_status;
    
    -- Check if this is a significant change that requires re-approval
    IF OLD.approval_status = 'approved' THEN
        -- Check for significant changes
        IF NEW.rate_card_name IS DISTINCT FROM OLD.rate_card_name OR
           NEW.effective_from IS DISTINCT FROM OLD.effective_from OR
           NEW.effective_to IS DISTINCT FROM OLD.effective_to OR
           NEW.base_currency IS DISTINCT FROM OLD.base_currency THEN
            v_significant_change := true;
        END IF;
        
        -- If significant change, reset to draft
        IF v_significant_change THEN
            NEW.approval_status := 'draft';
            NEW.approved_at := NULL;
            NEW.is_active := false;
            
            -- Log the change
            RAISE NOTICE 'Rate card % changed from approved to draft due to update', NEW.id;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger for rate card updates
CREATE TRIGGER handle_rate_card_update_approval_trigger
BEFORE UPDATE ON public.rate_cards
FOR EACH ROW
WHEN (OLD.approval_status = 'approved' AND NEW.approval_status = 'approved')
EXECUTE FUNCTION kit.handle_rate_card_update_approval();

-- Function to check if rate card charges have changed
CREATE OR REPLACE FUNCTION public.check_rate_card_charges_changed()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_rate_card_status text;
BEGIN
    -- Get the rate card status
    SELECT approval_status INTO v_rate_card_status
    FROM public.rate_cards
    WHERE id = NEW.lane_pair_id;
    
    -- If rate card was approved and charge is being updated, reset to draft
    IF v_rate_card_status = 'approved' AND TG_OP = 'UPDATE' THEN
        -- Check if charge amount or other significant fields changed
        IF NEW.charge_amount IS DISTINCT FROM OLD.charge_amount OR
           NEW.charge_currency IS DISTINCT FROM OLD.charge_currency OR
           NEW.charge_code_id IS DISTINCT FROM OLD.charge_code_id THEN
            
            UPDATE public.rate_cards
            SET approval_status = 'draft',
                approved_at = NULL,
                is_active = false,
                updated_at = now()
            WHERE id = NEW.lane_pair_id;
            
            RAISE NOTICE 'Rate card reset to draft due to charge update';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger for charge updates
CREATE TRIGGER check_rate_card_charges_changed_trigger
AFTER UPDATE ON public.rate_card_charges
FOR EACH ROW
EXECUTE FUNCTION public.check_rate_card_charges_changed();

-- Grant permissions
GRANT EXECUTE ON FUNCTION kit.handle_rate_card_update_approval() TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_card_charges_changed() TO authenticated;