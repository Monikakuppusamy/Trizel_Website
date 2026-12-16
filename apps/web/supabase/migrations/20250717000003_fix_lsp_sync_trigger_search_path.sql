-- Fix the sync_lsp_vendor_relationships function to use proper schema qualification
-- This fixes errors when creating/updating vendor relationships

CREATE OR REPLACE FUNCTION public.sync_lsp_vendor_relationships()
RETURNS TRIGGER AS $$
DECLARE
    v_lsp_account_id uuid;
BEGIN
    -- When a vendor relationship is created/updated, check if the vendor has an LSP account
    IF NEW.vendor_status = 'active' THEN
        -- Find any LSP accounts owned by this vendor
        SELECT id INTO v_lsp_account_id
        FROM public.accounts  -- FIXED: Added public schema prefix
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

-- Also fix the handle_vendor_relationship_deactivation function
CREATE OR REPLACE FUNCTION public.handle_vendor_relationship_deactivation()
RETURNS TRIGGER AS $$
DECLARE
    v_lsp_account_id uuid;
BEGIN
    -- When a vendor relationship is deactivated
    IF OLD.vendor_status = 'active' AND NEW.vendor_status != 'active' THEN
        -- Find any LSP accounts owned by this vendor
        SELECT id INTO v_lsp_account_id
        FROM public.accounts  -- FIXED: Added public schema prefix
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