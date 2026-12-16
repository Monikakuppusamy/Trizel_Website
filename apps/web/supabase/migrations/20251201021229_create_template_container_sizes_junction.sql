-- =====================================================
-- CREATE CHARGE TEMPLATE CONTAINER SIZES JUNCTION TABLE
-- Many-to-many relationship between templates and container sizes
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create junction table for container sizes
CREATE TABLE public.charge_template_container_sizes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  container_size_id UUID NOT NULL REFERENCES public.container_sizes(id) ON DELETE CASCADE,
  UNIQUE (template_id, container_size_id)
);

-- Create indexes for performance
CREATE INDEX idx_template_container_sizes_template ON public.charge_template_container_sizes(template_id);
CREATE INDEX idx_template_container_sizes_size ON public.charge_template_container_sizes(container_size_id);

-- Enable RLS
ALTER TABLE public.charge_template_container_sizes ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "template_container_sizes_access" ON public.charge_template_container_sizes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_container_sizes.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_container_sizes.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_template_container_sizes TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_container_sizes IS 'Junction table linking charge templates to multiple container sizes (many-to-many)';
COMMENT ON COLUMN public.charge_template_container_sizes.template_id IS 'Reference to the charge template';
COMMENT ON COLUMN public.charge_template_container_sizes.container_size_id IS 'Reference to the container size';
