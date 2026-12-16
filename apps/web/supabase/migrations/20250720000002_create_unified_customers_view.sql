-- Create a unified view for LSPs to see all their customers
-- This combines customers from both customer_relationships (new model) 
-- and vendor_relationships (existing model where LSP is a vendor)

CREATE OR REPLACE VIEW public.lsp_all_customers_view AS
SELECT 
    -- Common fields
    cr.id,
    cr.lsp_account_id,
    cr.customer_account_id,
    ca.name as customer_name,
    ca.email as customer_email,
    ca.picture_url as customer_picture_url,
    ca.name as account_name, -- For display in UI
    cr.customer_code,
    cr.customer_status,
    cr.customer_category,
    cr.customer_tier,
    cr.primary_contact_name,
    cr.primary_contact_email,
    cr.primary_contact_phone,
    NULL::text as notes, -- customer_relationships doesn't have notes column
    cr.created_at,
    cr.updated_at as last_modified,
    'customer_relationship' as source_type,
    cr.id as relationship_id,
    -- Count active rate cards (placeholder - would need a join)
    0 as active_rate_cards_count
FROM 
    public.customer_relationships cr
    INNER JOIN public.accounts ca ON cr.customer_account_id = ca.id
WHERE 
    cr.customer_status != 'deleted'

UNION ALL

SELECT 
    -- Map vendor_relationships to customer view
    vr.id,
    vr.vendor_account_id as lsp_account_id,
    vr.shipper_account_id as customer_account_id,
    sa.name as customer_name,
    sa.email as customer_email,
    sa.picture_url as customer_picture_url,
    sa.name as account_name, -- For display in UI
    vr.vendor_code as customer_code, -- Using vendor_code as customer_code
    CASE 
        WHEN vr.vendor_status = 'active' THEN 'active'
        WHEN vr.vendor_status = 'inactive' THEN 'inactive'
        WHEN vr.vendor_status = 'suspended' THEN 'inactive'
        ELSE 'pending'
    END as customer_status,
    vr.vendor_category as customer_category,
    vr.vendor_tier as customer_tier,
    vr.primary_contact_name,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    vr.notes,
    vr.created_at,
    vr.updated_at as last_modified,
    'vendor_relationship' as source_type,
    vr.id as relationship_id,
    -- Count active rate cards
    (
        SELECT COUNT(*)
        FROM public.rate_cards rc
        WHERE rc.vendor_account_id = vr.vendor_account_id
        AND rc.account_id = vr.shipper_account_id
        AND rc.approval_status = 'approved'
    ) as active_rate_cards_count
FROM 
    public.vendor_relationships vr
    INNER JOIN public.accounts sa ON vr.shipper_account_id = sa.id
WHERE 
    vr.vendor_status != 'deleted';

-- Grant access
GRANT SELECT ON public.lsp_all_customers_view TO authenticated;

-- Add RLS
ALTER VIEW public.lsp_all_customers_view SET (security_invoker = true);

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_customer_relationships_lsp_account_id 
ON public.customer_relationships(lsp_account_id);

CREATE INDEX IF NOT EXISTS idx_vendor_relationships_vendor_account_id 
ON public.vendor_relationships(vendor_account_id);

-- Add comment
COMMENT ON VIEW public.lsp_all_customers_view IS 'Unified view showing all customers for an LSP, including both direct customer relationships and shipper accounts where the LSP is a vendor';