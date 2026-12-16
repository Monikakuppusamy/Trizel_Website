-- =====================================================
-- LSP Rate Card Multi-Customer Assignment
-- Date: July 14, 2025
-- 
-- This migration adds support for:
-- 1. Rate card templates for LSPs
-- 2. Multi-customer assignment tracking
-- 3. Bulk update workflows
-- =====================================================

-- Create rate card templates table
CREATE TABLE IF NOT EXISTS public.rate_card_templates (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  template_name text NOT NULL,
  template_code text UNIQUE,
  description text,
  base_currency text DEFAULT 'USD',
  is_active boolean DEFAULT true,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id)
);

-- Add template reference to rate_cards
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public.rate_card_templates(id),
ADD COLUMN IF NOT EXISTS is_template_based boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS template_version integer DEFAULT 1,
ADD COLUMN IF NOT EXISTS customer_overrides jsonb DEFAULT '{}'::jsonb;

-- Create multi-customer assignment tracking
CREATE TABLE IF NOT EXISTS public.rate_card_customer_assignments (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  rate_card_id uuid REFERENCES public.rate_cards(id) ON DELETE CASCADE NOT NULL,
  customer_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
  lsp_account_id uuid REFERENCES public.accounts(id) NOT NULL,
  assigned_at timestamptz DEFAULT now(),
  assigned_by uuid REFERENCES auth.users(id),
  is_active boolean DEFAULT true,
  notes text,
  UNIQUE(rate_card_id, customer_account_id)
);

-- Create bulk update tracking
CREATE TABLE IF NOT EXISTS public.rate_card_bulk_updates (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  template_id uuid REFERENCES public.rate_card_templates(id) NOT NULL,
  lsp_account_id uuid REFERENCES public.accounts(id) NOT NULL,
  update_type text NOT NULL CHECK (update_type IN ('rate_change', 'validity_change', 'charge_addition', 'charge_removal', 'mixed')),
  update_description text NOT NULL,
  changes jsonb NOT NULL, -- Detailed change log
  affected_customers_count integer DEFAULT 0,
  approved_count integer DEFAULT 0,
  rejected_count integer DEFAULT 0,
  pending_count integer DEFAULT 0,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  completed_at timestamptz,
  status text DEFAULT 'draft' CHECK (status IN ('draft', 'pending_approval', 'in_progress', 'completed', 'cancelled'))
);

-- Track individual customer approvals for bulk updates
CREATE TABLE IF NOT EXISTS public.rate_card_bulk_update_approvals (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  bulk_update_id uuid REFERENCES public.rate_card_bulk_updates(id) ON DELETE CASCADE NOT NULL,
  rate_card_id uuid REFERENCES public.rate_cards(id) NOT NULL,
  customer_account_id uuid REFERENCES public.accounts(id) NOT NULL,
  approval_status text DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'auto_approved')),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  rejection_reason text,
  notification_sent boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_template_id ON public.rate_cards(template_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_assignments_rate_card ON public.rate_card_customer_assignments(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_assignments_customer ON public.rate_card_customer_assignments(customer_account_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_assignments_lsp ON public.rate_card_customer_assignments(lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_bulk_updates_template ON public.rate_card_bulk_updates(template_id);
CREATE INDEX IF NOT EXISTS idx_bulk_update_approvals_update ON public.rate_card_bulk_update_approvals(bulk_update_id);

-- Enable RLS
ALTER TABLE public.rate_card_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_customer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_bulk_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_bulk_update_approvals ENABLE ROW LEVEL SECURITY;

-- RLS Policies for rate_card_templates
CREATE POLICY "LSPs can manage their own templates" ON public.rate_card_templates
  FOR ALL USING (
    public.has_role_on_account(lsp_account_id)
  );

-- RLS Policies for rate_card_customer_assignments
CREATE POLICY "LSPs can manage assignments" ON public.rate_card_customer_assignments
  FOR ALL USING (
    public.has_role_on_account(lsp_account_id)
  );

CREATE POLICY "Customers can view their assignments" ON public.rate_card_customer_assignments
  FOR SELECT USING (
    public.has_role_on_account(customer_account_id)
  );

-- RLS Policies for bulk updates
CREATE POLICY "LSPs can manage their bulk updates" ON public.rate_card_bulk_updates
  FOR ALL USING (
    public.has_role_on_account(lsp_account_id)
  );

CREATE POLICY "Customers can view affecting bulk updates" ON public.rate_card_bulk_update_approvals
  FOR SELECT USING (
    public.has_role_on_account(customer_account_id)
  );

CREATE POLICY "Customers can approve/reject updates" ON public.rate_card_bulk_update_approvals
  FOR UPDATE USING (
    public.has_role_on_account(customer_account_id)
    AND approval_status = 'pending'
  );

-- Helper function to create rate cards for multiple customers
CREATE OR REPLACE FUNCTION public.assign_rate_card_to_customers(
  p_template_id uuid,
  p_customer_ids uuid[],
  p_lsp_account_id uuid,
  p_created_by uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_template RECORD;
  v_customer_id uuid;
  v_new_rate_card_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_success_count integer := 0;
  v_error_count integer := 0;
BEGIN
  -- Verify user has access to LSP account
  IF NOT public.has_role_on_account(p_lsp_account_id) THEN
    RAISE EXCEPTION 'Access denied: You do not have permission to manage this LSP account';
  END IF;
  
  -- Get template details
  SELECT * INTO v_template
  FROM public.rate_card_templates
  WHERE id = p_template_id
  AND lsp_account_id = p_lsp_account_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Template not found or access denied';
  END IF;
  
  -- Create rate card for each customer
  FOREACH v_customer_id IN ARRAY p_customer_ids
  LOOP
    BEGIN
      -- Generate rate card ID
      v_new_rate_card_id := extensions.uuid_generate_v4();
      
      -- Create rate card instance
      INSERT INTO public.rate_cards (
        id,
        rate_card_id,
        rate_card_name,
        account_id,
        vendor_account_id,
        template_id,
        is_template_based,
        base_currency,
        approval_status,
        is_active,
        created_by,
        updated_by
      ) VALUES (
        v_new_rate_card_id,
        'TRC-' || substring(v_new_rate_card_id::text, 1, 8) || '-' || to_char(now(), 'YYYYMMDD'),
        v_template.template_name,
        v_customer_id, -- Customer's account
        p_lsp_account_id, -- LSP as vendor
        p_template_id,
        true,
        v_template.base_currency,
        'draft',
        true,
        p_created_by,
        p_created_by
      );
      
      -- Create assignment record
      INSERT INTO public.rate_card_customer_assignments (
        rate_card_id,
        customer_account_id,
        lsp_account_id,
        assigned_by
      ) VALUES (
        v_new_rate_card_id,
        v_customer_id,
        p_lsp_account_id,
        p_created_by
      );
      
      v_success_count := v_success_count + 1;
      v_results := v_results || jsonb_build_object(
        'customer_id', v_customer_id,
        'rate_card_id', v_new_rate_card_id,
        'success', true
      );
      
    EXCEPTION WHEN OTHERS THEN
      v_error_count := v_error_count + 1;
      v_results := v_results || jsonb_build_object(
        'customer_id', v_customer_id,
        'success', false,
        'error', SQLERRM
      );
    END;
  END LOOP;
  
  RETURN jsonb_build_object(
    'success', true,
    'template_id', p_template_id,
    'total_customers', array_length(p_customer_ids, 1),
    'success_count', v_success_count,
    'error_count', v_error_count,
    'details', v_results
  );
END;
$$;

-- Function to get all customers using a rate card template
CREATE OR REPLACE FUNCTION public.get_template_customers(
  p_template_id uuid
)
RETURNS TABLE (
  customer_id uuid,
  customer_name text,
  customer_slug text,
  rate_card_id uuid,
  rate_card_status text,
  assigned_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    a.id as customer_id,
    a.name as customer_name,
    a.slug as customer_slug,
    rc.id as rate_card_id,
    rc.approval_status as rate_card_status,
    rca.assigned_at
  FROM public.rate_cards rc
  JOIN public.rate_card_customer_assignments rca ON rca.rate_card_id = rc.id
  JOIN public.accounts a ON a.id = rca.customer_account_id
  WHERE rc.template_id = p_template_id
  AND rc.is_template_based = true
  AND rca.is_active = true
  ORDER BY a.name;
END;
$$;

-- Grant permissions
GRANT ALL ON public.rate_card_templates TO authenticated;
GRANT ALL ON public.rate_card_customer_assignments TO authenticated;
GRANT ALL ON public.rate_card_bulk_updates TO authenticated;
GRANT ALL ON public.rate_card_bulk_update_approvals TO authenticated;

GRANT EXECUTE ON FUNCTION public.assign_rate_card_to_customers TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_template_customers TO authenticated;

-- Add comments
COMMENT ON TABLE public.rate_card_templates IS 'Master rate card templates maintained by LSPs';
COMMENT ON TABLE public.rate_card_customer_assignments IS 'Tracks which customers are assigned to which rate cards';
COMMENT ON TABLE public.rate_card_bulk_updates IS 'Tracks bulk update operations on rate card templates';
COMMENT ON TABLE public.rate_card_bulk_update_approvals IS 'Individual customer approvals for bulk rate updates';