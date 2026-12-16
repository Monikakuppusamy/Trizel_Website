-- =====================================================
-- CREATE INITIAL VERSIONS FOR EXISTING TEMPLATES
-- Migrates existing templates to have version 1 with current snapshot
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Create version 1 for all existing templates
INSERT INTO public.charge_template_versions (template_id, version_number, snapshot, change_summary, created_at)
SELECT
  ct.id,
  1,
  jsonb_build_object(
    'template', jsonb_build_object(
      'id', ct.id,
      'name', ct.name,
      'lsp_account_id', ct.lsp_account_id,
      'origin_location_code', ct.origin_location_code,
      'pol_code', ct.pol_code,
      'pod_code', ct.pod_code,
      'destination_location_code', ct.destination_location_code,
      'is_active', ct.is_active,
      'created_at', ct.created_at
    ),
    'charges', COALESCE(
      (SELECT jsonb_agg(
        jsonb_build_object(
          'id', ctc.id,
          'charge_code_id', ctc.charge_code_id,
          'amount', ctc.amount,
          'currency', ctc.currency,
          'uom', ctc.uom,
          'description', ctc.description,
          'sort_order', ctc.sort_order
        )
      ) FROM public.charge_template_charges ctc WHERE ctc.template_id = ct.id),
      '[]'::jsonb
    ),
    'transport_modes', COALESCE(
      (SELECT jsonb_agg(tm.transport_mode) FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id),
      '[]'::jsonb
    ),
    'container_types', COALESCE(
      (SELECT jsonb_agg(cty.container_type_id) FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id),
      '[]'::jsonb
    ),
    'container_sizes', COALESCE(
      (SELECT jsonb_agg(csz.container_size_id) FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id),
      '[]'::jsonb
    ),
    'taxes', COALESCE(
      (SELECT jsonb_agg(
        jsonb_build_object(
          'charge_id', ctt.charge_id,
          'tax_type_id', ctt.tax_type_id,
          'override_rate', ctt.override_rate
        )
      ) FROM public.charge_template_charge_taxes ctt
      JOIN public.charge_template_charges ctc ON ctc.id = ctt.charge_id
      WHERE ctc.template_id = ct.id),
      '[]'::jsonb
    )
  ),
  'Initial version created during migration',
  NOW()
FROM public.charge_templates ct
WHERE NOT EXISTS (
  SELECT 1 FROM public.charge_template_versions v WHERE v.template_id = ct.id
);

-- Verify migration
DO $$
DECLARE
  template_count INTEGER;
  version_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO template_count FROM public.charge_templates;
  SELECT COUNT(*) INTO version_count FROM public.charge_template_versions WHERE version_number = 1;

  RAISE NOTICE 'Migration verification:';
  RAISE NOTICE '  Total templates: %', template_count;
  RAISE NOTICE '  Templates with version 1: %', version_count;
END $$;
