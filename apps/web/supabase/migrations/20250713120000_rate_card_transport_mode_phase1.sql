-- =====================================================
-- Rate Card Transport Mode Enhancement - Phase 1
-- Date: July 13, 2025
-- 
-- This migration:
-- 1. Adds transport mode to rate cards
-- 2. Creates container type mappings
-- 3. Removes rate card level validity
-- 4. Prepares for spot rate support
-- =====================================================

-- =====================================================
-- Step 1: Add transport mode to rate cards
-- =====================================================

-- Add transport_mode_id to rate_cards (nullable initially for existing data)
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS transport_mode_id UUID REFERENCES public.transport_modes(id);

-- Add index for performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_transport_mode 
ON public.rate_cards(transport_mode_id);

-- Update existing rate cards to have a default transport mode (Sea)
UPDATE public.rate_cards rc
SET transport_mode_id = (SELECT id FROM public.transport_modes WHERE transport_mode = 'sea' LIMIT 1)
WHERE rc.transport_mode_id IS NULL;

-- Now make it required for future rate cards
-- ALTER TABLE public.rate_cards ALTER COLUMN transport_mode_id SET NOT NULL;

-- =====================================================
-- Step 2: Create weight breaks for air freight
-- =====================================================

-- Create weight breaks table
CREATE TABLE IF NOT EXISTS public.weight_breaks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    break_name VARCHAR(50) NOT NULL,
    weight_kg DECIMAL(10,2),
    display_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Note: Weight breaks data will be inserted via seed.sql

-- Enable RLS
ALTER TABLE public.weight_breaks ENABLE ROW LEVEL SECURITY;

-- Grant permissions
GRANT SELECT ON public.weight_breaks TO authenticated, service_role;

-- Create read policy (global reference data)
CREATE POLICY "weight_breaks_read" ON public.weight_breaks 
FOR SELECT TO authenticated USING (true);

-- =====================================================
-- Step 3: Create transport mode to container mappings
-- =====================================================

-- Create mapping table
CREATE TABLE IF NOT EXISTS public.transport_mode_container_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_mode_id UUID REFERENCES public.transport_modes(id) NOT NULL,
    container_type VARCHAR(50) NOT NULL,
    container_sizes UUID[] DEFAULT '{}',
    weight_breaks UUID[] DEFAULT '{}',
    requires_size_selection BOOLEAN DEFAULT true,
    display_order INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(transport_mode_id, container_type)
);

-- Enable RLS
ALTER TABLE public.transport_mode_container_mappings ENABLE ROW LEVEL SECURITY;

-- Grant permissions
GRANT SELECT ON public.transport_mode_container_mappings TO authenticated, service_role;

-- Create read policy (global reference data)
CREATE POLICY "transport_mode_container_mappings_read" ON public.transport_mode_container_mappings 
FOR SELECT TO authenticated USING (true);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_transport_mode_container_mappings_mode 
ON public.transport_mode_container_mappings(transport_mode_id);

-- =====================================================
-- Step 4: Container mappings will be handled by seed data
-- =====================================================

-- Note: Transport mode to container mappings are inserted via seed.sql
-- to avoid putting reference data in migrations

-- =====================================================
-- Step 5: Remove rate card validity (move to lane pairs)
-- =====================================================

-- Check if valid_from and valid_to columns exist
DO $$
BEGIN
    -- Only update if the columns still exist
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'rate_cards' 
        AND column_name IN ('valid_from', 'valid_to')
    ) THEN
        -- First ensure all lane pairs have validity dates from their parent rate cards
        UPDATE public.rate_card_lane_pairs lp
        SET 
            lane_valid_from = COALESCE(lp.lane_valid_from, rc.valid_from, CURRENT_DATE),
            lane_valid_to = COALESCE(lp.lane_valid_to, rc.valid_to, CURRENT_DATE + INTERVAL '1 year')
        FROM public.rate_cards rc
        WHERE lp.rate_card_id = rc.id
          AND (lp.lane_valid_from IS NULL OR lp.lane_valid_to IS NULL);
          
        -- Now we can safely remove rate card level validity
        ALTER TABLE public.rate_cards 
        DROP COLUMN IF EXISTS valid_from,
        DROP COLUMN IF EXISTS valid_to;
    END IF;
    
    -- Ensure lane pairs without validity get default values
    UPDATE public.rate_card_lane_pairs
    SET 
        lane_valid_from = COALESCE(lane_valid_from, CURRENT_DATE),
        lane_valid_to = COALESCE(lane_valid_to, CURRENT_DATE + INTERVAL '1 year')
    WHERE lane_valid_from IS NULL OR lane_valid_to IS NULL;
END $$;

-- Make lane validity required (only if not already)
DO $$
BEGIN
    -- Check if columns are already NOT NULL
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'rate_card_lane_pairs'
        AND column_name = 'lane_valid_from'
        AND is_nullable = 'YES'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ALTER COLUMN lane_valid_from SET NOT NULL;
    END IF;
    
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = 'rate_card_lane_pairs'
        AND column_name = 'lane_valid_to'
        AND is_nullable = 'YES'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ALTER COLUMN lane_valid_to SET NOT NULL;
    END IF;
END $$;

-- =====================================================
-- Step 6: Prepare for spot rates (Phase 2)
-- =====================================================

-- Add fields for spot rate support (but don't use them yet)
ALTER TABLE public.rate_card_lane_pairs 
ADD COLUMN IF NOT EXISTS lane_type VARCHAR(20) DEFAULT 'regular' 
    CHECK (lane_type IN ('regular', 'spot')),
ADD COLUMN IF NOT EXISTS customer_account_id UUID REFERENCES public.accounts(id),
ADD COLUMN IF NOT EXISTS spot_reference VARCHAR(100),
ADD COLUMN IF NOT EXISTS spot_notes TEXT;

-- Create index for future spot rate lookups
CREATE INDEX IF NOT EXISTS idx_lane_pairs_spot_lookup 
ON public.rate_card_lane_pairs(customer_account_id, lane_type, lane_valid_from, lane_valid_to)
WHERE lane_type = 'spot';

-- =====================================================
-- Step 7: Fix charge codes - add helper columns
-- =====================================================

-- Add fields for better charge code management
ALTER TABLE public.charge_codes
ADD COLUMN IF NOT EXISTS is_standard BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS applicable_modes UUID[] DEFAULT '{}',
ADD COLUMN IF NOT EXISTS display_order INTEGER DEFAULT 999;

-- Update some common charge codes as standard
UPDATE public.charge_codes
SET is_standard = true, display_order = charge_code
WHERE charge_code IN (
    2001, -- Basic Ocean Freight
    2002, -- Container Seal Charge
    2003, -- CAF (Currency Adjustment Factor)
    2004, -- BAF (Bunker Adjustment Factor)
    3001, -- Terminal Handling Charge (THC)
    3002, -- Import Documentation
    4001  -- Delivery Charge
);

-- =====================================================
-- Step 8: Create helper functions
-- =====================================================

-- Function to get container options for a transport mode
CREATE OR REPLACE FUNCTION public.get_transport_mode_container_options(p_transport_mode_id UUID)
RETURNS TABLE (
    container_type VARCHAR(50),
    requires_size BOOLEAN,
    container_sizes JSONB,
    weight_breaks JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        tm.container_type,
        tm.requires_size_selection,
        CASE 
            WHEN ARRAY_LENGTH(tm.container_sizes, 1) > 0 THEN
                (SELECT JSONB_AGG(JSONB_BUILD_OBJECT(
                    'id', cs.id,
                    'code', cs.size_code,
                    'description', cs.description
                ) ORDER BY cs.size_code)
                FROM UNNEST(tm.container_sizes) AS size_id
                JOIN public.container_sizes cs ON cs.id = size_id)
            ELSE NULL::JSONB
        END AS container_sizes,
        CASE 
            WHEN ARRAY_LENGTH(tm.weight_breaks, 1) > 0 THEN
                (SELECT JSONB_AGG(JSONB_BUILD_OBJECT(
                    'id', wb.id,
                    'name', wb.break_name,
                    'weight_kg', wb.weight_kg
                ) ORDER BY wb.display_order)
                FROM UNNEST(tm.weight_breaks) AS break_id
                JOIN public.weight_breaks wb ON wb.id = break_id)
            ELSE NULL::JSONB
        END AS weight_breaks
    FROM public.transport_mode_container_mappings tm
    WHERE tm.transport_mode_id = p_transport_mode_id
    ORDER BY tm.display_order;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_transport_mode_container_options(UUID) TO authenticated;

-- =====================================================
-- Step 9: Update triggers and constraints
-- =====================================================

-- Add trigger to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Add update triggers
CREATE TRIGGER update_weight_breaks_updated_at BEFORE UPDATE ON public.weight_breaks
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_transport_mode_container_mappings_updated_at 
BEFORE UPDATE ON public.transport_mode_container_mappings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================
-- Comments for documentation
-- =====================================================

COMMENT ON COLUMN public.rate_cards.transport_mode_id IS 'Transport mode for this rate card (air, sea, road, rail, multimodal)';
COMMENT ON TABLE public.weight_breaks IS 'Weight break points for air freight pricing';
COMMENT ON TABLE public.transport_mode_container_mappings IS 'Maps transport modes to available container types and sizes';
COMMENT ON COLUMN public.rate_card_lane_pairs.lane_type IS 'Type of lane: regular or spot (customer-specific temporary rate)';
COMMENT ON COLUMN public.rate_card_lane_pairs.customer_account_id IS 'For spot rates: specific customer this rate applies to';

-- =====================================================
-- Success message
-- =====================================================
DO $$
BEGIN
    RAISE NOTICE 'Rate Card Transport Mode Phase 1 migration completed successfully';
END $$;