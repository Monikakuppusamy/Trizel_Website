# Specification: Rate Card Base Currency + Dynamic Exchange Rates

## Goal
Enable multi-currency rate cards to display normalized totals in a single base currency by populating existing exchange rate columns during CSV upload and showing converted amounts everywhere rates appear, using cached daily exchange rates from Open Exchange Rates API.

## User Stories
- As a shipper, I want to see all rate card charges converted to my base currency so that I can understand the true cost of a lane regardless of which currencies the individual charges are quoted in.
- As a logistics manager, I want to compare rate cards from different vendors in a single currency so that I can make accurate apples-to-apples cost comparisons.
- As a rate card viewer, I want to toggle between upload-time rates and current live rates so that I can assess how currency movements have affected my costs since the rate card was created.

## Specific Requirements

**Exchange Rates Database Table**
- Create `exchange_rates` table via migration with columns: `id` (uuid PK), `base_currency` (varchar 3), `target_currency` (varchar 3), `rate` (decimal 10,6), `rate_date` (date), `source` (varchar, default 'openexchangerates'), `created_at`, `updated_at`
- Add unique constraint on `(base_currency, target_currency, rate_date, source)` to prevent duplicate entries
- Enable RLS: authenticated users can SELECT; only service_role can INSERT/UPDATE (exchange rates are global, non-account-scoped data)
- Add indexes on `(base_currency, target_currency, rate_date)` for fast lookups
- No foreign keys to accounts since exchange rates are shared across all tenants

**Exchange Rate Server Service**
- Create `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts` as the core service
- Fetch from Open Exchange Rates API (`https://openexchangerates.org/api/latest.json?app_id=...`); free tier returns USD-based rates only
- Implement cross-rate calculation for non-USD pairs: `CNY->AUD = USD_AUD / USD_CNY` (divide target by source when both are expressed as USD-to-X)
- Cache results in `exchange_rates` table; check for today's rates before making API calls
- Auto-fetch if no cached rates exist for the current date when a rate is requested
- Handle API failures gracefully: fall back to most recent cached rates and log a warning
- Use `OPEN_EXCHANGE_RATES_APP_ID` server-only env var (no `NEXT_PUBLIC_` prefix)

**Cron API Route for Daily Refresh**
- Create `apps/web/app/api/cron/refresh-exchange-rates/route.ts` as a GET endpoint
- Follow existing cron pattern: verify `CRON_SECRET` authorization header, use structured logging via `getLogger()`
- Use `getSupabaseServerAdminClient()` to write rates (bypasses RLS for INSERT)
- Fetch latest rates from OXR and upsert into `exchange_rates` for all major freight currencies (USD, AUD, CNY, EUR, GBP, NZD, JPY, SGD, HKD, INR, THB, KRW, TWD, MYR, IDR, PHP, VND)
- Runs daily; at ~30 requests/month leaves 970 of the 1,000 free-tier API calls available

**Client-Facing Exchange Rate Lookup API**
- Create `apps/web/app/api/exchange-rates/route.ts` as a GET endpoint
- Accept query params: `base` (base currency code) and `currencies` (comma-separated target codes)
- Return JSON with rate pairs and the `rate_date` they were cached
- Use standard Supabase server client (RLS-protected SELECT); authenticate via session
- If no rates cached for today, trigger a fetch-and-cache before responding

**CSV Upload Flow Enhancement**
- Modify `createRateCardsInDatabase()` in `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` at the charge insertion block (~line 1868)
- After building `chargeData`, look up the exchange rate from `charge_currency` to `base_currency` using the exchange rate service
- If `charge_currency === base_currency`: set `exchange_rate_to_base = 1.0` and `base_currency_amount = charge_amount`
- If currencies differ: fetch the cached rate, set `exchange_rate_to_base` to the conversion factor, set `base_currency_amount = charge_amount * exchange_rate_to_base`
- If exchange rate lookup fails (API down, no cached rates), still insert the charge but leave `exchange_rate_to_base` as default 1.0 and `base_currency_amount` as NULL; log a warning

**Rate Card Detail Page Updates**
- In `apps/web/app/home/[account]/rate-cards/[id]/page.tsx`, pass `baseCurrency` from `rate_card.base_currency` down to `RateCardSummarySection` and `LanePairsAccordion`
- Add an "Exchange Rates" info card (modeled on the invoice `ExchangeRateSummary` component) when multi-currency is detected (i.e., any charge has `charge_currency !== base_currency`)
- Add a client-side toggle switch at the top of the summary tab: "Upload Time Rates" (default, uses stored `exchange_rate_to_base`) vs "Current Rates" (fetches live rates from `/api/exchange-rates`)

**Rate Card Summary Section Fix and Enhancement**
- Fix the current bug in `rate-card-summary-section.tsx` where `calculateTotalsBySegment` sums `charge_amount` across different currencies, producing incorrect totals
- Change totals to use `base_currency_amount ?? charge_amount` so amounts are normalized to base currency
- Add a per-currency subtotals section when multi-currency charges are detected, showing native amounts grouped by currency
- Add an "Exchange Rates Used" section below the cost summary showing each currency pair and its rate

**Lane Pairs Accordion Currency Display**
- In `lane-pairs-accordion.tsx`, update the charge amount cell (currently `{charge.charge_currency || 'USD'} {charge.charge_amount?.toFixed(2)}`)
- When `charge.charge_currency !== baseCurrency` and `charge.base_currency_amount` is available, display: `CNY 2,185.00 (AUD 436.52)` with the base amount in parentheses
- Add a tooltip on hover showing the exchange rate formula (reuse `formatExchangeRate` from invoice currency helpers)
- When charge currency equals base currency, show the amount as-is with no parenthetical

**Rate Card Preview Enhancement**
- In `rate-card-preview.tsx` (upload flow), the component already detects `isMultiCurrency`
- When multi-currency is detected, show estimated base currency totals by fetching live rates from the exchange rate service
- Add an info badge: "Exchange rates will be locked at time of upload"

**Rate Comparison View Enhancement**
- In `rate-comparison-view.tsx`, update the comparison logic to use `base_currency_amount` instead of `charge_amount` for totals
- Add a note at the top of the comparison: "All amounts converted to [base currency] for comparison"
- Handle cases where different rate cards may have different base currencies by converting both to a common currency

**Export Enhancement**
- In `rate-card-export-actions.ts` and `rate-card-export-standard-format.ts`, add two new columns to CSV/Excel output: "Base Currency Amount" and "Exchange Rate to Base"
- Update the cost summary section in Excel export to use `base_currency_amount` for totals
- Include a row showing the exchange rates used and the date they were captured

**Dynamic Rates Toggle**
- Implement as a client component with local state defaulting to "upload time rates"
- When toggled to "current rates", call `/api/exchange-rates?base=X&currencies=Y,Z` and recalculate all `base_currency_amount` values client-side
- Show a visual indicator (badge or banner) when viewing current rates vs stored rates
- Persist toggle state only in component state (no URL params or cookies needed)

**Backward Compatibility**
- All UI code must handle `base_currency_amount` being NULL (existing rate cards before this feature)
- Use the pattern `charge.base_currency_amount ?? charge.charge_amount` consistently throughout all components
- Existing rate cards with `exchange_rate_to_base = 1.0` and `base_currency_amount = NULL` remain functional with no migration needed for historical data
- The `base_currency` column on `rate_cards` already defaults to 'USD' so all existing cards have a base currency set

## Visual Design
No visual assets provided.

## Existing Code to Leverage

**Invoice Currency Helpers (`invoices/_lib/utils/currency-helpers.ts`)**
- Contains `formatCurrency()`, `formatExchangeRate()`, `calculateCurrencySubtotal()`, `getUniqueCurrencies()`, `calculateGrandTotal()` -- all directly reusable for rate card currency display
- Either import directly from the invoices path, or extract into a shared `_lib/utils/` directory if both rate cards and invoices need them
- `formatExchangeRate()` produces the exact tooltip format needed: "505 NZD x 0.90 = 455.69 AUD"

**Invoice Exchange Rate Summary Component (`invoices/[id]/_components/exchange-rate-summary.tsx`)**
- Card component that extracts unique currency pairs from line items and displays rate, formula, and conversion examples
- Adapt the same layout for the rate card detail page's exchange rate info card
- Uses `ArrowRightLeft` icon, Badge pairs for currency codes, and mono-font rate display -- reuse this visual pattern

**Rate Card Upload Flow (`rate-cards/_lib/rate-card-upload.ts`)**
- `createRateCardsInDatabase()` is the insertion point (~line 1868) where `chargeData` is built before inserting into `rate_card_charges`
- `rateCard.currency` already resolves the base currency at line ~1600; charge-level currency resolved at line ~1852 via `charge.currency || lanePair.currency || rateCard.currency`
- The enhancement adds two fields (`exchange_rate_to_base`, `base_currency_amount`) to the existing `chargeData` object before the insert call

**Rate Card Types (`rate-cards/_lib/types.ts`)**
- `RateCardCharge` interface already declares `exchange_rate_to_base?: number` and `base_currency_amount?: number`
- `RateCardChargeFormData` also has `exchange_rate_to_base?: number` -- no type changes needed
- `RateCard` interface has `base_currency?: string` which is already used throughout the detail page

**Cron Route Pattern (`api/cron/process-emails/route.ts`)**
- Established pattern for cron jobs: verify `CRON_SECRET` header, use `getLogger()` for structured logging, return JSON with duration and result counts
- Follow the same GET handler structure, authorization check, and error handling for the exchange rate refresh cron

## Out of Scope
- Changing the CSV template structure or column layout (the existing "Currency" column already maps to `base_currency`)
- Account-level or user-level default currency preferences
- Historical exchange rate backfill for existing rate cards uploaded before this feature
- Payment or settlement currency conversion workflows
- Real-time streaming exchange rate updates (WebSocket or SSE)
- Editing exchange rates manually through an admin UI
- Supporting multiple exchange rate providers beyond Open Exchange Rates
- Invoice validation currency conversion changes (invoices have their own separate exchange rate handling)
- Spot rate exchange rate conversion (spot rates follow a different data model)
- Multi-base-currency comparison (comparing rate cards with different base currencies is deferred to a future enhancement)
