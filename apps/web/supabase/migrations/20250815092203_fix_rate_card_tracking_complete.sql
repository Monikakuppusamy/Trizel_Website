-- Fix rate card usage tracking to handle deletions and only count approved cards
-- This migration addresses the accumulation issue where deleted rate cards weren't being tracked

-- 1. First, add DELETE trigger to properly track when rate cards are deleted
CREATE OR REPLACE FUNCTION public.track_rate_card_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only track if the rate card was active
  IF OLD.is_active = true THEN
    PERFORM track_usage(
      OLD.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,  -- Decrement
      'count',
      jsonb_build_object(
        'rate_card_id', OLD.id,
        'rate_card_name', OLD.rate_card_name,
        'trigger_reason', 'rate_card_deleted',
        'approval_status', OLD.approval_status
      )
    );
  END IF;
  
  RETURN OLD;
END;
$$;

-- Create the DELETE trigger
DROP TRIGGER IF EXISTS track_rate_card_deletion_trigger ON public.rate_cards;
CREATE TRIGGER track_rate_card_deletion_trigger
BEFORE DELETE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION track_rate_card_deletion();

-- 2. Update the existing trigger to only count APPROVED rate cards
CREATE OR REPLACE FUNCTION public.track_rate_card_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only track approved rate cards becoming active
  IF NEW.approval_status = 'approved' AND NEW.is_active = true 
     AND (OLD IS NULL OR OLD.approval_status != 'approved' OR OLD.is_active = false) THEN
    -- Rate card approved and activated
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'rate_card_approved_and_active',
        'approval_status', NEW.approval_status
      )
    );
  -- Track when approved rate card becomes inactive or unapproved
  ELSIF OLD IS NOT NULL 
        AND OLD.approval_status = 'approved' 
        AND OLD.is_active = true
        AND (NEW.approval_status != 'approved' OR NEW.is_active = false) THEN
    -- Previously approved and active rate card is no longer approved or active
    PERFORM track_usage(
      NEW.account_id,
      'rate_cards_active'::usage_metric_type,
      -1,
      'count',
      jsonb_build_object(
        'rate_card_id', NEW.id,
        'rate_card_name', NEW.rate_card_name,
        'trigger_reason', 'rate_card_deactivated_or_unapproved',
        'approval_status', NEW.approval_status,
        'is_active', NEW.is_active
      )
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- 3. Create a function to recalculate usage from actual data
CREATE OR REPLACE FUNCTION public.recalculate_rate_card_usage(p_account_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actual_count INTEGER;
  v_current_tracked DECIMAL;
  v_period_start DATE;
  v_period_end DATE;
BEGIN
  -- Get current period
  v_period_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_period_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Count actual approved and active rate cards
  SELECT COUNT(*)
  INTO v_actual_count
  FROM public.rate_cards
  WHERE account_id = p_account_id
    AND approval_status = 'approved'
    AND is_active = true;
  
  -- Get current tracked value
  SELECT COALESCE(SUM(quantity), 0)
  INTO v_current_tracked
  FROM public.usage_tracking
  WHERE account_id = p_account_id
    AND metric_type = 'rate_cards_active'
    AND period_start = v_period_start;
  
  -- If there's a mismatch, update to correct value
  IF v_current_tracked != v_actual_count THEN
    -- Delete existing tracking for this period
    DELETE FROM public.usage_tracking
    WHERE account_id = p_account_id
      AND metric_type = 'rate_cards_active'
      AND period_start = v_period_start;
    
    -- Insert correct value
    IF v_actual_count > 0 THEN
      INSERT INTO public.usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        p_account_id,
        'rate_cards_active',
        v_actual_count,
        'count',
        v_period_start,
        v_period_end,
        jsonb_build_object(
          'trigger_reason', 'recalculated',
          'previous_value', v_current_tracked,
          'corrected_at', NOW()
        )
      );
    END IF;
    
    RAISE NOTICE 'Corrected rate_cards_active for account %: was %, now %', 
                 p_account_id, v_current_tracked, v_actual_count;
  END IF;
END;
$$;

-- 4. Function to recalculate all accounts
CREATE OR REPLACE FUNCTION public.recalculate_all_rate_card_usage()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account RECORD;
BEGIN
  FOR v_account IN 
    SELECT DISTINCT account_id 
    FROM public.rate_cards
  LOOP
    PERFORM recalculate_rate_card_usage(v_account.account_id);
  END LOOP;
END;
$$;

-- 5. Clean up incorrect data and recalculate
DO $$
BEGIN
  -- Recalculate for all accounts
  PERFORM public.recalculate_all_rate_card_usage();
  
  RAISE NOTICE 'Rate card usage tracking has been corrected';
END;
$$;

-- 6. Add safeguard to prevent negative counts
CREATE OR REPLACE FUNCTION public.validate_usage_tracking()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Prevent negative quantities
  IF NEW.quantity < 0 THEN
    NEW.quantity := 0;
  END IF;
  
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_usage_tracking_trigger ON public.usage_tracking;
CREATE TRIGGER validate_usage_tracking_trigger
BEFORE INSERT OR UPDATE ON public.usage_tracking
FOR EACH ROW
EXECUTE FUNCTION validate_usage_tracking();

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.track_rate_card_deletion() TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_rate_card_usage(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recalculate_all_rate_card_usage() TO service_role;
GRANT EXECUTE ON FUNCTION public.validate_usage_tracking() TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.track_rate_card_deletion() IS 
'Tracks when rate cards are deleted to properly decrement usage counts';

COMMENT ON FUNCTION public.recalculate_rate_card_usage(UUID) IS 
'Recalculates rate card usage from actual data to correct any tracking discrepancies';

COMMENT ON FUNCTION public.recalculate_all_rate_card_usage() IS 
'Recalculates rate card usage for all accounts to correct tracking';