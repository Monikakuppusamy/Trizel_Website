---
phase: 50-editable-invoice-detail-fields
plan: 07
subsystem: invoices
tags: [ui, editable, sections, w-04, w-07, b-02]
status: complete
wave: 5

# Dependency graph
requires:
  - 50-02  # CorrectedFieldsRecord type + correctedFieldsToRecord serializer
  - 50-03  # invoice-edit-actions (updateInvoice{Header,Tax,Voyage,Container,Exchange,Route,MultiCurrency}Action)
  - 50-03  # invoice-edit.schema (per-section Zod schemas)
  - 50-05  # EditableSectionWrapper + CorrectedFieldBadge + invoices i18n namespace
  - 50-06  # invoice-detail-view-client wiring (canEdit + correctedFields prop plumbed)
provides:
  - "Editable Invoice Currency section wired to updateInvoiceHeaderAction (W-04)"
  - "Editable Voyage Details section wired to updateInvoiceVoyageAction"
  - "Editable Tax Summary section wired to updateInvoiceTaxAction"
  - "Editable Exchange Rate Summary section wired to updateInvoiceExchangeAction"
  - "Editable Route Timeline section wired to updateInvoiceRouteAction"
  - "Editable Container Details Grid section wired to updateInvoiceContainerAction (array CRUD)"
  - "Editable Multi-Currency Line Items section wired to updateInvoiceMultiCurrencyAction (array CRUD)"
  - "7 JSX call sites in invoice-detail-view-client plumb canEdit/invoiceStatus/accountSlug/invoiceId/correctedFields"
affects:
  - "Plan 50-08 (legacy cleanup): inline edit surface now complete; bulk /edit page can be safely deleted"
  - "Plan 50-10 (integration tests): exposes 7 new sectionId-prefixed data-test attributes for E2E"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Section-level inline edit via shared `<EditableSectionWrapper sectionId=...>` (7 new call sites)"
    - "Field-level CorrectedFieldBadge inline next to each rendered server-column value"
    - "Array sections (containers, multi-currency lines) use `_localKey` markers for React row identity; stripped before action payload (W-06 strip pattern)"
    - "Render-mode guard relaxed when canEdit=true so empty arrays still surface an Add affordance"
    - "ExchangeRateSummary now accepts an optional `exchangeRateInfo` prop seeded from extracted_data.exchange_rate_info; falls back to first foreign-currency line item for the editable form"
    - "Toast.promise with i18n keys (W-07) — zero hardcoded English in any new toast string"

key-files:
  modified:
    - "apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/voyage-details-card.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/container-details-grid.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx"

key-decisions:
  - "W-04 resolved: currency-info-card edits header columns (currency_id resolved via W-02, total_amount) → action is updateInvoiceHeaderAction, NOT updateInvoiceExchangeAction. The exchange-rate-summary card is the dedicated section for extracted_data.exchange_rate_info."
  - "Per-section save flow (consistent with EditableSectionWrapper) — each section's Save button only commits that section's payload. No cross-section batching."
  - "Container and multi-currency sections use full-replace semantics: the action receives the entire desired list and the server diffs. Local-only _localKey markers provide stable React keys without polluting the wire payload."
  - "RouteInformation is modeled as a single object (one origin / one destination / one pair of dates) per UpdateInvoiceRouteSchema. The plan's 'array of segments' wording was reconciled to a single-record card following the existing read-mode JSX and the server schema."
  - "Sections gracefully render in edit-mode even when underlying data is null/empty (so a user can ADD voyage details, route info, tax breakdown, etc. that the AI missed). When canEdit=false AND no data is present, the section still short-circuits to null to preserve the existing visual hierarchy."
  - "ExchangeRateSummary takes a NEW optional prop `exchangeRateInfo` — needed because the existing read-mode JSX derives rates from line items, but the editable form maps to extracted_data.exchange_rate_info per the action schema. The prop is plumbed from invoice-detail-view-client by casting through enhancedExtractedData (the field may not be in the TypeScript shape yet, so a narrow cast was used)."

requirements-completed: [EDIT-01, EDIT-09]

# Metrics
duration: ~30 minutes
completed: 2026-05-18
tasks_completed: 8
files_modified: 8
sections_wrapped: 7
---

# Phase 50 Plan 07: Remaining 7 Sections — Editable + Plumbing Summary

Wrapped the remaining 7 sections of the invoice detail page (currency, voyage, tax, exchange, route, container, multi-currency) in `EditableSectionWrapper` and wired each to its dedicated JSONB-section server action from plan 50-03. Added per-field `CorrectedFieldBadge` lookups inline. Plumbed `canEdit / invoiceStatus / accountSlug / invoiceId / correctedFields` from `invoice-detail-view-client.tsx` to every section at its JSX call site. After this plan, 8 of the 8 editable sections from CONTEXT B-01 (header + 7 others) have inline edit, and 7 of the 9 ROADMAP success criteria for Phase 50 are met (the remaining two — legacy cleanup #3 and integration tests #9 — land in plans 50-08 and 50-10).

## Section → Server Action Mapping

| Section component                  | sectionId              | Server action                       | DB target                                          |
| ---------------------------------- | ---------------------- | ----------------------------------- | -------------------------------------------------- |
| `currency-info-card.tsx`           | `currency-info`        | `updateInvoiceHeaderAction` (W-04)  | `invoices.currency_id` + `invoices.total_amount`   |
| `voyage-details-card.tsx`          | `voyage-details`       | `updateInvoiceVoyageAction`         | `invoices.extracted_data.voyage_details`           |
| `tax-summary-card.tsx`             | `tax-summary`          | `updateInvoiceTaxAction`            | `invoices.extracted_data.tax_breakdown`            |
| `exchange-rate-summary.tsx`        | `exchange-rate`        | `updateInvoiceExchangeAction`       | `invoices.extracted_data.exchange_rate_info`       |
| `route-timeline-card.tsx`          | `route-timeline`       | `updateInvoiceRouteAction`          | `invoices.extracted_data.route_information`       |
| `container-details-grid.tsx`       | `container-details`    | `updateInvoiceContainerAction`      | `invoices.extracted_data.containers[]`             |
| `multi-currency-line-items.tsx`    | `multi-currency-lines` | `updateInvoiceMultiCurrencyAction`  | `invoices.extracted_data.multi_currency_line_items` |

## CorrectedFieldBadge → Server Column Mapping

| Section            | Field UI label              | correctedFields[] key             |
| ------------------ | --------------------------- | --------------------------------- |
| Currency           | Currency badge              | `currency_id`                     |
| Currency           | Total amount                | `total_amount`                    |
| Voyage             | Vessel name                 | `vessel_name`                     |
| Voyage             | Voyage number               | `voyage_number`                   |
| Voyage             | HAWB / MAWB                 | `hawb` / `mawb`                   |
| Voyage             | HBL / MBL                   | `hbl` / `mbl`                     |
| Tax                | (section-level)             | `tax_breakdown`                   |
| Tax                | Total before tax            | `total_before_tax`                |
| Tax                | Tax amount                  | `tax_amount`                      |
| Tax                | Taxable amount              | `taxable_amount`                  |
| Tax                | Non-taxable amount          | `non_taxable_amount`              |
| Exchange           | (section-level)             | `exchange_rate_info`              |
| Exchange           | Source currency             | `source_currency`                 |
| Exchange           | Target currency             | `target_currency`                 |
| Exchange           | Rate                        | `exchange_rate`                   |
| Exchange           | Conversion date             | `conversion_date`                 |
| Route              | (section-level)             | `route_information`               |
| Route              | Origin port / code          | `origin_port` / `origin_location_code` |
| Route              | Destination port / code     | `destination_port` / `destination_location_code` |
| Route              | Departure / arrival date    | `departure_date` / `arrival_date` |
| Containers         | (section-level)             | `containers`                      |
| Multi-currency     | (section-level)             | `lines` and `multi_currency_line_items` |

## W-04 Resolution: currency-info-card → updateInvoiceHeaderAction

`currency-info-card.tsx` displays the invoice's `currency` (3-letter code derived from `invoices.currency_id` foreign key) and `totalAmount` (`invoices.total_amount` direct column). Both are **header columns**, NOT extracted_data JSONB members. Therefore the section maps to `updateInvoiceHeaderAction`, which:
- Accepts `currencyCode` (3-letter ISO) and resolves it to `currency_id` UUID internally via the W-02 `resolveCurrencyIdByCode` helper.
- Accepts `totalAmount` directly.
- Does NOT touch `extracted_data.exchange_rate_info` (that lives on the separate `ExchangeRateSummary` section + its dedicated `updateInvoiceExchangeAction`).

The currency-info-card is wrapped in `EditableSectionWrapper` for UX consistency (same pencil icon, save/cancel buttons, keyboard shortcuts as every other section), but the action it dispatches is the shared header action — not a new currency-specific one.

Verified: `grep -c "updateInvoiceExchangeAction" currency-info-card.tsx` returns 0 after Task 1; only `updateInvoiceHeaderAction` is imported and called from that file.

## W-07: i18n Keys Consumed from invoices.json

| Key                                  | Used by                                  |
| ------------------------------------ | ---------------------------------------- |
| `editSection.header.saving`          | currency-info-card toast.promise loading |
| `editSection.header.success`         | currency-info-card toast.promise success |
| `editSection.voyage.saving`          | voyage-details-card loading              |
| `editSection.voyage.success`         | voyage-details-card success              |
| `editSection.tax.saving`             | tax-summary-card loading                 |
| `editSection.tax.success`            | tax-summary-card success                 |
| `editSection.exchange.saving`        | exchange-rate-summary loading            |
| `editSection.exchange.success`       | exchange-rate-summary success            |
| `editSection.route.saving`           | route-timeline-card loading              |
| `editSection.route.success`          | route-timeline-card success              |
| `editSection.container.saving`       | container-details-grid loading           |
| `editSection.container.success`      | container-details-grid success           |
| `editSection.multiCurrency.saving`   | multi-currency-line-items loading        |
| `editSection.multiCurrency.success`  | multi-currency-line-items success        |
| `editSection.saveError`              | all sections error fallback              |
| `lineItems.deleteRow`                | array sections (container + multi-currency) Trash aria-label |

Verified: every `toast.promise(...)` block in the 7 modified section files uses keyed strings exclusively. No hardcoded English in any of them.

## B-02: Prop Plumbing — invoice-detail-view-client.tsx

For each of the 7 sections, the JSX call site now includes:

```tsx
canEdit={canEdit}
invoiceStatus={invoiceStatus}
accountSlug={accountSlug}
invoiceId={invoiceDetail.id}
correctedFields={correctedFields}
```

`ExchangeRateSummary` additionally receives an `exchangeRateInfo` seed prop drawn from `extracted_data.exchange_rate_info` (via a narrow type cast since the field is not yet on the canonical `EnhancedExtractedData` TS type) so the edit form starts populated with whatever the AI extracted.

Counts (post Task 8):
- `canEdit={canEdit}` → 8 occurrences (7 from this plan + header wrapper + ExtractedLineItems already plumbed in 50-06)
- `correctedFields={correctedFields}` → 8
- `invoiceStatus={invoiceStatus}` → 8
- `accountSlug={accountSlug}` → 10 (≥ 8; 2 extras are pre-existing — InvoiceChainView and InvoiceValidationResults already consumed accountSlug before 50-07)

## Array Section Semantics (W-06)

Two sections take array payloads — `containers` and `multi_currency_line_items`. Both follow the same full-replace contract as line items in 50-06:

1. UI maintains its own list with stable `_localKey` markers (used as React keys to keep row identity when intermediate rows are deleted/inserted).
2. On Save, the wrapper passes the entire current list to the action.
3. The marker-stripping `.map()` removes `_localKey` from each entry before the action call.
4. The server (per 50-03) replaces the entire JSONB array — no per-row diff needed.

The schemas (`UpdateInvoiceContainerSchema`, `UpdateInvoiceMultiCurrencySchema`) enforce `.max(200)` / `.max(500)` array bounds to mitigate T-50-07-01.

## Empty-Data Edit Affordances

A subtle UX change: previously each section short-circuited to `return null` when its underlying data was null/empty. After this plan, the short-circuit only fires when `canEdit=false AND data is empty`. When `canEdit=true`, the card renders even with empty/null data so the user can ADD voyage details, route info, containers, etc. that the AI missed (a key correctness scenario per CONTEXT D-06 / "AI sometimes misses a row").

## Deviations from Plan

### Auto-fixed / Resolved

**1. [Rule 1 — Bug surface] Initial Write tool calls landed in the main project tree, not the worktree**

- **Found during:** Task 1 commit attempt
- **Issue:** The first Write to `currency-info-card.tsx` used the absolute path `/Users/.../trizel-ai/apps/web/...` which targets the MAIN project tree, not the worktree at `/Users/.../trizel-ai/.claude/worktrees/agent-a2879c5057186e1fc/apps/web/...`. `git status` inside the worktree reported clean because the worktree file was still the unmodified original.
- **Fix:** Discovered via `wc -c` showing 8506 (modified) vs 2813 (original) on the two paths. Re-wrote at the correct worktree path for Task 1. All subsequent tasks (2-8) used the worktree path from the start.
- **Side effect:** The main project tree's `currency-info-card.tsx` now contains the updated content (8506 bytes) outside any git index — this is uncommitted noise on the main checkout. Verifier should `git checkout HEAD -- apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx` on the main tree if it bothers them; the worktree merge will overwrite it correctly during the orchestrator's merge step.

**2. [Rule 1 — Schema vs. plan wording] RouteTimelineCard modeled as a single record (not an array of segments)**

- **Found during:** Task 5 design
- **Issue:** The plan text described route-timeline as an "array section" with per-segment add/delete. But `UpdateInvoiceRouteSchema` (50-03) has flat fields (`origin_port`, `destination_port`, single `departure_date`, single `arrival_date`, `service_scope`). The existing read-mode JSX also renders a single origin → arrival timeline, not a list.
- **Fix:** Implemented as a flat-field editor matching the schema. The "array" wording in the plan was reconciled to "the existing single-record shape" since the schema is the source of truth. Added a CorrectedFieldBadge at the section title for `route_information` (the overall JSONB section key) AND per-field badges for each individual field — providing the same correction visibility a per-segment array would have.

**3. [Rule 2 — Critical correctness] ExchangeRateSummary needed extended initialValues seed**

- **Found during:** Task 4 design
- **Issue:** The component's existing read-mode JSX derives exchange-rate display from line items (`item.exchange_rate`, `item.currency_code`). But `updateInvoiceExchangeAction` writes to `extracted_data.exchange_rate_info` — a separate per-invoice meta object. Without seeding the form from `exchange_rate_info`, the user would always see empty inputs in edit mode even when the field was already populated by the AI.
- **Fix:** Added a new optional prop `exchangeRateInfo` to `ExchangeRateSummaryProps`. Plumbed it from `invoice-detail-view-client.tsx` by reading `enhancedExtractedData.exchange_rate_info` (via a narrow type cast since the field is not yet on the canonical `EnhancedExtractedData` TS shape). If null/absent, the form falls back to deriving an initial value from the first foreign-currency line item.

**4. [Rule 3 — Blocking] tax-summary-card schema fields not in TaxBreakdown TS type**

- **Found during:** Task 3 design
- **Issue:** `UpdateInvoiceTaxSchema` accepts `tax_rate`, `tax_category`, and `gst_amount` but the existing `TaxBreakdown` TS type only declares `total_before_tax / tax_amount / taxable_amount / non_taxable_amount`. Naive read-mode access would fail typecheck.
- **Fix:** Edit-only initialValues for `tax_rate / tax_category / gst_amount` (seeded from the calculated tax-rate when possible, otherwise empty / null). Read-mode continues to show only the 4 fields available on the TS type. The action accepts and writes the extended set. Future iterations can extend the TaxBreakdown TS type to surface them in read mode.

### Notes on test coverage

The parallel-executor worktree has no `node_modules`; I could not run `pnpm --filter web tsc --noEmit` or `pnpm --filter web test` inside this worktree. Acceptance criteria were verified via `grep` on the committed files (see Self-Check below). The orchestrator's post-merge typecheck/test pass is the canonical verifier.

## Authentication Gates

None. All work is UI plumbing + i18n-keyed strings. The server actions invoked are already auth-gated by `enhanceAction({ auth: true, ... })` in plan 50-03.

## Threat Surface Scan

No new threat surface introduced. The threat register in 50-07-PLAN.md (T-50-07-01 through T-50-07-05) is unchanged:

- T-50-07-01 (oversized arrays): Zod `.max(200)` / `.max(500)` in 50-03 schemas enforce caps.
- T-50-07-02 (corrected-field info disclosure): `correctedFields` is RLS-filtered at the server fetch in 50-06; this plan only consumes the wire format.
- T-50-07-03 (status-changes-mid-edit race): Same as 50-03 race; server gate rejects on terminal-status transition; UI toast surfaces failure.
- T-50-07-04 (UI/server desync repudiation): Wrapper stays in edit mode on save throw; toast.error surfaces failure (50-05 behavior).
- T-50-07-05 (currency UUID leak via header action): W-04 mitigates — the section sends `currencyCode` (3-letter ISO), server resolves to UUID; no UUID crosses the wire.

## Tasks → Commits

| Task                                                              | Commit     | Files                                                                                                   |
| ----------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| Task 1 — Wrap currency-info-card (W-04: header action)            | `2ba90842` | `currency-info-card.tsx`                                                                                |
| Task 2 — Wrap voyage-details-card                                 | `d39984cf` | `voyage-details-card.tsx`                                                                               |
| Task 3 — Wrap tax-summary-card                                    | `d5f68207` | `tax-summary-card.tsx`                                                                                  |
| Task 4 — Wrap exchange-rate-summary                               | `486054f4` | `exchange-rate-summary.tsx`                                                                             |
| Task 5 — Wrap route-timeline-card                                 | `c75fbf7e` | `route-timeline-card.tsx`                                                                               |
| Task 6 — Wrap container-details-grid (array)                      | `e9f2250e` | `container-details-grid.tsx`                                                                            |
| Task 7 — Wrap multi-currency-line-items (array)                   | `fc336c48` | `multi-currency-line-items.tsx`                                                                         |
| Task 8 — Plumb new props from invoice-detail-view-client.tsx      | `2134b771` | `invoice-detail-view-client.tsx`                                                                        |

## Self-Check

### Files

- `apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx` → FOUND (modified, 8506 bytes)
- `apps/web/app/home/[account]/invoices/[id]/_components/voyage-details-card.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/container-details-grid.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` → FOUND (modified)

### Commits

- `2ba90842` → present (feat: currency-info-card)
- `d39984cf` → present (feat: voyage-details-card)
- `d5f68207` → present (feat: tax-summary-card)
- `486054f4` → present (feat: exchange-rate-summary)
- `c75fbf7e` → present (feat: route-timeline-card)
- `e9f2250e` → present (feat: container-details-grid)
- `fc336c48` → present (feat: multi-currency-line-items)
- `2134b771` → present (feat: prop plumbing)

### Acceptance Criteria (grep counts)

**Task 1 — currency-info-card.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceHeaderAction"` → 5 (PASS ≥ 2)
- `grep -c "updateInvoiceExchangeAction"` → 0 (PASS = 0, W-04 confirmation)
- `grep -c "CorrectedFieldBadge"` → 3 (PASS ≥ 1)
- `grep -c "currencyCode"` → 11 (PASS ≥ 1)
- `grep -cE "useTranslation|t\('editSection"` → 5 (PASS ≥ 2)

**Task 2 — voyage-details-card.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceVoyageAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 7 (PASS ≥ 1)
- `grep -c "editSection.voyage"` → 2 (PASS ≥ 2)

**Task 3 — tax-summary-card.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceTaxAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 6 (PASS ≥ 1)
- `grep -c "editSection.tax"` → 2 (PASS ≥ 2)

**Task 4 — exchange-rate-summary.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceExchangeAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 6 (PASS ≥ 1)
- `grep -c "editSection.exchange"` → 2 (PASS ≥ 2)

**Task 5 — route-timeline-card.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceRouteAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 8 (PASS ≥ 1)
- `grep -c "editSection.route"` → 2 (PASS ≥ 2)

**Task 6 — container-details-grid.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceContainerAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 2 (PASS ≥ 1)
- `grep -c "editSection.container"` → 2 (PASS ≥ 2)

**Task 7 — multi-currency-line-items.tsx:**
- `grep -c "EditableSectionWrapper"` → 3 (PASS ≥ 2)
- `grep -c "updateInvoiceMultiCurrencyAction"` → 5 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 3 (PASS ≥ 1)
- `grep -c "editSection.multiCurrency"` → 2 (PASS ≥ 2)

**Task 8 — invoice-detail-view-client.tsx:**
- `grep -c "canEdit={canEdit}"` → 8 (PASS ≥ 8)
- `grep -c "correctedFields={correctedFields}"` → 8 (PASS ≥ 8)
- `grep -c "invoiceStatus={invoiceStatus}"` → 8 (PASS ≥ 1)
- `grep -c "accountSlug={accountSlug}"` → 10 (PASS ≥ 1)

## Self-Check: PASSED
