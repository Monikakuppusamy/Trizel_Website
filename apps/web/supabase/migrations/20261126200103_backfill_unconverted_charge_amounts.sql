/*
 * -------------------------------------------------------
 * Backfill: charges that were never converted into their card's base currency
 *
 * 3,036 active charges across 19 rate cards (2026-04-15 to 2026-09-04) carry a
 * NULL base_currency_amount. Every lane total that includes one is understating
 * itself, because calculate_lane_pair_summary() sums that column and SUM skips
 * nulls. Yusen's Shanghai -> Felixstowe 20GP reads 72.63 AUD port-to-port; the
 * 2,800 USD ocean freight on the same lane counts as zero. The real figure is
 * about 4,065, against DSV's 5,419.
 *
 * The insert bug is fixed in charge-currency-conversion.ts and the blind spot
 * in 20261126200102. This repairs the rows those two left behind.
 *
 * NOT FROM exchange_rate_to_base. The obvious move is to multiply by the rate
 * already on the row. That rate is wrong. On an AUD card, USD charges carry
 * 0.860378 -- verbatim the USD->EUR rate for 2026-09-04 -- and CNY charges
 * carry 0.128175, which is 0.860378/6.7125, a CNY->EUR cross. Only EUR, which
 * arrived without a rate and so was computed properly, holds a correct
 * EUR->AUD 1.614075. Multiplying by what is stored would turn 2,800 USD into
 * 2,409 AUD instead of 3,888 and make the error permanent and invisible.
 *
 * So every rate here is recomputed from exchange_rates, USD-pivoted, using the
 * card's OWN base currency.
 *
 * AT THE CARD'S DATE, NOT TODAY. A card effective in April is a April price.
 * Converting it at September FX would silently reprice history and put a step
 * in every trend line at the moment this migration ran. The rate chosen is the
 * latest on or before the card's effective date; where the table starts after
 * that date, the earliest available is used instead, since these pairs moved
 * ~2% across the whole period (USD/AUD 1.387-1.418) and a near-date rate beats
 * a missing one.
 *
 * WHAT IT DELIBERATELY WILL NOT TOUCH:
 *
 *   - Charges where either leg has no rate at all. Left null, and now visible
 *     through unconverted_charges_count rather than silently zero.
 *   - A cross-rate of exactly 1 between two different currencies. That is the
 *     "no rates available" sentinel elsewhere in this codebase, and converting
 *     at it would book 2,800 USD as 2,800 AUD -- a ~40% error that reads as an
 *     ordinary number.
 *   - uom = 'PCT'. A percentage charge stores the raw percentage in
 *     base_currency_amount, so an FX rate applied to it is meaningless.
 *   - Any charge that already has a base_currency_amount. Upload-time FX is
 *     left exactly as it was found.
 *
 * APPROVAL STATUS IS SAFE. check_rate_card_charges_changed() resets an approved
 * card to draft and sets is_active = false, but only when charge_amount,
 * charge_currency or charge_code_id changes. This updates neither -- only
 * base_currency_amount and exchange_rate_to_base -- so no card changes status.
 * Verified by running this migration against a copy and diffing approval_status
 * before and after; the analytics RPC filters on 'approved', so a regression
 * there would empty the Rates tab entirely.
 *
 * Summaries recompute themselves: update_summary_trigger fires AFTER UPDATE on
 * rate_card_charges.
 *
 * Idempotent. Re-running finds nothing, because every row it fixes stops
 * matching `base_currency_amount is null`.
 * -------------------------------------------------------
 */

do $$
declare
  v_candidates integer;
  v_same_currency integer;
  v_converted integer;
  v_unfixable integer;
begin
  -- `on commit drop` only fires at commit, so a second run inside the same
  -- transaction would collide with the first run's tables. Clear them first:
  -- the migration is meant to be safely re-runnable, not merely run once.
  drop table if exists _backfill_scope;
  drop table if exists _backfill_rates;

  -- Charges in scope: active, unconverted, with an amount, not a percentage.
  create temporary table _backfill_scope on commit drop as
  select
    ch.id as charge_id,
    ch.charge_amount,
    pg_catalog.upper(pg_catalog.btrim(ch.charge_currency)) as charge_currency,
    pg_catalog.upper(pg_catalog.btrim(rc.base_currency)) as base_currency,
    coalesce(rc.effective_from, rc.created_at::date) as card_date
  from public.rate_card_charges ch
    join public.rate_card_lane_pairs lp on lp.id = ch.lane_pair_id
    join public.rate_cards rc on rc.id = lp.rate_card_id
  where ch.is_active = true
    and ch.base_currency_amount is null
    and ch.charge_amount is not null
    and coalesce(pg_catalog.upper(pg_catalog.btrim(ch.uom)), '') <> 'PCT'
    and nullif(pg_catalog.btrim(rc.base_currency), '') is not null
    and nullif(pg_catalog.btrim(ch.charge_currency), '') is not null;

  select count(*) into v_candidates from _backfill_scope;

  -- Same currency: exact, no FX involved. None expected on production, but a
  -- null here would be pure loss, so it is handled rather than assumed away.
  with fixed as (
    update public.rate_card_charges ch
    set exchange_rate_to_base = 1,
        base_currency_amount = ch.charge_amount,
        updated_at = now()
    from _backfill_scope s
    where ch.id = s.charge_id
      and s.charge_currency = s.base_currency
    returning 1
  )
  select count(*) into v_same_currency from fixed;

  -- Cross-currency: USD-pivot rate for each leg, nearest the card's date,
  -- preferring on-or-before.
  create temporary table _backfill_rates on commit drop as
  select
    s.charge_id,
    s.charge_amount,
    -- The table is USD-pivoted and therefore holds no USD -> USD row, so USD
    -- has to be stated rather than looked up. Without this every USD charge
    -- falls out of the join -- 962 of the 3,036, including the ocean freight
    -- that started this.
    case when s.base_currency = 'USD' then 1 else (
      select er.rate from public.exchange_rates er
      where er.base_currency = 'USD' and er.target_currency = s.base_currency
      order by (er.rate_date <= s.card_date) desc,
               abs(er.rate_date - s.card_date)
      limit 1
    ) end as base_usd_rate,
    case when s.charge_currency = 'USD' then 1 else (
      select er.rate from public.exchange_rates er
      where er.base_currency = 'USD' and er.target_currency = s.charge_currency
      order by (er.rate_date <= s.card_date) desc,
               abs(er.rate_date - s.card_date)
      limit 1
    ) end as charge_usd_rate
  from _backfill_scope s
  where s.charge_currency <> s.base_currency;

  with fixed as (
    update public.rate_card_charges ch
    set exchange_rate_to_base = r.base_usd_rate / r.charge_usd_rate,
        base_currency_amount =
          round(ch.charge_amount * (r.base_usd_rate / r.charge_usd_rate), 2),
        updated_at = now()
    from _backfill_rates r
    where ch.id = r.charge_id
      and r.base_usd_rate is not null
      and r.charge_usd_rate is not null
      and r.charge_usd_rate <> 0
      -- Refuse the 1.0 sentinel between distinct currencies, as the
      -- application does. Better an honest null than a plausible lie.
      and r.base_usd_rate / r.charge_usd_rate <> 1
    returning 1
  )
  select count(*) into v_converted from fixed;

  v_unfixable := v_candidates - v_same_currency - v_converted;

  raise notice 'Unconverted-charge backfill: % in scope, % same-currency, % converted, % left null (no usable rate).',
    v_candidates, v_same_currency, v_converted, v_unfixable;

  if v_unfixable > 0 then
    raise notice 'The % still-null charges are now visible via rate_card_summaries.unconverted_charges_count; they need rates in exchange_rates, not a code change.',
      v_unfixable;
  end if;
end;
$$;
