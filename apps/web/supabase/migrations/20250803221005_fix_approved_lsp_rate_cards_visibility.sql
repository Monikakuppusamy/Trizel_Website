-- Fix approved LSP rate cards visibility issue
-- When LSP-assigned rate cards are approved, they need to be visible to customers

-- First, let's create assignments for any existing approved LSP rate cards that don't have assignments
INSERT INTO public.rate_card_customer_assignments (
  rate_card_id,
  customer_account_id,
  is_active,
  assigned_at,
  assigned_by
)
SELECT 
  rc.id as rate_card_id,
  rc.account_id as customer_account_id,
  true as is_active,
  NOW() as assigned_at,
  rc.updated_by as assigned_by
FROM public.rate_cards rc
WHERE rc.approval_status = 'approved'
  AND rc.vendor_account_id IS NOT NULL
  AND rc.account_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 
    FROM public.rate_card_customer_assignments rca 
    WHERE rca.rate_card_id = rc.id
  );

-- Create a trigger function to automatically create customer assignments when LSP rate cards are approved
CREATE OR REPLACE FUNCTION public.create_assignment_on_lsp_rate_card_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Check if this is an LSP-assigned rate card being approved
  IF NEW.approval_status = 'approved' 
     AND (OLD.approval_status IS NULL OR OLD.approval_status != 'approved')
     AND NEW.vendor_account_id IS NOT NULL
     AND NEW.account_id IS NOT NULL THEN
    
    -- Check if assignment already exists
    IF NOT EXISTS (
      SELECT 1 
      FROM rate_card_customer_assignments 
      WHERE rate_card_id = NEW.id 
      AND customer_account_id = NEW.account_id
    ) THEN
      -- Create the assignment
      INSERT INTO rate_card_customer_assignments (
        rate_card_id,
        customer_account_id,
        is_active,
        assigned_at,
        assigned_by
      ) VALUES (
        NEW.id,
        NEW.account_id,
        true,
        NOW(),
        COALESCE(NEW.updated_by, auth.uid())
      );
      
      RAISE LOG 'Created customer assignment for approved LSP rate card %', NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create the trigger
DROP TRIGGER IF EXISTS create_assignment_on_lsp_rate_card_approval_trigger ON public.rate_cards;
CREATE TRIGGER create_assignment_on_lsp_rate_card_approval_trigger
  AFTER UPDATE OF approval_status ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.create_assignment_on_lsp_rate_card_approval();

-- Also handle INSERT for pre-approved rate cards (edge case)
CREATE OR REPLACE FUNCTION public.create_assignment_on_lsp_rate_card_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Check if this is an approved LSP-assigned rate card
  IF NEW.approval_status = 'approved'
     AND NEW.vendor_account_id IS NOT NULL
     AND NEW.account_id IS NOT NULL THEN
    
    -- Create the assignment
    INSERT INTO rate_card_customer_assignments (
      rate_card_id,
      customer_account_id,
      is_active,
      assigned_at,
      assigned_by
    ) VALUES (
      NEW.id,
      NEW.account_id,
      true,
      NOW(),
      COALESCE(NEW.assigned_by, auth.uid())
    ) ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;
    
    RAISE LOG 'Created customer assignment for new approved LSP rate card %', NEW.id;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create the insert trigger
DROP TRIGGER IF EXISTS create_assignment_on_lsp_rate_card_insert_trigger ON public.rate_cards;
CREATE TRIGGER create_assignment_on_lsp_rate_card_insert_trigger
  AFTER INSERT ON public.rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.create_assignment_on_lsp_rate_card_insert();

-- Add comment explaining the behavior
COMMENT ON FUNCTION public.create_assignment_on_lsp_rate_card_approval IS 
'Automatically creates customer assignments when LSP-assigned rate cards are approved. 
This ensures approved LSP rate cards remain visible to customers in their rate card list.';

-- Verify the fix by showing what will be visible after the migration
DO $$
DECLARE
  v_count INTEGER;
BEGIN
  -- Count approved LSP rate cards without assignments
  SELECT COUNT(*) INTO v_count
  FROM public.rate_cards rc
  WHERE rc.approval_status = 'approved'
    AND rc.vendor_account_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.rate_card_customer_assignments rca 
      WHERE rca.rate_card_id = rc.id
    );
    
  IF v_count > 0 THEN
    RAISE NOTICE 'Created assignments for % approved LSP rate cards', v_count;
  END IF;
END $$;