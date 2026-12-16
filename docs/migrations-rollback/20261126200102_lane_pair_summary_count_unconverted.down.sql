-- Rollback for 20261126200102_lane_pair_summary_count_unconverted.sql
--
-- Restores calculate_lane_pair_summary() to its 20251223062341 form and drops
-- unconverted_charges_count.
--
-- WHAT YOU LOSE. The totals do not change -- they were never altered by the
-- migration this reverses. What goes is the ability to tell a complete total
-- from an incomplete one. A lane whose port-to-port total is 72.63 AUD because
-- its 2,800 USD ocean freight has no base_currency_amount will once again look
-- identical to a lane that genuinely costs 72.63, and total_charges_count will
-- report all 14 charges while the total reflects 1.
--
-- That is the state production was in from 2026-04-15 to 2026-09-07, and it is
-- why the Rates chart drew one carrier at roughly seventy times another.
--
-- Do not roll this back to "fix" a surprising count. A non-zero
-- unconverted_charges_count is the data telling you something true: the charges
-- behind that lane were never converted into the card's base currency. The fix
-- is to convert them -- recalculateRateCardExchangeRates, or the backfill --
-- not to stop counting.
--
-- Safe in both directions otherwise: no totals move, no RLS changes, and the
-- function keeps the SECURITY DEFINER it has needed since 20251223062341.

create or replace function public.calculate_lane_pair_summary(p_lane_pair_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_account_id uuid;
    v_origin_total decimal(12,2) := 0;
    v_ptp_total decimal(12,2) := 0;
    v_dest_total decimal(12,2) := 0;
    v_mgmt_total decimal(12,2) := 0;
    v_grand_total decimal(12,2) := 0;
    v_charges_count integer := 0;
    v_summary_id uuid;
begin
    select account_id into v_account_id
    from public.rate_card_lane_pairs
    where id = p_lane_pair_id;

    if v_account_id is null then
        raise exception 'Lane pair not found: %', p_lane_pair_id;
    end if;

    select
        coalesce(sum(case when charge_segment = 'ORG' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'PTP' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'DEST' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'MGMT' then base_currency_amount else 0 end), 0),
        count(*)
    into v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total, v_charges_count
    from public.rate_card_charges
    where lane_pair_id = p_lane_pair_id
      and is_active = true;

    v_grand_total := v_origin_total + v_ptp_total + v_dest_total + v_mgmt_total;

    insert into public.rate_card_summaries (
        account_id, lane_pair_id,
        origin_charges_total, ptp_charges_total,
        destination_charges_total, management_charges_total,
        grand_total_amount, total_charges_count
    ) values (
        v_account_id, p_lane_pair_id,
        v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
        v_grand_total, v_charges_count
    )
    on conflict (lane_pair_id)
    do update set
        origin_charges_total = excluded.origin_charges_total,
        ptp_charges_total = excluded.ptp_charges_total,
        destination_charges_total = excluded.destination_charges_total,
        management_charges_total = excluded.management_charges_total,
        grand_total_amount = excluded.grand_total_amount,
        total_charges_count = excluded.total_charges_count,
        last_calculated = now(),
        updated_at = now()
    returning id into v_summary_id;

    return v_summary_id;
end;
$$;

comment on function public.calculate_lane_pair_summary(uuid) is null;

grant execute on function public.calculate_lane_pair_summary(uuid) to authenticated;

-- Drop last: the function above must stop referencing the column first.
alter table public.rate_card_summaries
  drop column if exists unconverted_charges_count;
