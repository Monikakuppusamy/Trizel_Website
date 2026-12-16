# Exchange-rate currency caching (ST-015)

How the platform decides **which currencies get exchange rates cached**, and why
the rate-comparison / display-currency dropdowns no longer show "· no rate" for
most currencies.

## Background / the bug

Two tables are involved:

| Table | Role | Source |
|---|---|---|
| `public.currencies` | the currency **catalogue** shown in dropdowns (`currency_code`, `description`) | static seed + super-admin UI (`/admin/currencies`) — **no external API** |
| `public.exchange_rates` | the actual **USD-based rates** (`base_currency='USD'`, `target_currency`, `rate`, `rate_date`, `source`) | Open Exchange Rates (OXR), via `ExchangeRateService` |

The dropdowns list **every** currency in `currencies` (≈150 on prod), but
`ExchangeRateService.fetchAndCacheRates` used to cache rates only for a hardcoded
`FREIGHT_CURRENCIES` shortlist (~20). Any currency outside that list had no rate
→ rendered "· no rate".

OXR returns **200+ currencies** in a single `latest.json` call (USD base) on every
plan — so the shortlist was an app-side limit, not an API one.

## The change

`fetchAndCacheRates` now caches rates for **every currency in the admin-managed
`currencies` table** instead of the hardcoded shortlist:

- New private `getManagedCurrencyCodes()` reads `currencies` via the admin client
  (it runs without a user session, e.g. the cron). Falls back to
  `FREIGHT_CURRENCIES` if the table can't be read or is empty, so the cache is
  never left without a set to populate.
- `getMostRecentCachedRates()` no longer uses `.limit(FREIGHT_CURRENCIES.length)`
  (which would truncate now that we cache ~150/day). It pulls newest-first with a
  generous cap and keeps only the latest date's full set.

Net effect: the cache follows the same admin-managed list the dropdown shows, so
they stay in sync. Adding a currency in `/admin/currencies` automatically makes it
start getting rates on the next fetch — no code change, no extra "store all"
job. `FREIGHT_CURRENCIES` is retained only as the safety fallback.

File: `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`.

## How "current rate" resolution still works (unchanged)

`ExchangeRateService` is cache-first with a 3-tier priority (account custom →
OXR cache/API → hardcoded fallback). Lookups read `source='openexchangerates'`
rows; the API is only called on a cache miss for the target date.

- `seed_data` rows in `exchange_rates` are **ignored** (the service filters on
  `source='openexchangerates'`); they're inert local/dev sample data.
- A new date row-set is written only when a fetch runs (on-demand cache-miss, or
  the cron if enabled).

## Operational notes

- **OXR key required.** `OPEN_EXCHANGE_RATES_APP_ID` must be set in the
  environment; without it `fetchAndCacheRates` logs and returns `null` (no write),
  and lookups degrade to the hardcoded fallback. Locally it goes in the gitignored
  `apps/web/.env.local`.
- **Daily cron is intentionally NOT enabled** (team decision, 26 Jun 2026). The
  cache-first / fetch-on-miss model covers real usage; each transaction locks in
  its own rate at its own time. Revisit only if full historical continuity
  independent of usage is required.
- **No backfill.** Caching only fills dates going forward when a fetch runs.

## Tests

`apps/web/app/home/[account]/rate-cards/_lib/server/__tests__/exchange-rate-service.test.ts`:
- caches the admin-managed currencies, not the FREIGHT shortlist (an AED-only-in-
  the-table currency gets cached; a CNY-in-FREIGHT-but-not-in-the-table currency
  does not);
- falls back to `FREIGHT_CURRENCIES` when the `currencies` table is empty;
- most-recent-cached fallback uses only the latest date (no truncation).
