-- Fix duplicate customer entries in lsp_all_customers_view
-- When the same customer has both a customer_relationship and vendor_relationship
-- with the same LSP, they appeared twice. This fix excludes vendor_relationship
-- entries where a customer_relationship already exists for the same pair.
-- Also fixes active_rate_cards_count for customer_relationships (was always 0).

CREATE OR REPLACE VIEW public.lsp_all_customers_view AS
SELECT
    -- Common fields
    cr.id,
    cr.lsp_account_id,
    cr.customer_account_id,
    ca.name as customer_name,
    ca.email as customer_email,
    ca.picture_url as customer_picture_url,
    ca.name as account_name,
    cr.customer_code,
    cr.customer_status,
    cr.customer_category,
    cr.customer_tier,
    cr.primary_contact_name,
    cr.primary_contact_email,
    cr.primary_contact_phone,
    NULL::text as notes,
    cr.created_at,
    cr.updated_at as last_modified,
    'customer_relationship' as source_type,
    cr.id as relationship_id,
    (
        SELECT COUNT(*)
        FROM public.rate_cards rc
        WHERE rc.account_id = cr.customer_account_id
        AND rc.approval_status = 'approved'
        AND rc.is_active = true
    ) as active_rate_cards_count
FROM
    public.customer_relationships cr
    INNER JOIN public.accounts ca ON cr.customer_account_id = ca.id
WHERE
    cr.customer_status != 'deleted'

UNION ALL

SELECT
    vr.id,
    vr.vendor_account_id as lsp_account_id,
    vr.shipper_account_id as customer_account_id,
    sa.name as customer_name,
    sa.email as customer_email,
    sa.picture_url as customer_picture_url,
    sa.name as account_name,
    vr.vendor_code as customer_code,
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
    vr.vendor_status != 'deleted'
    -- Exclude vendor_relationships where a customer_relationship already exists
    -- for the same LSP + customer pair to prevent duplicates
    AND NOT EXISTS (
        SELECT 1
        FROM public.customer_relationships cr
        WHERE cr.lsp_account_id = vr.vendor_account_id
        AND cr.customer_account_id = vr.shipper_account_id
        AND cr.customer_status != 'deleted'
    );
