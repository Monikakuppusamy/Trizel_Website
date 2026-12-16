-- Change rate_cards.is_active default behavior and auto-activate on approval
-- This makes the system more logical: rate cards are inactive until approved

-- 1. Change the default value of is_active to false for new rate cards
ALTER TABLE public.rate_cards 
ALTER COLUMN is_active SET DEFAULT false;

-- 2. Create a trigger function to automatically manage is_active based on approval_status
CREATE OR REPLACE FUNCTION public.auto_manage_rate_card_active_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Automatically set is_active based on approval_status
  IF NEW.approval_status = 'approved' THEN
    -- Rate card is approved, make it active
    NEW.is_active = true;
  ELSIF OLD.approval_status = 'approved' AND NEW.approval_status != 'approved' THEN
    -- Rate card was approved but now is not, make it inactive
    NEW.is_active = false;
  ELSIF NEW.approval_status IN ('draft', 'pending', 'submitted', 'under_review', 'rejected') THEN
    -- Rate card is not approved, should not be active
    NEW.is_active = false;
  END IF;
  
  RETURN NEW;
END;
$$;

-- 3. Create trigger to auto-manage is_active status
DROP TRIGGER IF EXISTS auto_manage_rate_card_active_status_trigger ON public.rate_cards;
CREATE TRIGGER auto_manage_rate_card_active_status_trigger
BEFORE INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION auto_manage_rate_card_active_status();

-- 4. Update existing rate cards to follow the new logic
-- Keep approved cards active, make non-approved cards inactive
UPDATE public.rate_cards 
SET is_active = CASE 
  WHEN approval_status = 'approved' THEN true 
  ELSE false 
END
WHERE is_active != CASE 
  WHEN approval_status = 'approved' THEN true 
  ELSE false 
END;

-- 5. Now we can simplify the usage tracking trigger since is_active will naturally change
-- Update the track_rate_card_usage function to rely primarily on is_active changes
CREATE OR REPLACE FUNCTION public.track_rate_card_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Track when rate card becomes active (now this will happen on approval!)
  IF NEW.is_active = true AND (OLD IS NULL OR OLD.is_active = false) THEN
    -- Rate card activated (which happens when approved)
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'rate_card_activated',
        'approval_status', NEW.approval_status
      )
    );
  -- Track when rate card is deactivated
  ELSIF NEW.is_active = false AND OLD.is_active = true THEN
    -- Rate card deactivated (rejection, withdrawal, etc.)
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'rate_card_deactivated',
        'approval_status', NEW.approval_status,
        'previous_approval_status', OLD.approval_status
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.auto_manage_rate_card_active_status() TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.auto_manage_rate_card_active_status() IS 
'Automatically manages the is_active status of rate cards based on their approval_status. 
Rate cards are only active when approved.';

COMMENT ON COLUMN public.rate_cards.is_active IS 
'Indicates if the rate card is currently active. Automatically set to true when approved, false otherwise.';

-- Log the changes made
DO $$
DECLARE
  updated_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO updated_count 
  FROM public.rate_cards 
  WHERE approval_status = 'approved' AND is_active = true;
  
  RAISE NOTICE 'Migration completed successfully:';
  RAISE NOTICE '- Changed default is_active to false for new rate cards';
  RAISE NOTICE '- Created auto-management trigger for is_active status';
  RAISE NOTICE '- Updated usage tracking to work with new logic';
  RAISE NOTICE '- % approved rate cards remain active', updated_count;
END;
$$;
