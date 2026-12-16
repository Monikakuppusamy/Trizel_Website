-- =====================================================
-- AUTOMATED INVOICE VALIDATION REDESIGN - DATABASE LAYER
-- Task Group 1: Schema Changes and Database Functions
-- =====================================================

-- 1.2 Add 'pending_rate_card' to invoice_status enum
-- This status indicates the invoice is waiting for vendor rate card approval
ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'pending_rate_card' AFTER 'processing';

-- 1.3 Create function to queue invoices for validation
-- This function finds invoices that need validation when a rate card is approved
CREATE OR REPLACE FUNCTION public.queue_invoices_for_validation(
  p_vendor_account_id uuid,
  p_shipper_account_id uuid
)
RETURNS TABLE (invoice_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT i.id
  FROM public.invoices i
  WHERE i.vendor_account_id = p_vendor_account_id
    AND i.account_id = p_shipper_account_id
    AND i.status IN ('processing', 'pending_rate_card')
    AND i.extracted_data IS NOT NULL
    AND i.extracted_data->>'line_items' IS NOT NULL
    AND jsonb_array_length(COALESCE(i.extracted_data->'line_items', '[]'::jsonb)) > 0;
END;
$$;

-- Grant execute permission to authenticated users and service role
GRANT EXECUTE ON FUNCTION public.queue_invoices_for_validation(uuid, uuid) TO authenticated, service_role;

-- 1.4 Create trigger function for rate card approval
-- This function is called when a rate card's approval_status changes to 'approved'
CREATE OR REPLACE FUNCTION public.on_rate_card_approved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_account_id uuid;
  v_shipper_account_id uuid;
BEGIN
  -- Only proceed if approval_status changed to 'approved'
  IF NEW.approval_status = 'approved' AND (OLD.approval_status IS DISTINCT FROM 'approved') THEN
    -- Get the vendor account ID from vendor_relationships
    SELECT vr.vendor_account_id INTO v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = NEW.vendor_relationship_id;

    -- The shipper account is the rate card's account_id
    v_shipper_account_id := NEW.account_id;

    -- If we have both IDs, notify the validation endpoint via pg_notify
    -- The application will listen for this and trigger validation
    IF v_vendor_account_id IS NOT NULL AND v_shipper_account_id IS NOT NULL THEN
      PERFORM pg_notify(
        'rate_card_approved',
        json_build_object(
          'rate_card_id', NEW.id,
          'vendor_account_id', v_vendor_account_id,
          'shipper_account_id', v_shipper_account_id
        )::text
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 1.4 Create the trigger on rate_cards table
DROP TRIGGER IF EXISTS trigger_rate_card_approval_validation ON public.rate_cards;

CREATE TRIGGER trigger_rate_card_approval_validation
  AFTER UPDATE ON public.rate_cards
  FOR EACH ROW
  WHEN (NEW.approval_status = 'approved' AND OLD.approval_status IS DISTINCT FROM 'approved')
  EXECUTE FUNCTION public.on_rate_card_approved();

-- Add comment for documentation
COMMENT ON FUNCTION public.queue_invoices_for_validation(uuid, uuid) IS
  'Returns invoice IDs that need validation for a given vendor and shipper combination. Used when a rate card is approved to find pending invoices.';

COMMENT ON FUNCTION public.on_rate_card_approved() IS
  'Trigger function that fires when a rate card is approved. Sends pg_notify event to trigger invoice validation.';

COMMENT ON TRIGGER trigger_rate_card_approval_validation ON public.rate_cards IS
  'Triggers validation of pending invoices when a rate card is approved.';
