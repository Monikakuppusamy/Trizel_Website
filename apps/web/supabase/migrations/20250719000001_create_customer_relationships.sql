-- =====================================================
-- CUSTOMER RELATIONSHIPS SYSTEM
-- Mirrors vendor relationships for LSP customer management
-- =====================================================

-- Create customer_invitations table
CREATE TABLE IF NOT EXISTS public.customer_invitations (
    id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    customer_email varchar(320) NOT NULL,
    customer_name varchar(255) NOT NULL,
    invitation_token uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
    responded_at timestamptz,
    customer_account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
    invitation_message text,
    created_at timestamptz DEFAULT now() NOT NULL,
    created_by uuid REFERENCES auth.users(id),
    updated_at timestamptz DEFAULT now() NOT NULL,
    updated_by uuid REFERENCES auth.users(id),
    UNIQUE(lsp_account_id, customer_email, status)
);

-- Create indexes
CREATE INDEX idx_customer_invitations_lsp_account_id ON public.customer_invitations(lsp_account_id);
CREATE INDEX idx_customer_invitations_customer_email ON public.customer_invitations(customer_email);
CREATE INDEX idx_customer_invitations_invitation_token ON public.customer_invitations(invitation_token);
CREATE INDEX idx_customer_invitations_status ON public.customer_invitations(status);

-- Create customer_relationships table
CREATE TABLE IF NOT EXISTS public.customer_relationships (
    id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    customer_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    customer_name varchar(255) NOT NULL,
    customer_code varchar(50) NOT NULL,
    customer_status text NOT NULL DEFAULT 'active' CHECK (customer_status IN ('active', 'inactive', 'pending', 'suspended')),
    customer_category text,
    customer_tier text,
    primary_contact_name varchar(255),
    primary_contact_email varchar(320),
    primary_contact_phone varchar(50),
    -- Flexible metadata storage
    customer_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now() NOT NULL,
    created_by uuid REFERENCES auth.users(id),
    updated_at timestamptz DEFAULT now() NOT NULL,
    updated_by uuid REFERENCES auth.users(id),
    UNIQUE(lsp_account_id, customer_account_id),
    UNIQUE(lsp_account_id, customer_code)
);

-- Create indexes
CREATE INDEX idx_customer_relationships_lsp_account_id ON public.customer_relationships(lsp_account_id);
CREATE INDEX idx_customer_relationships_customer_account_id ON public.customer_relationships(customer_account_id);
CREATE INDEX idx_customer_relationships_customer_status ON public.customer_relationships(customer_status);

-- Enable RLS
ALTER TABLE public.customer_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_relationships ENABLE ROW LEVEL SECURITY;

-- RLS Policies for customer_invitations

-- LSPs can view their own customer invitations
CREATE POLICY "customer_invitations_select_policy" ON public.customer_invitations
    FOR SELECT
    TO authenticated
    USING (
        public.has_role_on_account(lsp_account_id)
    );

-- LSPs with invites.manage permission can insert invitations
CREATE POLICY "customer_invitations_insert_policy" ON public.customer_invitations
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), lsp_account_id, 'invites.manage'::public.app_permissions)
    );

-- LSPs can update their own invitations
CREATE POLICY "customer_invitations_update_policy" ON public.customer_invitations
    FOR UPDATE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), lsp_account_id, 'invites.manage'::public.app_permissions)
    )
    WITH CHECK (
        public.has_permission(auth.uid(), lsp_account_id, 'invites.manage'::public.app_permissions)
    );

-- RLS Policies for customer_relationships

-- LSPs and customers can view relationships they're part of
CREATE POLICY "customer_relationships_select_policy" ON public.customer_relationships
    FOR SELECT
    TO authenticated
    USING (
        public.has_role_on_account(lsp_account_id) OR 
        public.has_role_on_account(customer_account_id)
    );

-- Only LSPs with settings.manage permission can insert relationships
CREATE POLICY "customer_relationships_insert_policy" ON public.customer_relationships
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), lsp_account_id, 'settings.manage'::public.app_permissions)
    );

-- LSPs can update relationships
CREATE POLICY "customer_relationships_update_policy" ON public.customer_relationships
    FOR UPDATE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), lsp_account_id, 'settings.manage'::public.app_permissions)
    )
    WITH CHECK (
        public.has_permission(auth.uid(), lsp_account_id, 'settings.manage'::public.app_permissions)
    );

-- Function to generate customer code
CREATE OR REPLACE FUNCTION public.generate_customer_code(lsp_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    prefix text;
    sequence_num integer;
    new_code text;
BEGIN
    -- Get first 3 letters of LSP name
    SELECT UPPER(LEFT(REGEXP_REPLACE(name, '[^a-zA-Z]', '', 'g'), 3))
    INTO prefix
    FROM public.accounts
    WHERE id = lsp_id;
    
    -- If prefix is too short, pad with 'X'
    IF LENGTH(prefix) < 3 THEN
        prefix := RPAD(prefix, 3, 'X');
    END IF;
    
    -- Get next sequence number
    SELECT COALESCE(MAX(CAST(REGEXP_REPLACE(customer_code, '[^0-9]', '', 'g') AS integer)), 0) + 1
    INTO sequence_num
    FROM public.customer_relationships
    WHERE lsp_account_id = lsp_id;
    
    -- Generate code
    new_code := prefix || '-C' || LPAD(sequence_num::text, 4, '0');
    
    RETURN new_code;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.generate_customer_code(uuid) TO authenticated;

-- Trigger to auto-generate customer code
CREATE OR REPLACE FUNCTION public.set_customer_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.customer_code IS NULL THEN
        NEW.customer_code := public.generate_customer_code(NEW.lsp_account_id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_customer_code_trigger
    BEFORE INSERT ON public.customer_relationships
    FOR EACH ROW
    EXECUTE FUNCTION public.set_customer_code();

-- Function to check if a user is a customer of an LSP
CREATE OR REPLACE FUNCTION public.is_customer_of_lsp(lsp_account_id uuid, user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.customer_relationships cr
        JOIN public.accounts a ON a.id = cr.customer_account_id
        WHERE cr.lsp_account_id = is_customer_of_lsp.lsp_account_id
        AND a.primary_owner_user_id = is_customer_of_lsp.user_id
        AND cr.customer_status = 'active'
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_customer_of_lsp(uuid, uuid) TO authenticated;

-- View for LSPs to see their customers with account details
CREATE OR REPLACE VIEW public.lsp_customers_view AS
SELECT 
    cr.id,
    cr.lsp_account_id,
    cr.customer_account_id,
    cr.customer_name,
    cr.customer_code,
    cr.customer_status,
    cr.customer_category,
    cr.customer_tier,
    cr.primary_contact_name,
    cr.primary_contact_email,
    cr.primary_contact_phone,
    cr.customer_data,
    cr.created_at,
    cr.updated_at,
    -- Customer account details
    ca.name as account_name,
    ca.slug as account_slug,
    ca.picture_url as account_picture_url,
    ca.email as account_email,
    ca.account_type,
    -- Count of assigned rate cards (rate cards where account_id = customer and vendor_account_id = LSP)
    (SELECT COUNT(*) FROM public.rate_cards rc 
     WHERE rc.account_id = cr.customer_account_id 
     AND rc.vendor_account_id = cr.lsp_account_id
     AND rc.is_active = true
     AND rc.approval_status = 'approved') as active_rate_cards_count
FROM public.customer_relationships cr
JOIN public.accounts ca ON ca.id = cr.customer_account_id;

-- Enable RLS on the view
ALTER VIEW public.lsp_customers_view SET (security_invoker = true);

-- Comments
COMMENT ON TABLE public.customer_invitations IS 'Tracks invitations sent by LSPs to onboard customers';
COMMENT ON TABLE public.customer_relationships IS 'Manages relationships between LSPs and their customers';
COMMENT ON COLUMN public.customer_relationships.customer_data IS 'Flexible JSONB field for storing additional customer-specific data';