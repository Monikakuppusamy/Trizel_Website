-- =====================================================
-- CREATE CHARGE TEMPLATE TRANSPORT MODES JUNCTION TABLE
-- Many-to-many relationship between templates and transport modes
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create junction table for transport modes
CREATE TABLE public.charge_template_transport_modes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  transport_mode public.transport_mode NOT NULL,
  UNIQUE (template_id, transport_mode)
);

-- Create indexes for performance
CREATE INDEX idx_template_transport_modes_template ON public.charge_template_transport_modes(template_id);
CREATE INDEX idx_template_transport_modes_mode ON public.charge_template_transport_modes(transport_mode);

-- Enable RLS
ALTER TABLE public.charge_template_transport_modes ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "template_transport_modes_access" ON public.charge_template_transport_modes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_transport_modes.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_transport_modes.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_template_transport_modes TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_transport_modes IS 'Junction table linking charge templates to multiple transport modes (many-to-many)';
COMMENT ON COLUMN public.charge_template_transport_modes.template_id IS 'Reference to the charge template';
COMMENT ON COLUMN public.charge_template_transport_modes.transport_mode IS 'Transport mode that this template applies to';
