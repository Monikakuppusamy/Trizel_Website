-- =====================================================
-- CREATE CHARGE TEMPLATE CONTAINER TYPES JUNCTION TABLE
-- Many-to-many relationship between templates and container types
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create junction table for container types
CREATE TABLE public.charge_template_container_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  container_type_id UUID NOT NULL REFERENCES public.container_types(id) ON DELETE CASCADE,
  UNIQUE (template_id, container_type_id)
);

-- Create indexes for performance
CREATE INDEX idx_template_container_types_template ON public.charge_template_container_types(template_id);
CREATE INDEX idx_template_container_types_type ON public.charge_template_container_types(container_type_id);

-- Enable RLS
ALTER TABLE public.charge_template_container_types ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "template_container_types_access" ON public.charge_template_container_types
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_container_types.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_container_types.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_template_container_types TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_container_types IS 'Junction table linking charge templates to multiple container types (many-to-many)';
COMMENT ON COLUMN public.charge_template_container_types.template_id IS 'Reference to the charge template';
COMMENT ON COLUMN public.charge_template_container_types.container_type_id IS 'Reference to the container type';
