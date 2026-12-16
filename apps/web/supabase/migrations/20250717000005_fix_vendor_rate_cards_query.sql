-- Create a view for vendors to see their rate cards across all shippers
CREATE OR REPLACE VIEW public.vendor_rate_cards_view AS
SELECT 
    rc.*,
    vr.vendor_name as relationship_vendor_name,
    vr.vendor_code as relationship_vendor_code,
    vr.shipper_account_id,
    sa.name as shipper_name,
    sa.slug as shipper_slug
FROM rate_cards rc
INNER JOIN vendor_relationships vr ON vr.id = rc.vendor_relationship_id
INNER JOIN accounts sa ON sa.id = vr.shipper_account_id
WHERE vr.vendor_status = 'active';

-- Grant permissions
GRANT SELECT ON public.vendor_rate_cards_view TO authenticated;

-- Create RLS policy
ALTER VIEW public.vendor_rate_cards_view SET (security_invoker = true);

-- Create a function to get rate cards for a vendor across all their shippers
CREATE OR REPLACE FUNCTION public.get_vendor_rate_cards(p_vendor_account_id uuid)
RETURNS TABLE (
    id uuid,
    rate_card_id varchar,
    rate_card_name varchar,
    account_id uuid,
    shipper_name varchar,
    shipper_slug varchar,
    approval_status varchar,
    effective_from date,
    effective_to date,
    is_active boolean,
    created_at timestamptz,
    vendor_relationship_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rc.id,
        rc.rate_card_id,
        rc.rate_card_name,
        rc.account_id,
        sa.name as shipper_name,
        sa.slug as shipper_slug,
        rc.approval_status,
        rc.effective_from,
        rc.effective_to,
        rc.is_active,
        rc.created_at,
        rc.vendor_relationship_id
    FROM public.rate_cards rc
    INNER JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
    INNER JOIN public.accounts sa ON sa.id = rc.account_id
    WHERE vr.vendor_account_id = p_vendor_account_id
    AND vr.vendor_status = 'active'
    ORDER BY rc.created_at DESC;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_vendor_rate_cards(uuid) TO authenticated;