-- Migration: Location-Based Charge Templates
-- Date: November 28, 2025
-- Purpose: Replace single-charge templates with location-based multi-charge templates

-- =====================================================
-- PHASE 1: Drop existing charge template objects
-- =====================================================

-- Drop views first (depend on tables)
DROP VIEW IF EXISTS public.template_update_history CASCADE;
DROP VIEW IF EXISTS public.rate_cards_with_local_modifications CASCADE;
DROP VIEW IF EXISTS public.charge_templates_with_usage CASCADE;

-- Drop triggers
DROP TRIGGER IF EXISTS mark_rate_card_modified_trigger ON public.rate_card_charges;
DROP TRIGGER IF EXISTS update_linked_charges_trigger ON public.charge_templates;
DROP TRIGGER IF EXISTS log_charge_template_changes_trigger ON public.charge_templates;
DROP TRIGGER IF EXISTS update_charge_templates_timestamp ON public.charge_templates;

-- Drop functions
DROP FUNCTION IF EXISTS public.mark_rate_card_modified() CASCADE;
DROP FUNCTION IF EXISTS public.process_template_update_batch(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.update_linked_charges_on_template_change() CASCADE;
DROP FUNCTION IF EXISTS public.log_charge_template_changes() CASCADE;
DROP FUNCTION IF EXISTS public.update_charge_template_timestamp() CASCADE;

-- Remove foreign key from rate_card_charges before dropping charge_templates
ALTER TABLE public.rate_card_charges
DROP CONSTRAINT IF EXISTS rate_card_charges_charge_template_id_fkey;

-- Drop related tables (order matters due to foreign keys)
DROP TABLE IF EXISTS public.template_update_affected_cards CASCADE;
DROP TABLE IF EXISTS public.template_update_batches CASCADE;
DROP TABLE IF EXISTS public.charge_template_changes CASCADE;
DROP TABLE IF EXISTS public.charge_templates CASCADE;

-- =====================================================
-- PHASE 2: Create new charge_templates table
-- =====================================================

CREATE TABLE public.charge_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,

  -- Location selectors (at least one required)
  origin_location_code TEXT,
  pol_code TEXT,
  pod_code TEXT,
  destination_location_code TEXT,

  -- Transport and container
  transport_mode public.transport_mode NOT NULL,
  container_type_id UUID REFERENCES public.container_types(id),
  container_size_id UUID REFERENCES public.container_sizes(id),

  -- Metadata
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),

  -- Constraint: At least one location must be specified
  CONSTRAINT at_least_one_location CHECK (
    origin_location_code IS NOT NULL OR
    pol_code IS NOT NULL OR
    pod_code IS NOT NULL OR
    destination_location_code IS NOT NULL
  )
);

-- Create unique constraint on location combination
-- Using COALESCE to handle NULL values for uniqueness
CREATE UNIQUE INDEX unique_location_combo ON public.charge_templates (
  lsp_account_id,
  COALESCE(origin_location_code, ''),
  COALESCE(pol_code, ''),
  COALESCE(pod_code, ''),
  COALESCE(destination_location_code, ''),
  transport_mode,
  COALESCE(container_type_id, '00000000-0000-0000-0000-000000000000'::uuid)
);

-- Create indexes for performance
CREATE INDEX idx_charge_templates_lsp_account ON public.charge_templates(lsp_account_id);
CREATE INDEX idx_charge_templates_transport_mode ON public.charge_templates(transport_mode);
CREATE INDEX idx_charge_templates_active ON public.charge_templates(is_active) WHERE is_active = true;
CREATE INDEX idx_charge_templates_origin ON public.charge_templates(origin_location_code) WHERE origin_location_code IS NOT NULL;
CREATE INDEX idx_charge_templates_pol ON public.charge_templates(pol_code) WHERE pol_code IS NOT NULL;
CREATE INDEX idx_charge_templates_pod ON public.charge_templates(pod_code) WHERE pod_code IS NOT NULL;
CREATE INDEX idx_charge_templates_destination ON public.charge_templates(destination_location_code) WHERE destination_location_code IS NOT NULL;

-- Enable RLS
ALTER TABLE public.charge_templates ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can view templates for their LSP account
CREATE POLICY "view_charge_templates" ON public.charge_templates
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(lsp_account_id)
  );

-- Users with appropriate permissions can manage templates
CREATE POLICY "manage_charge_templates" ON public.charge_templates
  FOR ALL
  TO authenticated
  USING (
    public.has_permission(auth.uid(), lsp_account_id, 'rate_cards.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), lsp_account_id, 'rate_cards.manage'::app_permissions)
  );

-- Function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_charge_template_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update timestamp
CREATE TRIGGER update_charge_templates_timestamp
  BEFORE UPDATE ON public.charge_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_charge_template_timestamp();

-- Add comments
COMMENT ON TABLE public.charge_templates IS 'Location-based charge templates for LSPs with multiple charges per template';
COMMENT ON COLUMN public.charge_templates.origin_location_code IS 'Origin location code for template matching';
COMMENT ON COLUMN public.charge_templates.pol_code IS 'Port of Loading code for template matching';
COMMENT ON COLUMN public.charge_templates.pod_code IS 'Port of Discharge code for template matching';
COMMENT ON COLUMN public.charge_templates.destination_location_code IS 'Destination location code for template matching';

-- =====================================================
-- PHASE 3: Create charge_template_charges table
-- =====================================================

CREATE TABLE public.charge_template_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.charge_templates(id) ON DELETE CASCADE,
  charge_code_id UUID REFERENCES public.charge_codes(id),
  uom TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0),
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indexes
CREATE INDEX idx_template_charges_template_id ON public.charge_template_charges(template_id);
CREATE INDEX idx_template_charges_charge_code_id ON public.charge_template_charges(charge_code_id);
CREATE INDEX idx_template_charges_sort_order ON public.charge_template_charges(template_id, sort_order);

-- Enable RLS (inherits from parent template through FK)
ALTER TABLE public.charge_template_charges ENABLE ROW LEVEL SECURITY;

-- RLS Policies - inherit access from parent template
CREATE POLICY "view_template_charges" ON public.charge_template_charges
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_charges.template_id
      AND public.has_role_on_account(ct.lsp_account_id)
    )
  );

CREATE POLICY "manage_template_charges" ON public.charge_template_charges
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_charges.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.charge_templates ct
      WHERE ct.id = charge_template_charges.template_id
      AND public.has_permission(auth.uid(), ct.lsp_account_id, 'rate_cards.manage'::app_permissions)
    )
  );

-- Function to update template_charges updated_at
CREATE OR REPLACE FUNCTION public.update_template_charge_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_template_charges_timestamp
  BEFORE UPDATE ON public.charge_template_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.update_template_charge_timestamp();

COMMENT ON TABLE public.charge_template_charges IS 'Charges associated with a location-based charge template';
COMMENT ON COLUMN public.charge_template_charges.sort_order IS 'Order in which charges appear in the template';

-- =====================================================
-- PHASE 4: Update rate_card_charges for template linking
-- =====================================================

-- Add original_template_id column if it doesn't exist
ALTER TABLE public.rate_card_charges
ADD COLUMN IF NOT EXISTS original_template_id UUID;

-- Re-add the charge_template_id foreign key (pointing to new table)
ALTER TABLE public.rate_card_charges
ADD CONSTRAINT rate_card_charges_charge_template_id_fkey
FOREIGN KEY (charge_template_id) REFERENCES public.charge_templates(id) ON DELETE SET NULL;

-- Add foreign key for original_template_id
ALTER TABLE public.rate_card_charges
ADD CONSTRAINT rate_card_charges_original_template_id_fkey
FOREIGN KEY (original_template_id) REFERENCES public.charge_templates(id) ON DELETE SET NULL;

-- Create index for original_template_id
CREATE INDEX IF NOT EXISTS idx_rate_card_charges_original_template
ON public.rate_card_charges(original_template_id)
WHERE original_template_id IS NOT NULL;

COMMENT ON COLUMN public.rate_card_charges.original_template_id IS 'Original template that this charge was populated from (preserved even after modification)';
COMMENT ON COLUMN public.rate_card_charges.charge_template_id IS 'Current linked template (set to NULL when charge is modified)';
COMMENT ON COLUMN public.rate_card_charges.is_template_linked IS 'Whether this charge is still following the template values';
COMMENT ON COLUMN public.rate_card_charges.template_snapshot IS 'Snapshot of template values at time of charge creation';

-- =====================================================
-- PHASE 5: Create template matching function
-- =====================================================

-- Function to find the most specific matching template for a lane pair
CREATE OR REPLACE FUNCTION public.get_matching_charge_template(
  p_lsp_account_id UUID,
  p_origin TEXT DEFAULT NULL,
  p_pol TEXT DEFAULT NULL,
  p_pod TEXT DEFAULT NULL,
  p_destination TEXT DEFAULT NULL,
  p_transport_mode public.transport_mode DEFAULT NULL,
  p_container_type_id UUID DEFAULT NULL
)
RETURNS TABLE (
  template_id UUID,
  template_name TEXT,
  match_score INTEGER,
  origin_match BOOLEAN,
  pol_match BOOLEAN,
  pod_match BOOLEAN,
  destination_match BOOLEAN,
  container_match BOOLEAN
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
      -- Container specificity bonus
      (ct.container_type_id IS NOT NULL AND ct.container_type_id = p_container_type_id) AS container_match,
      ct.created_at
    FROM public.charge_templates ct
    WHERE ct.lsp_account_id = p_lsp_account_id
      AND ct.is_active = true
      -- Transport mode must match
      AND (p_transport_mode IS NULL OR ct.transport_mode = p_transport_mode)
      -- Container type must match if template specifies one
      AND (ct.container_type_id IS NULL OR ct.container_type_id = p_container_type_id)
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
$$;

GRANT EXECUTE ON FUNCTION public.get_matching_charge_template(UUID, TEXT, TEXT, TEXT, TEXT, public.transport_mode, UUID) TO authenticated;

COMMENT ON FUNCTION public.get_matching_charge_template IS 'Finds the most specific matching charge template based on location combination and container type';

-- =====================================================
-- PHASE 6: Create view for templates with usage stats
-- =====================================================

CREATE OR REPLACE VIEW public.charge_templates_with_usage AS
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

-- Grant permissions
GRANT SELECT ON public.charge_templates_with_usage TO authenticated;

COMMENT ON VIEW public.charge_templates_with_usage IS 'Templates with usage statistics including charge count, linked/overridden counts';

-- =====================================================
-- PHASE 7: Grant necessary permissions
-- =====================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charge_template_charges TO authenticated;
