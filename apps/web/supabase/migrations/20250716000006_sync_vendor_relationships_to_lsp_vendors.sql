-- Sync vendor_relationships data to lsp_vendors table
-- This fixes the issue where LSPs cannot see customers when clicking "Assign to Customers"
-- because the data exists only in vendor_relationships but not in lsp_vendors

-- First, identify all vendor accounts that are actually LSP accounts
-- and populate the lsp_vendors table with their relationships
INSERT INTO public.lsp_vendors (lsp_account_id, vendor_account_id, vendor_code, is_active, created_at, updated_at)
SELECT DISTINCT
    vr.vendor_account_id as lsp_account_id,  -- The vendor account is the LSP
    vr.vendor_account_id,                     -- Same account acts as vendor
    vr.vendor_code,
    true as is_active,
    COALESCE(vr.created_at, NOW()) as created_at,
    NOW() as updated_at
FROM public.vendor_relationships vr
INNER JOIN public.accounts a ON a.id = vr.vendor_account_id
WHERE a.account_type = 'lsp'  -- Only for LSP accounts
  AND vr.vendor_status = 'active'
  AND NOT EXISTS (
    -- Don't insert if already exists
    SELECT 1 FROM public.lsp_vendors lv 
    WHERE lv.lsp_account_id = vr.vendor_account_id 
    AND lv.vendor_account_id = vr.vendor_account_id
  );

-- Also handle cases where an LSP might be managing vendors
-- (future case when LSPs can have sub-vendors)
INSERT INTO public.lsp_vendors (lsp_account_id, vendor_account_id, vendor_code, is_active, created_at, updated_at)
SELECT DISTINCT
    a_lsp.id as lsp_account_id,               -- The LSP account
    vr.vendor_account_id,                     -- The vendor they manage
    vr.vendor_code,
    true as is_active,
    COALESCE(vr.created_at, NOW()) as created_at,
    NOW() as updated_at
FROM public.vendor_relationships vr
INNER JOIN public.accounts a_vendor ON a_vendor.id = vr.vendor_account_id
INNER JOIN public.accounts a_shipper ON a_shipper.id = vr.shipper_account_id
-- Find if there's an LSP account that should manage this vendor
INNER JOIN public.accounts a_lsp ON a_lsp.id = vr.vendor_account_id AND a_lsp.account_type = 'lsp'
WHERE vr.vendor_status = 'active'
  AND NOT EXISTS (
    -- Don't insert if already exists
    SELECT 1 FROM public.lsp_vendors lv 
    WHERE lv.lsp_account_id = a_lsp.id 
    AND lv.vendor_account_id = vr.vendor_account_id
  );

-- Create or replace the function to ensure future vendor relationships sync to lsp_vendors
CREATE OR REPLACE FUNCTION public.sync_vendor_to_lsp_vendors()
RETURNS TRIGGER AS $$
BEGIN
    -- When a new vendor relationship is created for an LSP account
    IF NEW.vendor_status = 'active' THEN
        -- Check if the vendor account is an LSP
        IF EXISTS (
            SELECT 1 FROM public.accounts 
            WHERE id = NEW.vendor_account_id 
            AND account_type = 'lsp'
        ) THEN
            -- Insert into lsp_vendors if not exists
            INSERT INTO public.lsp_vendors (
                lsp_account_id, 
                vendor_account_id, 
                vendor_code, 
                is_active, 
                created_at, 
                updated_at
            )
            VALUES (
                NEW.vendor_account_id,  -- LSP is both LSP and vendor
                NEW.vendor_account_id,
                NEW.vendor_code,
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

-- Create trigger to automatically sync future vendor relationships
DROP TRIGGER IF EXISTS sync_vendor_relationships_to_lsp_vendors ON public.vendor_relationships;
CREATE TRIGGER sync_vendor_relationships_to_lsp_vendors
    AFTER INSERT OR UPDATE ON public.vendor_relationships
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_vendor_to_lsp_vendors();

-- Add a comment explaining this sync
COMMENT ON FUNCTION public.sync_vendor_to_lsp_vendors() IS 'Automatically syncs vendor_relationships to lsp_vendors when the vendor account is an LSP';