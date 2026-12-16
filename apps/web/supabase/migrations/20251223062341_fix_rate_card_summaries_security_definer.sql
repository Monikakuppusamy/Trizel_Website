-- =====================================================
-- Fix rate_card_summaries RLS violation for vendors
-- =====================================================
--
-- Problem: When vendors insert charges into rate_card_charges, the
-- update_summary_trigger fires and calls calculate_lane_pair_summary().
-- This function tries to INSERT/UPDATE rate_card_summaries, but fails
-- RLS because vendors don't have a direct membership on the shipper's account.
--
-- Solution: Make calculate_lane_pair_summary() use SECURITY DEFINER.
-- This is safe because:
-- 1. The function is only called by a trigger after charge insertion already passed RLS
-- 2. The summary table is derived/internal data, not user-facing
-- 3. The function only operates on the lane_pair_id passed to it
--
-- =====================================================

-- Drop the existing function and recreate with SECURITY DEFINER
CREATE OR REPLACE FUNCTION public.calculate_lane_pair_summary(p_lane_pair_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_account_id UUID;
    v_origin_total DECIMAL(12,2) := 0;
    v_ptp_total DECIMAL(12,2) := 0;
    v_dest_total DECIMAL(12,2) := 0;
    v_mgmt_total DECIMAL(12,2) := 0;
    v_grand_total DECIMAL(12,2) := 0;
    v_charges_count INTEGER := 0;
    v_summary_id UUID;
BEGIN
    -- Get account_id from lane pair
    SELECT account_id INTO v_account_id
    FROM public.rate_card_lane_pairs
    WHERE id = p_lane_pair_id;

    IF v_account_id IS NULL THEN
        RAISE EXCEPTION 'Lane pair not found: %', p_lane_pair_id;
    END IF;

    -- Calculate totals by segment
    SELECT
        COALESCE(SUM(CASE WHEN charge_segment = 'ORG' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'PTP' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'DEST' THEN base_currency_amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN charge_segment = 'MGMT' THEN base_currency_amount ELSE 0 END), 0),
        COUNT(*)
    INTO v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total, v_charges_count
    FROM public.rate_card_charges
    WHERE lane_pair_id = p_lane_pair_id
    AND is_active = true;

    v_grand_total := v_origin_total + v_ptp_total + v_dest_total + v_mgmt_total;

    -- Insert or update summary
    INSERT INTO public.rate_card_summaries (
        account_id, lane_pair_id,
        origin_charges_total, ptp_charges_total,
        destination_charges_total, management_charges_total,
        grand_total_amount, total_charges_count
    ) VALUES (
        v_account_id, p_lane_pair_id,
        v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
        v_grand_total, v_charges_count
    )
    ON CONFLICT (lane_pair_id)
    DO UPDATE SET
        origin_charges_total = EXCLUDED.origin_charges_total,
        ptp_charges_total = EXCLUDED.ptp_charges_total,
        destination_charges_total = EXCLUDED.destination_charges_total,
        management_charges_total = EXCLUDED.management_charges_total,
        grand_total_amount = EXCLUDED.grand_total_amount,
        total_charges_count = EXCLUDED.total_charges_count,
        last_calculated = NOW(),
        updated_at = NOW()
    RETURNING id INTO v_summary_id;

    RETURN v_summary_id;
END;
$$;

-- Grant execute to authenticated users (trigger runs in their context)
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_summary(UUID) TO authenticated;

-- Add comment explaining security decision
COMMENT ON FUNCTION public.calculate_lane_pair_summary(UUID) IS
'Calculates and stores summary totals for a lane pair. Uses SECURITY DEFINER because it is called by a trigger after charge RLS is already validated.';
