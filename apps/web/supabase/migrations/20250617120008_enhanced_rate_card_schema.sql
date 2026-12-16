-- =====================================================
-- ENHANCED RATE CARD SCHEMA - FIXED VERSION
-- Based on existing InAudit schema structure
-- =====================================================

-- 1. EXCHANGE RATES TABLE (Customer-specific exchange rates)
CREATE TABLE IF NOT EXISTS public.exchange_rates (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id),
    rate_card_id UUID REFERENCES rate_cards(id), -- Optional: specific to rate card
    
    from_currency VARCHAR(3) NOT NULL,
    to_currency VARCHAR(3) NOT NULL,
    exchange_rate DECIMAL(10,6) NOT NULL,
    
    effective_date DATE NOT NULL,
    rate_source VARCHAR(100), -- e.g., 'Customer Provided', 'Bank Rate', 'Daily Rate'
    
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    
    UNIQUE(account_id, from_currency, to_currency, effective_date)
);

-- 2. RATE CARD CHARGE MAPPINGS (Links rate cards to specific charges)
CREATE TABLE IF NOT EXISTS public.rate_card_charge_mappings (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    rate_card_id UUID NOT NULL REFERENCES rate_cards(id) ON DELETE CASCADE,
    charge_code_id UUID NOT NULL REFERENCES charge_codes(id),
    
    -- Rate details
    charge_amount DECIMAL(12,2) NOT NULL,
    charge_currency VARCHAR(3) NOT NULL,
    
    -- Segment classification
    charge_segment VARCHAR(10) NOT NULL, -- ORG, PTP, DEST, MGMT
    
    -- Applicability
    container_type_id UUID REFERENCES container_types(id),
    container_size_id UUID REFERENCES container_sizes(id),
    lane_pair_id UUID REFERENCES rate_card_lane_pairs(id),
    
    -- Exchange rate info
    exchange_rate_to_base DECIMAL(10,6),
    base_currency_amount DECIMAL(12,2),
    
    is_active BOOLEAN DEFAULT true,
    sort_order INTEGER DEFAULT 0,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. RATE CARD SUMMARY TABLE (Pre-calculated totals for performance)
CREATE TABLE IF NOT EXISTS public.rate_card_summaries (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    rate_card_id UUID NOT NULL REFERENCES rate_cards(id),
    lane_pair_id UUID REFERENCES rate_card_lane_pairs(id),
    container_type_id UUID REFERENCES container_types(id),
    container_size_id UUID REFERENCES container_sizes(id),
    
    -- Segment totals in original currencies
    origin_fees_amount DECIMAL(12,2) DEFAULT 0,
    origin_fees_currency VARCHAR(3),
    
    ptp_total_amount DECIMAL(12,2) DEFAULT 0,
    ptp_total_currency VARCHAR(3),
    
    destination_total_amount DECIMAL(12,2) DEFAULT 0,
    destination_total_currency VARCHAR(3),
    
    management_fees_amount DECIMAL(12,2) DEFAULT 0,
    management_fees_currency VARCHAR(3),
    
    -- Grand total in base currency
    grand_total_amount DECIMAL(12,2) NOT NULL,
    grand_total_currency VARCHAR(3) NOT NULL,
    
    last_calculated TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(rate_card_id, lane_pair_id, container_type_id, container_size_id)
);

-- 4. INVOICE COMMENTS TABLE (Enhanced commenting system)
CREATE TABLE IF NOT EXISTS public.invoice_comments (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    line_item_id UUID REFERENCES invoice_line_items(id) ON DELETE CASCADE,
    
    comment_type VARCHAR(20) DEFAULT 'GENERAL', -- GENERAL, DISCREPANCY, RESOLUTION, APPROVAL
    comment_text TEXT NOT NULL,
    
    is_pinned BOOLEAN DEFAULT false,
    is_resolved BOOLEAN DEFAULT false,
    
    parent_comment_id UUID REFERENCES invoice_comments(id), -- For threaded comments
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 5. DISCREPANCY RESOLUTIONS TABLE (Track resolution actions)
-- Note: Table already exists from previous migration, skipping creation

-- 6. INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_exchange_rates_account_currency ON public.exchange_rates(account_id, from_currency, to_currency);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_effective_date ON public.exchange_rates(effective_date);

CREATE INDEX IF NOT EXISTS idx_rate_card_summaries_rate_card ON public.rate_card_summaries(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_summaries_lane_pair ON public.rate_card_summaries(lane_pair_id);

CREATE INDEX IF NOT EXISTS idx_charge_mappings_rate_card ON public.rate_card_charge_mappings(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_charge_mappings_segment ON public.rate_card_charge_mappings(charge_segment);
CREATE INDEX IF NOT EXISTS idx_charge_mappings_charge_code ON public.rate_card_charge_mappings(charge_code_id);

CREATE INDEX IF NOT EXISTS idx_invoice_comments_invoice ON public.invoice_comments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_comments_line_item ON public.invoice_comments(line_item_id);
CREATE INDEX IF NOT EXISTS idx_invoice_comments_type ON public.invoice_comments(comment_type);

-- Discrepancy resolution indexes (using existing table structure)
-- Note: invoice_id and status indexes already exist from previous migration

-- 7. HELPER FUNCTIONS

-- Function to calculate rate card summary
CREATE OR REPLACE FUNCTION calculate_rate_card_summary(
    p_rate_card_id UUID,
    p_lane_pair_id UUID DEFAULT NULL,
    p_container_type_id UUID DEFAULT NULL,
    p_container_size_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_summary_id UUID;
    v_origin_total DECIMAL(12,2) := 0;
    v_ptp_total DECIMAL(12,2) := 0;
    v_dest_total DECIMAL(12,2) := 0;
    v_mgmt_total DECIMAL(12,2) := 0;
    v_grand_total DECIMAL(12,2) := 0;
    v_base_currency VARCHAR(3) := 'USD';
BEGIN
    -- Calculate segment totals
    SELECT 
        COALESCE(SUM(CASE WHEN charge_segment = 'ORG' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'PTP' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'DEST' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'MGMT' THEN base_currency_amount ELSE 0 END), 0)
    INTO v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total
    FROM rate_card_charge_mappings
    WHERE rate_card_id = p_rate_card_id
    AND (p_lane_pair_id IS NULL OR lane_pair_id = p_lane_pair_id)
    AND (p_container_type_id IS NULL OR container_type_id = p_container_type_id)
    AND is_active = true;
    
    v_grand_total := v_origin_total + v_ptp_total + v_dest_total + v_mgmt_total;
    
    -- Insert or update summary
    INSERT INTO rate_card_summaries (
        rate_card_id, lane_pair_id, container_type_id, container_size_id,
        origin_fees_amount, ptp_total_amount, destination_total_amount, management_fees_amount,
        grand_total_amount, grand_total_currency
    ) VALUES (
        p_rate_card_id, p_lane_pair_id, p_container_type_id, p_container_size_id,
        v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
        v_grand_total, v_base_currency
    )
    ON CONFLICT (rate_card_id, lane_pair_id, container_type_id, container_size_id)
    DO UPDATE SET
        origin_fees_amount = EXCLUDED.origin_fees_amount,
        ptp_total_amount = EXCLUDED.ptp_total_amount,
        destination_total_amount = EXCLUDED.destination_total_amount,
        management_fees_amount = EXCLUDED.management_fees_amount,
        grand_total_amount = EXCLUDED.grand_total_amount,
        last_calculated = NOW()
    RETURNING id INTO v_summary_id;
    
    RETURN v_summary_id;
END;
$$;

-- Function to get applicable exchange rate
CREATE OR REPLACE FUNCTION get_exchange_rate(
    p_account_id UUID,
    p_from_currency VARCHAR(3),
    p_to_currency VARCHAR(3),
    p_effective_date DATE DEFAULT CURRENT_DATE
)
RETURNS DECIMAL(10,6)
LANGUAGE plpgsql
AS $$
DECLARE
    v_rate DECIMAL(10,6);
BEGIN
    -- Return 1.0 if same currency
    IF p_from_currency = p_to_currency THEN
        RETURN 1.0;
    END IF;
    
    -- Find the most recent rate before or on the effective date
    SELECT exchange_rate INTO v_rate
    FROM exchange_rates
    WHERE account_id = p_account_id
    AND from_currency = p_from_currency
    AND to_currency = p_to_currency
    AND effective_date <= p_effective_date
    AND is_active = true
    ORDER BY effective_date DESC
    LIMIT 1;
    
    -- Return the rate or NULL if not found
    RETURN v_rate;
END;
$$;

-- 8. COMMENTS
COMMENT ON TABLE public.exchange_rates IS 'Customer-specific exchange rates for multi-currency rate cards';
COMMENT ON TABLE public.rate_card_summaries IS 'Pre-calculated rate card totals by segment for performance';
COMMENT ON TABLE public.rate_card_charge_mappings IS 'Maps individual charges to rate cards with currency conversion';
COMMENT ON TABLE public.invoice_comments IS 'Enhanced commenting system for invoices and line items';
-- COMMENT ON TABLE public.discrepancy_resolutions IS 'Tracks resolution actions for invoice discrepancies'; -- Table exists from previous migration

COMMENT ON FUNCTION calculate_rate_card_summary(UUID, UUID, UUID, UUID) IS 'Calculates and stores rate card summary totals';
COMMENT ON FUNCTION get_exchange_rate(UUID, VARCHAR, VARCHAR, DATE) IS 'Gets applicable exchange rate for currency conversion';
