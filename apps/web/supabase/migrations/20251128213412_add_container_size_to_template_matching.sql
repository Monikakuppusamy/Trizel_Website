-- Update the get_matching_charge_template function to include container_size_id matching
CREATE OR REPLACE FUNCTION public.get_matching_charge_template(
  p_lsp_account_id uuid,
  p_origin text DEFAULT NULL,
  p_pol text DEFAULT NULL,
  p_pod text DEFAULT NULL,
  p_destination text DEFAULT NULL,
  p_transport_mode transport_mode DEFAULT NULL,
  p_container_type_id uuid DEFAULT NULL,
  p_container_size_id uuid DEFAULT NULL
)
RETURNS TABLE(
  template_id uuid,
  template_name text,
  match_score integer,
  origin_match boolean,
  pol_match boolean,
  pod_match boolean,
  destination_match boolean,
  container_match boolean
)
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  RETURN QUERY
  WITH scored_templates AS (
    SELECT
      ct.id AS template_id,
      ct.name AS template_name,
      -- Calculate match score: each location match = 1 point
      (
        CASE WHEN ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin THEN 1 ELSE 0 END +
        CASE WHEN ct.pol_code IS NOT NULL AND ct.pol_code = p_pol THEN 1 ELSE 0 END +
        CASE WHEN ct.pod_code IS NOT NULL AND ct.pod_code = p_pod THEN 1 ELSE 0 END +
        CASE WHEN ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination THEN 1 ELSE 0 END
      ) AS match_score,
      -- Individual match indicators
      (ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin) AS origin_match,
      (ct.pol_code IS NOT NULL AND ct.pol_code = p_pol) AS pol_match,
      (ct.pod_code IS NOT NULL AND ct.pod_code = p_pod) AS pod_match,
      (ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination) AS destination_match,
      -- Container specificity bonus (both type and size match)
      (ct.container_type_id IS NOT NULL AND ct.container_type_id = p_container_type_id) AS container_match,
      ct.created_at
    FROM public.charge_templates ct
    WHERE ct.lsp_account_id = p_lsp_account_id
      AND ct.is_active = true
      -- Transport mode must match
      AND (p_transport_mode IS NULL OR ct.transport_mode = p_transport_mode)
      -- Container type must match if template specifies one
      AND (ct.container_type_id IS NULL OR ct.container_type_id = p_container_type_id)
      -- Container size must match if template specifies one
      AND (ct.container_size_id IS NULL OR ct.container_size_id = p_container_size_id)
      -- At least one location must match
      AND (
        (ct.origin_location_code IS NULL OR ct.origin_location_code = p_origin) AND
        (ct.pol_code IS NULL OR ct.pol_code = p_pol) AND
        (ct.pod_code IS NULL OR ct.pod_code = p_pod) AND
        (ct.destination_location_code IS NULL OR ct.destination_location_code = p_destination)
      )
      -- Only consider templates where specified locations match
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
    st.container_match
  FROM scored_templates st
  WHERE st.match_score > 0
  ORDER BY
    st.match_score DESC,
    st.container_match DESC,
    st.created_at ASC
  LIMIT 1;
END;
$function$;
