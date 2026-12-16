-- Rollback for 20261126200103_backfill_unconverted_charge_amounts.sql
--
-- READ THIS BEFORE RUNNING ANYTHING HERE.
--
-- This is a DATA migration, not a schema one, so there is no symmetric undo.
-- The forward migration filled base_currency_amount where it was NULL. Nothing
-- in the row records that it was ever null, so "put it back" means identifying
-- the rows it touched -- and after the fact the only marker is updated_at.
--
-- You almost certainly do not want to run this. Reverting restores 3,036
-- charges to a state where every lane total containing one understates itself
-- silently: Yusen's Shanghai -> Felixstowe 20GP goes back to reading 72.63 AUD
-- port-to-port against DSV's 5,419, when it really costs about 4,065. If a
-- converted figure looks wrong, the fix is a better rate in exchange_rates and
-- a re-run, not a return to nulls.
--
-- The legitimate reasons to reverse are narrow: the exchange_rates rows used
-- were themselves wrong, or the wrong rate_date was picked for a set of cards.
-- In both cases prefer RE-RUNNING the forward migration after correcting
-- exchange_rates -- it only writes where base_currency_amount is null, so
-- correct that first by nulling just the affected rows, below, then re-run.

-- STEP 1 -- find the window. The backfill stamps updated_at = now() on every
-- row it writes, within one transaction, so they share a timestamp to the
-- second. Confirm the count matches what the migration's NOTICE reported
-- before going further.
--
--   select date_trunc('second', updated_at) as touched_at, count(*)
--   from public.rate_card_charges
--   where updated_at >= '<migration start>'::timestamptz
--     and updated_at <  '<migration end>'::timestamptz
--   group by 1 order by 1;

-- STEP 2 -- inspect what would be reverted. Never skip this: any ordinary edit
-- made in the same window would be caught by the same predicate.
--
--   select id, charge_description, charge_currency, charge_amount,
--          exchange_rate_to_base, base_currency_amount, updated_at
--   from public.rate_card_charges
--   where updated_at between '<start>' and '<end>'
--   order by updated_at;

-- STEP 3 -- revert, with the window pasted in. Deliberately left commented out
-- and without a default window, so it cannot run by being sourced.
--
--   update public.rate_card_charges
--   set base_currency_amount = null,
--       exchange_rate_to_base = null
--   where updated_at between '<start>' and '<end>';
--
-- update_summary_trigger recomputes rate_card_summaries per row, so the totals
-- and unconverted_charges_count follow automatically.

-- Nothing runs by default.
do $$
begin
  raise exception
    'Refusing to run: this rollback needs a timestamp window chosen by hand. Read the file, run steps 1 and 2, then run step 3 with the window filled in.';
end;
$$;
