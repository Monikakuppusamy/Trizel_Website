# Spec Requirements: Rate Card Base Currency + Dynamic Exchange Rates

## Initial Description

Add base currency support and dynamic exchange rate conversion to the rate card system. Rate cards contain multi-currency charges (origin in CNY, ocean freight in USD, destination in AUD) but currently have no way to normalize totals to a single base currency. Users need converted amounts displayed everywhere rates appear, using live exchange rates from Open Exchange Rates API.

## Requirements Discussion

### User Decisions
- **Base currency source**: CSV template column (existing "Currency" field maps to `rate_cards.base_currency`)
- **Exchange rate API**: Open Exchange Rates (free tier: 1,000 req/month, USD base currency)
- **Caching strategy**: Database table (`exchange_rates`), refreshed daily via cron
- **Display scope**: Everywhere rates appear — detail page, list view, comparison view, export, invoice validation

## Visual Assets

### Files Provided:
No visual assets provided.

## Existing Database Infrastructure (Already Exists)

The database schema is already prepared for multi-currency conversion but the columns are not populated:

| Table | Column | Type | Status |
|-------|--------|------|--------|
| `rate_cards` | `base_currency` | varchar, default 'USD' | Exists, populated during upload |
| `rate_card_charges` | `charge_currency` | varchar(3), default 'USD' | Exists, populated per charge |
| `rate_card_charges` | `exchange_rate_to_base` | decimal(10,6), default 1.0 | Exists, **NOT populated** |
| `rate_card_charges` | `base_currency_amount` | decimal(12,2) | Exists, **NOT populated** |

### New Table Needed: `exchange_rates`
- Cache exchange rates from Open Exchange Rates API
- One rate per currency per day (USD-based, cross-rate math for non-USD pairs)
- RLS: authenticated can read, only service_role can write
- Unique constraint: `(base_currency, target_currency, rate_date, source)`

## Functional Requirements

### 1. Exchange Rate Data Layer
- Create `exchange_rates` table via migration
- Server-side service to fetch from Open Exchange Rates API, cache in DB
- Cross-rate calculation: `CNY→AUD = AUD_rate / CNY_rate` (free tier only gives USD-based rates)
- API route for daily cron refresh (`/api/exchange-rates/refresh`)
- API route for client-side rate lookup (`/api/exchange-rates?base=AUD&currencies=CNY,USD`)
- Auto-fetch if no rates cached for today

### 2. CSV Upload Enhancement
- During `createRateCardsInDatabase()`, after inserting charges, populate:
  - `exchange_rate_to_base`: the conversion rate from charge currency to base currency
  - `base_currency_amount`: charge_amount * exchange_rate
- If charge_currency === base_currency: rate = 1.0, base_amount = charge_amount
- Use latest cached exchange rate at time of upload

### 3. UI Display — Converted Amounts Everywhere

**Rate Card Detail Page** (`rate-cards/[id]/page.tsx`):
- Pass `baseCurrency` to all child components
- Add exchange rate info card when multi-currency detected
- Add toggle: "Rates at upload time" vs "Current rates" for dynamic conversion

**Lane Pairs Accordion** (`lane-pairs-accordion.tsx`):
- Currently: `CNY 2,185.00`
- Change to: `CNY 2,185.00 (AUD 436.52)` with tooltip showing exchange rate
- Only show conversion when charge_currency !== base_currency

**Rate Card Summary Section** (`rate-card-summary-section.tsx`):
- **Bug fix**: Currently sums `charge_amount` regardless of currency (incorrect!)
- Fix: Sum `base_currency_amount` for totals
- Show per-currency subtotals and grand total in base currency
- Add "Exchange Rates" section showing rate pairs used

**Rate Card Preview** (upload flow, `rate-card-preview.tsx`):
- Already detects `isMultiCurrency`
- Add estimated base currency totals using live rates
- Show info badge: "Exchange rates locked at time of upload"

**Charges Accordion** (`charges-accordion.tsx`):
- Show base amount alongside native amount when different

**Rate Comparison View** (`rate-comparison-view.tsx`):
- Use `base_currency_amount` for apples-to-apples comparison
- Note: "All amounts converted to [base currency]"

### 4. Export Enhancement
- Add "Base Currency Amount" and "Exchange Rate" columns to CSV/Excel export
- Totals in export use `base_currency_amount`

### 5. Dynamic Rate Updates
- Toggle on detail page: "upload time rates" (stored) vs "current rates" (live)
- Live mode fetches from `/api/exchange-rates` and recalculates client-side
- Default to "upload time rates"

## Existing Code to Leverage

### Invoice Multi-Currency Patterns (reuse these!)
- `apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts`:
  - `formatCurrency(amount, currencyCode)` — Intl.NumberFormat
  - `formatExchangeRate(original, rate, converted, from, to)` — "505 NZD × 0.90 = 455.69 AUD"
  - `calculateCurrencySubtotal(lineItems, currencyCode)`
  - `getUniqueCurrencies(lineItems, baseCurrency)`
  - `calculateGrandTotal(lineItems)`
- `apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx` — FX display component
- `apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx` — multi-currency table

### Rate Card Upload Flow
- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`:
  - `createRateCardsInDatabase()` — where exchange rate population happens (line ~1870)
  - `determineCurrencyForCharge()` — already resolves per-charge currency
  - Rate card `base_currency` set at line ~1610

## Out of Scope
- Changing the CSV template structure (existing "Currency" column already works as base currency)
- Account-level default currency setting
- Historical exchange rate backfill for existing rate cards
- Payment/settlement in different currencies

## Technical Considerations

### Open Exchange Rates Free Tier Constraints
- Only USD as base currency → cross-rate math required for all non-USD pairs
- 1,000 requests/month → daily cron (30/month) leaves plenty of headroom
- No historical rates on free plan → always fetch "latest", store with today's date
- Rate format: `{ "rates": { "AUD": 1.58, "CNY": 7.25, ... } }`

### Environment Configuration
- New env var: `OPEN_EXCHANGE_RATES_APP_ID` (server-only, no NEXT_PUBLIC_ prefix)
- Add to `.env.example` and `.env.production.example`

### Backward Compatibility
- Existing rate cards have `exchange_rate_to_base = 1.0` and `base_currency_amount = NULL`
- UI must handle NULL gracefully by falling back to `charge_amount`
- `base_currency_amount ?? charge_amount` pattern throughout

### RLS
- `exchange_rates` table: authenticated can SELECT, service_role can INSERT/UPDATE
- No account-level isolation needed — exchange rates are global public data

## Recommended Implementation Order

1. Database migration (exchange_rates table)
2. Exchange rate service + API routes
3. CSV upload flow enhancement (populate exchange rate fields)
4. Shared currency conversion helpers for rate cards
5. UI components (detail page, summary, lane pairs, preview, comparison)
6. Export enhancement
7. Dynamic rates toggle
8. TypeScript types update + typegen
