# Raw Idea: Rate Card Base Currency + Dynamic Exchange Rate Conversion

## Problem
Rate cards contain multi-currency charges (e.g., origin charges in CNY, ocean freight in USD, destination charges in AUD). Currently, the UI displays each charge in its native currency, but there's no way to see a normalized total in a single base currency. This makes it impossible to accurately compare rate cards or calculate true costs.

## Solution
1. The CSV template already has a "Currency" column that maps to `rate_cards.base_currency` - this serves as the base/display currency
2. Integrate Open Exchange Rates API (free tier: 1,000 requests/month, USD base) to fetch daily exchange rates
3. Cache rates in a new `exchange_rates` database table, refreshed daily via cron
4. During CSV upload, populate the existing `rate_card_charges.exchange_rate_to_base` and `rate_card_charges.base_currency_amount` columns (they exist but are currently empty)
5. Display converted amounts in base currency everywhere rates appear: detail page, list view, comparison view, export, invoice validation
6. Add a dynamic toggle to switch between "rates at upload time" vs "current rates"

## User Decisions
- Base currency source: CSV template column (existing "Currency" field → `rate_cards.base_currency`)
- Exchange rate API: Open Exchange Rates (free tier)
- Caching: Database table (`exchange_rates`), refreshed daily
- Display scope: Everywhere rates appear

## Existing Infrastructure
- `rate_cards.base_currency` column already exists (varchar, default 'USD')
- `rate_card_charges.exchange_rate_to_base` column exists (decimal(10,6), default 1.0) but is not populated
- `rate_card_charges.base_currency_amount` column exists (decimal(12,2)) but is not populated
- `rate_card_charges.charge_currency` stores per-charge native currency
- Invoice components already have multi-currency display patterns in `invoices/_lib/utils/currency-helpers.ts`
- Invoice detail page has `exchange-rate-summary.tsx` and `multi-currency-line-items.tsx` components

## Key Files
- CSV upload: `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
- Rate card detail: `apps/web/app/home/[account]/rate-cards/[id]/page.tsx`
- Lane pairs display: `apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx`
- Summary section: `apps/web/app/home/[account]/rate-cards/_components/rate-card-summary-section.tsx`
- Charges accordion: `apps/web/app/home/[account]/rate-cards/_components/charges-accordion.tsx`
- Rate comparison: `apps/web/app/home/[account]/rate-cards/_components/rate-comparison-view.tsx`
- Export: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-export-actions.ts`
- Invoice currency helpers: `apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts`
