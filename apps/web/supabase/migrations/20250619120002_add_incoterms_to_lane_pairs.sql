-- =====================================================
-- ADD INCOTERMS TO RATE CARD LANE PAIRS
-- Adds incoterms_id foreign key to rate_card_lane_pairs table
-- =====================================================

-- Add incoterms_id column to rate_card_lane_pairs table
ALTER TABLE public.rate_card_lane_pairs
    ADD COLUMN IF NOT EXISTS incoterms_id UUID REFERENCES public.inco_terms(id);

-- Create index for the new foreign key
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_incoterms ON public.rate_card_lane_pairs(incoterms_id);

-- Add comment for documentation
COMMENT ON COLUMN public.rate_card_lane_pairs.incoterms_id IS 'Reference to incoterms (FOB, CIF, etc.) for this lane pair'; 