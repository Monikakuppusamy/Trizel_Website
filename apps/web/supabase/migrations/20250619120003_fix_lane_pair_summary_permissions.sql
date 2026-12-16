-- =====================================================
-- FIX LANE PAIR SUMMARY FUNCTION PERMISSIONS
-- Grants necessary permissions to authenticated users
-- =====================================================

-- Grant execute permission on the functions to authenticated users
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_summary TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_lane_pair_version TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_service_scope_requirements TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_summary_on_charge_change TO authenticated;

-- Grant execute permission on the functions to service_role (needed for admin operations)
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_summary TO service_role;
GRANT EXECUTE ON FUNCTION public.create_lane_pair_version TO service_role;
GRANT EXECUTE ON FUNCTION public.validate_service_scope_requirements TO service_role;
GRANT EXECUTE ON FUNCTION public.update_summary_on_charge_change TO service_role;

-- Ensure the functions run with the correct security context
ALTER FUNCTION public.calculate_lane_pair_summary
    SET search_path = ''
    SECURITY DEFINER;

ALTER FUNCTION public.create_lane_pair_version
    SET search_path = ''
    SECURITY DEFINER;

ALTER FUNCTION public.validate_service_scope_requirements
    SET search_path = ''
    SECURITY DEFINER;

ALTER FUNCTION public.update_summary_on_charge_change
    SET search_path = ''
    SECURITY DEFINER;


-- Add comments for documentation
COMMENT ON FUNCTION public.calculate_lane_pair_summary IS 'Calculates summary information for a lane pair. This function needs to be accessible by authenticated users.';
COMMENT ON FUNCTION public.create_lane_pair_version IS 'Creates a new version of a lane pair with updated effective dates.';
COMMENT ON FUNCTION public.validate_service_scope_requirements IS 'Validates that required location fields are present based on service scope.';
COMMENT ON FUNCTION public.update_summary_on_charge_change IS 'Updates lane pair summary when charges are modified.';
 