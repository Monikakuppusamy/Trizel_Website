-- =====================================================
-- MIGRATE EXISTING TEMPLATES TO JUNCTION TABLES
-- Move single-value columns to many-to-many junction tables
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Migrate existing transport_mode values to junction table
INSERT INTO public.charge_template_transport_modes (template_id, transport_mode)
SELECT id, transport_mode
FROM public.charge_templates
WHERE transport_mode IS NOT NULL
ON CONFLICT (template_id, transport_mode) DO NOTHING;

-- Migrate existing container_type_id values to junction table
INSERT INTO public.charge_template_container_types (template_id, container_type_id)
SELECT id, container_type_id
FROM public.charge_templates
WHERE container_type_id IS NOT NULL
ON CONFLICT (template_id, container_type_id) DO NOTHING;

-- Migrate existing container_size_id values to junction table
INSERT INTO public.charge_template_container_sizes (template_id, container_size_id)
SELECT id, container_size_id
FROM public.charge_templates
WHERE container_size_id IS NOT NULL
ON CONFLICT (template_id, container_size_id) DO NOTHING;

-- Verification: Log counts (these will appear in migration output)
DO $$
DECLARE
  original_transport_count INTEGER;
  junction_transport_count INTEGER;
  original_container_type_count INTEGER;
  junction_container_type_count INTEGER;
  original_container_size_count INTEGER;
  junction_container_size_count INTEGER;
BEGIN
  -- Count original values
  SELECT COUNT(*) INTO original_transport_count FROM public.charge_templates WHERE transport_mode IS NOT NULL;
  SELECT COUNT(*) INTO junction_transport_count FROM public.charge_template_transport_modes;

  SELECT COUNT(*) INTO original_container_type_count FROM public.charge_templates WHERE container_type_id IS NOT NULL;
  SELECT COUNT(*) INTO junction_container_type_count FROM public.charge_template_container_types;

  SELECT COUNT(*) INTO original_container_size_count FROM public.charge_templates WHERE container_size_id IS NOT NULL;
  SELECT COUNT(*) INTO junction_container_size_count FROM public.charge_template_container_sizes;

  -- Log verification results
  RAISE NOTICE 'Migration verification:';
  RAISE NOTICE '  Transport modes: % original -> % junction', original_transport_count, junction_transport_count;
  RAISE NOTICE '  Container types: % original -> % junction', original_container_type_count, junction_container_type_count;
  RAISE NOTICE '  Container sizes: % original -> % junction', original_container_size_count, junction_container_size_count;

  -- Verify counts match
  IF original_transport_count <> junction_transport_count THEN
    RAISE WARNING 'Transport mode count mismatch! Original: %, Junction: %', original_transport_count, junction_transport_count;
  END IF;

  IF original_container_type_count <> junction_container_type_count THEN
    RAISE WARNING 'Container type count mismatch! Original: %, Junction: %', original_container_type_count, junction_container_type_count;
  END IF;

  IF original_container_size_count <> junction_container_size_count THEN
    RAISE WARNING 'Container size count mismatch! Original: %, Junction: %', original_container_size_count, junction_container_size_count;
  END IF;
END $$;

-- Note: We keep the original columns for now for backward compatibility
-- They will be removed in a future cleanup migration after UI is updated
-- DO NOT drop columns here - that would break existing code
