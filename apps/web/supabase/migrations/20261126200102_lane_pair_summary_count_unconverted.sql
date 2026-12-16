/*
 * -------------------------------------------------------
 * Fix: a lane total that silently omitted half its charges
 *
 * calculate_lane_pair_summary() computes every total as
 *
 *     SUM(CASE WHEN charge_segment = 'PTP' THEN base_currency_amount ELSE 0 END)
 *
 * base_currency_amount is NULLABLE, and SUM ignores nulls. So a charge that was
 * never converted into the card's base currency contributes nothing, and the
 * total comes back looking like a complete answer.
 *
 * On production 3,036 charges across 19 rate cards were in exactly that state.
 * The worst case: Yusen's Shanghai -> Felixstowe 20GP reported a port-to-port
 * total of 72.63 AUD. That figure is one port security fee. The 2,800 USD ocean
 * freight on the same lane contributed zero. DSV, whose charges were all
 * converted, read 5,419 on the same lane -- so the Rates chart showed one
 * carrier at roughly seventy times another, and the cheaper-looking one was
 * actually the DEARER of the two once you convert it properly (~4,065).
 *
 * The insert bug that produced those nulls is fixed separately, in
 * charge-currency-conversion.ts. This migration is about why nobody noticed for
 * five months.
 *
 * NOTHING SIGNALLED THE OMISSION. total_charges_count counts every active
 * charge on the lane -- it said 14 while the total included 1. A reader
 * comparing the two had no way to tell them apart, and every consumer of
 * rate_card_summaries inherited the same blind spot.
 *
 * So this adds unconverted_charges_count: how many active charges were left OUT
 * of these totals. Zero means the totals are complete. Anything else means they
 * are a floor, not a price, and should be labelled or withheld rather than
 * compared against a complete one.
 *
 * Only a charge WITH an amount can be left out of a total. charge_amount is
 * NOT NULL today, so every stored charge has one and the filter below changes
 * nothing now. It states the rule anyway (charge_amount is not null and
 * base_currency_amount is null): a charge without an amount has nothing to
 * convert, so if the column ever allows one it must not be reported as a
 * missing conversion.
 *
 * WHY NOT JUST COALESCE THE NULLS AWAY. The obvious repair is
 * coalesce(base_currency_amount, charge_amount * exchange_rate_to_base). It is
 * wrong twice over here. exchange_rate_to_base on the affected rows is itself
 * bad -- USD charges on an AUD card carry 0.860378, which is the USD->EUR rate
 * -- so it would bake a ~40% error into the data. And where no rate exists at
 * all the fallback degenerates to multiplying by 1, dropping 2,800 USD into an
 * AUD total as 2,800. A total that is visibly incomplete is worth more than one
 * that is quietly wrong.
 *
 * The totals themselves are therefore unchanged. Only the honesty about them.
 * -------------------------------------------------------
 */

alter table public.rate_card_summaries
  add column if not exists unconverted_charges_count integer not null default 0;

comment on column public.rate_card_summaries.unconverted_charges_count is
  'Active charges on this lane pair that have a charge_amount but are EXCLUDED from the totals above because they have no base_currency_amount. A charge with no amount has nothing to convert and is not counted (charge_amount is NOT NULL today, so none exists). 0 means the totals are complete. Greater than 0 means they are a floor -- the lane costs at least this, and the missing charges are unknown in base currency -- so they must not be compared against a complete total without saying so.';

-- Recompute for every existing lane pair. Derived data, so this is maintenance
-- of a cache rather than seeded content: the same number the trigger would
-- produce, just without waiting for each lane's next charge edit.
update public.rate_card_summaries s
set unconverted_charges_count = coalesce(c.cnt, 0)
from (
  select lane_pair_id, count(*)::integer as cnt
  from public.rate_card_charges
  where is_active = true
    and charge_amount is not null
    and base_currency_amount is null
  group by lane_pair_id
) c
where c.lane_pair_id = s.lane_pair_id
  and s.unconverted_charges_count is distinct from c.cnt;

-- Unchanged from 20251223062341 apart from the new count: still SECURITY
-- DEFINER, for the reason that migration gives -- a vendor inserting a charge
-- has passed RLS on rate_card_charges but has no membership on the shipper's
-- account, so the trigger's write to this derived table would otherwise fail.
-- The function still only ever touches the single lane pair it is handed.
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
    v_unconverted_count integer := 0;
    v_summary_id uuid;
begin
    -- Get account_id from lane pair
    select account_id into v_account_id
    from public.rate_card_lane_pairs
    where id = p_lane_pair_id;

    if v_account_id is null then
        raise exception 'Lane pair not found: %', p_lane_pair_id;
    end if;

    -- Totals by segment, plus a count of what they leave out. The four SUMs
    -- skip nulls; v_unconverted_count is how many priced charges they skipped,
    -- so the two are read together or not at all. A charge with no amount has
    -- nothing to skip and is not counted (charge_amount is NOT NULL today).
    select
        coalesce(sum(case when charge_segment = 'ORG' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'PTP' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'DEST' then base_currency_amount else 0 end), 0),
        coalesce(sum(case when charge_segment = 'MGMT' then base_currency_amount else 0 end), 0),
        count(*),
        count(*) filter (where charge_amount is not null and base_currency_amount is null)
    into v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
         v_charges_count, v_unconverted_count
    from public.rate_card_charges
    where lane_pair_id = p_lane_pair_id
      and is_active = true;

    v_grand_total := v_origin_total + v_ptp_total + v_dest_total + v_mgmt_total;

    insert into public.rate_card_summaries (
        account_id, lane_pair_id,
        origin_charges_total, ptp_charges_total,
        destination_charges_total, management_charges_total,
        grand_total_amount, total_charges_count, unconverted_charges_count
    ) values (
        v_account_id, p_lane_pair_id,
        v_origin_total, v_ptp_total, v_dest_total, v_mgmt_total,
        v_grand_total, v_charges_count, v_unconverted_count
    )
    on conflict (lane_pair_id)
    do update set
        origin_charges_total = excluded.origin_charges_total,
        ptp_charges_total = excluded.ptp_charges_total,
        destination_charges_total = excluded.destination_charges_total,
        management_charges_total = excluded.management_charges_total,
        grand_total_amount = excluded.grand_total_amount,
        total_charges_count = excluded.total_charges_count,
        unconverted_charges_count = excluded.unconverted_charges_count,
        last_calculated = now(),
        updated_at = now()
    returning id into v_summary_id;

    return v_summary_id;
end;
$$;

comment on function public.calculate_lane_pair_summary(uuid) is
  'Recomputes the cached totals for one lane pair. The segment SUMs skip charges with a null base_currency_amount, so unconverted_charges_count reports how many charges with an amount were skipped -- read the two together: a total with a non-zero count is a floor, not a price.';

grant execute on function public.calculate_lane_pair_summary(uuid) to authenticated;
