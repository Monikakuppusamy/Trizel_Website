-- =====================================================
-- CREATE CHARGE TEMPLATE DEVIATIONS TABLE
-- Tracks acknowledged deviations from parent templates
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create deviations table
CREATE TABLE public.charge_template_deviations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  parent_template_id UUID REFERENCES public.charge_templates(id) ON DELETE SET NULL,
  charge_code_id UUID REFERENCES public.charge_codes(id) ON DELETE SET NULL,
  deviation_type VARCHAR(20) NOT NULL CHECK (deviation_type IN ('EXCLUDED', 'MODIFIED', 'ADDED')),
  parent_charge_snapshot JSONB,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_by UUID REFERENCES auth.users(id),
  acknowledgment_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_template_deviations_template ON public.charge_template_deviations(template_id);
CREATE INDEX idx_template_deviations_parent ON public.charge_template_deviations(parent_template_id);
CREATE INDEX idx_template_deviations_charge_code ON public.charge_template_deviations(charge_code_id);

-- Enable RLS
ALTER TABLE public.charge_template_deviations ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "template_deviations_read" ON public.charge_template_deviations
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_deviations.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

CREATE POLICY "template_deviations_write" ON public.charge_template_deviations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_deviations.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

CREATE POLICY "template_deviations_delete" ON public.charge_template_deviations
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_deviations.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT, DELETE ON public.charge_template_deviations TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_deviations IS 'Tracks acknowledged deviations from parent templates for inheritance validation';
COMMENT ON COLUMN public.charge_template_deviations.deviation_type IS 'Type of deviation: EXCLUDED (missing from parent), MODIFIED (different from parent), ADDED (not in parent)';
COMMENT ON COLUMN public.charge_template_deviations.parent_charge_snapshot IS 'Snapshot of the parent charge at time of acknowledgment';
COMMENT ON COLUMN public.charge_template_deviations.acknowledgment_reason IS 'User-provided reason for acknowledging the deviation';
