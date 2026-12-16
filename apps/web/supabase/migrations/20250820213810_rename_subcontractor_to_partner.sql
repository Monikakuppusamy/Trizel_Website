-- Rename subcontractor tables to partner tables
-- This migration renames all subcontractor-related tables and columns to use partner terminology

-- 1. Create partner_relationships table (based on subcontractor_relationships)
CREATE TABLE IF NOT EXISTS public.partner_relationships (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    primary_lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    partner_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    partner_code text NOT NULL,
    status text DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended', 'terminated')),
    markup_percentage numeric(5,4) DEFAULT 0.0 NOT NULL,
    markup_type text DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed')),
    payment_terms text,
    performance_score numeric(5,2),
    on_time_delivery_rate numeric(5,4),
    quality_rating numeric(3,2),
    primary_contact_name text,
    primary_contact_email text,
    primary_contact_phone text,
    relationship_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    created_by uuid REFERENCES auth.users(id),
    updated_by uuid REFERENCES auth.users(id),
    UNIQUE(primary_lsp_account_id, partner_user_id),
    UNIQUE(primary_lsp_account_id, partner_code)
);

-- 2. Create partner_invitations table
CREATE TABLE IF NOT EXISTS public.partner_invitations (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    primary_lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    partner_email text NOT NULL,
    partner_name text NOT NULL,
    partner_code text,
    invitation_message text,
    markup_percentage numeric(5,4) DEFAULT 0.0,
    markup_type text DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed')),
    invitation_token uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
    status text DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
    accepted_at timestamptz,
    declined_at timestamptz,
    created_at timestamptz DEFAULT now(),
    created_by uuid REFERENCES auth.users(id) NOT NULL,
    updated_at timestamptz DEFAULT now(),
    updated_by uuid REFERENCES auth.users(id)
);

-- 3. Create partner_charge_code_markups table
CREATE TABLE IF NOT EXISTS public.partner_charge_code_markups (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    partner_relationship_id uuid REFERENCES public.partner_relationships(id) ON DELETE CASCADE NOT NULL,
    charge_code_id uuid REFERENCES public.charge_codes(id) ON DELETE CASCADE NOT NULL,
    markup_percentage numeric(5,4) NOT NULL,
    markup_type text DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed')),
    effective_from date,
    effective_to date,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    created_by uuid REFERENCES auth.users(id),
    updated_by uuid REFERENCES auth.users(id),
    UNIQUE(partner_relationship_id, charge_code_id)
);

-- 4. Create lsp_partners_view
CREATE OR REPLACE VIEW public.lsp_partners_view AS
SELECT 
    pr.*,
    -- Partner user details (from auth.users via accounts)
    pa.name as partner_name,
    pa.slug as partner_slug,
    pa.picture_url as partner_picture_url,
    pa.email as partner_email,
    -- LSP profile details if partner has LSP account
    lp.legal_name as partner_legal_name,
    lp.tax_id as partner_tax_id,
    lp.website_url as partner_website,
    lp.freight_modes as partner_freight_modes,
    lp.service_types as partner_service_types,
    lp.regions_covered as partner_regions
FROM public.partner_relationships pr
LEFT JOIN public.accounts pa ON pa.id = pr.partner_user_id
LEFT JOIN public.lsp_profiles lp ON lp.account_id = pr.partner_user_id;

-- 5. Skip data migration since subcontractor tables have different structure
-- The new partner tables will start fresh

-- 6. Grant permissions to roles (enum value added in previous migration)
-- Grant to owner role (admin role doesn't exist in this system)
INSERT INTO public.role_permissions (role, permission)
SELECT 'owner', 'partners.manage'::app_permissions
WHERE NOT EXISTS (
    SELECT 1 FROM public.role_permissions 
    WHERE role = 'owner' AND permission = 'partners.manage'::app_permissions
);

-- Also grant to LSP Account Manager role if it exists
INSERT INTO public.role_permissions (role, permission)
SELECT 'lsp_account_manager', 'partners.manage'::app_permissions
WHERE EXISTS (SELECT 1 FROM public.roles WHERE name = 'lsp_account_manager')
AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions 
    WHERE role = 'lsp_account_manager' AND permission = 'partners.manage'::app_permissions
);

-- 7. Add RLS policies for partner tables
ALTER TABLE public.partner_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_charge_code_markups ENABLE ROW LEVEL SECURITY;

-- Partner relationships policies
CREATE POLICY "Partner relationships viewable by LSP members and partners" ON public.partner_relationships
    FOR SELECT TO authenticated
    USING (
        public.has_role_on_account(primary_lsp_account_id) OR
        partner_user_id = auth.uid()
    );

CREATE POLICY "Partner relationships manageable by LSP with permission" ON public.partner_relationships
    FOR ALL TO authenticated
    USING (public.has_permission(auth.uid(), primary_lsp_account_id, 'partners.manage'::app_permissions))
    WITH CHECK (public.has_permission(auth.uid(), primary_lsp_account_id, 'partners.manage'::app_permissions));

-- Partner invitations policies
CREATE POLICY "Partner invitations viewable by LSP members" ON public.partner_invitations
    FOR SELECT TO authenticated
    USING (public.has_role_on_account(primary_lsp_account_id));

CREATE POLICY "Partner invitations manageable by LSP with permission" ON public.partner_invitations
    FOR ALL TO authenticated
    USING (public.has_permission(auth.uid(), primary_lsp_account_id, 'partners.manage'::app_permissions))
    WITH CHECK (public.has_permission(auth.uid(), primary_lsp_account_id, 'partners.manage'::app_permissions));

-- Partner charge code markups policies
CREATE POLICY "Partner markups viewable by LSP members" ON public.partner_charge_code_markups
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.partner_relationships pr
            WHERE pr.id = partner_relationship_id
            AND public.has_role_on_account(pr.primary_lsp_account_id)
        )
    );

CREATE POLICY "Partner markups manageable by LSP with permission" ON public.partner_charge_code_markups
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.partner_relationships pr
            WHERE pr.id = partner_relationship_id
            AND public.has_permission(auth.uid(), pr.primary_lsp_account_id, 'partners.manage'::app_permissions)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.partner_relationships pr
            WHERE pr.id = partner_relationship_id
            AND public.has_permission(auth.uid(), pr.primary_lsp_account_id, 'partners.manage'::app_permissions)
        )
    );

-- 8. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_partner_relationships_lsp ON public.partner_relationships(primary_lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_partner_relationships_partner ON public.partner_relationships(partner_user_id);
CREATE INDEX IF NOT EXISTS idx_partner_relationships_status ON public.partner_relationships(status);
CREATE INDEX IF NOT EXISTS idx_partner_invitations_lsp ON public.partner_invitations(primary_lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_partner_invitations_token ON public.partner_invitations(invitation_token);
CREATE INDEX IF NOT EXISTS idx_partner_invitations_status ON public.partner_invitations(status);
CREATE INDEX IF NOT EXISTS idx_partner_markups_relationship ON public.partner_charge_code_markups(partner_relationship_id);

-- 9. Update invoices table to support partner relationships
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS partner_relationship_id uuid REFERENCES public.partner_relationships(id),
ADD COLUMN IF NOT EXISTS is_partner_invoice boolean DEFAULT false;

-- 10. Create function to create partner invoice
CREATE OR REPLACE FUNCTION public.create_partner_invoice(
    p_parent_invoice_id uuid,
    p_partner_relationship_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_new_invoice_id uuid;
    v_parent_invoice record;
    v_relationship record;
    v_markup_amount numeric;
BEGIN
    -- Get parent invoice details
    SELECT * INTO v_parent_invoice
    FROM public.invoices
    WHERE id = p_parent_invoice_id;

    -- Get partner relationship details
    SELECT * INTO v_relationship
    FROM public.partner_relationships
    WHERE id = p_partner_relationship_id;

    -- Calculate markup
    IF v_relationship.markup_type = 'percentage' THEN
        v_markup_amount := v_parent_invoice.total_amount * v_relationship.markup_percentage;
    ELSE
        v_markup_amount := v_relationship.markup_percentage;
    END IF;

    -- Create new invoice for partner
    INSERT INTO public.invoices (
        invoice_number,
        parent_invoice_id,
        partner_relationship_id,
        is_partner_invoice,
        total_amount,
        currency_code,
        status,
        owner_account_id,
        created_by
    ) VALUES (
        v_parent_invoice.invoice_number || '-P' || substring(gen_random_uuid()::text, 1, 8),
        p_parent_invoice_id,
        p_partner_relationship_id,
        true,
        v_parent_invoice.total_amount + v_markup_amount,
        v_parent_invoice.currency_code,
        'draft',
        v_relationship.primary_lsp_account_id,
        auth.uid()
    ) RETURNING id INTO v_new_invoice_id;

    RETURN v_new_invoice_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_partner_invoice TO authenticated;