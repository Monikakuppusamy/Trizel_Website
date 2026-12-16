-- =====================================================
-- CREATE CHARGE TEMPLATE VERSIONS TABLE
-- Tracks version history for charge templates with full snapshots
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create versions table
CREATE TABLE public.charge_template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  change_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  UNIQUE (template_id, version_number)
);

-- Create indexes for performance
CREATE INDEX idx_template_versions_template ON public.charge_template_versions(template_id);
CREATE INDEX idx_template_versions_created_at ON public.charge_template_versions(created_at DESC);

-- Enable RLS
ALTER TABLE public.charge_template_versions ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "template_versions_read" ON public.charge_template_versions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_versions.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

CREATE POLICY "template_versions_write" ON public.charge_template_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_versions.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Grant permissions
GRANT SELECT, INSERT ON public.charge_template_versions TO authenticated;

-- Comments
COMMENT ON TABLE public.charge_template_versions IS 'Version history for charge templates with full JSONB snapshots';
COMMENT ON COLUMN public.charge_template_versions.version_number IS 'Auto-incrementing version number per template';
COMMENT ON COLUMN public.charge_template_versions.snapshot IS 'Full snapshot of template data including charges and taxes at time of version';
COMMENT ON COLUMN public.charge_template_versions.change_summary IS 'Human-readable summary of changes in this version';
