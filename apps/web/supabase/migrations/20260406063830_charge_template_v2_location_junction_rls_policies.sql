-- =====================================================
-- CHARGE TEMPLATE V2 — PHASE 1 (RLS POLICIES)
-- RLS policies for the 6 location junction tables.
-- Split from main migration because policies were
-- missing when tables were applied via MCP.
-- =====================================================

-- charge_template_origins
DROP POLICY IF EXISTS charge_template_origins_read ON public.charge_template_origins;
CREATE POLICY charge_template_origins_read ON public.charge_template_origins
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origins.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_origins_manage ON public.charge_template_origins;
CREATE POLICY charge_template_origins_manage ON public.charge_template_origins
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origins.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origins.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- charge_template_pols
DROP POLICY IF EXISTS charge_template_pols_read ON public.charge_template_pols;
CREATE POLICY charge_template_pols_read ON public.charge_template_pols
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pols.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_pols_manage ON public.charge_template_pols;
CREATE POLICY charge_template_pols_manage ON public.charge_template_pols
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pols.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pols.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- charge_template_pods
DROP POLICY IF EXISTS charge_template_pods_read ON public.charge_template_pods;
CREATE POLICY charge_template_pods_read ON public.charge_template_pods
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pods.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_pods_manage ON public.charge_template_pods;
CREATE POLICY charge_template_pods_manage ON public.charge_template_pods
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pods.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_pods.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- charge_template_destinations
DROP POLICY IF EXISTS charge_template_destinations_read ON public.charge_template_destinations;
CREATE POLICY charge_template_destinations_read ON public.charge_template_destinations
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destinations.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_destinations_manage ON public.charge_template_destinations;
CREATE POLICY charge_template_destinations_manage ON public.charge_template_destinations
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destinations.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destinations.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- charge_template_origin_countries
DROP POLICY IF EXISTS charge_template_origin_countries_read ON public.charge_template_origin_countries;
CREATE POLICY charge_template_origin_countries_read ON public.charge_template_origin_countries
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origin_countries.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_origin_countries_manage ON public.charge_template_origin_countries;
CREATE POLICY charge_template_origin_countries_manage ON public.charge_template_origin_countries
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origin_countries.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_origin_countries.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- charge_template_destination_countries
DROP POLICY IF EXISTS charge_template_destination_countries_read ON public.charge_template_destination_countries;
CREATE POLICY charge_template_destination_countries_read ON public.charge_template_destination_countries
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destination_countries.template_id
        AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

DROP POLICY IF EXISTS charge_template_destination_countries_manage ON public.charge_template_destination_countries;
CREATE POLICY charge_template_destination_countries_manage ON public.charge_template_destination_countries
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destination_countries.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_destination_countries.template_id
        AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );