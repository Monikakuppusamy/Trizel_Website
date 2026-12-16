-- Fix the insert_vendor_data_on_rate_card function to use correct column name
CREATE OR REPLACE FUNCTION public.insert_vendor_data_on_rate_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_vendor_name text;
  v_vendor_code text;
  v_vendor_email text;
  v_vendor_account_id uuid;
BEGIN
  -- Only process if vendor_relationship_id is set
  IF NEW.vendor_relationship_id IS NOT NULL THEN
    -- Get vendor data from relationship
    SELECT 
      vr.vendor_name,
      vr.vendor_code,
      vr.primary_contact_email, -- Fixed: was vr.vendor_email
      vr.vendor_account_id
    INTO 
      v_vendor_name,
      v_vendor_code,
      v_vendor_email,
      v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = NEW.vendor_relationship_id;

    -- Update the NEW record with vendor data
    NEW.vendor_data = jsonb_build_object(
      'vendor_name', v_vendor_name,
      'vendor_code', v_vendor_code,
      'vendor_email', v_vendor_email,
      'vendor_account_id', v_vendor_account_id
    );
  END IF;

  RETURN NEW;
END;
$function$;