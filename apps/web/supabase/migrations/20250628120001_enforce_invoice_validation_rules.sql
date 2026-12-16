-- Function to check if invoice can be validated
CREATE OR REPLACE FUNCTION public.check_invoice_can_be_validated(p_invoice_id uuid)
RETURNS boolean
LANGUAGE plpgsql
AS $$
DECLARE
    v_unresolved_count integer;
    v_status text;
BEGIN
    -- Get current invoice status
    SELECT status INTO v_status
    FROM public.invoices
    WHERE id = p_invoice_id;
    
    -- Count unresolved discrepancies
    -- Check both line_item_validations table and discrepancy_resolutions table
    SELECT COUNT(DISTINCT ili.id)
    INTO v_unresolved_count
    FROM public.invoice_line_items ili
    LEFT JOIN public.line_item_validations liv ON liv.line_item_id = ili.id
    LEFT JOIN public.discrepancy_resolutions dr ON dr.line_item_id = ili.id AND dr.status = 'approved'
    WHERE ili.invoice_id = p_invoice_id
    AND (
        -- Check validation status from line_item_validations
        liv.validation_status IN ('discrepancy', 'unmatched')
        -- Also check if there are resolutions
        AND dr.id IS NULL
    );
    
    -- Can only validate if no unresolved discrepancies
    RETURN v_unresolved_count = 0;
END;
$$;

-- Function to enforce invoice status rules
CREATE OR REPLACE FUNCTION public.enforce_invoice_status_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_can_validate boolean;
BEGIN
    -- Only check when updating to validated or approved status
    IF NEW.status IN ('validated', 'approved') THEN
        v_can_validate := public.check_invoice_can_be_validated(NEW.id);
        
        IF NOT v_can_validate THEN
            RAISE EXCEPTION 'Cannot set invoice to % status: unresolved discrepancies exist', NEW.status;
        END IF;
        
        -- Additional check for approved status
        IF NEW.status = 'approved' AND OLD.status != 'validated' THEN
            RAISE EXCEPTION 'Invoice must be validated before approval';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger to enforce status rules
DROP TRIGGER IF EXISTS enforce_invoice_status_rules_trigger ON public.invoices;
CREATE TRIGGER enforce_invoice_status_rules_trigger
BEFORE UPDATE OF status ON public.invoices
FOR EACH ROW
EXECUTE FUNCTION public.enforce_invoice_status_rules();

-- Add comment explaining the status flow
COMMENT ON FUNCTION public.enforce_invoice_status_rules() IS 
'Enforces business rules for invoice status transitions:
- Cannot move to "validated" if there are unresolved discrepancies
- Cannot move to "approved" unless invoice is already "validated"
- Discrepancies must be resolved before validation';

-- Update any existing invoices that are incorrectly in validated status
UPDATE public.invoices inv
SET status = 'processing',
    processing_notes = 'Status corrected: has unresolved discrepancies'
WHERE inv.status = 'validated'
AND EXISTS (
    SELECT 1
    FROM public.invoice_line_items ili
    LEFT JOIN public.line_item_validations liv ON liv.line_item_id = ili.id
    LEFT JOIN public.discrepancy_resolutions dr ON dr.line_item_id = ili.id AND dr.status = 'approved'
    WHERE ili.invoice_id = inv.id
    AND liv.validation_status IN ('discrepancy', 'unmatched')
    AND dr.id IS NULL
);

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.check_invoice_can_be_validated(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_invoice_status_rules() TO authenticated;