-- =====================================================
-- CREATE CHARGE TEMPLATE CHARGE TAXES TABLE
-- Taxes applicable to each charge in a template
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create charge_template_charge_taxes table
CREATE TABLE public.charge_template_charge_taxes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id UUID NOT NULL REFERENCES public.charge_template_charges(id) ON DELETE CASCADE,
  tax_type_id UUID NOT NULL REFERENCES public.tax_types(id) ON DELETE CASCADE,
  override_rate DECIMAL(5,2) CHECK (override_rate IS NULL OR (override_rate >= 0 AND override_rate <= 100)),
  UNIQUE (charge_id, tax_type_id)
);

-- Create indexes
CREATE INDEX idx_charge_template_taxes_charge ON public.charge_template_charge_taxes(charge_id);
CREATE INDEX idx_charge_template_taxes_tax_type ON public.charge_template_charge_taxes(tax_type_id);

-- Enable RLS
ALTER TABLE public.charge_template_charge_taxes ENABLE ROW LEVEL SECURITY;

-- RLS Policy - inherits access from parent charge/template
CREATE POLICY "charge_template_taxes_access" ON public.charge_template_charge_taxes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_template_charges ctc
      JOIN public.charge_templates ct ON ct.id = ctc.template_id
      WHERE ctc.id = charge_template_charge_taxes.charge_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_template_charges ctc
      JOIN public.charge_templates ct ON ct.id = ctc.template_id
      WHERE ctc.id = charge_template_charge_taxes.charge_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_template_charge_taxes TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_charge_taxes IS 'Taxes applicable to each charge in a template';
COMMENT ON COLUMN public.charge_template_charge_taxes.charge_id IS 'Reference to the charge within a template';
COMMENT ON COLUMN public.charge_template_charge_taxes.tax_type_id IS 'Reference to the tax type';
COMMENT ON COLUMN public.charge_template_charge_taxes.override_rate IS 'Optional rate override for this specific charge (NULL = use account_tax_rates)';
