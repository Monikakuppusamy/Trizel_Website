-- Fix the lsp_vendor_relationships view to use LEFT JOIN and include proper column mapping
DROP VIEW IF EXISTS public.lsp_vendor_relationships CASCADE;

CREATE OR REPLACE VIEW public.lsp_vendor_relationships AS
SELECT 
    lv.lsp_account_id,
    lv.vendor_account_id,
    vr.id as vendor_relationship_id,
    vr.shipper_account_id,
    vr.shipper_account_id as shipper_id,  -- Add alias for compatibility
    a.name as shipper_name,
    a.slug as shipper_slug,
    vr.vendor_name,
    vr.vendor_code,
    vr.vendor_status
FROM public.lsp_vendors lv
LEFT JOIN public.vendor_relationships vr 
    ON vr.vendor_account_id = lv.vendor_account_id
LEFT JOIN public.accounts a 
    ON a.id = vr.shipper_account_id
WHERE vr.id IS NOT NULL  -- Only include rows where vendor relationships exist
  AND vr.vendor_status = 'active';  -- Only include active relationships

-- Grant permissions
GRANT SELECT ON public.lsp_vendor_relationships TO authenticated;
GRANT SELECT ON public.lsp_vendor_relationships TO service_role;

-- Add RLS policy
ALTER VIEW public.lsp_vendor_relationships SET (security_invoker = true);