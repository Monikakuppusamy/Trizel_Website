-- Add indexes for customer relationships performance
CREATE INDEX IF NOT EXISTS idx_customer_relationships_id 
ON public.customer_relationships(id);

CREATE INDEX IF NOT EXISTS idx_customer_relationships_customer_data 
ON public.customer_relationships USING gin(customer_data);

-- Ensure proper RLS policies for customer relationships
-- Customers should NOT be able to see other LSPs who serve them

-- Drop existing policies if any
DROP POLICY IF EXISTS "customer_relationships_select" ON public.customer_relationships;
DROP POLICY IF EXISTS "customer_relationships_insert" ON public.customer_relationships;
DROP POLICY IF EXISTS "customer_relationships_update" ON public.customer_relationships;
DROP POLICY IF EXISTS "customer_relationships_delete" ON public.customer_relationships;

-- Create new RBAC policies

-- SELECT: LSPs can only see their own customer relationships
CREATE POLICY "customer_relationships_lsp_select" ON public.customer_relationships
FOR SELECT TO authenticated
USING (
    -- LSP members can see their own customers
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_relationships.lsp_account_id
        AND user_id = auth.uid()
    )
);

-- INSERT: LSPs can create customer relationships for their account
CREATE POLICY "customer_relationships_lsp_insert" ON public.customer_relationships
FOR INSERT TO authenticated
WITH CHECK (
    -- Must be a member of the LSP account
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_relationships.lsp_account_id
        AND user_id = auth.uid()
        AND account_role IN ('owner', 'admin', 'member')
    )
);

-- UPDATE: LSPs can update their own customer relationships
CREATE POLICY "customer_relationships_lsp_update" ON public.customer_relationships
FOR UPDATE TO authenticated
USING (
    -- Must be a member of the LSP account with appropriate role
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_relationships.lsp_account_id
        AND user_id = auth.uid()
        AND account_role IN ('owner', 'admin', 'member')
    )
)
WITH CHECK (
    -- Must still be a member of the LSP account
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_relationships.lsp_account_id
        AND user_id = auth.uid()
        AND account_role IN ('owner', 'admin', 'member')
    )
);

-- DELETE: Only LSP owners/admins can delete customer relationships
CREATE POLICY "customer_relationships_lsp_delete" ON public.customer_relationships
FOR DELETE TO authenticated
USING (
    -- Must be owner or admin of the LSP account
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_relationships.lsp_account_id
        AND user_id = auth.uid()
        AND account_role IN ('owner', 'admin')
    )
);

-- Create function to check if user can view customer details
-- This ensures proper RBAC when accessing customer information
CREATE OR REPLACE FUNCTION public.can_view_customer_details(
    p_lsp_account_id uuid,
    p_customer_id uuid
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Check if user is member of the LSP account
    RETURN EXISTS (
        SELECT 1 
        FROM public.accounts_memberships am
        WHERE am.account_id = p_lsp_account_id
        AND am.user_id = auth.uid()
    ) AND (
        -- Check direct customer relationship
        EXISTS (
            SELECT 1 
            FROM public.customer_relationships cr
            WHERE cr.lsp_account_id = p_lsp_account_id
            AND cr.id = p_customer_id
        ) OR
        -- Check vendor relationship (for backward compatibility)
        EXISTS (
            SELECT 1 
            FROM public.vendor_relationships vr
            JOIN public.accounts va ON vr.vendor_account_id = va.id
            JOIN public.accounts_memberships am ON am.account_id = p_lsp_account_id
            WHERE vr.id = p_customer_id
            AND va.primary_owner_user_id = am.user_id
        )
    );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.can_view_customer_details(uuid, uuid) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.can_view_customer_details IS 'Checks if a user can view customer details based on LSP membership and customer relationship';

-- Create activity tracking table for customer activities
CREATE TABLE IF NOT EXISTS public.customer_activities (
    id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    customer_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    customer_relationship_id uuid REFERENCES public.customer_relationships(id) ON DELETE CASCADE,
    activity_type text NOT NULL CHECK (activity_type IN ('created', 'updated', 'status_changed', 'profile_updated', 'rate_card_created', 'invoice_created')),
    title text NOT NULL,
    description text,
    metadata jsonb DEFAULT '{}',
    created_at timestamptz DEFAULT now() NOT NULL,
    created_by uuid REFERENCES auth.users(id)
);

-- Add indexes
CREATE INDEX idx_customer_activities_lsp_account_id ON public.customer_activities(lsp_account_id);
CREATE INDEX idx_customer_activities_customer_account_id ON public.customer_activities(customer_account_id);
CREATE INDEX idx_customer_activities_created_at ON public.customer_activities(created_at DESC);

-- Enable RLS
ALTER TABLE public.customer_activities ENABLE ROW LEVEL SECURITY;

-- RLS policies for customer activities
CREATE POLICY "customer_activities_lsp_select" ON public.customer_activities
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_activities.lsp_account_id
        AND user_id = auth.uid()
    )
);

CREATE POLICY "customer_activities_lsp_insert" ON public.customer_activities
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = customer_activities.lsp_account_id
        AND user_id = auth.uid()
    )
);

-- Create trigger to log customer relationship changes
CREATE OR REPLACE FUNCTION public.log_customer_relationship_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.customer_activities (
            lsp_account_id,
            customer_account_id,
            customer_relationship_id,
            activity_type,
            title,
            description,
            created_by
        ) VALUES (
            NEW.lsp_account_id,
            NEW.customer_account_id,
            NEW.id,
            'created',
            'Customer relationship created',
            'A new customer relationship was established',
            NEW.created_by
        );
    ELSIF TG_OP = 'UPDATE' THEN
        -- Log status changes
        IF OLD.customer_status != NEW.customer_status THEN
            INSERT INTO public.customer_activities (
                lsp_account_id,
                customer_account_id,
                customer_relationship_id,
                activity_type,
                title,
                description,
                metadata,
                created_by
            ) VALUES (
                NEW.lsp_account_id,
                NEW.customer_account_id,
                NEW.id,
                'status_changed',
                'Customer status changed',
                format('Status changed from %s to %s', OLD.customer_status, NEW.customer_status),
                jsonb_build_object('old_status', OLD.customer_status, 'new_status', NEW.customer_status),
                NEW.updated_by
            );
        END IF;
        
        -- Log profile updates
        IF OLD.customer_data IS DISTINCT FROM NEW.customer_data THEN
            INSERT INTO public.customer_activities (
                lsp_account_id,
                customer_account_id,
                customer_relationship_id,
                activity_type,
                title,
                description,
                created_by
            ) VALUES (
                NEW.lsp_account_id,
                NEW.customer_account_id,
                NEW.id,
                'profile_updated',
                'Customer profile updated',
                'Customer profile information was updated',
                NEW.updated_by
            );
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger
CREATE TRIGGER log_customer_relationship_changes
AFTER INSERT OR UPDATE ON public.customer_relationships
FOR EACH ROW
EXECUTE FUNCTION public.log_customer_relationship_activity();