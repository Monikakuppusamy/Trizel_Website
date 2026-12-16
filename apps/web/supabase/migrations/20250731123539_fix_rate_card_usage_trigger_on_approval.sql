-- Fix rate card usage tracking trigger to fire on approval status changes
-- The current trigger only fires when is_active changes from false->true
-- But rate cards are created with is_active=true by default, so the trigger never fires
-- We need to also track when approval_status changes to 'approved'

-- Update the rate card usage tracking function
CREATE OR REPLACE FUNCTION public.track_rate_card_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Track when rate card becomes active (original logic)
  IF NEW.is_active = true AND (OLD IS NULL OR OLD.is_active = false) THEN
    -- Rate card activated
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'is_active_changed'
      )
    );
  -- Track when rate card is deactivated (original logic)  
  ELSIF NEW.is_active = false AND OLD.is_active = true THEN
    -- Rate card deactivated
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'is_active_changed'
      )
    );
  -- NEW: Track when rate card is approved (and is active)
  ELSIF NEW.approval_status = 'approved' 
    AND (OLD IS NULL OR OLD.approval_status != 'approved')
    AND NEW.is_active = true THEN
    -- Rate card approved and active
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      1,  
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'approval_status_changed',
        'previous_status', COALESCE(OLD.approval_status, 'none'),
        'new_status', NEW.approval_status
      )
    );
  -- NEW: Track when approved rate card is rejected/reverted
  ELSIF OLD.approval_status = 'approved' 
    AND NEW.approval_status != 'approved'
    AND NEW.is_active = true THEN
    -- Previously approved rate card is no longer approved
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'approval_revoked',
        'previous_status', OLD.approval_status,
        'new_status', NEW.approval_status
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Recreate the trigger to ensure it's using the updated function
DROP TRIGGER IF EXISTS track_rate_card_usage_trigger ON public.rate_cards;
CREATE TRIGGER track_rate_card_usage_trigger
AFTER INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION track_rate_card_usage();

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.track_rate_card_usage() TO authenticated;

-- Manually trigger usage tracking for existing approved rate cards that weren't tracked
-- This will create usage events for rate cards that were approved before this fix
DO $$
DECLARE
  rate_card RECORD;
BEGIN
  FOR rate_card IN 
    SELECT id, account_id, rate_card_name
    FROM public.rate_cards 
    WHERE approval_status = 'approved' 
    AND is_active = true
  LOOP
    -- Check if this rate card already has a usage event
    IF NOT EXISTS (
      SELECT 1 FROM public.usage_realtime_events 
      WHERE metadata->>'rate_card_id' = rate_card.id::text
      AND metric_type = 'rate_cards_active'
    ) THEN
      -- Create usage event for this approved rate card
      PERFORM public.track_usage(
        rate_card.account_id,
        'rate_cards_active'::public.usage_metric_type,
        1,
        'count',
        jsonb_build_object(
          'rate_card_id', rate_card.id,
          'rate_card_name', rate_card.rate_card_name,
          'trigger_reason', 'backfill_existing_approved_cards'
        )
      );
      
      RAISE NOTICE 'Created usage event for existing approved rate card: %', rate_card.rate_card_name;
    END IF;
  END LOOP;
END;
$$;

-- Add helpful comment
COMMENT ON FUNCTION public.track_rate_card_usage() IS 
'Tracks rate card usage events when cards are activated/deactivated or approved/rejected. 
Updated to handle approval status changes since rate cards default to is_active=true.';
