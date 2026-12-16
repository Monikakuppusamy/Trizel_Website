-- =====================================================
-- ADD COUNTRY-LEVEL CHARGE TEMPLATE MATCHING
-- Adds origin_country_code and destination_country_code to charge_templates,
-- updates constraints, unique index, matching function (with fractional scoring),
-- and recreates the charge_templates_with_usage view.
-- =====================================================

-- =====================================================
-- STEP 1: Add country code columns to charge_templates
-- =====================================================

ALTER TABLE public.charge_templates
  ADD COLUMN origin_country_code VARCHAR(3) REFERENCES public.countries(country_code),
  ADD COLUMN destination_country_code VARCHAR(3) REFERENCES public.countries(country_code);

COMMENT ON COLUMN public.charge_templates.origin_country_code IS 'Origin country code (ISO alpha-3) for country-level template matching';
COMMENT ON COLUMN public.charge_templates.destination_country_code IS 'Destination country code (ISO alpha-3) for country-level template matching';

-- =====================================================
-- STEP 2: Add indexes on new country code columns
-- =====================================================

CREATE INDEX idx_charge_templates_origin_country
  ON public.charge_templates(origin_country_code)
  WHERE origin_country_code IS NOT NULL;

CREATE INDEX idx_charge_templates_destination_country
  ON public.charge_templates(destination_country_code)
  WHERE destination_country_code IS NOT NULL;

-- =====================================================
-- STEP 3: Drop and recreate at_least_one_location CHECK constraint
-- Now also accepts country codes as valid location specifiers
-- =====================================================

ALTER TABLE public.charge_templates
  DROP CONSTRAINT at_least_one_location;

ALTER TABLE public.charge_templates
  ADD CONSTRAINT at_least_one_location CHECK (
    origin_location_code IS NOT NULL OR
    pol_code IS NOT NULL OR
    pod_code IS NOT NULL OR
    destination_location_code IS NOT NULL OR
    origin_country_code IS NOT NULL OR
    destination_country_code IS NOT NULL
  );

-- =====================================================
-- STEP 4: Drop and recreate unique_location_combo index
-- Include country codes in the uniqueness expression
-- =====================================================

DROP INDEX IF EXISTS public.unique_location_combo;

CREATE UNIQUE INDEX unique_location_combo ON public.charge_templates (
  lsp_account_id,
  COALESCE(origin_location_code, ''),
  COALESCE(pol_code, ''),
  COALESCE(pod_code, ''),
  COALESCE(destination_location_code, ''),
  transport_mode,
  COALESCE(container_type_id, '00000000-0000-0000-0000-000000000000'::uuid),
  COALESCE(origin_country_code, ''),
  COALESCE(destination_country_code, '')
);

-- =====================================================
-- STEP 5: Drop and recreate get_matching_charge_template function
-- Changes: NUMERIC(5,1) match_score, country-level scoring (0.5),
-- origin_country_match/destination_country_match return columns,
-- updated filtering to accept country-level matches
-- =====================================================

-- Drop all existing overloads
DROP FUNCTION IF EXISTS public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID);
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
BEGIN
  RETURN QUERY
  WITH scored_templates AS (
    SELECT
      ct.id AS template_id,
      ct.name AS template_name,

      -- Location scoring: exact = 1.0, country = 0.5, wildcard = 0.0
      -- Origin score
      (CASE
        WHEN ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin THEN 1.0
        WHEN ct.origin_country_code IS NOT NULL AND p_origin IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code
        ) THEN 0.5
        ELSE 0.0
      END +
      -- POL score
      CASE
        WHEN ct.pol_code IS NOT NULL AND ct.pol_code = p_pol THEN 1.0
        WHEN ct.origin_country_code IS NOT NULL AND ct.pol_code IS NULL AND p_pol IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pol AND c.country_code = ct.origin_country_code
        ) THEN 0.5
        ELSE 0.0
      END +
      -- POD score
      CASE
        WHEN ct.pod_code IS NOT NULL AND ct.pod_code = p_pod THEN 1.0
        WHEN ct.destination_country_code IS NOT NULL AND ct.pod_code IS NULL AND p_pod IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pod AND c.country_code = ct.destination_country_code
        ) THEN 0.5
        ELSE 0.0
      END +
      -- Destination score
      CASE
        WHEN ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination THEN 1.0
        WHEN ct.destination_country_code IS NOT NULL AND p_destination IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_destination AND c.country_code = ct.destination_country_code
        ) THEN 0.5
        ELSE 0.0
      END +
      -- Junction dimensions (3 points max) - only count if NOT wildcard
      CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_transport_modes tm WHERE tm.template_id = ct.id) THEN 1.0 ELSE 0.0 END +
      CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_types cty WHERE cty.template_id = ct.id) THEN 1.0 ELSE 0.0 END +
      CASE WHEN EXISTS (SELECT 1 FROM public.charge_template_container_sizes csz WHERE csz.template_id = ct.id) THEN 1.0 ELSE 0.0 END
      )::NUMERIC(5,1) AS match_score,

      -- Individual exact location match indicators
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

      -- Country-level match indicators
      (
        ct.origin_country_code IS NOT NULL AND p_origin IS NOT NULL AND
        ct.origin_location_code IS NULL AND
        EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code
        )
      ) AS origin_country_match,
      (
        ct.destination_country_code IS NOT NULL AND p_destination IS NOT NULL AND
        ct.destination_location_code IS NULL AND
        EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_destination AND c.country_code = ct.destination_country_code
        )
      ) AS destination_country_match,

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
      -- Location matching: template locations must match exactly, or match at country level, or be NULL (wildcard)
      AND (
        ct.origin_location_code IS NULL
        OR ct.origin_location_code = p_origin
      )
      AND (
        ct.pol_code IS NULL
        OR ct.pol_code = p_pol
      )
      AND (
        ct.pod_code IS NULL
        OR ct.pod_code = p_pod
      )
      AND (
        ct.destination_location_code IS NULL
        OR ct.destination_location_code = p_destination
      )
      -- Country-level filtering: if template has a country code but no exact location,
      -- the input location must be in that country (or input can be NULL for wildcard)
      AND (
        ct.origin_country_code IS NULL
        OR ct.origin_location_code IS NOT NULL
        OR p_origin IS NULL
        OR EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code
        )
      )
      AND (
        ct.destination_country_code IS NULL
        OR ct.destination_location_code IS NOT NULL
        OR p_destination IS NULL
        OR EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_destination AND c.country_code = ct.destination_country_code
        )
      )
      -- POL country filtering: if template has origin_country_code but no pol_code,
      -- the input POL must be in that country
      AND (
        ct.origin_country_code IS NULL
        OR ct.pol_code IS NOT NULL
        OR p_pol IS NULL
        OR EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pol AND c.country_code = ct.origin_country_code
        )
      )
      -- POD country filtering: if template has destination_country_code but no pod_code,
      -- the input POD must be in that country
      AND (
        ct.destination_country_code IS NULL
        OR ct.pod_code IS NOT NULL
        OR p_pod IS NULL
        OR EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pod AND c.country_code = ct.destination_country_code
        )
      )
      -- At least one location dimension must have a positive score (not all wildcards)
      AND (
        -- Exact location matches
        (ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin) OR
        (ct.pol_code IS NOT NULL AND ct.pol_code = p_pol) OR
        (ct.pod_code IS NOT NULL AND ct.pod_code = p_pod) OR
        (ct.destination_location_code IS NOT NULL AND ct.destination_location_code = p_destination) OR
        -- Country-level matches (origin)
        (ct.origin_country_code IS NOT NULL AND p_origin IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code
        )) OR
        -- Country-level matches (POL via origin country)
        (ct.origin_country_code IS NOT NULL AND ct.pol_code IS NULL AND p_pol IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pol AND c.country_code = ct.origin_country_code
        )) OR
        -- Country-level matches (destination)
        (ct.destination_country_code IS NOT NULL AND p_destination IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_destination AND c.country_code = ct.destination_country_code
        )) OR
        -- Country-level matches (POD via destination country)
        (ct.destination_country_code IS NOT NULL AND ct.pod_code IS NULL AND p_pod IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.locations l
          JOIN public.countries c ON c.id = l.country_id
          WHERE l.location_code = p_pod AND c.country_code = ct.destination_country_code
        ))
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
    st.container_size_match,
    st.origin_country_match,
    st.destination_country_match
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
COMMENT ON FUNCTION public.get_matching_charge_template IS 'Finds the most specific matching charge template with country-level scoring. Exact=1.0, Country=0.5, Wildcard=0.0. Max score: 4.0 location + 3.0 junction = 7.0';

-- =====================================================
-- STEP 6: Drop and recreate charge_templates_with_usage view
-- Includes new country code columns via ct.*
-- =====================================================

DROP VIEW IF EXISTS public.charge_templates_with_usage;

CREATE OR REPLACE VIEW public.charge_templates_with_usage
WITH (security_invoker = true)
AS
SELECT
  ct.*,
  cs.size_code as container_size_code,
  cs.description as container_size_name,
  cty.container_type as container_type_name,
  -- Charge count from template_charges
  (SELECT COUNT(*) FROM public.charge_template_charges ctc WHERE ctc.template_id = ct.id) as charge_count,
  -- Usage statistics from rate_card_charges
  COUNT(DISTINCT rcc.lane_pair_id) as usage_count,
  COUNT(DISTINCT rclp.rate_card_id) as rate_card_count,
  COUNT(CASE WHEN rcc.is_template_linked THEN 1 END) as linked_count,
  COUNT(CASE WHEN NOT rcc.is_template_linked AND rcc.original_template_id = ct.id THEN 1 END) as overridden_count
FROM public.charge_templates ct
LEFT JOIN public.container_sizes cs ON cs.id = ct.container_size_id
LEFT JOIN public.container_types cty ON cty.id = ct.container_type_id
LEFT JOIN public.rate_card_charges rcc ON rcc.charge_template_id = ct.id OR rcc.original_template_id = ct.id
LEFT JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
GROUP BY ct.id, cs.size_code, cs.description, cty.container_type;

-- Grant permissions on the view
GRANT SELECT ON public.charge_templates_with_usage TO authenticated;

COMMENT ON VIEW public.charge_templates_with_usage IS 'Charge templates with usage statistics including country codes, charge count, linked/overridden counts. Uses security_invoker for RLS.';
