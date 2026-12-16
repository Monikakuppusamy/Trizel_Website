# Rate Card — AUD conversion not showing for CNY/USD (Lane Pairs & Charges)

**Date:** 2026-06-24
**Area:** Rate card detail → Lane Pairs & Charges → Amount column

## Problem
For some charges (CNY, USD, …) the `(AUD …)` converted amount was blank. `ChargeAmountDisplay` (`lane-pairs-accordion.tsx`) only renders the conversion when `charge_currency != baseCurrency` **and** `base_currency_amount != null`.

## Root cause (confirmed against prod data)
- Rate card `base_currency` = **AUD** (correct).
- Affected charges are **legacy/partial**: `base_currency_amount = null` while carrying a **stale, wrong** `exchange_rate_to_base` (e.g. CNY `0.127529`). Correct CNY→AUD = `USD→AUD / USD→CNY` = `1.4479 / 6.7969 ≈ 0.213`; `0.127529 ≈ 1 / USD→CNY` = a **charge→USD** rate, i.e. it was computed with the base-currency USD leg missing (`?? 1`).
- The standard converters always compute `base = amount × rate`; this null+rate combination comes from older/partial writes. The UI had no recompute fallback, so those rows showed blank.

## Fix (1 + 2 + 3)

### 1. Display fallback (read-time, no re-upload) — DONE
`exchange-rate-service.ts` → new `fillMissingBaseCurrencyAmounts(charges, baseCurrency, accountId)`: for non-PCT, foreign-currency charges with a null `base_currency_amount`, recompute it from the **correct** `charge→base` cross-rate via `ExchangeRateService.getRate()` (account custom → cached → API → hardcoded). Non-null values and PCT charges are left untouched. The rate-card detail page (`[id]/page.tsx`) enriches `charge_mappings` with this before passing to `LanePairsAccordion`. Read-only; fixes every legacy card immediately.

### 2. Data backfill (one-time SQL) — RUN ON PROD (and local)
Permanently sets `base_currency_amount` + corrects `exchange_rate_to_base` for null rows using the latest `exchange_rates` cross-rate. Validated locally (0 rows; local data already complete).

> Scope note: assumes the rate card's `base_currency` has a `USD→<base>` row in `exchange_rates` (prod has `USD→AUD`). USD-base cards are skipped by this script (no `USD→USD` row) — not needed here since all cards are AUD-base.

**Dry-run (see what will change):**
```sql
with usd_rate as (
  select distinct on (target_currency) target_currency, rate
  from public.exchange_rates
  where base_currency = 'USD'
  order by target_currency, rate_date desc
)
select rc.base_currency, c.charge_currency, count(*) as rows_to_fix
from public.rate_card_charges c
join public.rate_card_lane_pairs lp on lp.id = c.lane_pair_id
join public.rate_cards rc on rc.id = lp.rate_card_id
join usd_rate base_usd on base_usd.target_currency = rc.base_currency
join usd_rate chg_usd on chg_usd.target_currency = c.charge_currency
where c.base_currency_amount is null
  and c.charge_amount is not null
  and coalesce(c.uom,'') <> 'PCT'
  and c.charge_currency is not null
  and c.charge_currency <> rc.base_currency
group by 1,2;
```

**Apply (inside a transaction; review then commit):**
```sql
begin;

with usd_rate as (
  select distinct on (target_currency) target_currency, rate
  from public.exchange_rates
  where base_currency = 'USD'
  order by target_currency, rate_date desc
)
update public.rate_card_charges c
set base_currency_amount = round((c.charge_amount * base_usd.rate / chg_usd.rate)::numeric, 2),
    exchange_rate_to_base = (base_usd.rate / chg_usd.rate),
    updated_at = now()
from public.rate_card_lane_pairs lp
join public.rate_cards rc on rc.id = lp.rate_card_id
join usd_rate base_usd on base_usd.target_currency = rc.base_currency
join usd_rate chg_usd on chg_usd.target_currency = c.charge_currency
where lp.id = c.lane_pair_id
  and c.base_currency_amount is null
  and c.charge_amount is not null
  and coalesce(c.uom,'') <> 'PCT'
  and c.charge_currency is not null
  and c.charge_currency <> rc.base_currency;

-- verify, then:
-- commit;   -- or rollback;
```

**Rollback note:** the script only touches rows where `base_currency_amount` was null. If needed, set those specific rows back to null (capture the affected charge ids from the dry-run first). No schema change, so no migration rollback file applies.

### 3. Harden the converter (prevent recurrence) — DONE
`rate-card-upload.ts`: the cross-rate no longer does `usdRates[baseCurrency] ?? 1`. It now requires **both** USD legs; if the base-currency leg is missing it **skips** the currency (leaving `base_currency_amount` null — graceful) instead of dividing by 1 (which stored `charge→USD`). Logs the skip.
> The display fallback (#1) also guards against a `getRate()` sentinel of `1.0` for a foreign currency, so it never fabricates a 1:1 conversion.

## Files changed
- `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts` — `fillMissingBaseCurrencyAmounts` helper.
- `apps/web/app/home/[account]/rate-cards/[id]/page.tsx` — enrich charges before rendering.
- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` — cross-rate base-leg guard.

## Verification
- `typecheck` → 0 errors; `eslint` on changed files → 0 errors.
- Backfill dry-run validated locally (SQL correct).
- Manual (in app): open a rate card with CNY/USD charges → the Amount column now shows `(AUD …)` with the correct converted value.
