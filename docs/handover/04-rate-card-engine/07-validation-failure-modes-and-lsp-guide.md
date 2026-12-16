# Validation Failure Modes & LSP Invoice Formatting Guide

> Read alongside [`03-validation-engine.md`](./03-validation-engine.md).
> Source-of-truth: `packages/features/team-accounts/src/server/services/rate-validation.service.ts`.

## Purpose

This document enumerates every reason a line item on a freight invoice can fail to validate against a contracted rate card, with three lenses on each one:

1. **What the validation engine actually does** (line-numbered references into `rate-validation.service.ts`)
2. **What the user sees in the UI** today
3. **What the LSP needs to do differently** to make the invoice match cleanly

The intended audience is two-sided:

- **LSPs / forwarders** sending us invoices — to know what we need on each line so validation lands as `matched` instead of `unmatched` or `discrepancy`
- **Trizel team** writing rate cards and operating the platform — to spot which failures are data-quality on our side vs. invoice-formatting on the LSP side

## Worked example — QA invoice `1a4aa64e-9ff7-458d-9677-147259d2f7cd`

Used throughout this doc as the running example.

| Field | Value |
|---|---|
| Invoice number | `S00171300/A` |
| Vendor (LSP) | AAW Global Logistics (`aawg`) |
| Shipper | Who Gives a Crap |
| Lane | Qingdao → Sydney |
| Currency | USD |
| Total | $7,400 |
| Status (post-PR #286) | `discrepancy_found` (was: hidden via silent-drop bug) |

**Extracted line items** (from `extracted_data.line_items`):

| # | description | charge_code | quantity | amount |
|---|---|---|---|---|
| 1 | "Freight" | **null** | 1 | $6,200 USD |
| 2 | "Peak Season Surcharge" | **null** | 1 | $1,200 USD |

**Applicable rate card** (`GOOGOO_2026-01-01`, status `approved`, valid `2026-01-01` → `2026-06-30`):

| lane | charge_code | description | amount | UOM |
|---|---|---|---|---|
| CNTAO→AUSYD | `302000` | Ocean Freight | $1,550 | per container |
| CNTAO→AUSYD | `302100` | Peak Season Surcharge | $300 | per container |

The math checks out for a **4-container** shipment: 4 × $1,550 = $6,200 and 4 × $300 = $1,200 — both invoice lines should land as `matched` with $0 difference. They do not. The next section explains why.

---

## The 9 failure modes

Each entry is keyed by the value of `(validation_status, discrepancy_type)` written to `public.line_item_validations`.

### F1. Missing charge_code on the invoice line item

**Engine path:**
`translateChargeCode(null, …)` returns `{chargeCodeId: null}` at [`rate-validation.service.ts:784-786`](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L784-L786). Then `findBestRateMatchForExtracted` short-circuits at [line 1071-1074](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L1071-L1074):

```ts
if (!chargeCodeId) {
  return bestMatch; // empty match, confidence 0
}
```

**Written to DB:**
`validation_status='unmatched'`, `discrepancy_type=null`, `match_confidence=0`, `match_criteria={chargeSegment: null}`, and a structured `match_notes` JSON payload with `reason='unmatched_no_charge_code_on_invoice_line'` and a `humanMessage` telling the LSP to include the charge code. **Reason captured — distinguishable from F3 and F5.**

**UI surface today:**
The line renders with an "unmatched" pill. The reason from `match_notes.humanMessage` is now available to the UI; surface work is tracked separately.

**Why it happens:** the Gemini extraction prompt asks for `charge_code` to be parsed from the description (e.g. `"2005 PTP Charge 1 Freight"` → `charge_code: "2005"`), but if the LSP's PDF uses a description like just `"Freight"` or `"Ocean Freight"` with no numeric code, the extractor returns `null`.

**This is the primary failure for invoice 1a4aa64e.**

**LSP action — what to do:** include the Trizel/UN-EDIFACT charge code at the **start** or **end** of each line description, e.g.:

```
GOOD: "302000 Ocean Freight"
GOOD: "Ocean Freight (302000)"
GOOD: "Peak Season Surcharge - PSS 302100"
BAD:  "Freight"
BAD:  "Ocean Freight"
```

Anywhere a 4–6 digit number sits adjacent to the description, Gemini will pull it.

---

### F2. Vendor uses a non-numeric charge code that has no mapping

**Engine path:**
`translateChargeCode("OF", …)` — strategy 1 looks up `vendor_charge_code_mappings` for `(vendor_account_id, vendor_charge_code='OF')`. If no row exists, strategy 2 tries `parseInt("OF") = NaN` and skips. Returns `{chargeCodeId: null}`. Same downstream behaviour as F1.

**Written to DB:** identical to F1 — including the same structured `match_notes` with `reason='unmatched_no_charge_code_on_invoice_line'`.

**LSP action — what to do:**
- **Preferred:** switch to Trizel/standard numeric charge codes (e.g. `302000`).
- **Alternative:** request the shipper's ops team add a row in `vendor_charge_code_mappings` mapping your alpha code (e.g. `OF`) → Trizel `charge_code_id`. Once mapped, validation will match.

---

### F3. Charge code present and translated, but not in the rate card

**Engine path:**
`chargeCodeId` resolves. `matchAgainstRateCardWithChargeCode` loops over lane pairs, no `laneCharges.find(c => c.charge_code_id === chargeCodeId)` matches in any lane. Returns empty match.

Then back in `validateExtractedLineItem` (post-PR #290, guarded by `failureReason`):

```ts
} else if (chargeCodeTranslation.chargeCodeId) {
  // Only label as unapproved_charge when a card WAS valid for the date
  // but the lane/charge didn't match — the genuine "billed a code your
  // rate card doesn't cover" signal. Date-invalid cards route to F5
  // via match_notes.reason='unmatched_no_active_rate_card_for_invoice_date'.
  if (matchResult.failureReason === 'no_matching_lane_or_charge') {
    discrepancyType = 'unapproved_charge';
  }
}
```

**Written to DB:** `validation_status='unmatched'`, `discrepancy_type='unapproved_charge'`, `match_confidence=0`, plus structured `match_notes` with `reason='unmatched_charge_code_not_in_rate_card'` and a `humanMessage` instructing the LSP to drop the charge or amend the rate card.

Important: `discrepancy_type='unapproved_charge'` is only written when `matchResult.failureReason='no_matching_lane_or_charge'` — i.e. a rate card was valid for the date but the lane/charge didn't match. Date-invalid cards now route to F5's distinct reason instead of being conflated here.

**UI surface today:** "unmatched" pill — `discrepancy_type` value is set but **not rendered in the line item table** yet. Reason is now available via `match_notes.humanMessage`.

**LSP action — what to do:** this charge is not in the agreed rate card. Either drop it from the invoice or request the shipper approve a revised rate card that includes it **before** sending the invoice.

---

### F4. Per-container charge but invoice line `quantity = 1` instead of N containers

**Engine path:**
`calculateExpectedAmount` at [line 1494-1503](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L1494-L1503):

```ts
private calculateExpectedAmount(charge, quantity, uom): number {
  const amount = charge.base_currency_amount ?? charge.charge_amount;
  return amount * quantity;
}
```

No UOM normalisation. No look-up of container count from `extracted_data.containers[]`. Just `rate × quantity`.

So for invoice 1a4aa64e, if F1 were fixed and `charge_code=302000` were present:
- `expectedAmount = $1,550 × 1 = $1,550`
- `invoicedAmount = $6,200`
- `amountDifference = +$4,650` → outside tolerance → `validation_status='discrepancy'`, `discrepancy_type='overcharge'`

**Written to DB:** `discrepancy` + `overcharge` (or `undercharge` if invoice < expected).

**UI surface today:** the line shows the red discrepancy pill with the dollar diff. Looks like the LSP overcharged by $4,650 when actually they billed 4 containers correctly.

**LSP action — what to do:** on per-container charge lines, set `quantity = N` (number of containers). Either:

- **Option A (preferred — one line per charge type):** `description: "302000 Ocean Freight", quantity: 4, rate: 1550, amount: 6200`. Engine will compute `1550 × 4 = 6200` and match.
- **Option B (one line per container):** split into 4 separate rows, each `quantity: 1, rate: 1550, amount: 1550`. Also matches.

**Trizel-side note — partially resolved in PR #290:** the engine now derives N from linked shipment data for `CNTR`, `BL`, and `SHPT` UOMs via `deriveQuantityForUom`, so per-container charges with `quantity=1` on the invoice line will multiply by the actual container count when the invoice's `bol_number` resolves to a shipment (or the count of containers extracted into `extracted_data.containers` as a fallback). `BL`/`SHPT` derive N from the count of resolved shipments. The `match_notes.uomDerivation` block records which source (`shipment_containers`, `extracted_data_containers`, `linked_shipment_count`, etc.) provided N for that line. Charges with other UOMs (`EA`, `UNIT`, `CBM`, `PCT`, …) still rely on the LSP-provided `quantity` per the governance standard.

---

### F5. Rate card valid date range does not cover invoice date

**Engine path:**
[Line 1146-1148](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L1146-L1148):

```ts
if (!this.isRateCardValidForDate(rateCard, invoiceDate)) {
  return bestMatch;
}
```

Card is skipped silently. If all eligible cards are out of range → `validation_status='unmatched'`, `discrepancy_type=null`. Post-PR #290 the `matchAgainstRateCardWithChargeCode` early return now tags the result with `failureReason='no_valid_card_for_date'`, which `findBestRateMatchForExtracted` aggregates and `buildMatchNotes` consumes.

**Written to DB:** `validation_status='unmatched'`, `discrepancy_type=null`, plus structured `match_notes` with `reason='unmatched_no_active_rate_card_for_invoice_date'` and a `humanMessage` telling the operator to check rate card validity. **Now distinguishable from F1/F2 via `match_notes.reason`.**

**LSP action — what to do:** request a rate card extension / renewal **before** submitting invoices for dates outside the current `effective_from..effective_to` window. If you sent an invoice and it's stuck as `unmatched`, check with the shipper whether the rate card period covers your invoice date.

---

### F6. Currency mismatch between invoice line and rate card charge

**Engine path:**
`calculateExpectedAmount` uses `base_currency_amount ?? charge_amount` directly as a number. No currency conversion happens at match time. If the rate card charge is `300 USD` and the invoice line is `300 EUR`, the engine treats them as equal numerically → `matched` with $0 difference, **even though the LSP overcharged by ~$24** (at typical EUR/USD).

**Written to DB:** `matched` — but it's a false positive.

**UI surface today:** green "matched" pill, no warning.

**LSP action — what to do:** bill in the rate-card-agreed currency. Check the rate card's `base_currency` field; that's the currency you must use. If you must bill in a different currency, request the shipper add explicit cross-currency rates with `charge_currency != base_currency` + `exchange_rate_to_base` (see F7).

---

### F7. Exchange rate markup vs. agreed FX

**Engine path:**
When `charge.exchange_rate_to_base` is set, the engine calls `compareExchangeRates(invoiceExchangeRate, rateCardExchangeRate, …)`. If the invoice's implied FX is materially higher than the rate card's: `validation_status='discrepancy'`, `discrepancy_type='exchange_rate_markup'`.

**Written to DB:** `discrepancy` + `exchange_rate_markup`. Stored in `match_criteria.exchangeRate`.

**UI surface today:** red pill but the type "exchange_rate_markup" is not labelled — looks like a generic dollar discrepancy.

**LSP action — what to do:** use the FX rate stated in the rate card. If market has moved meaningfully and you need to bill at a different rate, include a market-rate citation on the invoice (Reuters / ECB / RBA reference date) and notify the shipper for a one-off adjustment.

---

### F8. Lane pair origin/destination mismatch — currently forgiving

**Engine path:**
For `service_scope='PORT_TO_PORT'`, `routeMatches` at [line 1519-1524](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L1519-L1524) checks:

```ts
return (
  lineItem.port_of_loading === lanePair.port_of_loading_code &&
  lineItem.port_of_discharge === lanePair.port_of_discharge_code
);
```

But `lineItem.port_of_loading` is read from the **invoice line item**, not the invoice header. Invoice lines typically don't carry port codes — those live on the invoice header (`extracted_data.origin` / `extracted_data.destination`). So `lineItem.port_of_loading` is usually `undefined`.

At [line 1172-1175](../../../packages/features/team-accounts/src/server/services/rate-validation.service.ts#L1172-L1175):

```ts
const routeMatches = this.routeMatches(lineItem, lane);
if (routeMatches || !lineItem.origin_location) {
  matchingLanes.push({ ...lane, matchingCharge });
}
```

The `|| !lineItem.origin_location` fallback means **any lane with the right charge code passes route validation** when the line item has no origin. Today route does not cause validation failures — but matchCriteria.route might mislead operators with the wrong port code.

**LSP action — what to do:** today nothing required. If we ever tighten the route check, include the port codes (UN/LOCODE — `CNTAO` for Qingdao, `AUSYD` for Sydney) on each line item, or at least on the invoice header in a label Gemini can pick up.

---

### F9. Rate card has wrong UN/LOCODE on a lane pair *(internal data-quality)*

Not an LSP-facing failure — this is a Trizel-side data hygiene issue. Captured here because invoice 1a4aa64e exposed an instance.

**Example from QA:** Rate card `58bd7fde` for vendor `aawg` has two Qingdao lane pairs:
- `CNQIN → AUSYD` — **wrong**; `CNQIN` is Qinhuangdao, not Qingdao
- `CNQDG → AUSYD` — non-standard custom code for Qingdao

Standard UN/LOCODE for Qingdao port is `CNTAO`. A separate older rate card (`5110a0f8`) has the correct `CNTAO → AUSYD` lane. The engine picks whichever passes the route check first (today: all do, see F8).

**Trizel action — what to do:**
- Audit `rate_card_lane_pairs.port_of_loading_code` / `port_of_discharge_code` for non-UN/LOCODE values.
- Provide a validation hook at rate card upload time that flags non-standard codes for review.
- Resolve duplicate rate cards covering the same lane / period.

---

## Quick reference — what to put on an invoice for clean matching

```
For each charge line in your invoice:

  description : "<TRIZEL_CHARGE_CODE> <human description>"
                 e.g. "302000 Ocean Freight"
                 e.g. "Peak Season Surcharge (302100)"

  quantity    : N (number of units the charge is billed against —
                   containers, shipments, packages, whatever the
                   rate card UOM says)

  rate        : <per-unit rate matching the rate card>

  amount      : quantity × rate   (this gets sanity-checked too)

  currency    : <same as rate card base_currency>
                ISO 4217 3-letter code (USD, EUR, AUD, …)

For the invoice header:

  invoice_date    : within the rate card's effective period
  carrier_name    : matches the rate card vendor
  origin          : ideally UN/LOCODE; the city name works too
  destination     : ideally UN/LOCODE; the city name works too
```

## What the validation engine currently surfaces vs. what it should

| Diagnostic | Engine knows it | Stored in DB | Rendered in UI |
|---|---|---|---|
| `unmatched` (no charge code) | ✓ | ✓ status + `match_notes.reason='unmatched_no_charge_code_on_invoice_line'` | ✓ pill, reason available via `match_notes.humanMessage` |
| `unmatched` (charge code → no rate card row) | ✓ as `unapproved_charge` | ✓ in `discrepancy_type` + `match_notes.reason='unmatched_charge_code_not_in_rate_card'` | ✗ not labelled yet — reason available via `match_notes.humanMessage` |
| `discrepancy / overcharge` | ✓ | ✓ + `match_notes` with expected vs invoiced breakdown | ✓ amount diff shown |
| `discrepancy / undercharge` | ✓ | ✓ + `match_notes` with expected vs invoiced breakdown | ✓ amount diff shown |
| `discrepancy / exchange_rate_markup` | ✓ | ✓ + `match_notes.reason='discrepancy_exchange_rate_markup'` | ✗ not labelled — looks like generic diff |
| Rate card valid-date miss | ✓ (post-PR #290) | ✓ `match_notes.reason='unmatched_no_active_rate_card_for_invoice_date'` | ✗ available via `match_notes.humanMessage` |
| Per-container quantity (CNTR/BL/SHPT UOMs) | ✓ (post-PR #290 via `deriveQuantityForUom`) | ✓ `match_notes.uomDerivation` records the N source | ✗ not surfaced yet |
| Per-container quantity (other UOMs) | ✗ engine trusts line.quantity per governance policy | n/a | n/a |
| Currency mismatch (numeric collision, no FX) | ✗ false positive `matched` | ✗ | ✗ |
| Lane pair UN/LOCODE bad on rate card | ✗ engine forgives via route fallback | ✗ | ✗ |

The remaining "✗" rows are concrete follow-up tickets if we want better diagnostics. The "✓" rows are where LSPs can act today to produce clean validation; the structured `match_notes` payload now gives the UI everything it needs to render specific reasons per row.

---

## Verifying on a specific invoice

Run this SQL on the target environment (replace the UUID):

```sql
SELECT
  li.line_number,
  li.description,
  li.unit_rate,
  li.total_amount,
  liv.validation_status,
  liv.discrepancy_type,
  liv.match_confidence,
  liv.match_criteria,
  liv.match_notes,
  liv.expected_amount,
  liv.amount_difference
FROM public.invoice_line_items li
LEFT JOIN public.line_item_validations liv ON liv.line_item_id = li.id
WHERE li.invoice_id = '<INVOICE_UUID>'
ORDER BY li.line_number;
```

Cross-reference each line with the failure table above. `match_notes` carries a `reason` token and a `humanMessage` — use the reason token as the primary signal:

- `match_notes.reason='unmatched_no_charge_code_on_invoice_line'` → **F1** or **F2**
- `match_notes.reason='unmatched_charge_code_not_in_rate_card'` (and `discrepancy_type='unapproved_charge'`) → **F3**
- `match_notes.reason='unmatched_no_active_rate_card_for_invoice_date'` → **F5**
- `match_notes.reason='discrepancy_overcharge'` / `discrepancy_undercharge` — inspect `match_notes.uomDerivation` to tell whether the engine multiplied by the linked-shipment count (typical post-PR #290) or fell back to line quantity. **F4** is the suspect when the LSP billed quantity=1 on a per-container charge.
- `match_notes.reason='discrepancy_exchange_rate_markup'` → **F7**
- `validation_status='matched'` but the user reports overbilling → suspect **F6** (currency mismatch — still not detected)

---

*Last updated: 2026-05-25. Derived from `rate-validation.service.ts` post-PR #290 (UOM-aware `expected_amount` + structured `match_notes`), and QA invoice `1a4aa64e-9ff7-458d-9677-147259d2f7cd`.*
