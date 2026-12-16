-- Fix for rate card fields and incoterms management

-- Since agreement_types is account-specific, we'll add the agreement_type_id to rate_cards if it doesn't exist
-- The rate_cards table should reference the agreement_type enum directly, not the agreement_types table

-- First, let's add the missing columns to inco_terms table for our admin UI
ALTER TABLE public.inco_terms 
ADD COLUMN IF NOT EXISTS incoterm varchar(100),
ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true,
ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT current_timestamp,
ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT current_timestamp;

-- Update existing rows to have incoterm same as incoterm_code if null
UPDATE public.inco_terms 
SET incoterm = incoterm_code 
WHERE incoterm IS NULL;

-- Make incoterm NOT NULL after populating
ALTER TABLE public.inco_terms 
ALTER COLUMN incoterm SET NOT NULL;

-- Add unique constraint on incoterm_code if not exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'inco_terms_incoterm_code_key'
    ) THEN
        ALTER TABLE public.inco_terms 
        ADD CONSTRAINT inco_terms_incoterm_code_key UNIQUE (incoterm_code);
    END IF;
END$$;

-- Insert default incoterms if they don't exist
INSERT INTO public.inco_terms (incoterm_code, incoterm, description) 
VALUES 
    ('EXW', 'Ex Works', 'Seller makes goods available at their premises'),
    ('FCA', 'Free Carrier', 'Seller delivers goods to carrier at named place'),
    ('CPT', 'Carriage Paid To', 'Seller pays for carriage to named destination'),
    ('CIP', 'Carriage and Insurance Paid To', 'Seller pays for carriage and insurance to named destination'),
    ('DAP', 'Delivered At Place', 'Seller delivers when goods are placed at disposal of buyer'),
    ('DPU', 'Delivered at Place Unloaded', 'Seller delivers and unloads at named place'),
    ('DDP', 'Delivered Duty Paid', 'Seller delivers goods cleared for import'),
    ('FAS', 'Free Alongside Ship', 'Seller delivers goods alongside ship at named port'),
    ('FOB', 'Free On Board', 'Seller delivers goods on board vessel at named port'),
    ('CFR', 'Cost and Freight', 'Seller pays costs and freight to named port'),
    ('CIF', 'Cost Insurance and Freight', 'Seller pays costs, insurance and freight to named port')
ON CONFLICT (incoterm_code) DO UPDATE SET
    incoterm = EXCLUDED.incoterm,
    description = EXCLUDED.description;

-- Enable RLS on inco_terms if not already enabled
ALTER TABLE public.inco_terms ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "inco_terms_read_all" ON public.inco_terms;
DROP POLICY IF EXISTS "inco_terms_admin_all" ON public.inco_terms;

-- Add RLS policy for reading incoterms (everyone can read)
CREATE POLICY "inco_terms_read_all" ON public.inco_terms
    FOR SELECT TO authenticated
    USING (true);

-- Add RLS policy for super admins to manage incoterms
CREATE POLICY "inco_terms_admin_all" ON public.inco_terms
    FOR ALL TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- Now let's handle the rate_cards table
-- Add agreement_type column to rate_cards if it doesn't exist (using the enum directly)
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS agreement_type public.agreement_type DEFAULT 'spot_rate';

-- Move demurrage/detention fields from rate_cards to lane_pairs if they're not already there
ALTER TABLE public.rate_card_lane_pairs 
ADD COLUMN IF NOT EXISTS demurrage_origin_days int4,
ADD COLUMN IF NOT EXISTS detention_origin_days int4,
ADD COLUMN IF NOT EXISTS demurrage_destination_days int4,
ADD COLUMN IF NOT EXISTS detention_destination_days int4;

-- Add service_type_id to lane pairs if missing
ALTER TABLE public.rate_card_lane_pairs
ADD COLUMN IF NOT EXISTS service_type_id uuid REFERENCES public.service_types(id);

-- Add incoterms_id to lane pairs if missing
ALTER TABLE public.rate_card_lane_pairs
ADD COLUMN IF NOT EXISTS incoterms_id uuid REFERENCES public.inco_terms(id);

-- Create indexes for better performance
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_rate_cards_agreement_type') THEN
        CREATE INDEX idx_rate_cards_agreement_type ON public.rate_cards(agreement_type);
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_rate_card_lane_pairs_service_type') THEN
        CREATE INDEX idx_rate_card_lane_pairs_service_type ON public.rate_card_lane_pairs(service_type_id);
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_rate_card_lane_pairs_incoterms') THEN
        CREATE INDEX idx_rate_card_lane_pairs_incoterms ON public.rate_card_lane_pairs(incoterms_id);
    END IF;
END$$;

-- Add comments
COMMENT ON COLUMN public.rate_cards.agreement_type IS 'Type of rate agreement (spot_rate, contract, tender, master_agreement)';
COMMENT ON COLUMN public.rate_card_lane_pairs.demurrage_origin_days IS 'Free demurrage days at origin';
COMMENT ON COLUMN public.rate_card_lane_pairs.detention_origin_days IS 'Free detention days at origin';
COMMENT ON COLUMN public.rate_card_lane_pairs.demurrage_destination_days IS 'Free demurrage days at destination';
COMMENT ON COLUMN public.rate_card_lane_pairs.detention_destination_days IS 'Free detention days at destination';