-- Fix trigger function schema references
-- The update_draft_rate_cards_on_template_change function has SET search_path = ''
-- but doesn't fully qualify all table and record references

-- Drop the existing trigger first
DROP TRIGGER IF EXISTS update_draft_rate_cards_on_template_change_trigger ON public.charge_templates;

-- Drop the existing function
DROP FUNCTION IF EXISTS public.update_draft_rate_cards_on_template_change();

-- Recreate the function with proper schema references
CREATE OR REPLACE FUNCTION public.update_draft_rate_cards_on_template_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Only process if amount, currency, charge_segment, or uom changed
    IF OLD.amount = NEW.amount 
       AND OLD.currency = NEW.currency 
       AND COALESCE(OLD.charge_segment, '') = COALESCE(NEW.charge_segment, '')
       AND COALESCE(OLD.uom, '') = COALESCE(NEW.uom, '') THEN
        RETURN NEW;
    END IF;
    
    -- Update linked charges in DRAFT rate cards only
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = NEW.amount,
        charge_currency = NEW.currency,
        charge_code = NEW.charge_code,
        charge_segment = NEW.charge_segment,
        uom = NEW.uom,
        updated_by = NEW.updated_by,
        updated_at = NOW()
    FROM public.rate_card_lane_pairs rclp
    INNER JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.lane_pair_id = rclp.id
    AND rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rc.approval_status = 'draft';
    
    RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER update_draft_rate_cards_on_template_change_trigger
AFTER UPDATE ON public.charge_templates
FOR EACH ROW
EXECUTE FUNCTION public.update_draft_rate_cards_on_template_change();

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.update_draft_rate_cards_on_template_change() TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.update_draft_rate_cards_on_template_change IS 'Updates linked charges in draft rate cards when charge templates are modified';