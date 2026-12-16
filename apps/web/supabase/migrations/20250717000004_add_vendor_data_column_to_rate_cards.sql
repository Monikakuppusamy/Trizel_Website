-- Add vendor_data column to rate_cards table if it doesn't exist
-- This column stores vendor information when rate cards are created via vendor relationships

-- Add the column if it doesn't exist
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS vendor_data jsonb;

-- Add comment explaining the column
COMMENT ON COLUMN public.rate_cards.vendor_data IS 'Stores vendor information when rate card is created via vendor_relationship_id. Used for both vendor and LSP rate cards.';

-- Update the trigger function to handle the case where vendor_data might not exist
-- This ensures backward compatibility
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
  v_vendor_data jsonb;
BEGIN
  -- Only process if vendor_relationship_id is set
  IF NEW.vendor_relationship_id IS NOT NULL THEN
    -- Get vendor data from relationship
    SELECT 
      vr.vendor_name,
      vr.vendor_code,
      vr.primary_contact_email,
      vr.vendor_account_id
    INTO 
      v_vendor_name,
      v_vendor_code,
      v_vendor_email,
      v_vendor_account_id
    FROM public.vendor_relationships vr
    WHERE vr.id = NEW.vendor_relationship_id;

    -- Build vendor data
    v_vendor_data := jsonb_build_object(
      'vendor_name', v_vendor_name,
      'vendor_code', v_vendor_code,
      'vendor_email', v_vendor_email,
      'vendor_account_id', v_vendor_account_id
    );

    -- Check if the table has vendor_data column
    IF EXISTS (
      SELECT 1 
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'rate_cards' 
      AND column_name = 'vendor_data'
    ) THEN
      -- Update the NEW record with vendor data
      NEW.vendor_data = v_vendor_data;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Ensure RLS policies allow vendors to insert rate cards with vendor_data
-- This doesn't affect LSP rate cards as they don't use vendor_relationship_id

-- Check if RLS policy exists for vendors creating rate cards
DO $$
BEGIN
  -- Ensure vendors can create rate cards for their shipper accounts
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' 
    AND tablename = 'rate_cards' 
    AND policyname = 'rate_cards_vendor_insert'
  ) THEN
    CREATE POLICY rate_cards_vendor_insert ON public.rate_cards
    FOR INSERT
    TO authenticated
    WITH CHECK (
      -- Vendors can create rate cards if they have a vendor relationship with the account
      EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        WHERE vr.shipper_account_id = rate_cards.account_id
        AND vr.vendor_account_id = auth.uid()
        AND vr.vendor_status = 'active'
      )
    );
  END IF;
END $$;

-- Migration to populate vendor_data for existing rate cards that have vendor_relationship_id
UPDATE public.rate_cards rc
SET vendor_data = jsonb_build_object(
  'vendor_name', vr.vendor_name,
  'vendor_code', vr.vendor_code,
  'vendor_email', vr.primary_contact_email,
  'vendor_account_id', vr.vendor_account_id
)
FROM public.vendor_relationships vr
WHERE rc.vendor_relationship_id = vr.id
AND rc.vendor_data IS NULL;