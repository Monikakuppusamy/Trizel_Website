-- =====================================================================================================================
-- TRZ-338 · the lane-pair summary function: executable by signed-in users only
--
-- The migrations of this step, absorbed from the legacy repository, GRANT EXECUTE on these functions to authenticated
-- and service_role but never revoke the EXECUTE that PUBLIC holds by default on a new function, so anon could call
-- them too. This revokes EXECUTE from PUBLIC and anon on each, by signature, and leaves the authenticated and
-- service_role grants as they are. It is the repository's convention for a new function (dom136, dom182). The DO
-- block at the end raises if anon can still execute any of them.
--
-- ROLLBACK: docs/migrations-rollback/20261126200199_trz338_revoke_public_execute_lane_pair_summary.down.sql
-- =====================================================================================================================

revoke execute on function public.calculate_lane_pair_summary(uuid) from public, anon;

do $$
declare
  still text;
begin
  select string_agg(sig, ', ' order by sig) into still
    from unnest(array[
    'public.calculate_lane_pair_summary(uuid)'
    ]) as t(sig)
   where pg_catalog.to_regprocedure(sig) is not null
     and pg_catalog.has_function_privilege('anon', pg_catalog.to_regprocedure(sig), 'EXECUTE');
  if still is not null then
    raise exception 'TRZ-338: anon can still execute: %', still;
  end if;
end $$;
