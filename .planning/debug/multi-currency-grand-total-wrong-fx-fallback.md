---
status: diagnosed
trigger: "Phase 50 UAT Test 4 — Multi-Currency Line Items show wrong grand total; PLN line is added to EUR without FX conversion; openexchangeapi fallback not invoked."
created: 2026-05-19T00:00:00Z
updated: 2026-05-19T00:00:00Z
---

## Current Focus

hypothesis: "CONFIRMED — `calculateGrandTotal` in currency-helpers.ts uses `item.converted_amount ?? item.amount` and sums the result without FX conversion. When Gemini fails to populate `converted_amount`/`exchange_rate`, the foreign-currency `amount` is added as-if-it-were-already-in-base-currency. No openexchangeapi fallback is invoked anywhere on the invoices code path; the existing ExchangeRateService lives in the rate-cards module and is never wired into invoice extraction, display, or persistence."
test: "Read currency-helpers.ts; read multi-currency-line-items.tsx; grep for ExchangeRateService usage; grep for openexchange* in invoices and edge functions; check git log on currency-helpers.ts and multi-currency-line-items.tsx."
expecting: "Confirm bug location + confirm Phase 50 did not introduce it."
next_action: "DIAGNOSIS COMPLETE — return ROOT CAUSE FOUND structured response."

## Symptoms

expected: "Multi-Currency Line Items grand total = sum of FX-converted amounts in base currency. When invoice lacks exchange rate, fetch from openexchangeapi dynamically. For WWTAN_C82F1AEE5A4F4321A27E6D0B4F3F29EB: PLN 169.64 -> ~€40 EUR, grand total ~€80 EUR (or €40 if PLN is duplicate)."
actual: "PLN 169.64 is rendered as converted_amount €169.64 (exchange rate N/A). Grand total = €40 + €169.64 = €209.64. openexchangeapi fallback is NOT called."
errors: "None"
reproduction: "Open invoice WWTAN_C82F1AEE5A4F4321A27E6D0B4F3F29EB, view Multi-Currency Breakdown."
started: "Reported pre-existing; surfaced during Phase 50 UAT 2026-05-19."

## Eliminated

(none — first-hypothesis confirmation; no falsified hypotheses needed)

## Evidence

- timestamp: 2026-05-19T00:01:00Z
  checked: "apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx — render path"
  found: |
    Line 123:  const grandTotal = calculateGrandTotal(safeLines);
    Line 262-265:
      formatCurrency(
        item.converted_amount ?? item.amount,
        baseCurrency,    // <-- key bug: formats item.amount AS IF it were baseCurrency, regardless of item.currency_code
      )
  implication: |
    The "Converted to {baseCurrency}" column literally treats the raw amount in the foreign currency
    as if it were already in the base currency when converted_amount is null. The label says EUR
    but the number is PLN. The same fallback runs again in calculateGrandTotal.

- timestamp: 2026-05-19T00:02:00Z
  checked: "apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts:144-155 — calculateGrandTotal"
  found: |
    export function calculateGrandTotal(
      lineItems: Array<{ converted_amount?: number | null; amount: number; }>
    ): number {
      return lineItems.reduce((sum, item) => {
        const amount = item.converted_amount ?? item.amount;   // <-- BUG: no FX conversion
        return sum + amount;
      }, 0);
    }
  implication: |
    Naive summation: PLN amount is silently added to EUR amount. No FX lookup, no
    detection of currency mismatch, no fallback fetch. The function signature does
    not even include `currency_code` — it's structurally impossible to convert here.

- timestamp: 2026-05-19T00:03:00Z
  checked: "apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts:95-110 — calculateCurrencySubtotal"
  found: |
    Filters by currency_code and sums original_amount ?? amount. Correct for
    same-currency subtotals (PLN subtotal = 169.64, EUR subtotal = 40.00 — matches screenshot).
  implication: "Subtotals are correct by design; only the grand-total and the per-row converted column are wrong."

- timestamp: 2026-05-19T00:04:00Z
  checked: "Grep for openexchangerates/openexchangeapi across apps/web and packages"
  found: |
    Hits only in:
      - apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts (full service)
      - apps/web/app/api/exchange-rates/route.ts (HTTP)
      - apps/web/app/api/cron/refresh-exchange-rates/route.ts (cron)
      - apps/web/.env.example
      - test files
    Zero hits in apps/web/app/home/[account]/invoices/** or apps/web/supabase/functions/**.
  implication: "OXR service exists but is rate-cards-only. Invoices side has zero integration."

- timestamp: 2026-05-19T00:05:00Z
  checked: "apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts"
  found: |
    ExchangeRateService.getRate(from, to, date?, accountId?) supports:
      - account_exchange_rates table (custom rates) — line 252+
      - exchange_rates table cache — line 359+
      - OXR API live fetch + upsert — line 160+ (uses OPEN_EXCHANGE_RATES_APP_ID)
      - Most-recent-cached fallback — line 389+
      - Hardcoded fallback (PLN: 4.05 USD-based) — line 416-440
    All four tiers exist; just never imported by invoice code.
  implication: |
    Fix is straightforward: import this service at the FX-fallback point. The plumbing
    is already built and tested. The user's claim ("we used to call openexchangeapi
    dynamically") is fulfilled by ExchangeRateService — but it was wired into rate-cards
    only, never into invoice extraction/display.

- timestamp: 2026-05-19T00:06:00Z
  checked: "apps/web/supabase/functions/process-invoice/index.ts — extraction + storage"
  found: |
    Lines 253-256: Gemini prompt instructs to extract converted_amount/exchange_rate when conversion is on the invoice.
    Lines 322-352: Examples show null fields for single-currency and populated fields for multi-currency.
    Line 599-601: Falls back to empty array if Gemini returns non-array.
    Line 731-747: Bulk-stores `extracted_data: invoiceData` (Gemini's JSON, unmodified) into invoices.extracted_data.
    NO post-extraction step fetches missing exchange rates or fills in converted_amount.
  implication: |
    For WWTAN invoice: PDF apparently lacks an embedded FX rate row (PLN charge is
    shown in its original currency). Gemini correctly leaves exchange_rate/converted_amount
    as null. The edge function then stores those nulls. The UI then naively renders
    `amount` as if it were baseCurrency. No code path attempts to enrich the missing FX
    data at extraction, save, or render time.

- timestamp: 2026-05-19T00:07:00Z
  checked: "apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx:1546-1556"
  found: |
    <MultiCurrencyLineItems
      lineItems={enhancedExtractedData.line_items}
      baseCurrency={enhancedExtractedData.currency || invoice.currency}
      ... />
    Component reads from extracted_data.line_items (the raw Gemini blob), not from the
    normalised invoice_line_items table.
  implication: "Render is server-data-driven; whatever was stored by process-invoice is what gets summed."

- timestamp: 2026-05-19T00:08:00Z
  checked: "git log --follow for currency-helpers.ts and multi-currency-line-items.tsx"
  found: |
    currency-helpers.ts:
      6e3544de complete-invoice-extraction (2025-11-23) — file created with buggy calculateGrandTotal
      (no later commits)
    multi-currency-line-items.tsx:
      6e3544de complete-invoice-extraction (2025-11-23) — created
      fc336c48 feat(50-07): wrap multi-currency-line-items in EditableSectionWrapper (2026-05-18)
    Phase 50-07 diff in fc336c48: added EditableSectionWrapper, edit form, CorrectedFieldBadge,
    i18n toast — DID NOT touch the calculateGrandTotal call or the
    `item.converted_amount ?? item.amount` fallback. The buggy lines were copy-preserved verbatim.
    Inspection of 6e3544de:multi-currency-line-items.tsx confirms `item.converted_amount ?? item.amount`
    (line 222) and `calculateGrandTotal(lineItems)` (line 131) were present before Phase 50.
  implication: |
    PRE-EXISTING. Phase 50-07 surfaced the bug during UAT because it forced re-testing
    of the multi-currency card, but did not introduce it. Bug has lived in production
    since 2025-11-23 ("complete-invoice-extraction" commit).

## Resolution

root_cause: |
  Two concrete defects on the invoice rendering path, plus one architectural omission:

  1. `apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts:144-155` —
     `calculateGrandTotal` sums `item.converted_amount ?? item.amount` with no currency
     awareness. When `converted_amount` is null (no FX in extracted data), the raw
     foreign-currency `amount` (PLN 169.64) is added directly to base-currency amounts
     (EUR 40.00) producing 209.64 with no conversion. The function signature does not
     accept `currency_code` or a base-currency parameter, so it is structurally unable
     to perform conversion even if it wanted to.

  2. `apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx:262-265` —
     The "Converted to {baseCurrency}" cell renders
     `formatCurrency(item.converted_amount ?? item.amount, baseCurrency)` so when the
     fallback triggers, it labels the raw PLN amount with the EUR symbol. The cell
     shows €169.64 even though the underlying number is 169.64 PLN.

  3. Architectural omission: an existing `ExchangeRateService`
     (`apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts`)
     already provides a 4-tier rate lookup (account custom → exchange_rates cache →
     OXR live fetch via `OPEN_EXCHANGE_RATES_APP_ID` → hardcoded fallback including
     PLN/EUR). It is NEVER imported or invoked by:
       - `apps/web/supabase/functions/process-invoice/index.ts` (no post-extraction enrichment;
         Gemini-extracted nulls are persisted verbatim into `invoices.extracted_data`)
       - the multi-currency display path (`multi-currency-line-items.tsx` / `currency-helpers.ts`)
       - any save/edit path (`invoice-edit-actions.ts`)

     The user's "we used to call openexchangeapi dynamically when DB rates are not
     available" describes the design intent of `ExchangeRateService`. That service was
     wired into rate-cards only — invoices never participated.

fix: ""
verification: ""
files_changed: []
