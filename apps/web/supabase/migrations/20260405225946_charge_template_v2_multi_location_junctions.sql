-- =====================================================
-- CHARGE TEMPLATE V2 — PHASE 1
-- Multi-select locations via junction tables
--
-- Creates 6 junction tables for location/country dimensions,
-- backfills from existing single-column data, updates the
-- matching function with narrowness tiebreaker (EC-1 fix),
-- and recreates the charge_templates_with_usage view.
--
-- Legacy single columns (origin_location_code, pol_code,
-- pod_code, destination_location_code, origin_country_code,
-- destination_country_code) are KEPT for backward compatibility.
-- They will be removed in a later phase once all code is migrated.
-- =====================================================

-- =====================================================
-- STEP 1: Create 6 junction tables
-- =====================================================

-- Origins junction
CREATE TABLE IF NOT EXISTS public.charge_template_origins (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  location_code text not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, location_code)
);

CREATE INDEX idx_charge_template_origins_template ON public.charge_template_origins(template_id);
CREATE INDEX idx_charge_template_origins_code ON public.charge_template_origins(location_code);

alter table public.charge_template_origins enable row level security;
revoke all on public.charge_template_origins from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_origins to authenticated;
grant all on table public.charge_template_origins to service_role;

create policy charge_template_origins_read on public.charge_template_origins for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origins.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_origins_manage on public.charge_template_origins for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origins.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origins.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_origins is
  'Phase 1 multi-select: origin locations for charge templates. Empty = wildcard (matches all).';

-- POLs junction
CREATE TABLE IF NOT EXISTS public.charge_template_pols (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  port_code text not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, port_code)
);

CREATE INDEX idx_charge_template_pols_template ON public.charge_template_pols(template_id);
CREATE INDEX idx_charge_template_pols_code ON public.charge_template_pols(port_code);

alter table public.charge_template_pols enable row level security;
revoke all on public.charge_template_pols from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_pols to authenticated;
grant all on table public.charge_template_pols to service_role;

create policy charge_template_pols_read on public.charge_template_pols for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pols.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_pols_manage on public.charge_template_pols for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pols.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pols.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_pols is
  'Phase 1 multi-select: ports of loading for charge templates. Empty = wildcard (matches all).';

-- PODs junction
CREATE TABLE IF NOT EXISTS public.charge_template_pods (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  port_code text not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, port_code)
);

CREATE INDEX idx_charge_template_pods_template ON public.charge_template_pods(template_id);
CREATE INDEX idx_charge_template_pods_code ON public.charge_template_pods(port_code);

alter table public.charge_template_pods enable row level security;
revoke all on public.charge_template_pods from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_pods to authenticated;
grant all on table public.charge_template_pods to service_role;

create policy charge_template_pods_read on public.charge_template_pods for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pods.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_pods_manage on public.charge_template_pods for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pods.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_pods.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_pods is
  'Phase 1 multi-select: ports of discharge for charge templates. Empty = wildcard (matches all).';

-- Destinations junction
CREATE TABLE IF NOT EXISTS public.charge_template_destinations (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  location_code text not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, location_code)
);

CREATE INDEX idx_charge_template_destinations_template ON public.charge_template_destinations(template_id);
CREATE INDEX idx_charge_template_destinations_code ON public.charge_template_destinations(location_code);

alter table public.charge_template_destinations enable row level security;
revoke all on public.charge_template_destinations from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_destinations to authenticated;
grant all on table public.charge_template_destinations to service_role;

create policy charge_template_destinations_read on public.charge_template_destinations for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destinations.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_destinations_manage on public.charge_template_destinations for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destinations.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destinations.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_destinations is
  'Phase 1 multi-select: destination locations for charge templates. Empty = wildcard (matches all).';

-- Origin countries junction
CREATE TABLE IF NOT EXISTS public.charge_template_origin_countries (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  country_code varchar(3) references public.countries(country_code) not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, country_code)
);

CREATE INDEX idx_charge_template_origin_countries_template ON public.charge_template_origin_countries(template_id);
CREATE INDEX idx_charge_template_origin_countries_code ON public.charge_template_origin_countries(country_code);

alter table public.charge_template_origin_countries enable row level security;
revoke all on public.charge_template_origin_countries from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_origin_countries to authenticated;
grant all on table public.charge_template_origin_countries to service_role;

create policy charge_template_origin_countries_read on public.charge_template_origin_countries for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origin_countries.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_origin_countries_manage on public.charge_template_origin_countries for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origin_countries.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_origin_countries.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_origin_countries is
  'Phase 1 multi-select: origin countries for charge templates. Empty = wildcard (matches all).';

-- Destination countries junction
CREATE TABLE IF NOT EXISTS public.charge_template_destination_countries (
  id uuid unique not null default extensions.uuid_generate_v4(),
  template_id uuid references public.charge_templates(id) on delete cascade not null,
  country_code varchar(3) references public.countries(country_code) not null,
  created_at timestamptz default now() not null,
  primary key (id),
  unique (template_id, country_code)
);

CREATE INDEX idx_charge_template_destination_countries_template ON public.charge_template_destination_countries(template_id);
CREATE INDEX idx_charge_template_destination_countries_code ON public.charge_template_destination_countries(country_code);

alter table public.charge_template_destination_countries enable row level security;
revoke all on public.charge_template_destination_countries from authenticated, service_role;
grant select, insert, update, delete on table public.charge_template_destination_countries to authenticated;
grant all on table public.charge_template_destination_countries to service_role;

create policy charge_template_destination_countries_read on public.charge_template_destination_countries for select to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destination_countries.template_id
      and public.has_role_on_account(ct.lsp_account_id)
  )
);

create policy charge_template_destination_countries_manage on public.charge_template_destination_countries for all to authenticated using (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destination_countries.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
) with check (
  exists (
    select 1 from public.charge_templates ct
    where ct.id = charge_template_destination_countries.template_id
      and public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
  )
);

comment on table public.charge_template_destination_countries is
  'Phase 1 multi-select: destination countries for charge templates. Empty = wildcard (matches all).';

-- =====================================================
-- STEP 2: Enforce max 50 entries per dimension per template
-- Uses a shared trigger function across all 6 junction tables.
-- =====================================================

CREATE OR REPLACE FUNCTION public.enforce_charge_template_location_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count int;
BEGIN
  EXECUTE format('SELECT COUNT(*) FROM %I.%I WHERE template_id = $1', TG_TABLE_SCHEMA, TG_TABLE_NAME)
    INTO v_count
    USING NEW.template_id;

  IF v_count >= 50 THEN
    RAISE EXCEPTION 'Maximum of 50 entries per dimension per template exceeded in %.%',
      TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING HINT = 'Phase 1 cap — reduce the number of selected locations or split into multiple templates.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enforce_origins_cap BEFORE INSERT ON public.charge_template_origins
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();
CREATE TRIGGER enforce_pols_cap BEFORE INSERT ON public.charge_template_pols
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();
CREATE TRIGGER enforce_pods_cap BEFORE INSERT ON public.charge_template_pods
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();
CREATE TRIGGER enforce_destinations_cap BEFORE INSERT ON public.charge_template_destinations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();
CREATE TRIGGER enforce_origin_countries_cap BEFORE INSERT ON public.charge_template_origin_countries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();
CREATE TRIGGER enforce_destination_countries_cap BEFORE INSERT ON public.charge_template_destination_countries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_charge_template_location_cap();

-- =====================================================
-- STEP 3: Backfill junction tables from existing single-column data
-- =====================================================

INSERT INTO public.charge_template_origins (template_id, location_code)
SELECT id, origin_location_code FROM public.charge_templates
WHERE origin_location_code IS NOT NULL
ON CONFLICT (template_id, location_code) DO NOTHING;

INSERT INTO public.charge_template_pols (template_id, port_code)
SELECT id, pol_code FROM public.charge_templates
WHERE pol_code IS NOT NULL
ON CONFLICT (template_id, port_code) DO NOTHING;

INSERT INTO public.charge_template_pods (template_id, port_code)
SELECT id, pod_code FROM public.charge_templates
WHERE pod_code IS NOT NULL
ON CONFLICT (template_id, port_code) DO NOTHING;

INSERT INTO public.charge_template_destinations (template_id, location_code)
SELECT id, destination_location_code FROM public.charge_templates
WHERE destination_location_code IS NOT NULL
ON CONFLICT (template_id, location_code) DO NOTHING;

INSERT INTO public.charge_template_origin_countries (template_id, country_code)
SELECT id, origin_country_code FROM public.charge_templates
WHERE origin_country_code IS NOT NULL
ON CONFLICT (template_id, country_code) DO NOTHING;

INSERT INTO public.charge_template_destination_countries (template_id, country_code)
SELECT id, destination_country_code FROM public.charge_templates
WHERE destination_country_code IS NOT NULL
ON CONFLICT (template_id, country_code) DO NOTHING;

-- =====================================================
-- STEP 4: Rewrite get_matching_charge_template to use junction tables
-- Applies narrowness tiebreaker (EC-1): when match scores tie,
-- the template with fewer selections across all dimensions wins.
-- Returns arrays of matched codes for transparency.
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
  -- Resolve the country codes for each input location once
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
    -- Pre-aggregate dimension flags and counts per template to avoid repeated subqueries
    SELECT
      ct.id,
      ct.name,
      ct.lsp_account_id,
      ct.is_active,
      ct.created_at,
      -- Exact origin match
      EXISTS (SELECT 1 FROM public.charge_template_origins o WHERE o.template_id = ct.id AND o.location_code = p_origin) AS has_origin_exact,
      EXISTS (SELECT 1 FROM public.charge_template_origins o WHERE o.template_id = ct.id) AS has_origin_any,
      (SELECT COUNT(*) FROM public.charge_template_origins o WHERE o.template_id = ct.id) AS origin_count,
      -- Exact pol match
      EXISTS (SELECT 1 FROM public.charge_template_pols p WHERE p.template_id = ct.id AND p.port_code = p_pol) AS has_pol_exact,
      EXISTS (SELECT 1 FROM public.charge_template_pols p WHERE p.template_id = ct.id) AS has_pol_any,
      (SELECT COUNT(*) FROM public.charge_template_pols p WHERE p.template_id = ct.id) AS pol_count,
      -- Exact pod match
      EXISTS (SELECT 1 FROM public.charge_template_pods p WHERE p.template_id = ct.id AND p.port_code = p_pod) AS has_pod_exact,
      EXISTS (SELECT 1 FROM public.charge_template_pods p WHERE p.template_id = ct.id) AS has_pod_any,
      (SELECT COUNT(*) FROM public.charge_template_pods p WHERE p.template_id = ct.id) AS pod_count,
      -- Exact destination match
      EXISTS (SELECT 1 FROM public.charge_template_destinations d WHERE d.template_id = ct.id AND d.location_code = p_destination) AS has_destination_exact,
      EXISTS (SELECT 1 FROM public.charge_template_destinations d WHERE d.template_id = ct.id) AS has_destination_any,
      (SELECT COUNT(*) FROM public.charge_template_destinations d WHERE d.template_id = ct.id) AS destination_count,
      -- Origin country match
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id AND oc.country_code = v_origin_country) AS has_origin_country_for_origin,
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id AND oc.country_code = v_pol_country) AS has_origin_country_for_pol,
      EXISTS (SELECT 1 FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id) AS has_origin_country_any,
      (SELECT COUNT(*) FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id) AS origin_country_count,
      -- Destination country match
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id AND dc.country_code = v_destination_country) AS has_dest_country_for_dest,
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id AND dc.country_code = v_pod_country) AS has_dest_country_for_pod,
      EXISTS (SELECT 1 FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id) AS has_dest_country_any,
      (SELECT COUNT(*) FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id) AS dest_country_count,
      -- Junction dimensions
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
      td.id AS template_id,
      td.name AS template_name,
      -- Location scoring: exact = 1.0, country = 0.5, wildcard = 0.0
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
        -- Junction dimensions (3 points max) - only count if NOT wildcard
        (CASE WHEN td.has_tm_any THEN 1.0 ELSE 0.0 END) +
        (CASE WHEN td.has_ct_any THEN 1.0 ELSE 0.0 END) +
        (CASE WHEN td.has_cs_any THEN 1.0 ELSE 0.0 END)
      )::NUMERIC(5,1) AS match_score,
      -- Narrowness: sum of selections across all dimensions (lower = more specific)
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
      -- Transport mode: wildcard OR match
      (NOT td.has_tm_any OR td.has_tm_exact)
      -- Container type: wildcard OR match
      AND (NOT td.has_ct_any OR td.has_ct_exact)
      -- Container size: wildcard OR match
      AND (NOT td.has_cs_any OR td.has_cs_exact)
      -- Origin: wildcard OR exact OR country fallback
      AND (NOT td.has_origin_any OR td.has_origin_exact)
      AND (NOT td.has_pol_any OR td.has_pol_exact)
      AND (NOT td.has_pod_any OR td.has_pod_exact)
      AND (NOT td.has_destination_any OR td.has_destination_exact)
      -- Country constraints: if country is set and no exact location matches, country must match
      AND (
        NOT td.has_origin_country_any
        OR td.has_origin_exact
        OR td.has_pol_exact
        OR td.has_origin_country_for_origin
        OR td.has_origin_country_for_pol
      )
      AND (
        NOT td.has_dest_country_any
        OR td.has_destination_exact
        OR td.has_pod_exact
        OR td.has_dest_country_for_dest
        OR td.has_dest_country_for_pod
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
  SELECT
    s.template_id,
    s.template_name,
    s.match_score,
    s.origin_match,
    s.pol_match,
    s.pod_match,
    s.destination_match,
    s.transport_mode_match,
    s.container_type_match,
    s.container_size_match,
    s.origin_country_match,
    s.destination_country_match
  FROM scored s
  WHERE s.match_score > 0
  ORDER BY
    s.match_score DESC,
    s.narrowness ASC,   -- EC-1 fix: fewer selections = more specific (wins tiebreaker)
    s.created_at ASC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID, UUID) TO authenticated;

COMMENT ON FUNCTION public.get_matching_charge_template IS
  'Phase 1 multi-select matching: scores templates against a lane using junction tables. Exact=1.0, Country=0.5, Wildcard=0.0. Narrowness (fewer selections) is the tiebreaker when match scores are equal. Max location score: 4.0 + junction score: 3.0 = 7.0.';

-- =====================================================
-- STEP 5: Recreate charge_templates_with_usage view
-- Adds aggregated arrays of junction-table values for UI display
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
  -- Junction arrays for multi-select display
  (SELECT ARRAY_AGG(o.location_code ORDER BY o.location_code) FROM public.charge_template_origins o WHERE o.template_id = ct.id) as origin_codes,
  (SELECT ARRAY_AGG(p.port_code ORDER BY p.port_code) FROM public.charge_template_pols p WHERE p.template_id = ct.id) as pol_codes,
  (SELECT ARRAY_AGG(p.port_code ORDER BY p.port_code) FROM public.charge_template_pods p WHERE p.template_id = ct.id) as pod_codes,
  (SELECT ARRAY_AGG(d.location_code ORDER BY d.location_code) FROM public.charge_template_destinations d WHERE d.template_id = ct.id) as destination_codes,
  (SELECT ARRAY_AGG(oc.country_code ORDER BY oc.country_code) FROM public.charge_template_origin_countries oc WHERE oc.template_id = ct.id) as origin_country_codes,
  (SELECT ARRAY_AGG(dc.country_code ORDER BY dc.country_code) FROM public.charge_template_destination_countries dc WHERE dc.template_id = ct.id) as destination_country_codes,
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

GRANT SELECT ON public.charge_templates_with_usage TO authenticated;

COMMENT ON VIEW public.charge_templates_with_usage IS
  'Phase 1 multi-select: charge templates with junction arrays (origin_codes, pol_codes, etc.) and usage statistics.';
