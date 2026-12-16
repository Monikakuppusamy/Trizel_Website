-- Rollback of 20261126200199: give PUBLIC back the EXECUTE it holds by default on these functions.
grant execute on function public.calculate_lane_pair_summary(uuid) to public;
