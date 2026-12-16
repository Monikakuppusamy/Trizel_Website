-- =====================================================
-- CREATE VERSIONING AND INHERITANCE FUNCTIONS
-- Functions for template versioning and parent template matching
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Function: create_template_version
-- Creates a new version of a template with full snapshot
CREATE OR REPLACE FUNCTION public.create_template_version(
  p_template_id UUID,
  p_change_summary TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_next_version INTEGER;
  v_version_id UUID;
  v_snapshot JSONB;
BEGIN
  -- Get next version number
  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next_version
  FROM public.charge_template_versions
  WHERE template_id = p_template_id;

  -- Build snapshot
  SELECT jsonb_build_object(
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
  ) INTO v_snapshot
  FROM public.charge_templates ct
  WHERE ct.id = p_template_id;

  -- Insert new version
  INSERT INTO public.charge_template_versions (
    template_id,
    version_number,
    snapshot,
    change_summary,
    created_by
  ) VALUES (
    p_template_id,
    v_next_version,
    v_snapshot,
    p_change_summary,
    auth.uid()
  )
  RETURNING id INTO v_version_id;

  RETURN v_version_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_template_version(UUID, TEXT) TO authenticated;

COMMENT ON FUNCTION public.create_template_version IS 'Creates a new version of a charge template with full JSONB snapshot. Auto-increments version_number.';


-- Function: get_parent_templates
-- Finds less-specific templates that would match the same criteria
CREATE OR REPLACE FUNCTION public.get_parent_templates(p_template_id UUID)
RETURNS TABLE (
  parent_template_id UUID,
  parent_template_name TEXT,
  specificity_score INTEGER,
  origin_match BOOLEAN,
  pol_match BOOLEAN,
  pod_match BOOLEAN,
  destination_match BOOLEAN
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_template RECORD;
BEGIN
  -- Get the target template details
  SELECT
    ct.lsp_account_id,
    ct.origin_location_code,
    ct.pol_code,
    ct.pod_code,
    ct.destination_location_code
  INTO v_template
  FROM public.charge_templates ct
  WHERE ct.id = p_template_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Find less-specific templates (potential parents)
  RETURN QUERY
  WITH template_specificity AS (
    SELECT
      ct.id,
      ct.name,
      -- Calculate specificity score
      (
        CASE WHEN ct.origin_location_code IS NOT NULL THEN 1 ELSE 0 END +
        CASE WHEN ct.pol_code IS NOT NULL THEN 1 ELSE 0 END +
        CASE WHEN ct.pod_code IS NOT NULL THEN 1 ELSE 0 END +
        CASE WHEN ct.destination_location_code IS NOT NULL THEN 1 ELSE 0 END +
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id) THEN 1 ELSE 0 END
      ) AS spec_score,
      -- Match indicators
      (ct.origin_location_code IS NULL OR ct.origin_location_code = v_template.origin_location_code) AS origin_ok,
      (ct.pol_code IS NULL OR ct.pol_code = v_template.pol_code) AS pol_ok,
      (ct.pod_code IS NULL OR ct.pod_code = v_template.pod_code) AS pod_ok,
      (ct.destination_location_code IS NULL OR ct.destination_location_code = v_template.destination_location_code) AS dest_ok
    FROM public.charge_templates ct
    WHERE ct.lsp_account_id = v_template.lsp_account_id
      AND ct.id != p_template_id
      AND ct.is_active = true
      -- Parent must have fewer or equal specificity in each dimension
      -- i.e., parent locations must be NULL (wildcard) or match target
      AND (ct.origin_location_code IS NULL OR ct.origin_location_code = v_template.origin_location_code)
      AND (ct.pol_code IS NULL OR ct.pol_code = v_template.pol_code)
      AND (ct.pod_code IS NULL OR ct.pod_code = v_template.pod_code)
      AND (ct.destination_location_code IS NULL OR ct.destination_location_code = v_template.destination_location_code)
  )
  SELECT
    ts.id AS parent_template_id,
    ts.name AS parent_template_name,
    ts.spec_score AS specificity_score,
    ts.origin_ok AS origin_match,
    ts.pol_ok AS pol_match,
    ts.pod_ok AS pod_match,
    ts.dest_ok AS destination_match
  FROM template_specificity ts
  WHERE ts.spec_score > 0  -- Must have at least one specified location
  ORDER BY ts.spec_score DESC  -- Most specific parent first
  LIMIT 10;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_parent_templates(UUID) TO authenticated;

COMMENT ON FUNCTION public.get_parent_templates IS 'Finds potential parent templates (less specific) that would match same criteria. Returns ordered by specificity.';


-- Function: compare_template_charges
-- Compares charges between two templates to find differences
CREATE OR REPLACE FUNCTION public.compare_template_charges(
  p_template_id UUID,
  p_parent_template_id UUID
)
RETURNS TABLE (
  charge_code_id UUID,
  charge_code TEXT,
  status VARCHAR(20),
  parent_amount DECIMAL(15,2),
  template_amount DECIMAL(15,2),
  parent_currency TEXT,
  template_currency TEXT
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH template_charges AS (
    SELECT
      ctc.charge_code_id,
      cc.code AS charge_code,
      ctc.amount,
      ctc.currency
    FROM public.charge_template_charges ctc
    JOIN public.charge_codes cc ON cc.id = ctc.charge_code_id
    WHERE ctc.template_id = p_template_id
  ),
  parent_charges AS (
    SELECT
      ctc.charge_code_id,
      cc.code AS charge_code,
      ctc.amount,
      ctc.currency
    FROM public.charge_template_charges ctc
    JOIN public.charge_codes cc ON cc.id = ctc.charge_code_id
    WHERE ctc.template_id = p_parent_template_id
  )
  -- Missing charges (in parent but not in template)
  SELECT
    pc.charge_code_id,
    pc.charge_code,
    'missing'::VARCHAR(20) AS status,
    pc.amount AS parent_amount,
    NULL::DECIMAL(15,2) AS template_amount,
    pc.currency AS parent_currency,
    NULL::TEXT AS template_currency
  FROM parent_charges pc
  WHERE NOT EXISTS (
    SELECT 1 FROM template_charges tc WHERE tc.charge_code_id = pc.charge_code_id
  )

  UNION ALL

  -- Added charges (in template but not in parent)
  SELECT
    tc.charge_code_id,
    tc.charge_code,
    'added'::VARCHAR(20) AS status,
    NULL::DECIMAL(15,2) AS parent_amount,
    tc.amount AS template_amount,
    NULL::TEXT AS parent_currency,
    tc.currency AS template_currency
  FROM template_charges tc
  WHERE NOT EXISTS (
    SELECT 1 FROM parent_charges pc WHERE pc.charge_code_id = tc.charge_code_id
  )

  UNION ALL

  -- Modified charges (in both but different amounts)
  SELECT
    tc.charge_code_id,
    tc.charge_code,
    'modified'::VARCHAR(20) AS status,
    pc.amount AS parent_amount,
    tc.amount AS template_amount,
    pc.currency AS parent_currency,
    tc.currency AS template_currency
  FROM template_charges tc
  JOIN parent_charges pc ON pc.charge_code_id = tc.charge_code_id
  WHERE tc.amount != pc.amount OR tc.currency != pc.currency

  UNION ALL

  -- Unchanged charges (same in both)
  SELECT
    tc.charge_code_id,
    tc.charge_code,
    'unchanged'::VARCHAR(20) AS status,
    pc.amount AS parent_amount,
    tc.amount AS template_amount,
    pc.currency AS parent_currency,
    tc.currency AS template_currency
  FROM template_charges tc
  JOIN parent_charges pc ON pc.charge_code_id = tc.charge_code_id
  WHERE tc.amount = pc.amount AND tc.currency = pc.currency

  ORDER BY status, charge_code;
END;
$$;

GRANT EXECUTE ON FUNCTION public.compare_template_charges(UUID, UUID) TO authenticated;

COMMENT ON FUNCTION public.compare_template_charges IS 'Compares charges between two templates. Returns status: missing, added, modified, or unchanged.';


-- Function: get_latest_template_version
-- Gets the most recent version ID for a template
CREATE OR REPLACE FUNCTION public.get_latest_template_version(p_template_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT id
  FROM public.charge_template_versions
  WHERE template_id = p_template_id
  ORDER BY version_number DESC
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_latest_template_version(UUID) TO authenticated;

COMMENT ON FUNCTION public.get_latest_template_version IS 'Returns the most recent version ID for a charge template.';
