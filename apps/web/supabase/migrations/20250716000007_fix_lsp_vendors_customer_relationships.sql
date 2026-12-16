-- Fix LSP vendors table to show customers that the LSP can serve
-- This populates lsp_vendors with the customers that the LSP owner's personal account has vendor relationships with

-- Delete the previous incorrect migration attempt if any
DELETE FROM public.lsp_vendors WHERE lsp_account_id = vendor_account_id;

-- Populate lsp_vendors with the correct relationships
-- For each LSP account, find the customers their owner has vendor relationships with
INSERT INTO public.lsp_vendors (
    lsp_account_id, 
    vendor_account_id,  -- This will actually be the customer account ID
    vendor_code,
    is_active,
    created_at,
    updated_at
)
SELECT DISTINCT
    lsp.id as lsp_account_id,                           -- The LSP account
    vr.shipper_account_id as vendor_account_id,        -- The customer they can serve
    COALESCE(vr.vendor_code, 'LSP-' || LEFT(lsp.id::text, 8)) as vendor_code,
    true as is_active,
    NOW() as created_at,
    NOW() as updated_at
FROM accounts lsp
INNER JOIN vendor_relationships vr ON vr.vendor_account_id = lsp.primary_owner_user_id
WHERE lsp.account_type = 'lsp'
  AND vr.vendor_status = 'active'
  AND NOT EXISTS (
    -- Don't insert if already exists
    SELECT 1 FROM public.lsp_vendors lv 
    WHERE lv.lsp_account_id = lsp.id 
    AND lv.vendor_account_id = vr.shipper_account_id
  );

-- Create or replace function to automatically sync when new vendor relationships are created
CREATE OR REPLACE FUNCTION public.sync_lsp_vendor_relationships()
RETURNS TRIGGER AS $$
DECLARE
    v_lsp_account_id uuid;
BEGIN
    -- When a vendor relationship is created/updated, check if the vendor has an LSP account
    IF NEW.vendor_status = 'active' THEN
        -- Find any LSP accounts owned by this vendor
        SELECT id INTO v_lsp_account_id
        FROM accounts 
        WHERE primary_owner_user_id = NEW.vendor_account_id 
        AND account_type = 'lsp'
        LIMIT 1;
        
        IF v_lsp_account_id IS NOT NULL THEN
            -- Insert into lsp_vendors if not exists
            INSERT INTO public.lsp_vendors (
                lsp_account_id,
                vendor_account_id,  -- This is actually the customer (shipper_account_id)
                vendor_code,
                is_active,
                created_at,
                updated_at
            )
            VALUES (
                v_lsp_account_id,
                NEW.shipper_account_id,  -- The customer the LSP can serve
                COALESCE(NEW.vendor_code, 'LSP-' || LEFT(v_lsp_account_id::text, 8)),
                true,
                NOW(),
                NOW()
            )
            ON CONFLICT (lsp_account_id, vendor_account_id) 
            DO UPDATE SET
                vendor_code = EXCLUDED.vendor_code,
                is_active = true,
                updated_at = NOW();
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS sync_lsp_vendor_relationships_trigger ON public.vendor_relationships;

-- Create trigger to automatically sync future vendor relationships
CREATE TRIGGER sync_lsp_vendor_relationships_trigger
    AFTER INSERT OR UPDATE ON public.vendor_relationships
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_lsp_vendor_relationships();

-- Also handle when vendor relationships are deactivated
CREATE OR REPLACE FUNCTION public.handle_vendor_relationship_deactivation()
RETURNS TRIGGER AS $$
DECLARE
    v_lsp_account_id uuid;
BEGIN
    -- When a vendor relationship is deactivated
    IF OLD.vendor_status = 'active' AND NEW.vendor_status != 'active' THEN
        -- Find any LSP accounts owned by this vendor
        SELECT id INTO v_lsp_account_id
        FROM accounts 
        WHERE primary_owner_user_id = NEW.vendor_account_id 
        AND account_type = 'lsp'
        LIMIT 1;
        
        IF v_lsp_account_id IS NOT NULL THEN
            -- Deactivate in lsp_vendors
            UPDATE public.lsp_vendors
            SET is_active = false,
                updated_at = NOW()
            WHERE lsp_account_id = v_lsp_account_id
            AND vendor_account_id = NEW.shipper_account_id;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for deactivation
DROP TRIGGER IF EXISTS handle_vendor_relationship_deactivation_trigger ON public.vendor_relationships;
CREATE TRIGGER handle_vendor_relationship_deactivation_trigger
    AFTER UPDATE ON public.vendor_relationships
    FOR EACH ROW
    WHEN (OLD.vendor_status IS DISTINCT FROM NEW.vendor_status)
    EXECUTE FUNCTION public.handle_vendor_relationship_deactivation();

-- Add helpful comment
COMMENT ON TABLE public.lsp_vendors IS 'Maps LSP accounts to the customers they can serve. The vendor_account_id field actually contains customer account IDs that the LSP can assign rate cards to.';