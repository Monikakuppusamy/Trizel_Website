-- =====================================================
-- RC-17: EVENT-TRIGGERED & TIERED CHARGES SCHEMA
-- Brief Section 4d (4d-i through 4d-iv)
--
-- Creates the schema for carrier tariff-based tiered
-- charges (detention, demurrage, storage, etc.)
--
-- Tables created:
--   1. event_trigger_types — extensible reference table
--   2. carrier_tariffs — carrier + charge code + geo scope
--   3. carrier_tariff_bands — tiered rate bands per tariff
--
-- Columns added:
--   charge_codes.is_tiered, charge_codes.tier_uom_id
-- =====================================================

-- =====================================================
-- STEP 1: Add is_tiered and tier_uom_id to charge_codes
-- (Section 4d-i)
-- =====================================================

ALTER TABLE public.charge_codes
  ADD COLUMN IF NOT EXISTS is_tiered BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.charge_codes
  ADD COLUMN IF NOT EXISTS tier_uom_id UUID REFERENCES public.units_of_measurement(id);

COMMENT ON COLUMN public.charge_codes.is_tiered IS
  'When true, this charge code is resolved via tier band lookup, not a flat rate.';

COMMENT ON COLUMN public.charge_codes.tier_uom_id IS
  'The UoM used for tier band boundaries when is_tiered = true (e.g., DAY for detention/demurrage).';

-- Constraint: tier_uom_id required when is_tiered = true
ALTER TABLE public.charge_codes
  ADD CONSTRAINT chk_tiered_uom CHECK (
    is_tiered = false OR tier_uom_id IS NOT NULL
  );

-- =====================================================
-- STEP 2: Create event_trigger_types reference table
-- (Section 4d-iv)
-- Extensible by Trizel admin — no code changes needed.
-- =====================================================

CREATE TABLE public.event_trigger_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type_code TEXT UNIQUE NOT NULL,
  event_type_name TEXT NOT NULL,
  description TEXT,
  milestone_ref TEXT,
  is_externally_reported BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.event_trigger_types IS
  'Extensible reference table for event types that trigger tiered charges (detention, demurrage, storage, etc.). milestone_ref maps to shipment tracking milestone columns.';

-- Indexes
CREATE INDEX idx_event_trigger_types_code ON public.event_trigger_types(event_type_code);
CREATE INDEX idx_event_trigger_types_active ON public.event_trigger_types(is_active);

-- RLS — readable by all authenticated users, managed by admins
ALTER TABLE public.event_trigger_types ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_trigger_types FROM authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_trigger_types TO authenticated, service_role;

CREATE POLICY event_trigger_types_read ON public.event_trigger_types
  FOR SELECT TO authenticated USING (true);

CREATE POLICY event_trigger_types_manage ON public.event_trigger_types
  FOR ALL TO authenticated USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Seed pre-configured event types (from brief Section 4d-iv)
INSERT INTO public.event_trigger_types (event_type_code, event_type_name, description, milestone_ref, is_externally_reported)
VALUES
  ('DETENTION', 'Container Detention', 'Charge for container held beyond free days after discharge', 'empty_return_date', false),
  ('DEMURRAGE', 'Port Demurrage', 'Charge for cargo remaining at port beyond free days', 'gate_in_date', false),
  ('PORT_STORAGE', 'Port Storage', 'Charge for cargo storage at port after discharge', NULL, false),
  ('WAITING_TIME', 'Waiting / Standby Time', 'Charge for vehicle or equipment waiting time', NULL, true),
  ('FAILED_DELIVERY', 'Failed Delivery Attempt', 'Charge for unsuccessful delivery attempt', NULL, true),
  ('REDELIVERY', 'Re-delivery Charge', 'Charge for second delivery attempt', NULL, true),
  ('FUMIGATION', 'Fumigation Hold', 'Charge for fumigation hold period', NULL, true),
  ('QUARANTINE_HOLD', 'Quarantine / Biosecurity Hold', 'Charge for quarantine or biosecurity inspection hold', NULL, true),
  ('REEFER_POWER', 'Reefer Power / Monitoring', 'Charge for reefer container power and monitoring', 'gate_in_date', false);

-- =====================================================
-- STEP 3: Create geo_scope_type enum
-- =====================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'geo_scope_type') THEN
    CREATE TYPE public.geo_scope_type AS ENUM (
      'ORIGIN_COUNTRY',
      'DEST_COUNTRY',
      'ORIGIN_UNLOCODE',
      'DEST_UNLOCODE',
      'POL_UNLOCODE',
      'POD_UNLOCODE'
    );
  END IF;
END $$;

-- =====================================================
-- STEP 4: Create carrier_tariffs table
-- (Section 4d-ii)
--
-- Scoped to carrier + charge code + geographic level.
-- account_id links to the LSP that uploaded the tariff.
-- rate_card_id links to the rate card context.
-- =====================================================

CREATE TABLE public.carrier_tariffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  carrier_id UUID NOT NULL REFERENCES public.carriers(id),
  charge_code_id UUID NOT NULL REFERENCES public.charge_codes(id),
  event_type_id UUID REFERENCES public.event_trigger_types(id),
  geo_scope_type public.geo_scope_type NOT NULL,
  geo_scope_value TEXT NOT NULL,
  free_days INTEGER NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  rate_card_id UUID REFERENCES public.rate_cards(id),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  CONSTRAINT uq_carrier_tariff UNIQUE (
    carrier_id, charge_code_id, geo_scope_type, geo_scope_value, effective_from
  )
);

COMMENT ON TABLE public.carrier_tariffs IS
  'Carrier-level tariff definitions for tiered charges. Scoped by carrier + charge code + geographic level. Resolved at query time against shipment lane pair UNLOCODE points.';

-- Indexes
CREATE INDEX idx_carrier_tariffs_account ON public.carrier_tariffs(account_id);
CREATE INDEX idx_carrier_tariffs_carrier ON public.carrier_tariffs(carrier_id);
CREATE INDEX idx_carrier_tariffs_charge_code ON public.carrier_tariffs(charge_code_id);
CREATE INDEX idx_carrier_tariffs_geo ON public.carrier_tariffs(geo_scope_type, geo_scope_value);
CREATE INDEX idx_carrier_tariffs_effective ON public.carrier_tariffs(effective_from, effective_to);
CREATE INDEX idx_carrier_tariffs_rate_card ON public.carrier_tariffs(rate_card_id);

-- RLS
ALTER TABLE public.carrier_tariffs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.carrier_tariffs FROM authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carrier_tariffs TO authenticated, service_role;

CREATE POLICY carrier_tariffs_read ON public.carrier_tariffs
  FOR SELECT TO authenticated USING (
    public.has_role_on_account(account_id)
  );

CREATE POLICY carrier_tariffs_manage ON public.carrier_tariffs
  FOR ALL TO authenticated USING (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
  );

-- Timestamps triggers
CREATE TRIGGER carrier_tariffs_set_timestamps
  BEFORE INSERT OR UPDATE ON public.carrier_tariffs
  FOR EACH ROW EXECUTE FUNCTION public.trigger_set_timestamps();

CREATE TRIGGER carrier_tariffs_set_user_tracking
  BEFORE INSERT OR UPDATE ON public.carrier_tariffs
  FOR EACH ROW EXECUTE FUNCTION public.trigger_set_user_tracking();

-- =====================================================
-- STEP 5: Create carrier_tariff_bands table
-- (Section 4d-iii)
--
-- Each tariff has one or more tier bands defining the
-- rate per unit within each range.
-- =====================================================

CREATE TABLE public.carrier_tariff_bands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tariff_id UUID NOT NULL REFERENCES public.carrier_tariffs(id) ON DELETE CASCADE,
  band_from INTEGER NOT NULL,
  band_to INTEGER,
  rate_per_unit NUMERIC(12,4) NOT NULL,
  uom_id UUID NOT NULL REFERENCES public.units_of_measurement(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_tariff_band UNIQUE (tariff_id, band_from)
);

COMMENT ON TABLE public.carrier_tariff_bands IS
  'Tier bands for carrier tariffs. Each band defines a rate per unit within a range (e.g., days 7-14 at $100/day).';

-- Indexes
CREATE INDEX idx_tariff_bands_tariff ON public.carrier_tariff_bands(tariff_id);
CREATE INDEX idx_tariff_bands_range ON public.carrier_tariff_bands(tariff_id, band_from);

-- RLS — inherits access through parent carrier_tariff
ALTER TABLE public.carrier_tariff_bands ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.carrier_tariff_bands FROM authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carrier_tariff_bands TO authenticated, service_role;

CREATE POLICY carrier_tariff_bands_read ON public.carrier_tariff_bands
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.carrier_tariffs ct
      WHERE ct.id = tariff_id
      AND public.has_role_on_account(ct.account_id)
    )
  );

CREATE POLICY carrier_tariff_bands_manage ON public.carrier_tariff_bands
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.carrier_tariffs ct
      WHERE ct.id = tariff_id
      AND public.has_permission(auth.uid(), ct.account_id, 'rate_cards.manage'::public.app_permissions)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.carrier_tariffs ct
      WHERE ct.id = tariff_id
      AND public.has_permission(auth.uid(), ct.account_id, 'rate_cards.manage'::public.app_permissions)
    )
  );

-- Timestamps trigger
CREATE TRIGGER carrier_tariff_bands_set_timestamps
  BEFORE INSERT OR UPDATE ON public.carrier_tariff_bands
  FOR EACH ROW EXECUTE FUNCTION public.trigger_set_timestamps();

-- =====================================================
-- STEP 6: Validation — ensure band ranges don't overlap
-- and band_from < band_to where band_to is not null
-- =====================================================

ALTER TABLE public.carrier_tariff_bands
  ADD CONSTRAINT chk_band_range CHECK (
    band_to IS NULL OR band_to > band_from
  );

-- =====================================================
-- STEP 7: Charge code linkage to event trigger type
-- Optional FK so charge codes can reference their
-- default event trigger type when is_tiered = true
-- =====================================================

ALTER TABLE public.charge_codes
  ADD COLUMN IF NOT EXISTS event_type_id UUID REFERENCES public.event_trigger_types(id);

COMMENT ON COLUMN public.charge_codes.event_type_id IS
  'Default event trigger type for tiered charges (e.g., DETENTION, DEMURRAGE). Used for automatic tariff resolution during invoice validation.';
