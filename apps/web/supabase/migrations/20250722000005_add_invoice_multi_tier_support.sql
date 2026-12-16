-- Add multi-tier invoice support for subcontractors
-- This migration adds fields and tables to track invoices through the supply chain

-- Add fields to invoices table for multi-tier tracking
ALTER TABLE public.invoices
ADD COLUMN IF NOT EXISTS parent_invoice_id uuid REFERENCES public.invoices(id),
ADD COLUMN IF NOT EXISTS subcontractor_account_id uuid REFERENCES public.accounts(id),
ADD COLUMN IF NOT EXISTS subcontractor_relationship_id uuid REFERENCES public.subcontractor_relationships(id),
ADD COLUMN IF NOT EXISTS markup_percentage decimal(5,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS markup_type text CHECK (markup_type IN ('percentage', 'fixed')),
ADD COLUMN IF NOT EXISTS original_amount decimal(15,2),
ADD COLUMN IF NOT EXISTS marked_up_amount decimal(15,2),
ADD COLUMN IF NOT EXISTS is_subcontractor_invoice boolean DEFAULT false;

-- Create index for efficient queries
CREATE INDEX IF NOT EXISTS idx_invoices_parent_invoice_id ON public.invoices(parent_invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoices_subcontractor_account_id ON public.invoices(subcontractor_account_id);
CREATE INDEX IF NOT EXISTS idx_invoices_subcontractor_relationship_id ON public.invoices(subcontractor_relationship_id);

-- Create invoice chain tracking table
CREATE TABLE IF NOT EXISTS public.invoice_chain_tracking (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    root_invoice_id uuid NOT NULL REFERENCES public.invoices(id),
    chain_level integer NOT NULL DEFAULT 0,
    invoice_id uuid NOT NULL REFERENCES public.invoices(id),
    parent_invoice_id uuid REFERENCES public.invoices(id),
    account_id uuid NOT NULL REFERENCES public.accounts(id),
    account_name text NOT NULL,
    account_type text NOT NULL,
    markup_percentage decimal(5,2) DEFAULT 0,
    markup_type text CHECK (markup_type IN ('percentage', 'fixed')),
    original_amount decimal(15,2),
    marked_up_amount decimal(15,2),
    created_at timestamptz DEFAULT now() NOT NULL,
    UNIQUE(root_invoice_id, invoice_id)
);

-- Enable RLS
ALTER TABLE public.invoice_chain_tracking ENABLE ROW LEVEL SECURITY;

-- RLS policies for invoice chain tracking
CREATE POLICY "Users can view invoice chains for their accounts" ON public.invoice_chain_tracking
    FOR SELECT
    TO authenticated
    USING (
        account_id = auth.uid()
        OR account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- Function to create subcontractor invoice from parent invoice
CREATE OR REPLACE FUNCTION public.create_subcontractor_invoice(
    p_parent_invoice_id uuid,
    p_subcontractor_relationship_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_parent_invoice public.invoices%ROWTYPE;
    v_relationship public.subcontractor_relationships%ROWTYPE;
    v_new_invoice_id uuid;
    v_original_amount decimal(15,2);
    v_marked_up_amount decimal(15,2);
BEGIN
    -- Get parent invoice details
    SELECT * INTO v_parent_invoice
    FROM public.invoices
    WHERE id = p_parent_invoice_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Parent invoice not found';
    END IF;
    
    -- Get subcontractor relationship details
    SELECT * INTO v_relationship
    FROM public.subcontractor_relationships
    WHERE id = p_subcontractor_relationship_id
    AND status = 'active';
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active subcontractor relationship not found';
    END IF;
    
    -- Verify the user has permission
    IF NOT public.has_permission(auth.uid(), v_relationship.primary_lsp_account_id, 'invoices.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to create subcontractor invoice';
    END IF;
    
    -- Calculate amounts
    v_original_amount := v_parent_invoice.total_amount;
    
    -- Apply markup based on type
    IF v_relationship.markup_type = 'percentage' THEN
        v_marked_up_amount := v_original_amount * (1 + v_relationship.markup_percentage);
    ELSIF v_relationship.markup_type = 'fixed' THEN
        v_marked_up_amount := v_original_amount + v_relationship.markup_percentage;
    ELSE
        v_marked_up_amount := v_original_amount;
    END IF;
    
    -- Create new invoice for subcontractor
    INSERT INTO public.invoices (
        account_id,
        parent_invoice_id,
        subcontractor_account_id,
        subcontractor_relationship_id,
        invoice_number,
        invoice_date,
        due_date,
        carrier_id,
        vendor_account_id,
        organization_id,
        currency_id,
        total_amount,
        original_amount,
        marked_up_amount,
        markup_percentage,
        markup_type,
        status,
        awb_number,
        bol_number,
        bol_date,
        booking_date,
        is_subcontractor_invoice,
        created_by
    ) VALUES (
        v_relationship.primary_lsp_account_id,  -- Invoice belongs to primary LSP
        p_parent_invoice_id,
        v_relationship.subcontractor_account_id,
        p_subcontractor_relationship_id,
        v_parent_invoice.invoice_number || '-SUB-' || v_relationship.id::text,
        v_parent_invoice.invoice_date,
        v_parent_invoice.due_date,
        v_parent_invoice.carrier_id,
        v_relationship.subcontractor_account_id, -- Vendor is the subcontractor
        v_parent_invoice.organization_id,
        v_parent_invoice.currency_id,
        v_marked_up_amount,
        v_original_amount,
        v_marked_up_amount,
        v_relationship.markup_percentage,
        v_relationship.markup_type,
        'pending',
        v_parent_invoice.awb_number,
        v_parent_invoice.bol_number,
        v_parent_invoice.bol_date,
        v_parent_invoice.booking_date,
        true,
        auth.uid()
    ) RETURNING id INTO v_new_invoice_id;
    
    -- Copy line items with markup
    INSERT INTO public.invoice_line_items (
        invoice_id,
        line_item_number,
        description,
        quantity,
        unit_price,
        total_amount,
        currency_id,
        charge_code,
        container_number,
        container_type,
        weight,
        volume,
        created_at
    )
    SELECT 
        v_new_invoice_id,
        line_item_number,
        description,
        quantity,
        CASE 
            WHEN v_relationship.markup_type = 'percentage' THEN
                unit_price * (1 + v_relationship.markup_percentage)
            WHEN v_relationship.markup_type = 'fixed' THEN
                unit_price + (v_relationship.markup_percentage / COUNT(*) OVER())
            ELSE unit_price
        END as unit_price,
        CASE 
            WHEN v_relationship.markup_type = 'percentage' THEN
                total_amount * (1 + v_relationship.markup_percentage)
            WHEN v_relationship.markup_type = 'fixed' THEN
                total_amount + (v_relationship.markup_percentage / COUNT(*) OVER())
            ELSE total_amount
        END as total_amount,
        currency_id,
        charge_code,
        container_number,
        container_type,
        weight,
        volume,
        now()
    FROM public.invoice_line_items
    WHERE invoice_id = p_parent_invoice_id;
    
    -- Update invoice chain tracking
    PERFORM public.update_invoice_chain(v_new_invoice_id);
    
    RETURN v_new_invoice_id;
END;
$$;

-- Function to update invoice chain tracking
CREATE OR REPLACE FUNCTION public.update_invoice_chain(p_invoice_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_invoice public.invoices%ROWTYPE;
    v_root_invoice_id uuid;
    v_chain_level integer;
    v_account public.accounts%ROWTYPE;
BEGIN
    -- Get invoice details
    SELECT * INTO v_invoice
    FROM public.invoices
    WHERE id = p_invoice_id;
    
    IF NOT FOUND THEN
        RETURN;
    END IF;
    
    -- Get account details
    SELECT * INTO v_account
    FROM public.accounts
    WHERE id = v_invoice.account_id;
    
    -- Determine root invoice and chain level
    IF v_invoice.parent_invoice_id IS NULL THEN
        v_root_invoice_id := v_invoice.id;
        v_chain_level := 0;
    ELSE
        -- Get root invoice from parent's chain
        SELECT root_invoice_id, chain_level + 1
        INTO v_root_invoice_id, v_chain_level
        FROM public.invoice_chain_tracking
        WHERE invoice_id = v_invoice.parent_invoice_id;
    END IF;
    
    -- Insert or update chain tracking
    INSERT INTO public.invoice_chain_tracking (
        root_invoice_id,
        chain_level,
        invoice_id,
        parent_invoice_id,
        account_id,
        account_name,
        account_type,
        markup_percentage,
        markup_type,
        original_amount,
        marked_up_amount
    ) VALUES (
        v_root_invoice_id,
        v_chain_level,
        v_invoice.id,
        v_invoice.parent_invoice_id,
        v_invoice.account_id,
        v_account.name,
        v_account.account_type,
        v_invoice.markup_percentage,
        v_invoice.markup_type,
        v_invoice.original_amount,
        v_invoice.marked_up_amount
    )
    ON CONFLICT (root_invoice_id, invoice_id) 
    DO UPDATE SET
        chain_level = EXCLUDED.chain_level,
        parent_invoice_id = EXCLUDED.parent_invoice_id,
        markup_percentage = EXCLUDED.markup_percentage,
        markup_type = EXCLUDED.markup_type,
        original_amount = EXCLUDED.original_amount,
        marked_up_amount = EXCLUDED.marked_up_amount;
END;
$$;

-- Function to get invoice chain for a given invoice
CREATE OR REPLACE FUNCTION public.get_invoice_chain(p_invoice_id uuid)
RETURNS TABLE (
    level integer,
    invoice_id uuid,
    parent_invoice_id uuid,
    account_id uuid,
    account_name text,
    account_type text,
    markup_percentage decimal(5,2),
    markup_type text,
    original_amount decimal(15,2),
    marked_up_amount decimal(15,2),
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_root_invoice_id uuid;
BEGIN
    -- Get root invoice ID
    SELECT COALESCE(root_invoice_id, invoice_id)
    INTO v_root_invoice_id
    FROM public.invoice_chain_tracking
    WHERE invoice_id = p_invoice_id
    LIMIT 1;
    
    -- If not in chain tracking, check if it's a root invoice
    IF v_root_invoice_id IS NULL THEN
        SELECT id INTO v_root_invoice_id
        FROM public.invoices
        WHERE id = p_invoice_id AND parent_invoice_id IS NULL;
    END IF;
    
    -- Return the chain
    RETURN QUERY
    SELECT 
        ict.chain_level,
        ict.invoice_id,
        ict.parent_invoice_id,
        ict.account_id,
        ict.account_name,
        ict.account_type,
        ict.markup_percentage,
        ict.markup_type,
        ict.original_amount,
        ict.marked_up_amount,
        ict.created_at
    FROM public.invoice_chain_tracking ict
    WHERE ict.root_invoice_id = v_root_invoice_id
    ORDER BY ict.chain_level;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_subcontractor_invoice(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_invoice_chain(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_invoice_chain(uuid) TO authenticated;