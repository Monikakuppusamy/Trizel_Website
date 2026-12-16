-- Fix update_linked_charges_on_template_change function
-- This function was causing "relation rate_card_charges does not exist" error
-- because it doesn't have proper schema qualification

-- Drop the existing trigger first
DROP TRIGGER IF EXISTS update_linked_charges_trigger ON public.charge_templates;

-- Drop the existing function
DROP FUNCTION IF EXISTS public.update_linked_charges_on_template_change();

-- Recreate the function with proper schema references
CREATE OR REPLACE FUNCTION public.update_linked_charges_on_template_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only update if significant fields changed and template is active
  IF NEW.is_active AND (
    OLD.charge_code != NEW.charge_code OR
    OLD.currency != NEW.currency OR
    OLD.amount != NEW.amount OR
    OLD.description IS DISTINCT FROM NEW.description
  ) THEN
    -- Update all linked charges in draft rate cards
    UPDATE public.rate_card_charges rcc
    SET 
      charge_amount = NEW.amount,
      charge_currency = NEW.currency,
      -- Update base currency amount if exchange rate exists
      base_currency_amount = CASE 
        WHEN rcc.exchange_rate_to_base IS NOT NULL AND rcc.exchange_rate_to_base > 0 
        THEN NEW.amount / rcc.exchange_rate_to_base
        ELSE rcc.base_currency_amount
      END,
      updated_at = now(),
      updated_by = NEW.updated_by
    FROM public.rate_card_lane_pairs rclp
    JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE 
      rcc.lane_pair_id = rclp.id AND
      rcc.charge_template_id = NEW.id AND
      rcc.is_template_linked = true AND
      rc.approval_status = 'draft'; -- Only update draft rate cards
      
    -- Update charge code if it changed
    IF OLD.charge_code != NEW.charge_code THEN
      -- Get the new charge_code_id for the updated charge_code
      UPDATE public.rate_card_charges rcc
      SET charge_code_id = cc.id
      FROM public.charge_codes cc
      JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
      JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
      WHERE 
        cc.charge_code = NEW.charge_code AND
        rcc.charge_template_id = NEW.id AND
        rcc.is_template_linked = true AND
        rc.approval_status = 'draft';
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER update_linked_charges_trigger
  AFTER UPDATE ON public.charge_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_linked_charges_on_template_change();

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.update_linked_charges_on_template_change() TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.update_linked_charges_on_template_change() IS 'Updates all linked charges in draft rate cards when a charge template is modified';
