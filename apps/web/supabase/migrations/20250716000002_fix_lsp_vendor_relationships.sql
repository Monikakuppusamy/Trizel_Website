-- Update the getVendorRelationshipsForLSP to use lsp_vendors table
-- This function should return the vendor relationships from the perspective of an LSP

-- First, let's create a view that joins lsp_vendors with vendor_relationships
CREATE OR REPLACE VIEW public.lsp_vendor_relationships AS
SELECT 
    lv.lsp_account_id,
    lv.vendor_account_id,
    lv.vendor_code as lsp_vendor_code,
    vr.id as vendor_relationship_id,
    vr.shipper_account_id,
    vr.vendor_name,
    vr.vendor_code,
    vr.vendor_status,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    a.id as shipper_id,
    a.name as shipper_name,
    a.slug as shipper_slug
FROM public.lsp_vendors lv
INNER JOIN public.vendor_relationships vr 
    ON vr.vendor_account_id = lv.vendor_account_id
INNER JOIN public.accounts a 
    ON a.id = vr.shipper_account_id
WHERE lv.is_active = true 
    AND vr.vendor_status = 'active';

-- Grant permissions
GRANT SELECT ON public.lsp_vendor_relationships TO authenticated;