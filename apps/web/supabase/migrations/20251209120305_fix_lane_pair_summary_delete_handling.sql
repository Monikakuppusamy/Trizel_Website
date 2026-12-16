-- Fix lane pair summary calculation to handle delete operations gracefully
-- The issue: When deleting charges, the trigger tries to calculate summary for the lane pair,
-- but if the lane pair is being deleted in the same transaction, it fails.
--
-- Solution: Make the function handle missing lane pairs gracefully (just skip the summary update)

CREATE OR REPLACE FUNCTION public.calculate_lane_pair_summary(p_lane_pair_id UUID)
RETURNS UUID
LANGUAGE plpgsql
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

    -- If lane pair not found, just return NULL (this can happen during cascading deletes)
    IF v_account_id IS NULL THEN
        RETURN NULL;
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

-- Also update the trigger function to handle the case better
CREATE OR REPLACE FUNCTION public.update_summary_on_charge_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Update summary for the affected lane pair
    IF TG_OP = 'DELETE' THEN
        -- Only try to update summary if the lane pair still exists
        IF EXISTS (SELECT 1 FROM public.rate_card_lane_pairs WHERE id = OLD.lane_pair_id) THEN
            PERFORM public.calculate_lane_pair_summary(OLD.lane_pair_id);
        END IF;
        RETURN OLD;
    ELSE
        PERFORM public.calculate_lane_pair_summary(NEW.lane_pair_id);
        RETURN NEW;
    END IF;
END;
$$;
