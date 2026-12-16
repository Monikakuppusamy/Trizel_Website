-- Add triggers to automatically set correct account_id when vendors insert lane pairs and charges

-- Trigger function to set account_id from rate_card when inserting lane pairs
CREATE OR REPLACE FUNCTION public.set_lane_pair_account_from_rate_card()
RETURNS TRIGGER AS $$
BEGIN
  -- If account_id is not provided or is different from rate card's account_id
  -- set it to match the rate card's account_id
  IF NEW.account_id IS NULL OR NEW.account_id != (
    SELECT account_id FROM public.rate_cards WHERE id = NEW.rate_card_id
  ) THEN
    SELECT account_id INTO NEW.account_id
    FROM public.rate_cards 
    WHERE id = NEW.rate_card_id;
    
    IF NEW.account_id IS NULL THEN
      RAISE EXCEPTION 'Rate card not found: %', NEW.rate_card_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for rate_card_lane_pairs
DROP TRIGGER IF EXISTS set_lane_pair_account_trigger ON public.rate_card_lane_pairs;
CREATE TRIGGER set_lane_pair_account_trigger
  BEFORE INSERT ON public.rate_card_lane_pairs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_lane_pair_account_from_rate_card();

-- Trigger function to set account_id from lane_pair when inserting charges
CREATE OR REPLACE FUNCTION public.set_charge_account_from_lane_pair()
RETURNS TRIGGER AS $$
BEGIN
  -- If account_id is not provided or is different from lane pair's account_id
  -- set it to match the lane pair's account_id
  IF NEW.account_id IS NULL OR NEW.account_id != (
    SELECT account_id FROM public.rate_card_lane_pairs WHERE id = NEW.lane_pair_id
  ) THEN
    SELECT account_id INTO NEW.account_id
    FROM public.rate_card_lane_pairs 
    WHERE id = NEW.lane_pair_id;
    
    IF NEW.account_id IS NULL THEN
      RAISE EXCEPTION 'Lane pair not found: %', NEW.lane_pair_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for rate_card_charges
DROP TRIGGER IF EXISTS set_charge_account_trigger ON public.rate_card_charges;
CREATE TRIGGER set_charge_account_trigger
  BEFORE INSERT ON public.rate_card_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.set_charge_account_from_lane_pair();

-- Similar trigger for weight brackets if it exists
-- First create the function (it will only be used if the table exists)
CREATE OR REPLACE FUNCTION public.set_weight_bracket_account_from_charge()
RETURNS TRIGGER AS $$
BEGIN
  -- If account_id is not provided or is different from charge's account_id
  -- set it to match the charge's account_id
  IF NEW.account_id IS NULL OR NEW.account_id != (
    SELECT account_id FROM public.rate_card_charges WHERE id = NEW.charge_id
  ) THEN
    SELECT account_id INTO NEW.account_id
    FROM public.rate_card_charges 
    WHERE id = NEW.charge_id;
    
    IF NEW.account_id IS NULL THEN
      RAISE EXCEPTION 'Charge not found: %', NEW.charge_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Only create the trigger if the table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_name = 'rate_card_weight_brackets'
  ) THEN
    -- Create trigger for rate_card_weight_brackets
    DROP TRIGGER IF EXISTS set_weight_bracket_account_trigger ON public.rate_card_weight_brackets;
    
    EXECUTE 'CREATE TRIGGER set_weight_bracket_account_trigger
      BEFORE INSERT ON public.rate_card_weight_brackets
      FOR EACH ROW
      EXECUTE FUNCTION public.set_weight_bracket_account_from_charge()';
  END IF;
END $$;

-- Add helpful comments
COMMENT ON FUNCTION public.set_lane_pair_account_from_rate_card IS 'Automatically sets account_id on lane pairs to match the rate card account';
COMMENT ON FUNCTION public.set_charge_account_from_lane_pair IS 'Automatically sets account_id on charges to match the lane pair account';

-- Create a view to help vendors see their rate card upload status
CREATE OR REPLACE VIEW public.vendor_rate_card_upload_status AS
SELECT 
  rc.id as rate_card_id,
  rc.rate_card_name as rate_card_name,
  rc.approval_status,
  rc.account_id as shipper_account_id,
  sa.name as shipper_name,
  vr.vendor_name,
  vr.vendor_account_id,
  COUNT(DISTINCT lp.id) as lane_pair_count,
  COUNT(DISTINCT c.id) as charge_count,
  rc.created_at,
  rc.submitted_at,
  rc.approved_at,
  rc.rejected_at
FROM public.rate_cards rc
JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
JOIN public.accounts sa ON sa.id = rc.account_id
JOIN public.accounts va ON va.id = vr.vendor_account_id
LEFT JOIN public.rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
LEFT JOIN public.rate_card_charges c ON c.lane_pair_id = lp.id
WHERE va.primary_owner_user_id = auth.uid()
AND vr.vendor_status = 'active'
GROUP BY rc.id, rc.rate_card_name, rc.approval_status, rc.account_id, sa.name, 
         vr.vendor_name, vr.vendor_account_id, rc.created_at, rc.submitted_at,
         rc.approved_at, rc.rejected_at;

-- Grant access to the view
GRANT SELECT ON public.vendor_rate_card_upload_status TO authenticated;

COMMENT ON VIEW public.vendor_rate_card_upload_status IS 'Shows rate card upload status for vendors including counts of lane pairs and charges';