# 🧠 BRAIN — Rate Comparison: Single Comparison Currency + Rate Mode

> **Purpose of this file.** This is the single source of truth for the "rate comparison currency"
> enhancement. It tracks the requirement, the confirmed decisions, the architecture, every code
> change, DB impact, and a running progress log. **If the session runs out, the next session reads
> this file (top to bottom) and continues from §7 "Progress log" / §8 "How to resume".**
>
> Keep this file updated as you work: tick the checklist in §6, append to §7 after every change.

Branch: `feature/ratecard-enhancements-fixes` (off `develop`).
Created: 2026-06-24. Owner: rate-card module.
Related docs: `docs/RATE_CARD_DISPLAY_CURRENCY.md` (detail-page version of this same idea),
`docs/SESSION_HANDOVER_2026-06-24.md`.

---

## 1. The requirement (user's words, distilled)

When comparing multiple lanes / LSPs / rate cards whose charges are in different currencies
(CNY, GBP, USD, AUD, …):

1. Let the user pick **one comparison currency**; convert **everything** (every LSP total, every
   charge line, savings %, variance, charts, simulation) into that currency so it's apples-to-apples.
2. **Prompt (non-blocking hint)** when the selection spans more than one currency.
3. Conversion must respect a **rate mode**: **upload-time** (rate locked when the rate card was
   uploaded) vs **current** (today's live rate). Switching recomputes everything.
4. A single rate card may hold **mixed-currency charges** — convert each charge individually.
5. **Show each LSP's base currency** next to its name.
6. **No impact on other modules**; all calculations must stay correct.

Applies to **both** comparison surfaces: the results/filter page **and** the dashboard.

## 2. The bug this fixes (why it's needed)

Today both server aggregators sum each rate card's charges into **that card's own `base_currency`**
and the UI then compares those totals **numerically across LSPs** (min/max, savings %, variance,
charts, simulation) — i.e. it compares `1000 AUD` vs `1000 USD` vs `1000 CNY` as equal numbers.
The dashboard also hardcodes a `$` symbol and **sums across currencies**. Only correct when all
selected cards share one base currency.

Evidence:
- `rate-comparison-filters.ts` → `getFilteredLanePairs`: `totalCharge = Σ base_currency_amount`,
  `currency: rateCard.base_currency` (per-card base). Results page does `Math.min/max` on those.
- `rate-card-comparison-all-lanes.ts` → `getAllRateCardsWithLanes`: same; dashboard sub-components
  do `Math.min/max`, `$${totalSavings}`, etc. on mixed-currency numbers.

## 3. Confirmed decisions

| # | Decision | Value |
|---|---|---|
| D1 | Default comparison currency | **AUD** (platform/account base). Same as detail page default. |
| D2 | Prompt style | **Non-blocking**: render results immediately in AUD; show a one-line hint when the selection is multi-currency; selector lets the user change. NOT a modal/gate. |
| D3 | Rate mode | Two modes, same semantics as detail page: `stored` (upload-time) and `live` (current). Default = `stored`. |
| D4 | Scope | Both the results/filter page AND the dashboard. Shared context component. |
| D5 | Keep existing UI | No redesign / no new sections. Only add ONE control strip (currency selector + rate-mode toggle + hint) at the top of each surface; convert numbers in place; add a small "Base: XXX" line per LSP. |
| D6 | Amount format | `"<CODE> <amount>"` e.g. `AUD 12,840` (matches existing lane-comparison rendering; removes the wrong hardcoded `$`). Round to whole numbers via `toLocaleString()`. |
| D7 | PCT (percentage) charges | Keep their stored base amount, scaled `rcBase → comparison` (cannot be re-valued at live rates). Same known limitation as detail page. |
| D8 | No-rate fallback | If a needed cross-rate is missing, that charge falls back to its stored base amount and is flagged; never fabricate a 1:1 rate. |

## 4. Architecture

### 4.1 Rates: USD-pivot map (handles many bases at once)
The detail page used `ratesFromBase` (single base→X) because a rate card has ONE base. Comparison
spans MANY bases, so we use a **USD-pivot map** instead:

```
usdRates: Record<currencyCode, number>   // "1 USD = usdRates[code] units of code"; includes USD:1
crossRate(from, to) = (from===to) ? 1 : usdRates[to] / usdRates[from]   // null if either missing
```

This lets the client compute ANY cross-rate (charge currency → comparison, or card base →
comparison) for ANY chosen comparison currency without a refetch. Built from
`ExchangeRateService.getRates('USD', allMasterCurrencyCodes, undefined, accountId)` + `{USD:1}`.
Account custom rates are honored because `getRates` checks `account_exchange_rates` first.

### 4.2 Per-charge conversion (the math)
For a charge, given the comparison currency `C` and the rate card base `rcBase`:

```
storedBase(charge)   = charge.base_currency_amount ?? (charge.charge_amount * (charge.exchange_rate_to_base ?? 1))   // in rcBase
PCT charge           → storedBase(charge) * crossRate(rcBase, C)                  // both modes
live mode            → (cur = charge.charge_currency || rcBase)
                        cur===C ? charge.charge_amount
                                : charge.charge_amount * crossRate(cur, C)        // fallback to stored path if no rate
stored mode          → rcBase===C ? storedBase(charge)
                                   : storedBase(charge) * crossRate(rcBase, C)    // fallback to storedBase if no rate
```

Rate-card total in `C` = Σ of the above over its charges. All min/max/savings/variance/charts/
simulation then operate on these single-currency totals.

### 4.3 Shared client context
New `comparison-currency-context.tsx` (mirrors `display-currency-context.tsx`, generalized to
no-single-base). Exposes:
- state: `comparisonCurrency`, `setComparisonCurrency`, `rateMode`, `setRateMode`
- `convert(charge, rcBase): { amount, converted }` — one charge → comparison currency
- `totalFor(charges, rcBase): number` — sum
- `format(amount): string` — `"<CODE> <amount>"`
- `crossRateTo(fromCurrency): number | null` — for the "exchange rates used" card
- `ComparisonCurrencyControls` component — the control strip (selector + toggle + hint)
- `ComparisonCurrencyProvider` — holds state + `usdRates` + currency master list

## 5. Files (planned changes)

### Server (read-only; NO schema changes)
- **NEW** `_lib/server/comparison-currency.ts` — `getComparisonCurrencyData(accountId)` →
  `{ currencies: {code, description, hasRate}[], usdRates, accountBaseCurrency }`.
  (Fetches `currencies` master + USD-pivot rates.)
- **EDIT** `_lib/server/rate-card-comparison-all-lanes.ts` — add `uom` to charges select; include
  `uom` + `exchange_rate_to_base` in `charges_breakdown`; return `currencies`, `usdRates`,
  `accountBaseCurrency` on `RateCardWithAllLanes`.
- **EDIT** `_lib/server/rate-card-comparison.ts` — extend `LaneComparison.charges_breakdown` type
  with `uom?` + `exchange_rate_to_base?`; add `uom` to its select + mapping (kept in sync; this
  fn is currently imported but the dashboard calls all-lanes).
- **EDIT** `_lib/server/rate-comparison-filters.ts` — add `uom` to charges select; attach a
  `charges[]` array (amount, currency, base_currency_amount, exchange_rate_to_base, uom) to each
  `FilteredLanePair.rateCards[]`; update the `FilteredLanePair` type.

### Client
- **NEW** `_components/comparison-currency-context.tsx` (per §4.3).
- **EDIT** `_components/rate-comparison-dashboard.tsx` — fetch currency data; wrap in provider;
  add control strip; replace `$`/cross-currency math in MetricsOverview, SimulationControlPanel,
  "Exchange Rates Used", ChargeCodeBreakdown, LanesComparisonTable with `totalFor`/`convert`/
  `format`; add "Base: XXX" per LSP. Recompute min/max/savings from converted totals.
- **EDIT** `_components/rate-comparison-filters.tsx` — load `getComparisonCurrencyData`; wrap
  results in provider; pass currency data down.
- **EDIT** `_components/rate-comparison-results.tsx` — control strip at top; convert avg savings /
  variance / lowest / per-card display via context; "Base: XXX" per LSP.

## 6. Implementation checklist

- [x] §5 server: `comparison-currency.ts` (new)
- [x] §5 server: `rate-card-comparison-all-lanes.ts` (uom + breakdown + currency data in return)
- [x] §5 server: `rate-card-comparison.ts` (type + uom)
- [x] §5 server: `rate-comparison-filters.ts` (uom + per-card charges[])
- [x] §5 client: `comparison-currency-context.tsx` (new)
- [x] §5 client: dashboard wiring + all 5 sections converted
- [x] §5 client: filters wiring (provider + data load)
- [x] §5 client: results page converted (summary + lane cards)
- [x] `pnpm --filter web typecheck` clean
- [x] `pnpm --filter web exec eslint <changed files>` clean (0 errors; only pre-existing warnings)
- [ ] Manual: open dashboard, switch currency + toggle mode, verify totals/savings/charts recompute
- [ ] Manual: results page avg-savings/lowest correct across mixed currencies
- [ ] Regression: rate-card detail page + PO matching/exports untouched (no shared-code changes)
- [ ] Commit (user has not asked to commit yet — code is uncommitted WIP)

## 7. Progress log (append newest at bottom)

- 2026-06-24 — Brain created. Explored full module; confirmed bug (cross-currency numeric compare),
  confirmed `currencies` master table (`currency_code`, `description`) and `rate_card_charges.uom`
  exists. Decisions D1–D8 locked. No code written yet. **DB changes: NONE (read-only feature).**
- 2026-06-24 — IMPLEMENTED all 8 §5 items. Files changed:
  - NEW `_lib/server/comparison-currency.ts` — `getComparisonCurrencyData()`.
  - `_lib/server/rate-card-comparison.ts` — `LaneComparison.charges_breakdown` now has
    `uom?` + `exchange_rate_to_base?`; added `uom` to charges select + mapping.
  - `_lib/server/rate-card-comparison-all-lanes.ts` — added `uom` to select + breakdown; fetches
    `getComparisonCurrencyData` at top; returns `currencies`/`usdRates`/`accountBaseCurrency` on
    all 4 return paths (`RateCardWithAllLanes` extended).
  - `_lib/server/rate-comparison-filters.ts` — added `uom` to charges select; `FilteredLanePair`
    `rateCards[]` now carries `charges[]` (amount/currency/base_currency_amount/exchange_rate_to_base/uom).
  - NEW `_components/comparison-currency-context.tsx` — provider/hook/controls + convert/totalFor/
    format/crossRate. USD-pivot, stored/live modes, PCT + no-rate handling (§4.2).
  - `_components/rate-comparison-dashboard.tsx` — provider wrap + `ComparisonCurrencyControls`;
    `useInvolvedCurrencies` hook; replaced old "Exchange Rates Used" card with `ConversionRatesCard`
    (rates → comparison currency); converted MetricsOverview, SimulationControlPanel,
    ChargeCodeBreakdown, LanesComparisonTable (all `$`/`rc.total_charge` → `format(total(rc))`);
    added "Base: <code>" per LSP in lane table + breakdown header. `baseCurrency`/`exchangeRates`
    state kept but no longer read (harmless, matches pre-existing `showReferenceOnly`).
  - `_components/rate-comparison-filters.tsx` — loads `getComparisonCurrencyData` in the
    `loadFilterOptions` Promise.all; wraps `<RateComparisonResults>` in `ComparisonCurrencyProvider`;
    passes `currencies`.
  - `_components/rate-comparison-results.tsx` — new `currencies` prop; control strip at top;
    `total(rc)=totalFor(rc.charges, rc.currency)`; converted avg-savings + LaneCard
    lowest/variance/diff/display; "Base: <code>" per card.
  - **typecheck clean; eslint 0 errors** (only pre-existing warnings). **DB changes: NONE.**
  - NOT done: manual in-app verification; commit. Unused (not rendered) chart components in the
    dashboard still reference `rc.total_charge` — intentionally left (dead code, no behavior).
- 2026-06-24 — HARDENING + TESTS:
  - NEW `_lib/comparison-currency-convert.ts` — pure conversion math extracted from the context
    (storedBaseAmount, isPctCharge, crossRate, convertCharge, sumCharges, formatAmount). Context
    now delegates to it (no logic duplication).
  - `_lib/server/comparison-currency.ts` hardened: top-level try/catch, `getLogger` structured
    logging, accountId guard, per-query error log, safe fallback return. Degrades to base amounts.
  - NEW `_lib/__tests__/comparison-currency-convert.test.ts` — **19 tests, all passing** (stored/
    live modes, mixed-currency card, two cards different base, PCT, missing-rate fallback, format).
  - Re-ran `pnpm --filter web typecheck` (clean) + eslint on new files (clean).
  - LOCAL DATA (psql @54322, read-only): 12 cards / 11 approved across 4 vendors (CIMC, DP World,
    Seko, Yusen); ALL base_currency = AUD; charge currencies AUD/CNY/USD/EUR/GBP. Genuine
    comparable lanes for `lovisa-corp` (shipper): CNSHA→USLAX (3 vendors), CNSHA→AUSYD (2),
    CNSHA→GBFXT (2). NOTE: no card has a non-AUD base, and the sample CSV is single-vendor (CIMC)
    → uploading it alone gives reference-only lanes. To exercise the cross-BASE path, seed/upload a
    non-AUD-base multi-vendor card on a shared lane.
- 2026-06-24 — E2E + USER DECISION on test hooks:
  - Added Playwright e2e under `apps/e2e/tests/rate-comparison/` (spec + page object) covering
    currency switch, rate-mode toggle, base-currency labels, dashboard. Seeded login:
    lovisa@trizel.ai / testingpassword, slug `lovisa-corp`.
  - First e2e run was BLOCKED by the suite's shared global `auth.setup.ts` (timeout on the sign-in
    form in this env) — the 4 feature tests "did not run". Not a feature-code failure. `--list`
    confirms the 4 tests compile/parse.
  - USER INSTRUCTION: no test-related code in production. REMOVED all 8 `data-test`/`data-comparable`
    attributes from `rate-comparison-results.tsx`, `comparison-currency-context.tsx`,
    `rate-comparison-dashboard.tsx`. KEPT `aria-pressed` (genuine a11y) and
    `_lib/comparison-currency-convert.ts` (real production logic). Repointed the e2e to accessible
    selectors only (roles, button text "Upload-time"/"Current", `aria-pressed`, "Compare in" /
    "Select Comparable" / "Compare Selected"). Web typecheck clean after removal.
  - Production now has ZERO test-only constructs (verified by grep: no data-test, no mocks, no
    NODE_ENV==='test', no vitest imports/branches).
- 2026-06-24 — SAMPLE DATA for manual check:
  - Added `docs/samples/rate-comparison-sample-data.sql` (idempotent, marker
    rate_card_id LIKE 'RC-CMP-SAMPLE-%') and RAN it on local DB (psql @54322).
  - Creates the missing CROSS-BASE scenario: lane CNSHA→NLRTM (40HC, Sea), 3 vendor-uploaded
    approved cards for lovisa-corp with DIFFERENT base currencies — CIMC AUD, DP World USD,
    Yusen CNY — and mixed charge currencies (CNY/USD/AUD/GBP/EUR). Totals in AUD: CIMC 3,822.80
    (lowest), Yusen ~3,949, DP World ~5,317 (highest); ~39% variance.
  - Verified: lane reads as comparable (3 vendors, bases AUD,CNY,USD). View at
    /home/lovisa-corp/rate-cards/compare → CNSHA→NLRTM → Compare → switch currency / toggle mode.
  - Local dev ONLY (not in seed.sql, since seed runs only on reset which is forbidden). To remove:
    delete the three RC-CMP-SAMPLE-% cards (script header has the cleanup block / re-run cleans up).
- 2026-06-24 — MATCH rate-card toggle UI/behavior (user request):
  - Comparison rate-mode toggle now mirrors the rate-card module's `DynamicRatesToggle`:
    segmented "Upload Time Rates" (Clock) / "Current Rates" (TrendingUp) control, status line
    ("Showing rates locked at upload time" / Badge "Current market rates"), and a "Total change:
    +X (+Y%)" readout shown in live mode (aggregated across all compared cards, in the comparison
    currency; red if higher / green if lower). Built in `ComparisonCurrencyControls`.
  - Added `sumForMode(charges, rcBase, mode)` to the context (explicit-mode total via pure
    `sumCharges`) to compute stored-vs-live totals for the "Total change".
  - Dashboard + results now pass `rateCards={[{charges, rcBase}, …]}` to the controls.
  - Toggle labels changed Upload-time/Current → "Upload Time Rates"/"Current Rates"; updated the
    e2e PO selectors to match. typecheck clean, eslint 0 errors, 19 unit tests pass, e2e parses.
  - NOTE: comparison "live" uses the current `usdRates` already fetched server-side at load (same
    ExchangeRateService as the rate-card /api/exchange-rates), so toggling is instant — no second
    fetch. Functionally equivalent to the detail page (stored = locked, current = live market).
- 2026-06-24 — TOGGLE "not working" — root cause = sample data, NOT code:
  - Local DB has NO OXR key and exchange_rates only has stale `seed_data` rows (USD→AUD 2024/2025);
    the service only reads source='openexchangerates', so it uses the HARDCODED fallback rates
    (1 USD = 1.58 AUD = 7.25 CNY = 0.79 GBP = 0.92 EUR). The first sample built upload-time rates
    from those SAME values → upload-time == current → toggle changed nothing (Total change 0,
    hidden) → looked broken.
  - FIX: updated `docs/samples/rate-comparison-sample-data.sql` so upload-time
    `exchange_rate_to_base`/`base_currency_amount` are ~15% below current (factor 0.85 on foreign
    cross-rates). Re-ran. Now per-card upload→current (AUD): CIMC 3,339→3,823; Yusen 3,406→3,949;
    DP World 4,934→5,317. Total change ≈ +AUD 1,409 (+12.07%). Same-currency charges don't move.
  - Login to verify: lovisa@trizel.ai / testingpassword → /home/lovisa-corp/rate-cards/compare →
    CNSHA→NLRTM → Compare. Hard-refresh the page so the client re-fetches the updated amounts.
  - Code was correct (rateMode drives convert/sumForMode via context memo); no code change needed.
- 2026-06-24 — Show base-currency amount in brackets (verification):
  - Dashboard `ChargeCodeBreakdown` (per-charge cells + Total row) and `LanesComparisonTable`
    (per-LSP total) now show the card's BASE-currency amount in brackets next to the converted
    comparison amount, e.g. "AUD 5,317 (USD 3,365)". Source = `storedBaseAmount(charge)` summed,
    formatted with the card's base code via the pure `formatAmount`.
  - Shown only when `rc.currency !== comparisonCurrency` (i.e. a conversion actually happened);
    when the card base equals the comparison currency the main figure already IS the base amount.
  - Bracket = the STORED base_currency_amount (matches rate-card terminology). typecheck clean,
    eslint 0 errors.

## 8. How to resume (if session died)

1. Read this whole file. Check §6 for the last ticked box and §7 for the last log line.
2. `git status` + `git diff` to see what's already changed on the branch (uncommitted WIP).
3. Continue the next unchecked §6 item using the §4 architecture + §5 file plan.
4. Run typecheck/eslint (§4 run commands in SESSION_HANDOVER doc). Never reset the DB.
5. There are **no migrations** for this feature — if you find one, something went wrong; this is
   purely a read-side/UI change.

## 9. Risks / watch-outs

- PostgREST numerics arrive as strings — always `Number()` charge amounts before math (existing
  code already does; keep it).
- `getRate`/cross-rate returns `1` as a "no rate" sentinel — treat `rate === 1` between distinct
  currencies as "no rate" (don't fabricate 1:1). The detail-page context already does this.
- The server still computes per-card `base_currency_amount`/`total_charge` (in rcBase) — keep it;
  the client recomputes the comparison-currency totals on top, and falls back to it when no rate.
- Don't change `ExchangeRateService` or any shared rate-card/PO/export code — scope is comparison
  surfaces only (protects "no impact on other modules").
