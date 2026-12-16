---
created: 2026-04-13T01:15:00.000Z
title: Rate comparison module UX overhaul — hide charts, fix zero values, dedup carriers
area: ui
files:
  - apps/web/app/home/[account]/rate-cards/compare/page.tsx
  - apps/web/app/home/[account]/rate-cards/compare/dashboard/page.tsx
  - apps/web/app/home/[account]/rate-cards/_components/rate-comparison-dashboard.tsx:343-1460
  - apps/web/app/home/[account]/rate-cards/_components/rate-comparison-filters.tsx
  - apps/web/app/home/[account]/rate-cards/_components/rate-comparison-results.tsx:252
  - apps/web/app/home/[account]/rate-cards/_components/rate-comparison-view.tsx:177
  - apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-comparison.ts:229-406
  - apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-comparison-all-lanes.ts:202-382
  - apps/web/app/home/[account]/rate-cards/_lib/server/rate-comparison-filters.ts:469-627
---

## Problem

Rate comparison module has multiple UX and data issues:

1. **Charts are clunky** — 6 chart components (bar, pie, stacked bar, line, etc.)
   make the page feel heavy. Keep only: simulation settings, charge detail
   breakdown TABLE (not chart), and overall comparison section.

2. **Zero-value "Lowest" bug** — Some lane pairs show total_charge = 0 and get
   marked as "Lowest". Root cause: seed data rate card SUPP00123_2025-08-01
   has `base_currency_amount = NULL` for all charges (uploaded before FX
   computation was added). The comparison engine has runtime conversion
   (line 229-253 in rate-card-comparison.ts) that should fix this, but the
   charge breakdown component may read values from a different path that
   skips runtime conversion.

3. **Same vendor with different carriers shows as duplicates** — When a vendor
   has 5 carriers on the same lane (from CSV carrier splits), all 5 appear
   as separate entries in the comparison. Should show only the lowest-cost
   carrier per vendor per lane.

4. **Filters show non-comparable options** — Dropdowns include locations/modes
   where only one vendor has coverage, making those selections useless
   (no comparison possible). Should only show filter options where 2+ vendors
   have matching lane pairs.

## Investigation findings

### DB state (local/QA)
- Rate card `1279e6a4-4ae5-4a91-830c-fe0436f711b5` (SUPP00123_2025-08-01)
  vendor `b6000000-0000-0000-0000-000000000006`, base_currency AUD, is_active=true
- All charges have `base_currency_amount = NULL` but valid `charge_amount`
  and `exchange_rate_to_base` (0.209 CNY→AUD, 1.434 USD→AUD)
- Example lane CNSHG→AEJEA: 15 charges, total charge_amount = 8244 CNY+USD,
  total base_currency_amount = NULL

### Comparison engine architecture
- **No DB cache** — all comparisons computed on-the-fly
- **Lane matching key**: origin + destination + container_type + container_size + transport_mode + service_type
- **Runtime FX conversion**: rate-card-comparison.ts:228-253 (converts NULL base_currency_amount)
- **Dedup**: skips same vendor with same total_charge (line 361), but NOT same vendor with different carriers
- **Sort**: ascending by total_charge within each lane group

### Charts to hide (wrap in {false && ...})
1. PriceComparisonChart (bar, line 444)
2. SavingsDistributionChart (pie, embedded)
3. LSPPerformanceChart (embedded)
4. ChargeCodeBreakdown stacked bar chart (line 850) — keep the TABLE version
5. CostScalingChart (line 1460)
6. DetailedCostProjections (embedded)

### Components to keep visible
- SimulationControlPanel (line 1193)
- Charge detail breakdown TABLE
- MetricsOverview (line 343) — 4 cards
- LanesComparisonTable

## Solution

### Fix 1: Hide charts
Wrap all 6 chart components in `{false && (...)}` in rate-comparison-dashboard.tsx.
Don't delete — may be re-enabled later.

### Fix 2: Zero-value filter
- In totalCharge computation (3 files, 3 locations), treat total <= 0 as invalid
- Filter out rate cards with total_charge <= 0 from lane groups
- Never mark 0 as "Lowest"
- Also fix the charge breakdown to use runtime-converted values

### Fix 3: Same-vendor carrier dedup
- In the lane grouping logic, when multiple entries exist for the same
  vendor_account_id on the same lane, keep only the one with the lowest
  total_charge (best carrier for that vendor)
- Affects rate-card-comparison.ts:350-375 and rate-card-comparison-all-lanes.ts

### Fix 4: Filters — only comparable options
- In rate-comparison-filters.ts getFilterOptions(), after building option lists,
  remove any option that would result in < 2 vendors matching
- This requires a pre-computation pass: for each filter value, count distinct
  vendor_account_ids that have lanes matching it

## Risk
Medium. Changes touch the comparison engine (3 server files) and the main
dashboard component (~2300 lines). Chart hiding is low-risk (just wrapping).
Zero-value and dedup fixes need careful testing against real QA data.
