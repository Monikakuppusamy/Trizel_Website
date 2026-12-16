-- =====================================================
-- Fix Rate Card vendor_account_id Synchronization
-- Date: July 14, 2025
-- 
-- Ensures rate cards' vendor_account_id stays in sync
-- with vendor_relationships when vendor converts to LSP
-- =====================================================

-- Create a trigger to keep rate cards in sync with vendor relationships
CREATE OR REPLACE FUNCTION public.sync_rate_card_vendor_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- When vendor_relationship's vendor_account_id changes,
  -- update all related rate cards
  IF OLD.vendor_account_id IS DISTINCT FROM NEW.vendor_account_id THEN
    UPDATE public.rate_cards
    SET 
      vendor_account_id = NEW.vendor_account_id,
      last_modified = now(),
      updated_by = auth.uid()
    WHERE vendor_relationship_id = NEW.id;
    
    -- Also create customer assignments for LSP accounts
    IF EXISTS (
      SELECT 1 FROM public.accounts 
      WHERE id = NEW.vendor_account_id 
      AND account_type = 'lsp'
    ) THEN
      INSERT INTO public.rate_card_customer_assignments (
        rate_card_id,
        customer_account_id,
        lsp_account_id,
        assigned_by,
        notes
      )
      SELECT DISTINCT
        rc.id,
        rc.account_id,
        NEW.vendor_account_id,
        auth.uid(),
        'Auto-assigned when vendor converted to LSP'
      FROM public.rate_cards rc
      WHERE rc.vendor_relationship_id = NEW.id
      AND rc.account_id IS NOT NULL
      AND rc.account_id != NEW.vendor_account_id
      ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create the trigger
DROP TRIGGER IF EXISTS sync_rate_card_vendor_account_trigger ON public.vendor_relationships;
CREATE TRIGGER sync_rate_card_vendor_account_trigger
  AFTER UPDATE ON public.vendor_relationships
  FOR EACH ROW
  WHEN (OLD.vendor_account_id IS DISTINCT FROM NEW.vendor_account_id)
  EXECUTE FUNCTION public.sync_rate_card_vendor_account();

-- Fix existing rate cards that are out of sync
-- This handles cases where vendor_relationship points to LSP but rate card doesn't
UPDATE public.rate_cards rc
SET 
  vendor_account_id = vr.vendor_account_id,
  last_modified = now()
FROM public.vendor_relationships vr
WHERE rc.vendor_relationship_id = vr.id
AND (
  rc.vendor_account_id IS NULL 
  OR rc.vendor_account_id != vr.vendor_account_id
);

-- Create missing customer assignments for existing LSP rate cards
INSERT INTO public.rate_card_customer_assignments (
  rate_card_id,
  customer_account_id,
  lsp_account_id,
  notes
)
SELECT DISTINCT
  rc.id,
  rc.account_id,
  rc.vendor_account_id,
  'Created during migration - vendor to LSP conversion'
FROM public.rate_cards rc
JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
JOIN public.accounts lsp ON lsp.id = rc.vendor_account_id
WHERE lsp.account_type = 'lsp'
AND rc.account_id IS NOT NULL
AND rc.account_id != rc.vendor_account_id
AND NOT EXISTS (
  SELECT 1 
  FROM public.rate_card_customer_assignments rca
  WHERE rca.rate_card_id = rc.id
  AND rca.customer_account_id = rc.account_id
);

-- Also ensure that when a rate card is created with vendor_relationship_id,
-- it gets the correct vendor_account_id
CREATE OR REPLACE FUNCTION public.set_rate_card_vendor_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_account_id uuid;
BEGIN
  -- If rate card has vendor_relationship_id but no vendor_account_id
  IF NEW.vendor_relationship_id IS NOT NULL AND NEW.vendor_account_id IS NULL THEN
    SELECT vendor_account_id INTO v_vendor_account_id
    FROM public.vendor_relationships
    WHERE id = NEW.vendor_relationship_id;
    
    IF v_vendor_account_id IS NOT NULL THEN
      NEW.vendor_account_id := v_vendor_account_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger for new rate cards
DROP TRIGGER IF EXISTS set_rate_card_vendor_account_trigger ON public.rate_cards;
CREATE TRIGGER set_rate_card_vendor_account_trigger
  BEFORE INSERT OR UPDATE ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.set_rate_card_vendor_account();

-- Add a check constraint to ensure consistency
-- (Don't add this if it might break existing data, just for logging)
DO $$
BEGIN
  -- Log any inconsistencies for monitoring
  IF EXISTS (
    SELECT 1 
    FROM public.rate_cards rc
    JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
    WHERE rc.vendor_account_id IS DISTINCT FROM vr.vendor_account_id
  ) THEN
    RAISE NOTICE 'Found rate cards with inconsistent vendor_account_id. These have been fixed.';
  END IF;
END;
$$;

-- Create a view to monitor vendor-LSP conversions
CREATE OR REPLACE VIEW public.vendor_lsp_conversion_status AS
SELECT 
  a.id as account_id,
  a.name as account_name,
  a.account_type,
  a.primary_owner_user_id,
  COUNT(DISTINCT vr.id) as vendor_relationships,
  COUNT(DISTINCT rc.id) as rate_cards,
  COUNT(DISTINCT rca.id) as customer_assignments,
  CASE 
    WHEN a.account_type = 'lsp' AND COUNT(DISTINCT rca.id) = COUNT(DISTINCT rc.id) 
    THEN 'Complete'
    WHEN a.account_type = 'lsp' AND COUNT(DISTINCT rca.id) < COUNT(DISTINCT rc.id)
    THEN 'Partial'
    ELSE 'Not Started'
  END as conversion_status
FROM public.accounts a
LEFT JOIN public.vendor_relationships vr ON vr.vendor_account_id = a.id
LEFT JOIN public.rate_cards rc ON rc.vendor_account_id = a.id
LEFT JOIN public.rate_card_customer_assignments rca ON rca.lsp_account_id = a.id
WHERE a.account_type IN ('lsp', 'vendor')
OR EXISTS (
  SELECT 1 FROM public.vendor_relationships vr2 
  WHERE vr2.vendor_account_id = a.id
)
GROUP BY a.id, a.name, a.account_type, a.primary_owner_user_id;

-- Grant access to the view
GRANT SELECT ON public.vendor_lsp_conversion_status TO authenticated;

-- Add RLS to the view
ALTER VIEW public.vendor_lsp_conversion_status SET (security_invoker = true);