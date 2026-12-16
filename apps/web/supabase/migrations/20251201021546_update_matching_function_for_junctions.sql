-- =====================================================
-- UPDATE GET_MATCHING_CHARGE_TEMPLATE FUNCTION FOR JUNCTION TABLES
-- Now uses junction tables for multi-select matching
-- Empty junction = wildcard (matches all)
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Drop ALL existing versions of the function to recreate with new return type
-- The 7-parameter version (without container_size_id)
DROP FUNCTION IF EXISTS public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID);
-- The 8-parameter version (with container_size_id) - must drop because return type is changing
DROP FUNCTION IF EXISTS public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID, UUID);

-- Recreate with junction table support and updated specificity scoring
CREATE OR REPLACE FUNCTION public.get_matching_charge_template(
  p_lsp_account_id UUID,
  p_origin TEXT DEFAULT NULL,
  p_pol TEXT DEFAULT NULL,
  p_pod TEXT DEFAULT NULL,
  p_destination TEXT DEFAULT NULL,
  p_transport_mode public.transport_mode DEFAULT NULL,
  p_container_type_id UUID DEFAULT NULL,
  p_container_size_id UUID DEFAULT NULL
)
RETURNS TABLE (
  template_id UUID,
  template_name TEXT,
  match_score INTEGER,
  origin_match BOOLEAN,
  pol_match BOOLEAN,
  pod_match BOOLEAN,
  destination_match BOOLEAN,
  transport_mode_match BOOLEAN,
  container_type_match BOOLEAN,
  container_size_match BOOLEAN
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  WITH scored_templates AS (
    SELECT
      ct.id AS template_id,
      ct.name AS template_name,
      -- Calculate match score: each dimension match = 1 point
      -- Location dimensions (4 points max)
      (
        CASE WHEN ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin THEN 1 ELSE 0 END +
        CASE WHEN ct.pol_code IS NOT NULL AND ct.pol_code = p_pol THEN 1 ELSE 0 END +
        CASE WHEN ct.pod_code IS NOT NULL AND ct.pod_code = p_pod THEN 1 ELSE 0 END +
        CASE WHEN ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination THEN 1 ELSE 0 END +
        -- Junction dimensions (3 points max) - only count if NOT wildcard
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id) THEN 1 ELSE 0 END +
        CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id) THEN 1 ELSE 0 END
      ) AS match_score,
      -- Individual location match indicators
      (ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin) AS origin_match,
      (ct.pol_code IS NOT NULL AND ct.pol_code = p_pol) AS pol_match,
      (ct.pod_code IS NOT NULL AND ct.pod_code = p_pod) AS pod_match,
      (ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination) AS destination_match,
      -- Junction match indicators (true if wildcard OR value in list)
      (
        NOT EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id AND tm.transport_mode = p_transport_mode)
      ) AS transport_mode_match,
      (
        NOT EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id AND cty.container_type_id = p_container_type_id)
      ) AS container_type_match,
      (
        NOT EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id AND csz.container_size_id = p_container_size_id)
      ) AS container_size_match,
      ct.created_at
    FROM public.charge_templates ct
    WHERE ct.lsp_account_id = p_lsp_account_id
      AND ct.is_active = true
      -- Transport mode: empty junction (wildcard) OR value must be in junction
      AND (
        NOT EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id AND tm.transport_mode = p_transport_mode)
      )
      -- Container type: empty junction (wildcard) OR value must be in junction
      AND (
        NOT EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id AND cty.container_type_id = p_container_type_id)
      )
      -- Container size: empty junction (wildcard) OR value must be in junction
      AND (
        NOT EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id)
        OR EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id AND csz.container_size_id = p_container_size_id)
      )
      -- Location matching: template locations must match or be NULL (wildcard)
      AND (ct.origin_location_code IS NULL OR ct.origin_location_code = p_origin)
      AND (ct.pol_code IS NULL OR ct.pol_code = p_pol)
      AND (ct.pod_code IS NULL OR ct.pod_code = p_pod)
      AND (ct.destination_location_code IS NULL OR ct.destination_location_code = p_destination)
      -- At least one location must match (not all wildcards)
      AND (
        (ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin) OR
        (ct.pol_code IS NOT NULL AND ct.pol_code = p_pol) OR
        (ct.pod_code IS NOT NULL AND ct.pod_code = p_pod) OR
        (ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination)
      )
  )
  SELECT
    st.template_id,
    st.template_name,
    st.match_score,
    st.origin_match,
    st.pol_match,
    st.pod_match,
    st.destination_match,
    st.transport_mode_match,
    st.container_type_match,
    st.container_size_match
  FROM scored_templates st
  WHERE st.match_score > 0
  ORDER BY
    st.match_score DESC,
    st.created_at ASC
  LIMIT 1;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID, UUID) TO authenticated;

-- Update comment
COMMENT ON FUNCTION public.get_matching_charge_template IS 'Finds the most specific matching charge template using junction tables for multi-select. Empty junction = wildcard (matches all). Score: 4 location points + 3 junction points = max 7';
