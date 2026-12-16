---
status: diagnosed
phase: 50-editable-invoice-detail-fields
source:
  - 50-01-SUMMARY.md
  - 50-02-SUMMARY.md
  - 50-03-SUMMARY.md
  - 50-04-SUMMARY.md
  - 50-05-SUMMARY.md
  - 50-06-SUMMARY.md
  - 50-07-SUMMARY.md
  - 50-08-SUMMARY.md
  - 50-09-SUMMARY.md
  - 50-10-SUMMARY.md
started: 2026-05-19T21:35:00Z
updated: 2026-05-19T22:55:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: |
  Kill the running dev server. Start it fresh (`pnpm --filter web dev`). Navigate
  to an invoice detail page. The page renders without server-side or hydration
  errors. The new `is_user_correction` audit-trail column is reachable (no DB
  errors when loading correctedFields for the invoice).
result: pass

### 2. Header Section — Inline Edit
expected: |
  On `/home/<account>/invoices/<id>` for an EDITABLE invoice (status: received,
  validated, or discrepancy_found), the Header card shows a pencil ✏️ button.
  Clicking it switches the card into edit mode with form inputs for invoice
  number, invoice date, due date, vendor name, total amount, and currency.
  Save persists the change and exits edit mode. A small "corrected" pencil
  badge appears next to fields you changed.
result: issue
reported: "The buttons are overlapping the content fields"
severity: cosmetic
artifact: /Users/sanjeevkumar/Desktop/invoice_header_button_overlap.png

### 3. JSONB Sections (Tax / Voyage / Exchange / Route) — Inline Edit
expected: |
  Each of the Tax Summary, Voyage Details, Exchange Rate Summary, and Route
  Timeline cards exposes its own pencil ✏️ button. Editing any field in each
  section and saving persists the value and renders a corrected badge next to
  the changed field.
result: issue
reported: "The pencil overlaps with the \"Total beofre tax\" amount line."
severity: cosmetic

### 4. Array Sections (Container Details + Multi-Currency Line Items) — CRUD
expected: |
  Container Details Grid and Multi-Currency Line Items support add / edit /
  delete operations inside the section's edit mode. Save persists the entire
  list as the new state; deleted rows disappear; added rows appear.
result: issue
reported: |
  "Multi-currency and further line items show wrong total and no exchange rates
  are present in the invoice. If there is no exchange rate present, we used to
  call openexchangeapi dynamically if base rates are not available in DB. That's
  also not working. So actually the total is 40 EUR (converting 169.64 PLN to
  EUR). but the invoice shows as 209.64 EUR (adding both PLN and EUR together).
  Source: /Users/sanjeevkumar/Documents/Lovisa prod Invoices/WWTAN_C82F1AEE5A4F4321A27E6D0B4F3F29EB.pdf"
severity: major
artifact: /Users/sanjeevkumar/Desktop/wrong_total_calculation.png
notes: |
  IMPORTANT SCOPE NOTE — this bug is about multi-currency conversion math and
  exchange-rate fallback (openexchangeapi). It is NOT a Phase 50 regression;
  the inline-edit feature is layered on top of an already-broken display.
  Phase 50 Test 4's CRUD scope (add/edit/delete + save on the array sections)
  was VERIFIED WORKING by the user — the only issue is the displayed totals.
  Recommend filing as a separate phase/issue against the multi-currency
  extraction or display pipeline.

### 5. Extracted Line Items — Full CRUD
expected: |
  On the Extracted Line Items card, you can add a new line, edit an existing
  line's fields, and delete a line, then Save. All three changes persist
  after the save round-trip. The save button is visible only while in edit
  mode.
result: issue
reported: "nope. adding new line item didnt work. it said, it added, but i tried refreshing the page, but the new row is not visible"
severity: major
db_verification: |
  Queried public.invoice_line_items for invoice bd37addc-44d4-41df-97ae-4b0b1c4cbe18.
  Only 2 rows exist (original AI-extracted items: "Customs Handling Fee Import"
  €40.00 and "PLN Charge" 169.64). No third row was inserted. Save action
  reported success but did NOT persist to DB.

### 6. Vendor Rematch on vendor_name Change
expected: |
  Edit the Header section and change ONLY the `vendor_name` field, then save.
  The save toast (or section feedback) indicates a vendor rematch occurred.
  If the new vendor maps to a known LSP/vendor relationship, `vendor_account_id`
  is updated; otherwise it is cleared. Editing other header fields (e.g. just
  the invoice number) does NOT trigger a rematch.
result: skipped
reason: "we cant test this one as the vendor is not there in db for this invoice"

### 7. Sync Validation Re-run on Save
expected: |
  After saving any section, the invoice's validation status / discrepancies
  reflect the new values without a manual page reload. (E.g. correcting a
  total that was previously flagged as a discrepancy clears that
  discrepancy after the save completes.)
result: pass

### 8. Status Gating — Terminal-State Invoice is Read-Only
expected: |
  Open an invoice in a terminal status (`approved`, `paid`, `disputed`, or
  `processing`). NO pencil ✏️ edit buttons appear on any section, OR they
  appear in a disabled state with a tooltip explaining why edits are
  blocked (e.g. "Cannot edit — invoice is approved"). Attempting to bypass
  via the server action is rejected.
result: pass

### 9. Corrected Field Badge + Hover Tooltip
expected: |
  After saving an inline edit, a small pencil icon / badge appears next to
  each changed field. Hovering the badge shows a tooltip with "corrected
  by {user name} on {date}". The badge is derived from the audit trail —
  it persists across reloads.
result: issue
reported: "the tool tip is showing somewhere else. not near the icon"
severity: cosmetic

### 10. Keyboard Shortcuts in Edit Mode
expected: |
  While a section is in edit mode: pressing ESC discards changes and
  returns to read mode (no save). Pressing Cmd+Enter (Mac) or Ctrl+Enter
  (Win) triggers Save without needing to click the save button.
result: pass

### 11. Legacy `/edit` Page Removed
expected: |
  Navigating directly to `/home/<account>/invoices/<id>/edit` returns a
  404 (or the page no longer exists in the app). No nav links anywhere in
  the invoice detail UI point at `/edit`. The legacy `PUT /api/invoices/<id>`
  route is gone too — the inline-edit server actions are now the only
  write path.
result: pass

## Summary

total: 11
passed: 5
issues: 5
pending: 0
skipped: 1
blocked: 0

## Gaps

- truth: "Save/Cancel action buttons in Header edit mode sit outside the form field area (no overlap with inputs)"
  status: failed
  reason: "User reported: The buttons are overlapping the content fields"
  severity: cosmetic
  test: 2
  artifacts:
    - /Users/sanjeevkumar/Desktop/invoice_header_button_overlap.png
    - path: apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
      line: 136
      issue: "Action-button container is `<div className=\"absolute right-0 top-0 flex items-center gap-1 z-10\">` with no padding reserved on the content slot — buttons anchor flush to CardContent's inner rect."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx
      lines: "1026-1267"
      issue: "Header renderEdit is `grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4` whose row 1 / col 3 is Due Date — collides with absolute top-right buttons."
  notes: |
    Header is fully functional in edit mode — all 6 inputs render (Invoice Number,
    Invoice Date, Due Date, Vendor Name, Total Amount, Currency). The Save (✓)
    and Cancel (X) icon buttons render at top-right of the card and visually
    overlap the Due Date input field. Layout regression in EditableSectionWrapper
    or the Header section's renderEdit wrapper; functionality not affected.
  root_cause: "EditableSectionWrapper renders its action UI (✏️ read / ✓✕ edit) as `absolute right-0 top-0` with no top-right padding reserved on the content slot. Header's 3-column grid puts an input in row 1 / column 3, which lands directly under the button bar."
  missing:
    - "Restructure EditableSectionWrapper to render action buttons in a flex header row above the content (replaces absolute positioning) OR reserve `pt-10 pr-2` zone on the wrapper root."
    - "Approach (b) — dedicated header slot — is preferred: cleaner, no edge cases at small viewports."
    - "Single-file change; no consumer code needs to update."
  debug_session: .planning/debug/header-action-buttons-overlap-fields.md
  also_resolves: [3, 9]

- truth: "Pencil ✏️ edit button on JSONB sections (Tax Summary etc.) sits outside the section's content (no overlap with displayed values)"
  status: failed
  reason: "User reported: The pencil overlaps with the \"Total beofre tax\" amount line."
  severity: cosmetic
  test: 3
  artifacts:
    - path: apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
      line: 136
      issue: "Same absolute-positioned action region as Gap test=2; read-mode pencil uses opacity-0 group-hover:opacity-100 which masks-but-doesn't-fix the structural overlap."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx
      lines: "201-225"
      issue: "First row right-aligns the largest currency value with no top/right padding to dodge the action region."
    - "Same pattern in voyage-details-card.tsx, exchange-rate-summary.tsx, route-timeline-card.tsx — all consume the wrapper identically."
  notes: |
    Same root pattern as Gap #1 (Test 2): the EditableSectionWrapper positions
    its action UI (pencil in read mode, ✓/X in edit mode) absolutely inside the
    card and they collide with content. Reported specifically on the Tax Summary
    card overlapping the "Total before tax" row. Likely a single fix in
    apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
    (or its callers) will resolve all 8 sections at once.
  root_cause: "Same as Test 2: EditableSectionWrapper's `absolute right-0 top-0` action region collides with the first row of any content that right-aligns a value. Tax Summary's `flex justify-between` row with a `text-lg` amount makes it most visually obvious. The opacity-0/group-hover mask on the read-mode pencil hides the symptom in idle state but the structural overlap is the same defect."
  missing:
    - "Fix EditableSectionWrapper as described in Test 2's missing list (dedicated header slot or reserved padding zone)."
    - "Same single-file fix closes Tests 2, 3, and 9 (tooltip anchor)."
  debug_session: .planning/debug/pencil-overlaps-section-content.md
  also_resolves: [2]

- truth: "Multi-Currency Line Items grand total reflects FX-converted base-currency math, with exchange rates either extracted from invoice or fetched dynamically from openexchangeapi when DB rates are absent"
  status: failed
  reason: |
    User reported: "Multi-currency and further line items show wrong total and no
    exchange rates are present in the invoice. If there is no exchange rate
    present, we used to call openexchangeapi dynamically if base rates are not
    available in DB. That's also not working. So actually the total is 40 EUR
    (converting 169.64 PLN to EUR). but the invoice shows as 209.64 EUR (adding
    both PLN and EUR together)."
  severity: major
  test: 4
  scope_note: "PRE-EXISTING — not introduced by Phase 50. Affects extraction/display pipeline. Phase 50 inline-edit is layered on top of broken upstream data."
  artifacts:
    - /Users/sanjeevkumar/Desktop/wrong_total_calculation.png
    - "Source PDF: /Users/sanjeevkumar/Documents/Lovisa prod Invoices/WWTAN_C82F1AEE5A4F4321A27E6D0B4F3F29EB.pdf"
  notes: |
    Two distinct failure modes in one report:
    1. Exchange rates not populated on line items (shown as N/A) — Gemini
       extraction either missed them or the PDF doesn't carry them inline.
    2. Fallback to openexchangeapi when DB rates absent is not running. Net
       result: PLN 169.64 displays as €169.64 (treated as 1:1) and is summed
       with the €40.00 EUR line to produce a wrong Grand Total of €209.64.
       Correct: PLN 169.64 ≈ €40, so Grand Total should be ≈ €80 (or €40 if
       the PLN is the original of the same charge — needs cross-check against
       the source PDF).
    File pointers for investigation:
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
    - apps/web/app/home/[account]/invoices/_lib/server/... (currency conversion service)
    - Wherever openexchangeapi fallback lives (likely a server util or edge fn)
  root_cause: |
    Three coordinated defects:
    1. `currency-helpers.ts:144-155` `calculateGrandTotal` reduces `item.converted_amount ?? item.amount` with NO currency awareness — when Gemini fails to extract `converted_amount` (null), the raw foreign amount (PLN 169.64) is summed directly with the base-currency line (EUR 40.00) producing 209.64. Function signature can't even accept a base currency.
    2. `multi-currency-line-items.tsx:262-265` renders `formatCurrency(item.converted_amount ?? item.amount, baseCurrency)` so the raw PLN amount is mislabelled as €169.64.
    3. ARCHITECTURAL OMISSION — A complete `ExchangeRateService` exists at apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts with a 4-tier lookup (account custom rates → exchange_rates cache table → OXR live fetch via OPEN_EXCHANGE_RATES_APP_ID → hardcoded fallback that includes PLN: 4.05). It is NEVER imported by process-invoice/index.ts, multi-currency-line-items.tsx, or currency-helpers.ts. The user's recollection ("we used to call openexchangeapi dynamically") describes the design intent — but it was only wired into rate-cards; invoices never participated.
    PHASE 50 CAUSATION: PRE-EXISTING. `git log --follow` proves currency-helpers.ts and multi-currency-line-items.tsx were both created in commit 6e3544de (2025-11-23). Phase 50-07 (commit fc336c48) merely wrapped the existing buggy display in EditableSectionWrapper — it did not introduce the math defect.
  artifacts:
    - /Users/sanjeevkumar/Desktop/wrong_total_calculation.png
    - "Source PDF: /Users/sanjeevkumar/Documents/Lovisa prod Invoices/WWTAN_C82F1AEE5A4F4321A27E6D0B4F3F29EB.pdf"
    - path: apps/web/app/home/[account]/invoices/_lib/utils/currency-helpers.ts
      lines: "144-155"
      issue: "calculateGrandTotal sums without FX awareness; signature has no base-currency argument."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
      lines: "262-265"
      issue: "Renders raw foreign-currency amount with base-currency symbol when converted_amount is null."
    - path: apps/web/supabase/functions/process-invoice/index.ts
      lines: "731-747"
      issue: "Persists Gemini's extracted_data verbatim with no FX enrichment step."
    - path: apps/web/app/home/[account]/rate-cards/_lib/server/exchange-rate-service.ts
      issue: "Fully implemented 4-tier FX service (custom → DB cache → OXR live → hardcoded fallback incl. PLN: 4.05) that should be reused on the invoices path but currently is not."
  missing:
    - "Extend currency-helpers.calculateGrandTotal to accept baseCurrency + rates: Record<string, number>; skip-or-convert per item instead of blindly summing."
    - "On the multi-currency render path, fetch missing rates server-side via ExchangeRateService.getRates(baseCurrency, foreignCurrencies, invoiceDate, accountId) and hydrate converted_amount/exchange_rate before passing to the component."
    - "Ideally also enrich at extraction time inside process-invoice/index.ts so persisted extracted_data is self-consistent and inline edits don't have to re-enrich."
    - "OUT OF PHASE 50 SCOPE — recommend filing as a separate phase (e.g. Phase 51: Invoice multi-currency FX correctness)."
  debug_session: .planning/debug/multi-currency-grand-total-wrong-fx-fallback.md

- truth: "Adding a new line item via Extracted Line Items inline edit persists to the DB and remains visible after page refresh"
  status: failed
  reason: "User reported: nope. adding new line item didnt work. it said, it added, but i tried refreshing the page, but the new row is not visible"
  severity: major
  test: 5
  scope_note: "PHASE 50 REGRESSION — full-list save flow delivered in Plan 50-06 (updateInvoiceLineItemsAction)."
  db_verification: |
    After the user's reported add+save on invoice bd37addc-44d4-41df-97ae-4b0b1c4cbe18,
    public.invoice_line_items still contains only the 2 original AI-extracted rows
    ("Customs Handling Fee Import" €40.00, "PLN Charge" 169.64). The third row the
    user added is NOT in the DB. The save action reported success in the UI but
    the persist step silently dropped the new row.
  notes: |
    Hypotheses pre-formed (all REFUTED) + two new confirmed:
      H1 (payload excluded new row) — REFUTED. Unit test proves new row is in payload.
      H2 (RLS/FK rejection swallowed) — REFUTED. gateInvoiceEdit and toast.promise both correct.
      H3 (stale snapshot overwrite) — REFUTED. window.location.reload() is a full doc reload.
      H4 (_isNew/_localKey not stripped) — REFUTED. Strip destructure works.
      H5 (wrong-scope insert) — REFUTED. Write scope matches read scope.
      H6 (storage mismatch) — CONFIRMED. UI reads JSONB, action writes only the relational table.
      H7 (broken id contract) — CONFIRMED. JSONB-fed rows have no `id`, so EVERY save is delete-all + insert-all.
  root_cause: |
    Storage-mismatch bug at the UI ↔ server-action seam, compounded by a broken id-contract:

    PRIMARY (explains the visible symptom): invoice-detail-view-client.tsx:1682 feeds
    `<ExtractedLineItems lineItems={invoiceDetail.extracted_data.line_items} />`
    — the UI reads from the JSONB column `invoices.extracted_data.line_items`.
    But invoice-edit-actions.ts:363-540 (updateInvoiceLineItemsAction) writes ONLY
    to the `invoice_line_items` relational table — it never updates the JSONB.
    After window.location.reload(), the UI re-reads the same untouched JSONB and
    the new row is invisible. The legacy per-row save line-item-actions.ts:122-176
    wrote to BOTH JSONB and table — which is why the old flow worked.

    SECONDARY (data-loss risk): extracted-line-items.tsx:266 destructures `id` from
    each row to build the payload, but rows fed from JSONB have NO `id` property
    (CurrencyLineItem in enhanced-extracted-data.schema.ts:69-90 has no id field).
    So the strip evaluates to id: undefined for ALL rows, not just new ones. The
    server (invoice-edit-actions.ts:387-398) then treats every existing row as
    DELETE and every payload row as INSERT — every save silently rewrites the
    entire relational table.

    PHASE 50 CAUSATION: PHASE 50 REGRESSION. Plans 50-03 and 50-06 introduced this
    seam by writing to invoice_line_items instead of dual-writing as the legacy
    per-row action did.
  artifacts:
    - path: apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx
      line: 1682
      issue: "UI reads line items from `invoiceDetail.extracted_data.line_items` (JSONB), not the relational table."
    - path: apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
      lines: "363-540"
      issue: "updateInvoiceLineItemsAction writes only to invoice_line_items table; never updates extracted_data JSONB. Diff-by-id at lines 387-398 has no JSONB-row-shape fallback."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx
      line: 266
      issue: "Strip preserves id for existing rows, but JSONB-fed rows never had id, so all payload rows end up with id: undefined."
    - path: apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts
      lines: "69-90"
      issue: "CurrencyLineItem has no id field; this is the schema the UI consumes."
    - path: apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts
      lines: "122-176"
      issue: "Legacy updateExtractedLineItemAction (REFERENCE): writes BOTH JSONB and table. The new action regressed by writing only the table."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx
      lines: "78-93"
      issue: "Test fabricates explicit `id: 'row-a-uuid'`/`row-b-uuid` on existing rows, which is the only reason it passes. Real JSONB-fed data has no id, masking the bug."
  missing:
    - "Inside updateInvoiceLineItemsAction, after the invoice_line_items mutations succeed, also merge the canonical line-items list back into invoices.extracted_data.line_items (single update({ extracted_data }) call within the same try/throw envelope) — mirrors the legacy dual-write pattern."
    - "Fix the id-contract: preferred path is to add an `id` field to CurrencyLineItem schema and populate from invoice_line_items.id at ingest (plus one-shot backfill); fallback path is to have the server match by (line_number, description) and degrade to UPDATE when id is absent."
    - "Update test fixtures (extracted-line-items-crud.test.tsx Test 4, invoice-edit-integration.test.ts S6/S7) to drop the fabricated id on existing rows so they reflect production JSONB shape and would have caught this regression."
  debug_session: .planning/debug/add-line-item-not-persisted.md

- truth: "The CorrectedFieldBadge tooltip anchors to the badge icon (appears adjacent to the pencil)"
  status: failed
  reason: "User reported: the tool tip is showing somewhere else. not near the icon"
  severity: cosmetic
  test: 9
  notes: |
    Functionally the badge renders and the tooltip opens — only the positioning
    is wrong. Tooltip is escaping its anchor and rendering away from the badge.
    Likely a Radix Tooltip / Popover portal positioning issue: either the
    trigger ref isn't attached correctly, or a `position: fixed`/`overflow:
    hidden` ancestor is breaking the anchor calculation. File pointer:
    apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx
    (Plan 50-05). Worth checking whether the same tooltip primitive works
    correctly on other surfaces in the app — if so, the issue is contextual
    to where the badge is rendered inside each section.
  root_cause: |
    `<TooltipTrigger asChild>` directly wraps a `lucide-react` `<Pencil>` SVG
    with no host-element wrapper. Radix's Slot composes refs/events onto the
    SVG, but the combination of (a) ref composition onto an SVG, (b) the icon's
    `inline-block` + `align-baseline` classes, (c) parents using `flex
    items-center` and/or `truncate` (`overflow: hidden`), and (d) the project's
    TooltipContent not being wrapped in TooltipPrimitive.Portal causes Radix
    to anchor against the wrong/zero-size box. Every other tooltip in the same
    app that wraps the icon in a host element (e.g. `<span>` or `<Badge>`)
    works correctly with the identical primitive — confirmed in
    editable-section-wrapper.tsx:154-163 and deviation-badge.tsx:49-54.
  artifacts:
    - path: apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx
      lines: "50-58"
      issue: "TooltipTrigger asChild directly wraps <Pencil/> SVG — primary defect."
    - path: packages/ui/src/shadcn/tooltip.tsx
      lines: "15-26"
      issue: "Missing TooltipPrimitive.Portal around TooltipContent — secondary contributor; canonical shadcn pattern uses Portal."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
      lines: "154-163"
      issue: "REFERENCE (known-working): TooltipTrigger asChild wraps `<span>` host element containing the Pencil — anchors correctly."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/deviation-badge.tsx
      lines: "49-54"
      issue: "REFERENCE (known-working): TooltipTrigger asChild wraps `<Badge>` host element."
    - path: apps/web/app/home/[account]/invoices/[id]/_components/pin-help-tooltip.tsx
      lines: "13-15"
      issue: "Same anti-pattern likely shares the bug — out of scope here, follow-up."
  missing:
    - "Primary (smallest, root-cause fix): in corrected-field-badge.tsx, replace bare <Pencil> inside TooltipTrigger asChild with `<span className=\"inline-flex items-center cursor-help ml-1 align-baseline\" ...>` containing the Pencil. Move data-test/data-testid/data-field/aria-label from the Pencil to the span (selectors continue to resolve)."
    - "Defense-in-depth (benefits every tooltip in the app): in packages/ui/src/shadcn/tooltip.tsx, wrap <TooltipPrimitive.Content/> in <TooltipPrimitive.Portal> so the popper escapes any overflow:hidden / transform ancestor."
    - "Existing badge test mocks @kit/ui/tooltip entirely and will still pass — real anchoring contract is exercised only via running app or E2E."
  debug_session: .planning/debug/corrected-field-badge-tooltip-misanchored.md
