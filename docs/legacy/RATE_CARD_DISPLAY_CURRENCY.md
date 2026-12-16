# Rate Card — display-currency selector

**Date:** 2026-06-24
**Area:** Rate card detail page (`/home/[account]/rate-cards/[id]`)

## Feature
A currency selector at the top of the rate card detail page. Changing it re-displays every amount in the **Summary** tab and the **Lane Pairs & Charges** tab in the chosen currency.

## Decisions (confirmed)
- Default display currency = the card's **base currency** (AUD; rate 1).
- Lane Pairs & Charges: converted amount is **primary**, original charge currency kept as a **muted secondary**.
- Selector sits at the **top of the detail page** and controls **both** tabs.
- Currency list = **all** currencies from the `currencies` master.
- Currency with **no rate** → falls back to the base amount with a "no rate" hint.

## How it works
- Every stored amount is in the card's base currency (`base_currency_amount`, reliably filled after the AUD-conversion fix). To display in currency X: `amount_X = base_currency_amount × rate(base→X)`.
- The detail page (server) fetches the `currencies` master + `base→X` rates (`ExchangeRateService.getRates`, account-custom aware) and passes them to a client provider that wraps both tabs.
- Selecting the base currency → rate 1 (unchanged). A genuine `base→foreign` rate is never exactly 1, so a `1`/missing rate is treated as "no rate" → fall back to base amount + hint.

## Files
- **New** `_components/display-currency-context.tsx` — `DisplayCurrencyProvider` (state + rate), `useDisplayCurrency()` hook (no-op fallback when used outside a provider, so unit tests/other callers are safe), `DisplayCurrencySelect` (the dropdown).
- `[id]/page.tsx` — fetch `currencies` + `base→X` rates; wrap the tabs in the provider; render the selector above the tabs; pass enriched charges to the summary.
- `_components/rate-card-summary-section.tsx` — base-currency totals (lane total, segment breakdown, total) now render via `toDisplay()` in the selected currency. The "Per-Currency Subtotals (native amounts)" section is intentionally left in original currencies.
- `_components/lane-pairs-accordion.tsx` — `ChargeAmountDisplay` shows the converted amount (in the display currency) as primary, the original charge-currency amount as muted secondary; percentage charges convert their computed value too. Charges with no `base_currency_amount` fall back to the raw charge amount.

## Update — rate mode (upload-time vs current) now re-renders amounts
The existing `DynamicRatesToggle` ("Upload Time Rates" / "Current Rates") keeps its **original UI unchanged**, but is now wired to the shared `DisplayCurrencyProvider`: toggling sets the context `rateMode`, so the Summary + Lane Pairs amounts actually re-render (previously it only showed a "total change" delta). It composes with the display-currency dropdown — rate mode picks each charge's base amount, the display currency scales it.
- `chargeBaseAmount(charge)` (context helper): `live` → `charge_amount ÷ (current base→charge rate)`; `stored` → `base_currency_amount`. PCT charges keep their stored base in both modes. No-rate currencies fall back to the stored/base amount.
- **Lane Pairs & Charges** (`ChargeAmountDisplay`): values every charge (incl. percentage base sums) via `chargeBaseAmount`, then `× displayRate`.
- **Summary** (`rate-card-summary-section`): builds `effectiveChargeMappings` (base amounts overridden by `chargeBaseAmount` in live mode) and feeds the existing segment/lane-total helpers, so totals + cost breakdown re-render at current rates too. Native per-currency subtotals stay in original currencies.
- The display-currency dropdown stays a plain dropdown; the rate toggle keeps its own card on the Summary tab (multi-currency cards only) — appearance retained.

## Unrelated fix
`submit-for-approval-dialog.tsx` — a `<Badge>` (a `<div>`) was nested in a `<p>`, causing a hydration error; changed the wrapper to a `<div>`.

## DB
None — read-only feature. Uses existing `currencies` and `exchange_rates` tables.

## Verification
- `typecheck` → 0 errors; `eslint` on changed files → 0 errors.
- Rate-card currency/exchange-rate test suites pass (24 tests); the `useDisplayCurrency` no-provider fallback keeps existing component tests green.
- Manual (in app): open a rate card → change "Display currency" → Summary totals, cost breakdown, and each charge row reconvert; original charge currency stays as a muted secondary; selecting a currency with no rate shows the base amount + hint.
