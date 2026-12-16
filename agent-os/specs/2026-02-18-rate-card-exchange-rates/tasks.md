# Task Breakdown: Rate Card Base Currency + Dynamic Exchange Rates

## Overview
Total Tasks: 7 Task Groups, 42 Sub-tasks

This feature enables multi-currency rate cards to display normalized totals in a single base currency by populating existing exchange rate columns during CSV upload and showing converted amounts everywhere rates appear, using cached daily exchange rates from Open Exchange Rates API.

## Task List

### Database Layer

#### Task Group 1: Exchange Rates Table Migration
**Dependencies:** None

- [x] 1.0 Complete exchange rates database migration
  - [x] 1.1 Write 3 focused tests for exchange rates table
    - Test that the `exchange_rates` table exists with correct columns after migration
    - Test that the unique constraint on `(base_currency, target_currency, rate_date, source)` prevents duplicate entries
    - Test that RLS allows authenticated users to SELECT but blocks INSERT/UPDATE (only service_role can write)
  - [x] 1.2 Create migration file for `exchange_rates` table
    - Ask user to run: `pnpm --filter web supabase migration new create_exchange_rates`
    - Write migration SQL into `/apps/web/supabase/migrations/[timestamp]_create_exchange_rates.sql`
    - Columns: `id` (uuid PK, default uuid_generate_v4), `base_currency` (varchar(3) NOT NULL), `target_currency` (varchar(3) NOT NULL), `rate` (decimal(10,6) NOT NULL), `rate_date` (date NOT NULL), `source` (varchar(50) DEFAULT 'openexchangerates'), `created_at` (timestamptz), `updated_at` (timestamptz)
    - Add unique constraint on `(base_currency, target_currency, rate_date, source)`
    - Add composite index on `(base_currency, target_currency, rate_date)` for fast lookups
    - Enable RLS on the table
    - Create RLS policy: authenticated users can SELECT (global read access, no account scoping)
    - Create RLS policy: only service_role can INSERT/UPDATE (rates are system-managed)
    - Add timestamp triggers reusing existing `trigger_set_timestamps()` function
    - No foreign keys to accounts -- exchange rates are shared across all tenants
  - [x] 1.3 Apply migration and generate types
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
    - Verify `exchange_rates` appears in generated Database types at `/apps/web/supabase/database.types.ts`
  - [x] 1.4 Ensure database layer tests pass
    - Run ONLY the 3 tests written in 1.1
    - Verify migration applied successfully
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 3 tests written in 1.1 pass
- `exchange_rates` table exists with correct schema and constraints
- RLS policies enforce read-only access for authenticated, write for service_role
- Unique constraint prevents duplicate rate entries for the same currency pair, date, and source
- TypeScript types are generated and include the new table

---

### Backend Services

#### Task Group 2: Exchange Rate Server Service
**Dependencies:** Task Group 1

- [x] 2.0 Complete exchange rate server service
  - [x] 2.1 Write 5 focused tests for the exchange rate service
    - Test fetching and caching rates from Open Exchange Rates API (mock HTTP call)
    - Test cross-rate calculation: `CNY->AUD = USD_AUD / USD_CNY` produces correct result
    - Test cache-first behavior: returns cached rates when today's rates exist in DB without making an API call
    - Test graceful fallback: returns most recent cached rates when API call fails
    - Test same-currency shortcut: returns rate of 1.0 when base equals target
  - [x] 2.2 Create exchange rate service at `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`
    - Export `ExchangeRateService` class with methods: `getRate(fromCurrency, toCurrency, date?)`, `getRates(baseCurrency, targetCurrencies[], date?)`, `fetchAndCacheRates(date?)`
    - Fetch from `https://openexchangerates.org/api/latest.json?app_id=...` using `OPEN_EXCHANGE_RATES_APP_ID` env var (server-only, no `NEXT_PUBLIC_` prefix)
    - Implement cross-rate calculation for non-USD pairs: since free tier returns USD-based rates only, calculate `FROM->TO = USD_TO / USD_FROM`
    - Cache-first pattern: query `exchange_rates` table for today's rates before calling API
    - Auto-fetch if no cached rates exist for the requested date
    - On API failure: fall back to most recent cached rates and log warning via `getLogger()`
    - Use `getSupabaseServerAdminClient()` for writing rates (bypasses RLS for INSERT)
    - Use standard `getSupabaseServerClient()` for reading rates (RLS-protected SELECT)
    - Define `FREIGHT_CURRENCIES` constant: `['USD', 'AUD', 'CNY', 'EUR', 'GBP', 'NZD', 'JPY', 'SGD', 'HKD', 'INR', 'THB', 'KRW', 'TWD', 'MYR', 'IDR', 'PHP', 'VND']`
  - [x] 2.3 Add `OPEN_EXCHANGE_RATES_APP_ID` to env configuration
    - Add to `/apps/web/.env.example` and `/apps/web/.env.production.example`
    - Document as server-only env var (no `NEXT_PUBLIC_` prefix)
  - [x] 2.4 Ensure exchange rate service tests pass
    - Run ONLY the 5 tests written in 2.1
    - Verify cross-rate math, caching, and fallback behavior
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 5 tests written in 2.1 pass
- Service fetches from OXR API and caches results in `exchange_rates` table
- Cross-rate calculation is accurate for non-USD currency pairs
- Cache-first behavior avoids unnecessary API calls
- Graceful degradation when API is unavailable
- Same-currency requests return rate of 1.0 without any DB/API call

---

#### Task Group 3: API Routes (Cron + Client Lookup)
**Dependencies:** Task Group 2

- [x] 3.0 Complete API routes for exchange rates
  - [x] 3.1 Write 4 focused tests for API routes
    - Test cron route returns 401 when `CRON_SECRET` header is missing or incorrect
    - Test cron route fetches and upserts rates for all freight currencies on success
    - Test client lookup route returns rates for requested currency pairs with correct JSON shape
    - Test client lookup route requires authentication (returns 401 for unauthenticated requests)
  - [x] 3.2 Create cron refresh route at `apps/web/app/api/cron/refresh-exchange-rates/route.ts`
    - Follow existing cron pattern from `apps/web/app/api/cron/process-emails/route.ts`
    - Implement as GET endpoint
    - Verify `CRON_SECRET` authorization header
    - Use structured logging via `getLogger()` with namespace `cron.refresh-exchange-rates`
    - Use `getSupabaseServerAdminClient()` to write rates (bypasses RLS)
    - Fetch latest rates from OXR API via the exchange rate service
    - Upsert rates for all currencies in `FREIGHT_CURRENCIES` constant
    - Return JSON with `{ success, duration, ratesUpdated }` matching existing cron response pattern
    - Log start time, completion, and any errors
  - [x] 3.3 Create client lookup route at `apps/web/app/api/exchange-rates/route.ts`
    - Implement as GET endpoint
    - Accept query params: `base` (base currency code, required), `currencies` (comma-separated target codes, required)
    - Validate query params with Zod schema: `base` as 3-letter uppercase string, `currencies` as comma-separated 3-letter codes
    - Use standard Supabase server client (RLS-protected SELECT)
    - Authenticate via session -- return 401 if no authenticated user
    - If no rates cached for today, trigger fetch-and-cache via exchange rate service before responding
    - Return JSON: `{ base, rate_date, rates: { [currency]: number } }`
    - Return appropriate HTTP status codes (200 success, 400 bad params, 401 unauthorized, 500 server error)
  - [x] 3.4 Ensure API route tests pass
    - Run ONLY the 4 tests written in 3.1
    - Verify authorization, data shape, and error handling
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 4 tests written in 3.1 pass
- Cron route rejects unauthorized requests and processes correctly with valid `CRON_SECRET`
- Client lookup route returns correctly shaped rate data for authenticated users
- Both routes use structured logging and proper error handling
- Cron route follows the established pattern from `process-emails` cron route

---

#### Task Group 4: CSV Upload Flow Enhancement
**Dependencies:** Task Group 2

- [x] 4.0 Complete CSV upload exchange rate population
  - [x] 4.1 Write 4 focused tests for upload flow exchange rate logic
    - Test that when `charge_currency === base_currency`, `exchange_rate_to_base` is set to 1.0 and `base_currency_amount` equals `charge_amount`
    - Test that when currencies differ (e.g., CNY charge with AUD base), the correct exchange rate is fetched and `base_currency_amount = charge_amount * exchange_rate_to_base`
    - Test that when exchange rate lookup fails, charge is still inserted with `exchange_rate_to_base = 1.0` and `base_currency_amount = NULL`
    - Test that multiple charges with different currencies in the same rate card all get correct conversion rates
  - [x] 4.2 Modify `createRateCardsInDatabase()` in `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Locate the charge insertion block (~line 1868) where `chargeData` is built
    - Before the insert call, look up the exchange rate from `charge_currency` to `base_currency` using the exchange rate service
    - If `charge_currency === base_currency`: set `exchange_rate_to_base = 1.0` and `base_currency_amount = charge_amount`
    - If currencies differ: fetch the cached rate via `exchangeRateService.getRate(charge_currency, base_currency)`, set `exchange_rate_to_base` to the conversion factor, set `base_currency_amount = charge_amount * exchange_rate_to_base`
    - If exchange rate lookup fails (API down, no cached rates): still insert the charge with `exchange_rate_to_base = 1.0` and `base_currency_amount = NULL`; log a warning via `getLogger()`
    - Batch the rate lookups: collect all unique `(charge_currency, base_currency)` pairs first, fetch all rates in one call via `getRates()`, then apply to each charge -- avoid N+1 API/DB calls
  - [x] 4.3 Ensure upload flow tests pass
    - Run ONLY the 4 tests written in 4.1
    - Verify exchange rate population for same-currency, cross-currency, and failure scenarios
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 4 tests written in 4.1 pass
- Same-currency charges get `exchange_rate_to_base = 1.0` and `base_currency_amount = charge_amount`
- Cross-currency charges get correct conversion rates and calculated base amounts
- Upload does not fail when exchange rate service is unavailable -- charges are still inserted with graceful defaults
- Rate lookups are batched to minimize API/DB calls per upload

---

### Frontend Components

#### Task Group 5: Rate Card Detail Page UI Updates
**Dependencies:** Task Groups 2, 4

- [x] 5.0 Complete rate card detail page currency display
  - [x] 5.1 Write 5 focused tests for currency display components
    - Test that `RateCardSummarySection` uses `base_currency_amount ?? charge_amount` for totals instead of raw `charge_amount`
    - Test that `LanePairsAccordion` shows dual-currency display `CNY 2,185.00 (AUD 436.52)` when charge currency differs from base currency
    - Test that `LanePairsAccordion` shows single amount when charge currency equals base currency
    - Test that exchange rate info card renders when multi-currency charges are detected
    - Test that the dynamic rates toggle switches between stored and live rate display
  - [x] 5.2 Extract shared currency helpers for rate cards
    - Evaluate whether to import directly from `apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts` or extract to a shared location
    - Needed functions: `formatCurrency()`, `formatExchangeRate()`, `calculateCurrencySubtotal()`, `getUniqueCurrencies()`, `calculateGrandTotal()`
    - If extracting, create `apps/web/app/home/[account]/rate-cards/_lib/utils/currency-helpers.ts` mirroring the invoice helpers adapted for rate card charge types
  - [x] 5.3 Fix and enhance `rate-card-summary-section.tsx`
    - Fix the current bug where `calculateTotalsBySegment` sums `charge_amount` across different currencies producing incorrect totals
    - Change totals calculation to use `base_currency_amount ?? charge_amount` pattern so amounts are normalized to base currency
    - Add a per-currency subtotals section when multi-currency charges are detected, showing native amounts grouped by currency code
    - Add an "Exchange Rates Used" section below the cost summary showing each unique currency pair and its stored rate
    - Use Tailwind CSS with Shadcn semantic classes (`bg-background`, `text-muted-foreground`, etc.)
  - [x] 5.4 Update `lane-pairs-accordion.tsx` for dual-currency display
    - Update the charge amount cell (currently `{charge.charge_currency || 'USD'} {charge.charge_amount?.toFixed(2)}`)
    - When `charge.charge_currency !== baseCurrency` and `charge.base_currency_amount` is available: display `CNY 2,185.00 (AUD 436.52)` with base amount in parentheses using muted styling
    - Add a tooltip on hover showing the exchange rate formula, reusing `formatExchangeRate()` from currency helpers
    - When charge currency equals base currency: show the amount as-is with no parenthetical
    - Handle `base_currency_amount` being NULL gracefully (for pre-feature rate cards): fall back to showing charge amount only
  - [x] 5.5 Update `charges-accordion.tsx` for dual-currency display
    - Show base currency amount alongside native charge amount when currencies differ
    - Apply the same `base_currency_amount ?? charge_amount` fallback pattern
    - Match the visual treatment from `lane-pairs-accordion.tsx` for consistency
  - [x] 5.6 Pass `baseCurrency` through the detail page component tree
    - In `apps/web/app/home/[account]/rate-cards/[id]/page.tsx`, read `rate_card.base_currency` and pass it as prop to `RateCardSummarySection`, `LanePairsAccordion`, and `ChargesAccordion`
    - Add exchange rate info card component (modeled on `apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx`)
    - Render info card when multi-currency is detected (any charge has `charge_currency !== base_currency`)
    - Use `ArrowRightLeft` icon, Badge pairs for currency codes, and mono-font rate display matching the invoice pattern
  - [x] 5.7 Implement dynamic rates toggle component
    - Create as a `'use client'` component with local state defaulting to "Upload Time Rates"
    - Use a toggle switch or segmented control from Shadcn UI
    - When toggled to "Current Rates": call `/api/exchange-rates?base=X&currencies=Y,Z` and recalculate all `base_currency_amount` values client-side
    - Show a visual indicator (badge or subtle banner) when viewing current rates vs stored rates -- e.g., "Viewing rates as of [date]"
    - Persist toggle state only in component state (no URL params or cookies)
    - Handle loading state while fetching live rates (show spinner on the toggle area, not a full-page loader)
    - Handle fetch failure gracefully: revert to stored rates and show a toast error via `@kit/ui/sonner`
  - [x] 5.8 Ensure detail page UI tests pass
    - Run ONLY the 5 tests written in 5.1
    - Verify currency display, fallback behavior, and toggle functionality
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 5 tests written in 5.1 pass
- Summary totals are calculated correctly using `base_currency_amount` instead of mixing currencies
- Lane pairs and charges show dual-currency amounts when applicable
- Exchange rate info card appears for multi-currency rate cards
- Dynamic toggle fetches live rates and recalculates client-side
- All components handle NULL `base_currency_amount` gracefully (backward compatibility)
- Components use Tailwind CSS v4 with Shadcn semantic classes

---

#### Task Group 6: Rate Card Preview, Comparison, and Export Enhancements
**Dependencies:** Task Groups 2, 5

- [x] 6.0 Complete preview, comparison, and export currency support
  - [x] 6.1 Write 4 focused tests for preview, comparison, and export
    - Test that rate card preview shows estimated base currency totals when multi-currency is detected
    - Test that rate comparison view uses `base_currency_amount` for totals instead of `charge_amount`
    - Test that CSV/Excel export includes "Base Currency Amount" and "Exchange Rate to Base" columns
    - Test that export totals use `base_currency_amount` for the cost summary
  - [x] 6.2 Enhance `rate-card-preview.tsx` (upload flow)
    - The component already detects `isMultiCurrency`
    - When multi-currency is detected, fetch live rates from the exchange rate service and show estimated base currency totals
    - Add an info badge: "Exchange rates will be locked at time of upload"
    - Handle case where rate fetch fails: show totals in mixed currencies with a note that conversion is unavailable
  - [x] 6.3 Update `rate-comparison-view.tsx`
    - Update comparison logic to use `base_currency_amount` instead of `charge_amount` for all totals and per-lane comparisons
    - Add a note at the top of the comparison: "All amounts converted to [base currency] for comparison"
    - Apply the `base_currency_amount ?? charge_amount` fallback pattern consistently
    - Handle cases where `base_currency_amount` is NULL for older rate cards
  - [x] 6.4 Enhance export in `rate-card-export-actions.ts` and `rate-card-export-standard-format.ts`
    - Add two new columns to CSV/Excel output: "Base Currency Amount" and "Exchange Rate to Base"
    - Update the cost summary section in Excel export to use `base_currency_amount` for totals
    - Include a row in the export showing the exchange rates used and the date they were captured
    - Handle NULL `base_currency_amount` by leaving the cell empty (not 0)
  - [x] 6.5 Ensure preview, comparison, and export tests pass
    - Run ONLY the 4 tests written in 6.1
    - Verify currency handling across all three areas
    - Do NOT run the entire test suite

**Acceptance Criteria:**
- The 4 tests written in 6.1 pass
- Rate card preview shows estimated converted totals with info badge during upload
- Rate comparison uses base currency amounts for accurate cross-vendor comparison
- Export includes exchange rate data columns and uses converted amounts for totals
- All components handle NULL `base_currency_amount` for backward compatibility

---

### Testing

#### Task Group 7: Test Review and Gap Analysis
**Dependencies:** Task Groups 1-6

- [x] 7.0 Review existing tests and fill critical gaps only
  - [x] 7.1 Review tests from Task Groups 1-6
    - Review the 3 tests from Task Group 1 (database migration)
    - Review the 5 tests from Task Group 2 (exchange rate service)
    - Review the 4 tests from Task Group 3 (API routes)
    - Review the 4 tests from Task Group 4 (CSV upload flow)
    - Review the 5 tests from Task Group 5 (detail page UI)
    - Review the 4 tests from Task Group 6 (preview, comparison, export)
    - Total existing tests: approximately 25 tests
  - [x] 7.2 Analyze test coverage gaps for THIS feature only
    - Identify critical end-to-end workflows that lack coverage
    - Focus ONLY on gaps related to exchange rate conversion feature requirements
    - Prioritize: full upload-to-display flow, rate toggle roundtrip, export with converted amounts
    - Do NOT assess entire application test coverage
  - [x] 7.3 Write up to 10 additional strategic tests maximum
    - Focus on integration points between task groups:
      - End-to-end: Upload a multi-currency CSV, verify charges have correct `exchange_rate_to_base` and `base_currency_amount` in the database
      - Integration: Exchange rate service cache miss triggers API fetch, stores result, subsequent call returns cached value
      - Integration: Detail page renders correctly with a mix of NULL and populated `base_currency_amount` values (backward compatibility)
      - Integration: Dynamic toggle fetches live rates and updates displayed amounts
      - Edge case (if business-critical): Rate card with all charges in the same currency as base shows no conversion UI
    - Do NOT write comprehensive coverage for all scenarios
    - Skip edge cases, performance tests, and accessibility tests unless business-critical
  - [x] 7.4 Run feature-specific tests only
    - Run ONLY tests related to this feature (tests from 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, and 7.3)
    - Expected total: approximately 30-35 tests maximum
    - Do NOT run the entire application test suite
    - Verify all critical workflows pass

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 30-35 tests total)
- Critical end-to-end workflows for exchange rate conversion are covered
- No more than 10 additional tests added when filling in testing gaps
- Testing focused exclusively on this feature's requirements
- Backward compatibility with existing rate cards (NULL `base_currency_amount`) is verified

---

## Execution Order

Recommended implementation sequence:

```
1. Task Group 1: Exchange Rates Table Migration (no dependencies)
      |
      v
2. Task Group 2: Exchange Rate Server Service (depends on 1)
      |
      +---> 3. Task Group 3: API Routes - Cron + Client Lookup (depends on 2)
      |
      +---> 4. Task Group 4: CSV Upload Flow Enhancement (depends on 2)
                |
                v
5. Task Group 5: Rate Card Detail Page UI Updates (depends on 2, 4)
      |
      v
6. Task Group 6: Preview, Comparison, and Export (depends on 2, 5)
      |
      v
7. Task Group 7: Test Review and Gap Analysis (depends on 1-6)
```

**Parallelization opportunities:**
- Task Groups 3 and 4 can be worked on in parallel after Task Group 2 completes (they share a dependency on the exchange rate service but do not depend on each other).
- Task Group 5 requires Task Group 4 because the detail page needs charges with populated exchange rate data to display correctly.

## Key Files Reference

| Purpose | File Path |
|---------|-----------|
| Exchange rates migration | `apps/web/supabase/migrations/20260218105656_create_exchange_rates.sql` |
| Exchange rate service | `apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts` |
| Exchange rate service tests | `apps/web/app/home/[account]/rate-cards/_lib/server/__tests__/exchange-rate-service.test.ts` |
| Cron refresh route | `apps/web/app/api/cron/refresh-exchange-rates/route.ts` |
| Cron refresh route tests | `apps/web/app/api/cron/refresh-exchange-rates/__tests__/route.test.ts` |
| Client lookup route | `apps/web/app/api/exchange-rates/route.ts` |
| Client lookup route tests | `apps/web/app/api/exchange-rates/__tests__/route.test.ts` |
| CSV upload (modify) | `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` |
| Upload exchange rate tests | `apps/web/app/home/[account]/rate-cards/_lib/__tests__/rate-card-upload-exchange-rates.test.ts` |
| Rate card detail page (modify) | `apps/web/app/home/[account]/rate-cards/[id]/page.tsx` |
| Summary section (modify) | `apps/web/app/home/[account]/rate-cards/_components/rate-card-summary-section.tsx` |
| Lane pairs accordion (modify) | `apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx` |
| Charges accordion (modify) | `apps/web/app/home/[account]/rate-cards/_components/charges-accordion.tsx` |
| Rate card currency helpers | `apps/web/app/home/[account]/rate-cards/_lib/utils/currency-helpers.ts` |
| Exchange rate info card | `apps/web/app/home/[account]/rate-cards/_components/rate-card-exchange-rate-info.tsx` |
| Dynamic rates toggle | `apps/web/app/home/[account]/rate-cards/_components/dynamic-rates-toggle.tsx` |
| Currency display tests | `apps/web/app/home/[account]/rate-cards/_components/__tests__/currency-display.test.tsx` |
| Integration tests | `apps/web/app/home/[account]/rate-cards/_lib/__tests__/exchange-rate-integration.test.ts` |
| Rate card preview (modify) | `apps/web/app/home/[account]/rate-cards/_components/rate-card-preview.tsx` |
| Rate comparison view (modify) | `apps/web/app/home/[account]/rate-cards/_components/rate-comparison-view.tsx` |
| Export actions (modify) | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-export-actions.ts` |
| Export standard format (modify) | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-export-standard-format.ts` |
| Preview/comparison/export tests | `apps/web/app/home/[account]/rate-cards/_components/__tests__/preview-comparison-export-currency.test.tsx` |
| Invoice currency helpers (reuse) | `apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts` |
| Invoice FX summary (reuse pattern) | `apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx` |
| Cron pattern reference | `apps/web/app/api/cron/process-emails/route.ts` |
| Rate card types | `apps/web/app/home/[account]/rate-cards/_lib/types.ts` |
| Env example files | `apps/web/.env.example`, `apps/web/.env.production.example` |

## Environment Variables

| Variable | Scope | Description |
|----------|-------|-------------|
| `OPEN_EXCHANGE_RATES_APP_ID` | Server-only | App ID for Open Exchange Rates API (free tier) |
| `CRON_SECRET` | Server-only | Already exists -- used to authorize cron route calls |
