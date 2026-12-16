-- AT-PLTX-003 · PLT-05 reference data · volumetric divisors as tenant configuration
--
-- Implements: docs/01 §5 divisor table, stored as CONFIGURATION VALUES only.
--
-- BOUNDARY · Q-06 NOT ENCODED. This migration stores divisor VALUES. It deliberately
-- does not decide which weight (actual or volumetric) is authoritative for billing,
-- and wires nothing into any billing-weight computation. That decision belongs to
-- Broekman operations and is still open.
--
-- Note on grain: public.transport_modes already holds the 5 coarse modes
-- (air, sea, road, rail, multimodal) and is left untouched. The divisor table is
-- finer-grained (AIR_A2A / AIR_D2D / ROAD_FTL / ROAD_PTL / RAIL / SEA) because two
-- road service levels carry different divisors, so it lives in tenant_config rather
-- than being forced into the coarse reference table.

create or replace function public.seed_default_tenant_config(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rows integer;
begin
  insert into public.tenant_config (account_id, key, value)
  values
    (p_account_id, 'volumetric_divisor.AIR_A2A',  '6000'::jsonb),
    (p_account_id, 'volumetric_divisor.AIR_D2D',  '6000'::jsonb),
    (p_account_id, 'volumetric_divisor.ROAD_FTL', '5000'::jsonb),
    (p_account_id, 'volumetric_divisor.ROAD_PTL', '4000'::jsonb),
    (p_account_id, 'volumetric_divisor.RAIL',     '28000'::jsonb),
    (p_account_id, 'volumetric_divisor.SEA',      '1000000'::jsonb),
    -- RAIL is "divide by 28,000 then multiply by 4" per docs/01 §5; the multiplier
    -- is stored alongside the divisor so no caller has to hardcode the exception.
    (p_account_id, 'volumetric_multiplier.RAIL',  '4'::jsonb)
  on conflict (account_id, key) do nothing;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

comment on function public.seed_default_tenant_config(uuid) is
  'AT-PLTX-003 · seeds default volumetric divisors for one account. Idempotent. Values only: does not decide billing-weight authority (Q-06 open).';
