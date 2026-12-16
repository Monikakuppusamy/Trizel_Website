-- =====================================================
-- FIX: NULL input handling in get_matching_charge_template
-- When container_type_id, container_size_id, transport_mode, or
-- location inputs are NULL, treat as "don't filter by this" rather
-- than "doesn't match". Previously, NULL inputs caused templates
-- with specific container/transport requirements to be filtered out.
-- =====================================================

DROP FUNCTION IF EXISTS public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID, UUID);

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
  match_score NUMERIC(5,1),
  origin_match BOOLEAN,
  pol_match BOOLEAN,
  pod_match BOOLEAN,
  destination_match BOOLEAN,
  transport_mode_match BOOLEAN,
  container_type_match BOOLEAN,
  container_size_match BOOLEAN,
  origin_country_match BOOLEAN,
  destination_country_match BOOLEAN
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_origin_country text;
  v_pol_country text;
  v_pod_country text;
  v_destination_country text;
BEGIN
  SELECT c.country_code INTO v_origin_country
  FROM public.locations l JOIN public.countries c ON c.id = l.country_id
  WHERE l.location_code = p_origin LIMIT 1;

  SELECT c.country_code INTO v_pol_country
  FROM public.locations l JOIN public.countries c ON c.id = l.country_id
  WHERE l.location_code = p_pol LIMIT 1;

  SELECT c.country_code INTO v_pod_country
  FROM public.locations l JOIN public.countries c ON c.id = l.country_id
  WHERE l.location_code = p_pod LIMIT 1;

  SELECT c.country_code INTO v_destination_country
  FROM public.locations l JOIN public.countries c ON c.id = l.country_id
  WHERE l.location_code = p_destination LIMIT 1;

  RETURN QUERY
  WITH template_dims AS (
    SELECT
      ct.id, ct.name, ct.lsp_account_id, ct.is_active, ct.created_at,
      EXISTS (SELECT 1 FROM public.charge_template_origins o WHERE o.template_id = ct.id AND o.location_code = p_origin) AS has_origin_exact,
      EXISTS (SELECT 1 FROM public.charge_template_origins o WHERE o.template_id = ct.id) AS has_origin_any,
      (SELECT COUNT(*) FROM public.charge_template_origins o WHERE o.template_id = ct.id) AS origin_count,
      EXISTS (SELECT 1 FROM public.charge_template_pols p WHERE p.template_id = ct.id AND p.port_code = p_pol) AS has_pol_exact,
      EXISTS (SELECT 1 FROM public.charge_template_pols p WHERE p.template_id = ct.id) AS has_pol_any,
      (SELECT COUNT(*) FROM public.charge_template_pols p WHERE p.template_id = ct.id) AS pol_count,
      EXISTS (SELECT 1 FROM public.charge_template_pods p WHERE p.template_id = ct.id AND p.port_code = p_pod) AS has_pod_exact,
      EXISTS (SELECT 1 FROM public.charge_template_pods p WHERE p.template_id = ct.id) AS has_pod_any,
      (SELECT COUNT(*) FROM public.charge_template_pods p WHERE p.template_id = ct.id) AS pod_count,
      EXISTS (SELECT 1 FROM public.charge_template_destinations d WHERE d.template_id = ct.id AND d.location_code = p_destination) AS has_destination_exact,
      EXISTS (SELECT 1 FROM public.charge_template_destinations d WHERE d.template_id = ct.id) AS has_destination_any,
      (SELECT COUNT(*) FROM public.charge_template_destinations d WHERE d.template_id = ct.id) AS destination_count,
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id AND oc.country_code = v_origin_country) AS has_origin_country_for_origin,
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id AND oc.country_code = v_pol_country) AS has_origin_country_for_pol,
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id) AS has_origin_country_any,
      (SELECT COUNT(*) FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id) AS origin_country_count,
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id AND dc.country_code = v_destination_country) AS has_dest_country_for_dest,
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id AND dc.country_code = v_pod_country) AS has_dest_country_for_pod,
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id) AS has_dest_country_any,
      (SELECT COUNT(*) FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id) AS dest_country_count,
      EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id AND tm.transport_mode = p_transport_mode) AS has_tm_exact,
      EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id) AS has_tm_any,
      (SELECT COUNT(*) FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id) AS tm_count,
      EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id AND cty.container_type_id = p_container_type_id) AS has_ct_exact,
      EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id) AS has_ct_any,
      (SELECT COUNT(*) FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id) AS ct_count,
      EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id AND csz.container_size_id = p_container_size_id) AS has_cs_exact,
      EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id) AS has_cs_any,
      (SELECT COUNT(*) FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id) AS cs_count
    FROM public.charge_templates ct
    WHERE ct.lsp_account_id = p_lsp_account_id AND ct.is_active = true
  ),
  scored AS (
    SELECT
      td.id AS template_id, td.name AS template_name,
      (
        (CASE WHEN td.has_origin_exact THEN 1.0
              WHEN NOT td.has_origin_any AND td.has_origin_country_for_origin THEN 0.5
              ELSE 0.0 END) +
        (CASE WHEN td.has_pol_exact THEN 1.0
              WHEN NOT td.has_pol_any AND td.has_origin_country_for_pol THEN 0.5
              ELSE 0.0 END) +
        (CASE WHEN td.has_pod_exact THEN 1.0
              WHEN NOT td.has_pod_any AND td.has_dest_country_for_pod THEN 0.5
              ELSE 0.0 END) +
        (CASE WHEN td.has_destination_exact THEN 1.0
              WHEN NOT td.has_destination_any AND td.has_dest_country_for_dest THEN 0.5
              ELSE 0.0 END) +
        (CASE WHEN td.has_tm_any THEN 1.0 ELSE 0.0 END) +
        (CASE WHEN td.has_ct_any THEN 1.0 ELSE 0.0 END) +
        (CASE WHEN td.has_cs_any THEN 1.0 ELSE 0.0 END)
      )::NUMERIC(5,1) AS match_score,
      (td.origin_count + td.pol_count + td.pod_count + td.destination_count +
       td.origin_country_count + td.dest_country_count +
       td.tm_count + td.ct_count + td.cs_count) AS narrowness,
      td.has_origin_exact AS origin_match,
      td.has_pol_exact AS pol_match,
      td.has_pod_exact AS pod_match,
      td.has_destination_exact AS destination_match,
      (NOT td.has_tm_any OR td.has_tm_exact) AS transport_mode_match,
      (NOT td.has_ct_any OR td.has_ct_exact) AS container_type_match,
      (NOT td.has_cs_any OR td.has_cs_exact) AS container_size_match,
      (NOT td.has_origin_any AND (td.has_origin_country_for_origin OR td.has_origin_country_for_pol)) AS origin_country_match,
      (NOT td.has_destination_any AND (td.has_dest_country_for_dest OR td.has_dest_country_for_pod)) AS destination_country_match,
      td.created_at
    FROM template_dims td
    WHERE
      -- Transport mode: wildcard OR input is NULL OR match
      (NOT td.has_tm_any OR p_transport_mode IS NULL OR td.has_tm_exact)
      -- Container type: wildcard OR input is NULL OR match
      AND (NOT td.has_ct_any OR p_container_type_id IS NULL OR td.has_ct_exact)
      -- Container size: wildcard OR input is NULL OR match
      AND (NOT td.has_cs_any OR p_container_size_id IS NULL OR td.has_cs_exact)
      -- Origin: wildcard OR input is NULL OR exact match
      AND (NOT td.has_origin_any OR p_origin IS NULL OR td.has_origin_exact)
      -- POL: wildcard OR input is NULL OR exact match
      AND (NOT td.has_pol_any OR p_pol IS NULL OR td.has_pol_exact)
      -- POD: wildcard OR input is NULL OR exact match
      AND (NOT td.has_pod_any OR p_pod IS NULL OR td.has_pod_exact)
      -- Destination: wildcard OR input is NULL OR exact match
      AND (NOT td.has_destination_any OR p_destination IS NULL OR td.has_destination_exact)
      -- Country constraints
      AND (
        NOT td.has_origin_country_any
        OR td.has_origin_exact OR td.has_pol_exact
        OR td.has_origin_country_for_origin OR td.has_origin_country_for_pol
        OR (p_origin IS NULL AND p_pol IS NULL)
      )
      AND (
        NOT td.has_dest_country_any
        OR td.has_destination_exact OR td.has_pod_exact
        OR td.has_dest_country_for_dest OR td.has_dest_country_for_pod
        OR (p_destination IS NULL AND p_pod IS NULL)
      )
      -- At least one location dimension must contribute a positive score
      AND (
        td.has_origin_exact OR td.has_pol_exact OR td.has_pod_exact OR td.has_destination_exact
        OR (NOT td.has_origin_any AND td.has_origin_country_for_origin)
        OR (NOT td.has_pol_any AND td.has_origin_country_for_pol)
        OR (NOT td.has_pod_any AND td.has_dest_country_for_pod)
        OR (NOT td.has_destination_any AND td.has_dest_country_for_dest)
      )
  )
  SELECT s.template_id, s.template_name, s.match_score,
    s.origin_match, s.pol_match, s.pod_match, s.destination_match,
    s.transport_mode_match, s.container_type_match, s.container_size_match,
    s.origin_country_match, s.destination_country_match
  FROM scored s
  WHERE s.match_score > 0
  ORDER BY s.match_score DESC, s.narrowness ASC, s.created_at ASC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID, UUID) TO authenticated;

COMMENT ON FUNCTION public.get_matching_charge_template IS
  'Phase 1 multi-select matching with NULL-safe input handling. NULL inputs mean "don''t filter by this dimension". Scores: Exact=1.0, Country=0.5, Wildcard=0.0. Narrowness tiebreaker: fewer selections wins.';
