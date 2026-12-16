-- Create charge templates table for LSPs
CREATE TABLE public.charge_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  template_code TEXT NOT NULL,
  name TEXT NOT NULL,
  
  -- Transport mode and container specifications
  transport_mode public.transport_mode NOT NULL,
  container_size_id UUID REFERENCES public.container_sizes(id),
  container_type_id UUID REFERENCES public.container_types(id),
  
  -- Charge details
  charge_code TEXT NOT NULL,
  description TEXT,
  currency TEXT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0),
  
  -- Metadata
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  
  -- Audit fields
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  
  -- Ensure template codes are unique per LSP
  CONSTRAINT unique_template_code_per_lsp UNIQUE (lsp_account_id, template_code),
  
  -- Ensure effective dates are valid
  CONSTRAINT valid_effective_dates CHECK (
    effective_to IS NULL OR effective_to > effective_from
  )
);

-- Create indexes for performance
CREATE INDEX idx_charge_templates_lsp_account ON public.charge_templates(lsp_account_id);
CREATE INDEX idx_charge_templates_transport_mode ON public.charge_templates(transport_mode);
CREATE INDEX idx_charge_templates_active ON public.charge_templates(is_active) WHERE is_active = true;
CREATE INDEX idx_charge_templates_effective ON public.charge_templates(effective_from, effective_to);

-- Enable RLS
ALTER TABLE public.charge_templates ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can view templates for their LSP account
CREATE POLICY "view_charge_templates" ON public.charge_templates
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(lsp_account_id)
  );

-- Users with appropriate permissions can manage templates
CREATE POLICY "manage_charge_templates" ON public.charge_templates
  FOR ALL
  TO authenticated
  USING (
    public.has_permission(auth.uid(), lsp_account_id, 'rate_cards.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), lsp_account_id, 'rate_cards.manage'::app_permissions)
  );

-- Add template tracking to rate_card_charges
ALTER TABLE public.rate_card_charges
  ADD COLUMN charge_template_id UUID REFERENCES public.charge_templates(id),
  ADD COLUMN is_template_linked BOOLEAN DEFAULT false,
  ADD COLUMN template_snapshot JSONB,
  ADD COLUMN charge_code VARCHAR(50);

-- Create index for template linkage
CREATE INDEX idx_rate_card_charges_template ON public.rate_card_charges(charge_template_id) 
  WHERE charge_template_id IS NOT NULL;

-- Template change log for history tracking
CREATE TABLE public.charge_template_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  changed_by UUID NOT NULL REFERENCES auth.users(id),
  
  -- Change details
  previous_values JSONB NOT NULL,
  new_values JSONB NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('create', 'update', 'delete')),
  effective_date DATE NOT NULL,
  
  -- Metadata
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for template history
CREATE INDEX idx_charge_template_changes_template ON public.charge_template_changes(template_id);
CREATE INDEX idx_charge_template_changes_date ON public.charge_template_changes(effective_date);

-- Enable RLS on change log
ALTER TABLE public.charge_template_changes ENABLE ROW LEVEL SECURITY;

-- RLS for change log - same as templates
CREATE POLICY "view_template_changes" ON public.charge_template_changes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

-- Function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_charge_template_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update timestamp
CREATE TRIGGER update_charge_templates_timestamp
  BEFORE UPDATE ON public.charge_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_charge_template_timestamp();

-- Function to log template changes
CREATE OR REPLACE FUNCTION public.log_charge_template_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.charge_template_changes (
      template_id,
      changed_by,
      previous_values,
      new_values,
      change_type,
      effective_date
    ) VALUES (
      NEW.id,
      NEW.created_by,
      '{}'::jsonb,
      row_to_json(NEW)::jsonb,
      'create',
      NEW.effective_from
    );
  ELSIF TG_OP = 'UPDATE' THEN
    -- Only log if significant fields changed
    IF OLD.name != NEW.name OR 
       OLD.charge_code != NEW.charge_code OR
       OLD.currency != NEW.currency OR
       OLD.amount != NEW.amount OR
       OLD.description IS DISTINCT FROM NEW.description OR
       OLD.effective_from != NEW.effective_from OR
       OLD.effective_to IS DISTINCT FROM NEW.effective_to OR
       OLD.is_active != NEW.is_active THEN
      
      INSERT INTO public.charge_template_changes (
        template_id,
        changed_by,
        previous_values,
        new_values,
        change_type,
        effective_date
      ) VALUES (
        NEW.id,
        NEW.updated_by,
        row_to_json(OLD)::jsonb,
        row_to_json(NEW)::jsonb,
        'update',
        COALESCE(NEW.effective_from, CURRENT_DATE)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to log changes
CREATE TRIGGER log_charge_template_changes_trigger
  AFTER INSERT OR UPDATE ON public.charge_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.log_charge_template_changes();

-- Create a view for templates with usage statistics
CREATE OR REPLACE VIEW public.charge_templates_with_usage AS
SELECT 
  ct.*,
  cs.size_code as container_size_code,
  cs.description as container_size_name,
  cty.container_type as container_type_name,
  COUNT(DISTINCT rcc.lane_pair_id) as usage_count,
  COUNT(DISTINCT rclp.rate_card_id) as rate_card_count,
  COUNT(CASE WHEN rcc.is_template_linked THEN 1 END) as linked_count,
  COUNT(CASE WHEN NOT rcc.is_template_linked THEN 1 END) as overridden_count
FROM public.charge_templates ct
LEFT JOIN public.container_sizes cs ON cs.id = ct.container_size_id
LEFT JOIN public.container_types cty ON cty.id = ct.container_type_id
LEFT JOIN public.rate_card_charges rcc ON rcc.charge_template_id = ct.id
LEFT JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
GROUP BY ct.id, cs.size_code, cs.description, cty.container_type;

-- Grant permissions
GRANT SELECT ON public.charge_templates_with_usage TO authenticated;

-- Add comments
COMMENT ON TABLE public.charge_templates IS 'Predefined charge templates for LSPs to quickly add charges to lane pairs';
COMMENT ON TABLE public.charge_template_changes IS 'Audit log of changes to charge templates';
COMMENT ON COLUMN public.rate_card_charges.charge_template_id IS 'Reference to the template used to create this charge';
COMMENT ON COLUMN public.rate_card_charges.is_template_linked IS 'Whether this charge is still following the template or has been customized';
COMMENT ON COLUMN public.rate_card_charges.template_snapshot IS 'Template values at the time of charge creation';