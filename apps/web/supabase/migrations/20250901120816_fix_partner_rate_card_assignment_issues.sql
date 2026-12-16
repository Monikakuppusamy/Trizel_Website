-- Fix partner rate card assignment issues
-- 1. Fix the trigger that references non-existent NEW.assigned_by field
-- 2. Ensure partner rate cards can be assigned to customers properly

-- Drop and recreate the function to fix the assigned_by reference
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
      COALESCE(NEW.created_by, NEW.updated_by, auth.uid())  -- Use created_by or updated_by instead of assigned_by
    ) ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;
    
    RAISE LOG 'Created customer assignment for new approved LSP rate card %', NEW.id;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Also fix the approval trigger to handle partner rate cards properly
CREATE OR REPLACE FUNCTION public.create_assignment_on_lsp_rate_card_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Check if this is an LSP-assigned rate card OR partner rate card being approved
  IF NEW.approval_status = 'approved' 
     AND (OLD.approval_status IS NULL OR OLD.approval_status != 'approved')
     AND (NEW.vendor_account_id IS NOT NULL OR NEW.partner_relationship_id IS NOT NULL)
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
      
      RAISE LOG 'Created customer assignment for approved rate card % (type: %)', 
        NEW.id, 
        CASE 
          WHEN NEW.partner_relationship_id IS NOT NULL THEN 'partner'
          WHEN NEW.vendor_account_id IS NOT NULL THEN 'lsp'
          ELSE 'unknown'
        END;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Add helpful comments
COMMENT ON FUNCTION public.create_assignment_on_lsp_rate_card_insert IS 
'Automatically creates customer assignments when pre-approved LSP or partner rate cards are inserted. 
Fixed to use created_by/updated_by instead of non-existent assigned_by field.';

COMMENT ON FUNCTION public.create_assignment_on_lsp_rate_card_approval IS 
'Automatically creates customer assignments when LSP or partner rate cards are approved. 
Now handles both vendor_account_id (LSP) and partner_relationship_id (partner) rate cards.';