-- Update rate_card_approvals view to include is_active status
CREATE OR REPLACE VIEW public.rate_card_approvals_with_status AS
SELECT 
  rca.*,
  rc.is_active as rate_card_is_active,
  rc.approval_status as rate_card_approval_status,
  rc.version_number as rate_card_version_number
FROM public.rate_card_approvals rca
JOIN public.rate_cards rc ON rc.id = rca.rate_card_id;

-- Grant permissions on the view
GRANT SELECT ON public.rate_card_approvals_with_status TO authenticated;

-- Create an index on is_active for better performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_is_active ON public.rate_cards(is_active);

-- Create a function to check if a rate card can be used for new shipments
CREATE OR REPLACE FUNCTION public.can_use_rate_card_for_shipment(
  p_rate_card_id UUID
)
RETURNS BOOLEAN
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_active BOOLEAN;
  v_approval_status TEXT;
  v_effective_from DATE;
  v_effective_to DATE;
BEGIN
  -- Get rate card details
  SELECT 
    is_active,
    approval_status,
    effective_from::DATE,
    effective_to::DATE
  INTO 
    v_is_active,
    v_approval_status,
    v_effective_from,
    v_effective_to
  FROM public.rate_cards
  WHERE id = p_rate_card_id;
  
  -- Check if rate card exists
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  
  -- Check if rate card is active
  IF v_is_active IS FALSE THEN
    RETURN FALSE;
  END IF;
  
  -- Check if rate card is approved
  IF v_approval_status != 'approved' THEN
    RETURN FALSE;
  END IF;
  
  -- Check if rate card is within effective dates
  IF v_effective_from IS NOT NULL AND v_effective_from > CURRENT_DATE THEN
    RETURN FALSE;
  END IF;
  
  IF v_effective_to IS NOT NULL AND v_effective_to < CURRENT_DATE THEN
    RETURN FALSE;
  END IF;
  
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.can_use_rate_card_for_shipment(UUID) TO authenticated;

-- Add a comment to the is_active column
COMMENT ON COLUMN public.rate_cards.is_active IS 'Whether the rate card is active and available for use. Archived rate cards have this set to false.';

-- Create a trigger to update last_modified when is_active changes
CREATE OR REPLACE FUNCTION public.update_rate_card_last_modified()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update last_modified if is_active has changed
  IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    NEW.last_modified = CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create the trigger
DROP TRIGGER IF EXISTS update_rate_card_last_modified_on_archive ON public.rate_cards;
CREATE TRIGGER update_rate_card_last_modified_on_archive
  BEFORE UPDATE ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.update_rate_card_last_modified();