# Phase 50: Editable Invoice Detail Fields — Context

**Gathered:** 2026-05-15
**Status:** Ready for planning (revised iteration 1)
**Depends on:** Phase 48 closed (edge function secrets configured — invoice processing now reaching all envs). Phase 49 (email domain) independent; can run in parallel.

<domain>
## Phase Boundary

Make every AI-extracted field on the invoice detail page editable so users can correct OCR errors directly in context. Edits flow through the existing `invoice_audit_trail` table, re-run validation rules synchronously on save, conditionally re-trigger rate-card matching, and surface a "corrected" badge per field. Invoices in terminal states (`approved`, `paid`, `disputed`) are read-only.

In scope:
- **Inline edit UX on `/home/[account]/invoices/[id]`** — each of the **8 actually-existing sections** on the detail page (see scope clarification below) gains a ✏️ edit button. Click → enter edit mode for that section → save (or cancel) → return to read mode. Existing `editable-line-item-row.tsx` is the precedent.
- **Full extraction coverage** — every AI-extracted field visible on the detail page becomes editable. Field enumeration is a planning step (read each detail-view component, list fields, confirm with user).
- **Add / delete / edit line items** — full CRUD on `invoice_line_items`. AI sometimes misses a row or hallucinates one.
- **Save action via `enhanceAction`** — replace the existing `PUT /api/invoices/[id]` route handler with an `enhanceAction` server action per project convention. Zod schema per section.
- **Audit trail** — every save writes one row per changed field to `invoice_audit_trail` with `action = 'UPDATE'`, `changed_data = { field, old_value, new_value }`. Add a new column `is_user_correction boolean default false not null`, set to `true` when the change originates from the inline-edit UI (vs system-driven updates from validation, approval, etc.).
- **Sync validation re-run on save** — call existing invoice-validation rules in the same server action transaction. User sees fresh validation status on return to detail view. ~1–2s latency acceptable.
- **Conditional rate-card rematch** — only re-run rate-card matching if `vendor_name` changed. Skip otherwise (cheaper, avoids accidental reassignment).
- **"Corrected" badge per field** — small pencil icon or badge next to fields where the audit trail shows a user correction. Hover reveals `corrected by {user} on {date}`. Derived from `invoice_audit_trail` query, no new column on `invoices`.
- **Status gating** — edit buttons disabled (and server action rejects) when `invoices.status IN ('approved', 'paid', 'disputed', 'processing')`. Editable in `received`, `validated`, `discrepancy_found`.
- **Permission gating** — reuse existing `invoices.process` permission. No new `app_permissions` enum value.

### Scope clarification: 8 sections, not 9 (B-01)

ROADMAP Phase 50 SC #1 originally listed "charges" as a separate section. Verified during planning: no `charges-card.tsx` component exists in `apps/web/app/home/[account]/invoices/[id]/_components/`. "Charges" in the original wording was conflated with the existing **extracted line items** (regular line items via `extracted-line-items.tsx`) and **multi-currency line items** (via `multi-currency-line-items.tsx`). Both ARE in scope; "charges" is not a distinct section.

The authoritative section list (from actual component files):

1. **Header card** (invoice number, date, due date, vendor name, total, currency) — `invoice-detail-view-client.tsx`
2. **Extracted line items** — `extracted-line-items.tsx` (this delivers the "charges" intent for invoices that use the line-items table)
3. **Tax summary** — `tax-summary-card.tsx`
4. **Voyage details** — `voyage-details-card.tsx`
5. **Container details grid** — `container-details-grid.tsx`
6. **Exchange-rate summary** — `exchange-rate-summary.tsx`
7. **Route timeline** — `route-timeline-card.tsx`
8. **Multi-currency line items** — `multi-currency-line-items.tsx` (this delivers the "charges" intent for invoices with multi-currency lines)

Currency info card (`currency-info-card.tsx`) displays `invoices.currency` + `invoices.total_amount` — these are header columns, so editing flows through `updateInvoiceHeaderAction` rather than being a 9th distinct section. The currency-info-card is wrapped in EditableSectionWrapper for UX consistency but shares the header action.

Out of scope:
- **Approval workflow reset** — replaced by the "approved invoices are immutable" rule. No need for reset logic.
- **Per-field `corrected_fields` JSONB column on `invoices`** — replaced by deriving corrections from `invoice_audit_trail` (one column added: `is_user_correction`).
- **New permission enum value** — reusing `invoices.process`.
- **Bulk re-edit page** — the existing `/edit/page.tsx` separate page is superseded by inline editing. Decision at planning time whether to delete it or leave dormant.
- **OCR-accuracy dashboard** — Phase 50 captures the data; aggregation/visualization is a future phase.
- **Concurrent-edit locking** — last-write-wins; acceptable since typical workflow is one user per invoice.

</domain>

<decisions>
## Design Decisions (captured during discussion 2026-05-15)

| # | Decision | Rationale |
|---|----------|-----------|
| D-01 | Inline edit on detail page (✏️ per section) | Best UX for OCR correction — user sees the rendered field in context of the rest of the invoice. Existing `editable-line-item-row.tsx` proves the pattern. Avoids the context-loss problem of the separate `/edit` page. |
| D-02 | Approved/paid/disputed/processing invoices are read-only | Replaces the original "reset approval on material change" idea. Cleaner contract: terminal states are immutable. Pre-terminal states (`received`, `validated`, `discrepancy_found`) are editable. |
| D-03 | Sync validation re-run on save | Predictable UX — user sees the new validation result on return. Validation should be fast enough (~1–2s) that async polling isn't worth the complexity. |
| D-04 | Rate-card rematch only when `vendor_name` changed | Cheaper than re-running on every edit; avoids reassigning vendor_account_id when a typo in a description is the only change. |
| D-05 | Reuse `invoice_audit_trail` for corrections (add `is_user_correction` column) | No new table, no JSONB column on `invoices`. Audit trail already captures `changed_data jsonb`. Add one boolean column to distinguish UI-originated corrections from system-driven updates (validation, approval, etc.). |
| D-06 | Full CRUD on line items (add + delete + edit) | AI sometimes misses rows, sometimes hallucinates rows. Edit-only would leave a real correction case (missing line item) unfixable. |
| D-07 | Reuse `invoices.process` permission | Simplest path — no new `app_permissions` enum value, no migration. Aligns with how the existing `/edit/page.tsx` is gated today. |
| D-08 | Server action via `enhanceAction`, not legacy `PUT /api/invoices/[id]` | Project convention from `CLAUDE.md`. Existing route handler is drift; planning phase will migrate it. |
| D-09 | "Corrected" badge per field (with hover tooltip) | Visible signal that the value was user-corrected (not AI-extracted). Hover shows who + when. Derived from audit trail — no schema change beyond `is_user_correction`. |

</decisions>

<resolved_open_questions>
## Open Questions for Planning Phase — ALL RESOLVED

1. **Field enumeration.** Read each detail-view component (`invoice-detail-view.tsx`, `currency-info-card.tsx`, `container-details-grid.tsx`, `route-timeline-card.tsx`, `extracted-line-items.tsx`, `multi-currency-line-items.tsx`, `exchange-rate-summary.tsx`) and produce the authoritative list of editable fields per section. Confirm with user before scoping plan tasks.
   **RESOLVED:** Plan 50-07 enumerates 7 sections (the 8th = header, handled in 50-06). 50-CONTEXT.md and ROADMAP SC #1 updated for B-01 scope reduction (8 sections, not 9). "Charges" delivered via extracted-line-items and multi-currency-line-items per scope clarification above.

2. **Status enum cross-check.** User said "rejected" blocks edits, but actual enum is `('received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid')` — there is no `rejected`. CONTEXT lock list maps `rejected → disputed`.
   **RESOLVED:** Confirmed at planning kickoff; `disputed` mapped from "rejected". Plan 50-02 hardcodes `TERMINAL_STATUSES = ['approved', 'paid', 'disputed', 'processing']` and `EDITABLE_STATUSES = ['received', 'validated', 'discrepancy_found']` in `check-invoice-editable.ts`. No `'rejected'` literal anywhere in Phase 50 code.

3. **Existing `/edit/page.tsx`** — delete after inline edits land, or keep for emergency bulk re-edit?
   **RESOLVED:** Delete. Plan 50-08 removes `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx`, its companion form, and any nav links pointing at the path.

4. **`is_user_correction` migration** — simple `ALTER TABLE invoice_audit_trail ADD COLUMN is_user_correction boolean default false not null;`. Phase plan should include the migration step.
   **RESOLVED:** Plan 50-01 creates the schema source-of-truth updates + idempotent additive migration. Plan 50-09 (moved to Wave 2 per W-01) gates the user-run `db push` + `typegen`.

5. **Section edit-mode UX detail** — does each section have inline (Save / Cancel) buttons, or is there a single floating "Save changes" bar for any unsaved-edits-on-page?
   **RESOLVED:** Per-section save (atomic per section, simpler state model). Plan 50-05 builds `EditableSectionWrapper` with per-section Save/Cancel buttons. Plan 50-06 line items uses a special full-list "Save All Line Item Changes" button because the CRUD semantics require it.

6. **Vendor rematch trigger** — on `vendor_name` change, do we re-match synchronously in the save transaction, or fire-and-forget?
   **RESOLVED:** Sync (consistent with validation D-03). Plan 50-04 wires `retryVendorMatchingAction` with `forceRematch=true` synchronously inside `updateInvoiceHeaderAction`, guarded by try/catch so rematch failure does not roll back the user's edit (mirrors validation safety net).

7. **Validation re-run failure mode** — if validation throws, does the save still commit?
   **RESOLVED:** Save commits. Plan 50-03's `rerunValidationSafe` helper wraps the validation call in try/catch; on failure logs the error and returns. The user's correction is never rolled back due to validation infra issues.

8. **(NEW from revision) Currency-info-card action target.**
   **RESOLVED:** `currency-info-card.tsx` displays `invoices.currency` (currency code) + `invoices.total_amount` (header columns). It maps to `updateInvoiceHeaderAction`, NOT to `updateInvoiceExchangeAction`. The exchange-rate-summary card (separate component) maps to `updateInvoiceExchangeAction` and edits `extracted_data.exchange_rate_info.*`. See W-04 resolution in plan 50-07 Task 1.

9. **(NEW from revision) currency string vs currency_id UUID mapping.**
   **RESOLVED:** Option (c) from W-02 — `currency` is REMOVED from the header schema. Currency is edited via the dedicated currency-info-card component (which uses `updateInvoiceHeaderAction` but only updates `currency_id` via a code→id lookup performed in the action). See 50-03 Task 1 (schema strip) and 50-03 Task 2 (currency_id resolution sub-step) for details.

10. **(NEW from revision) CorrectedFieldsMap server/client type drift.**
    **RESOLVED:** Plan 50-02 exports both `CorrectedFieldsMap` (server-internal Map) and `CorrectedFieldsRecord` (server-to-client wire format) with a serializer helper `correctedFieldsToRecord`. Plans 50-06 and 50-07 use `CorrectedFieldsRecord` for component props. See W-03 resolution.

</resolved_open_questions>

<next_step>
## Next Step (original)

Phase 50 plans 50-01..50-14 are SHIPPED to develop as of 2026-05-20 (PRs #260/261/262, edge fn v17). QA/Prod promotion pending. Three follow-up plans (50-15 / 50-16 / 50-17) are described below.

</next_step>

<followups added="2026-05-21">
## Follow-up Plans Context (50-15, 50-16, 50-17)

Captured from HANDOFF.json (2026-05-20). These are maintenance plans on already-shipped Phase 50 code. They do NOT introduce new UI — they fix bugs and pay down quick-patch debt from the wave-1 closure.

### Plan 50-15 — rate-validation service read-only post-edit (proper fix)

**Problem:** During wave-1 closure (Plan 50-13), a race was discovered between `rate-validation.service.ts:createOrUpdateInvoiceLineItem` (which WRITES to `invoice_line_items`) and the explicit INSERT/UPDATE inside `updateInvoiceLineItemsAction`. Symptom: user edits to line items were being silently overwritten by the post-save validation step.

**Quick patch (already shipped):** `rerunValidationSafe` in `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` was reduced to a no-op across all 7 phase-50 edit actions. Four tests in `__tests__/invoice-edit-actions.test.ts` (2 tests) and `__tests__/invoice-edit-integration.test.ts` (2 tests) were inverted to assert the no-op behavior. Each inverted assertion is marked with a `// Plan 50-15` comment.

**Proper fix scope (Plan 50-15 deliverables):**

1. **Rework `rate-validation.service.ts:createOrUpdateInvoiceLineItem`** (path: `apps/web/packages/features/team-accounts/src/server/services/rate-validation.service.ts`) so it NEVER writes to `invoice_line_items` post-edit. It should only write to `line_item_validations` (the validation-results table). Read line-item state, compute validation verdicts, persist verdicts only.
2. **Restore the real `rerunValidationSafe` body** in `invoice-edit-actions.ts` (currently a no-op at ~line 154). It should re-invoke validation synchronously per Phase 50 D-03 ("Sync validation re-run on save"), but now safely — since the service no longer writes line items, there is no race.
3. **Revert the 4 inverted tests** marked `Plan 50-15` in the two test files. Restore the original assertions that `rerunValidationSafe` triggers validation work, and remove the no-op markers and TODO comments.
4. **Add a regression test** asserting `createOrUpdateInvoiceLineItem` does NOT write to `invoice_line_items` (e.g., assert no INSERT/UPDATE/DELETE statement on that table during a validation pass — verifiable via Supabase admin client mock or RLS-level integration test).

**Acceptance criteria highlights:**
- `grep -n "createOrUpdateInvoiceLineItem" apps/web/packages/features/team-accounts/src/server/services/rate-validation.service.ts` shows no `.from('invoice_line_items')` write call (only reads or `.from('line_item_validations')`).
- `rerunValidationSafe` in `invoice-edit-actions.ts` has a non-empty body that calls the validation service (not a `return` stub).
- `grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` returns 0 hits after revert.
- Vitest suite `pnpm --filter web test invoice-edit` passes with restored assertions.

**Files modified:**
- `apps/web/packages/features/team-accounts/src/server/services/rate-validation.service.ts` (refactor)
- `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` (restore `rerunValidationSafe` body)
- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` (revert 2 inverted tests)
- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` (revert 2 inverted tests)
- (new) regression test asserting validation service is read-only on `invoice_line_items`

### Plan 50-16 — Legacy seed-data field normalization

**Problem:** Legacy seed invoices INV-VAL-006, INV-VAL-007, INV-VAL-008 store line items in `extracted_data.line_items` JSONB with the field names `unit_rate` and `currency`. The canonical schema (used by the Phase 50 edit form and `updateInvoiceLineItemsAction`) expects `rate` and `currency_code`. The form silently coerces missing fields to `0` / `null`, which corrupts the seed data on save.

**Fix options (planner picks one in PLAN.md):**
- **Option A — Read-boundary normalizer (recommended):** Add a normalizer in the read path that maps `unit_rate → rate` and `currency → currency_code` on read. Single source of truth for canonical shape, no data migration needed, isomorphic to old seed and new uploads.
- **Option B — Seed migration:** One-shot SQL migration rewriting `extracted_data` JSONB on the 3 legacy seed invoices. Cleaner long-term but only affects seed data (production never had this shape).

**Acceptance criteria highlights:**
- Editing INV-VAL-006/007/008 in the inline form does NOT zero out `rate` or null out `currency_code` on save.
- Vitest test loads the legacy seed shape and asserts canonical shape after the read-boundary normalizer.
- Pretty-printed extracted_data after one round-trip (read → form → save) preserves all line-item values (no field coercion to 0/null).

**Files modified (Option A path):**
- `apps/web/app/home/[account]/invoices/_lib/schemas/*.ts` OR a new `_lib/normalizers/extracted-data.ts`
- Read-site adjustments in the detail page (`invoice-detail-view-client.tsx` and `extracted-line-items.tsx`)
- Vitest fixture covering legacy shape

### Plan 50-17 — Multi-Currency Breakdown CRUD write/read JSONB key mismatch

**Problem:** `updateInvoiceMultiCurrencyAction` (invoice-edit-actions.ts:922) writes to `extracted_data.multi_currency_line_items` (sectionKey `multi_currency_line_items`). But the UI reads multi-currency rendered data from `extracted_data.line_items`. The action reports `success: true` to the user, but the edit visually disappears because the read path doesn't see the write key.

**Fix scope (Plan 50-17 deliverables):**

1. **Apply the 50-13 dual-write pattern** (already proven by Plan 50-13 for the regular line-items case). Either:
   - Dual-write: action writes to BOTH `extracted_data.line_items` (the read key) AND keeps `multi_currency_line_items` for backward compat, OR
   - Single-write: action writes only to `extracted_data.line_items` and the read path is the source of truth. Remove the zombie `multi_currency_line_items` key from new writes.
2. **Pick one direction at plan time** based on read-path investigation:
   - `grep -rn "multi_currency_line_items" apps/web/app/home/\[account\]/invoices/_components/` to find readers.
   - `grep -rn "extracted_data.line_items" apps/web/app/home/\[account\]/invoices/_components/multi-currency-line-items.tsx` to confirm the actual read key.
3. **Add an integration test** that:
   - Loads a multi-currency invoice.
   - Edits a line via `updateInvoiceMultiCurrencyAction`.
   - Re-reads the detail page query.
   - Asserts the edited values are present in the rendered view.

**Acceptance criteria highlights:**
- After one save through `updateInvoiceMultiCurrencyAction`, the edited values are present at the JSONB key the UI reads from (verifiable by integration test + manual UAT).
- No regression on `updateInvoiceLineItemsAction` (the regular line-items dual-write from Plan 50-13 stays intact).

**Files modified:**
- `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` (lines 922-938 — adjust sectionKey + diffKeys)
- Possibly `apps/web/app/home/[account]/invoices/_components/multi-currency-line-items.tsx` if read-path needs alignment
- Integration test in `__tests__/invoice-edit-integration.test.ts`

### Cross-cutting constraints (all 3 plans)

- **All plans target shipped Phase 50 code on develop.** Branch from `develop`, PR back to `develop`. QA/Prod promotion of original Phase 50 (PRs #260/261/262) is independent — don't block on it.
- **No new migrations.** All 3 plans operate on already-deployed schema. If 50-16 picks Option B (seed migration), it's an idempotent data-only migration touching only the 3 named legacy invoices.
- **No new UI.** All edit-form UI was shipped with 50-05..50-13. These plans fix backend behavior and the existing UI's read-paths render correctly once the fixes are in.
- **No new permissions.** `invoices.process` from D-07 still gates all edits.
- **Test gate:** every plan ships with a regression test that fails before the fix and passes after.

### Wave structure (additive — does not affect 50-01..50-14)

- **Wave 8:** Plan 50-15 (rate-validation refactor — touches service + restoration of rerunValidationSafe + 4 test reverts + regression test). Standalone; no cross-deps with 50-16/50-17 in source code, but logically should land first because it removes the quick-patch debt.
- **Wave 9:** Plan 50-16 (seed normalization) — establishes the `buildClient` test-harness extension that captures `extracted_data` writes AND appends a new top-level `describe('updateInvoiceMultiCurrencyAction — legacy seed shape (Plan 50-16)', ...)` block to `invoice-edit-integration.test.ts`.
- **Wave 10:** Plan 50-17 (multi-currency CRUD key) — `depends_on: ["16"]`. Reuses 50-16's `buildClient` harness extension as-is (does NOT re-extend it) and appends its OWN `describe('updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)', ...)` block below 50-16's append-point in the same test file. The dependency was promoted from the original "parallel in Wave 9" structure during checker revision to eliminate a same-file parallel-write collision on `invoice-edit-integration.test.ts` and on the shared `buildClient` helper.

These remain small, focused plans (2 + 1 task scopes did not grow); only the wave assignment and dependency edge changed.

</followups>

<followup added="2026-05-21" plan="50-18">
## Plan 50-18 — Status state machine refactor: `extracted` enum value

### Why this exists

Original Phase 50 D-02 (terminal = read-only) assumed `EDITABLE_STATUSES = ['received', 'validated', 'discrepancy_found']` — a clean tri-state where users could edit any non-terminal invoice. Investigation on 2026-05-21 (this session) uncovered three load-bearing reality gaps:

1. **`processing` is overloaded.** The edge function `process-invoice/index.ts` writes `processing` BOTH at the start of AI extraction (line 83, "AI in flight, read-only") AND after AI extraction completes successfully (lines 949 + 974, "AI done, awaiting user review"). Same status, opposite editability semantics. `process-incoming-emails/index.ts:429` follows the same pattern for the Resend-webhook ingestion path.
2. **No automated path promotes `processing` → `validated`.** Every `validated` transition is user-initiated (`extraction-actions.ts:117` confirm dialog, `review-invoices-list.tsx:65` validate button, `resolve-dispute-action.ts:174`, `resolution-actions.ts:453`). The nightly Vercel cron at `app/api/cron/validate-invoices/route.ts` (schedule `0 16 * * *` per `vercel.json`) runs rate validation and writes to `line_item_validations` + `validation_results.status` — but **never touches `invoices.status`**.
3. **`autoUpdateInvoiceStatus` in `update-status-action.ts:215` is dead code on the cron/edge-fn path.** It only acts when `invoice.status === 'received'`, but every ingestion path moves to `processing` before validation. So the auto-promotion logic never fires.

Net effect: **every auto-ingested invoice sits in `processing` forever** (until a user clicks something), and Phase 50's edit UI is locked for those invoices. The user reported observing this in dev. D-02's "terminal includes processing" was the safest default given the overloaded state, but it makes the edit feature unusable for the auto-ingest flow that produces ~all real invoices.

### The fix: add `extracted` enum value, split the overloaded state

**Decision (locked 2026-05-21):** Add a new `invoice_status` enum value `'extracted'`. `processing` keeps its "AI mid-flight" meaning. `extracted` becomes "AI done, awaiting user review or validation cron". Wires it through every layer.

| Concern | Before | After |
|---------|--------|-------|
| AI extraction starts | `processing` | `processing` (unchanged) |
| AI extraction completes | `processing` (overloaded) | `extracted` (new) |
| Validation cron finds 0 discrepancies | (no transition) | `extracted` → `validated` |
| Validation cron finds ≥1 discrepancies | (no transition) | `extracted` → `discrepancy_found` |
| `EDITABLE_STATUSES` | `['received', 'validated', 'discrepancy_found']` | `['received', 'processing', 'extracted', 'discrepancy_found']` |
| `TERMINAL_STATUSES` (read-only) | `['approved', 'paid', 'disputed', 'processing']` | `['validated', 'approved', 'paid', 'disputed']` |
| Resulting state diagram | `received → processing → (stuck)` | `received → processing → extracted → {validated, discrepancy_found}` |

**Revised 2026-05-22:** `received` and `processing` stay EDITABLE (transitional states, not terminal). The TERMINAL bucket strictly means "post-review states that should never be edited" — `validated`, `approved`, `paid`, `disputed`. `validated` is read-only on the assumption that a clean rate-card match needs no edits (matches user-stated intent: "we don't need to provide edit invoice that time"). `processing` editability accepts the last-write-wins race with AI extraction writes, which is already the documented concurrency model (CONTEXT Out-of-scope: "Concurrent-edit locking: last-write-wins").

### Scope (8 deliverables)

| # | Change | Files |
|---|--------|-------|
| 1 | Add `'extracted'` to `public.invoice_status` enum | `apps/web/supabase/schemas/50-inaudit-core.sql` + `apps/web/supabase/schemas/52-inaudit-core-fixed.sql` (both, per the existing pattern); new migration via `pnpm --filter web supabase migration new add_extracted_invoice_status` |
| 2 | Edge fn writes `'extracted'` on AI success (not `'processing'`) | `apps/web/supabase/functions/process-invoice/index.ts:949` and `:974`; `apps/web/supabase/functions/process-incoming-emails/index.ts:429` |
| 3 | `validate-invoices` cron promotes `extracted → {validated, discrepancy_found}` | `apps/web/app/api/cron/validate-invoices/route.ts` — after the per-invoice validation completes, update `invoices.status` based on `total_discrepancies` count |
| 4 | `EDITABLE_STATUSES` updated to `['received', 'processing', 'extracted', 'discrepancy_found']`; `TERMINAL_STATUSES` updated to `['validated', 'approved', 'paid', 'disputed']` | `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts:20-32` |
| 5 | `autoUpdateInvoiceStatus` operates on `extracted` (not `received`) | `apps/web/app/home/[account]/invoices/_lib/server/update-status-action.ts:215-224`. If validation cron is the new promotion path, this client-triggered function may become a no-op or be retired entirely — planner picks one. |
| 6 | UI status pills + filter dropdown + i18n labels | `apps/web/app/home/[account]/invoices/_components/` (invoice list, status filter); `apps/web/public/locales/en/invoices.json` |
| 7 | Backfill data migration | New migration: `UPDATE public.invoices SET status='extracted' WHERE status='processing' AND extracted_data IS NOT NULL;` — moves all currently-stuck invoices to the new editable state. Idempotent. |
| 8 | Tests | Unit: `check-invoice-editable.ts` returns editable=true for `extracted`. Integration: extract-then-edit round trip on a freshly-extracted invoice. E2E (deferred unless requested). |

### Postgres enum constraints (planner must address)

Postgres 12+ allows `ALTER TYPE ... ADD VALUE` inside a transaction, BUT the new value cannot be USED in the SAME transaction. This means:

- **Migration A** (separate file): `ALTER TYPE public.invoice_status ADD VALUE IF NOT EXISTS 'extracted';`
- **Migration B** (separate file, runs AFTER A): the `UPDATE invoices SET status='extracted' WHERE ...` backfill.

The planner MUST split into two migration files OR use the timestamp ordering carefully. Single-file migration that does both will fail at apply time. Reference: the Phase 50 D-01 schema work used a similar pattern (`50-01-PLAN.md` Task 1).

### Backfill correctness

Before the backfill runs, every invoice in `processing` is one of:
1. AI is actively extracting (very small window — seconds to a minute) → `extracted_data IS NULL` → leave alone, will get updated by edge fn when done
2. AI completed extraction (current default state of stuck invoices) → `extracted_data IS NOT NULL` → promote to `extracted`

The `extracted_data IS NOT NULL` predicate distinguishes the two. The race window for case 1 being mis-classified is bounded by the time between the edge fn's two writes (line 83 sets `processing` + null `extracted_data`, then lines 949/974 set `processing` + populated `extracted_data`). Both writes are in the same migration window if the backfill runs at a quiet time; in steady-state production, the race is negligible because the edge fn typically completes in <60s.

### Editability gate implications

- **D-02 of Phase 50 is partially revised (final 2026-05-22):** `validated` moves from editable to TERMINAL. `received` and `processing` move from TERMINAL to EDITABLE (transitional states, not post-review). `discrepancy_found` stays editable. `extracted` (new) is editable. TERMINAL now strictly means `validated`/`approved`/`paid`/`disputed`.
- **Side effect**: if a user catches an OCR error on a `validated` invoice, they can no longer edit it directly. Workaround: they'd have to dispute first or wait for a future "request edit" workflow. Accepted tradeoff for the cleaner state machine — user explicitly chose this on 2026-05-21.

### Wave structure

**Wave 11:** Plan 50-18 standalone — runs after Plans 50-15/16/17 (Waves 8-10) on the same branch. Internal sub-wave ordering inside Plan 50-18 (handled by the plan's own task list):

1. Schema files + enum-add migration + db push (BLOCKING gate — user-run; `autonomous: false` for the push task)
2. Backfill migration (depends on enum-add being applied)
3. Edge fn writes + cron promotion + check-invoice-editable update + autoUpdate (parallel after schema is in place)
4. UI pills + i18n + tests
5. Typecheck/lint/test gate

### Out of scope

- Edge fn redeploy to QA/Prod (manual ops step after PR merges to develop and promotes through pipelines)
- E2E Playwright tests for the new pill states (deferred — vitest integration is sufficient)
- Retroactive `validated` invoices: invoices currently at `validated` are NOT moved to a different state. They become read-only post-deploy but their data is unchanged. If users need to fix OCR errors on existing `validated` invoices, that's a separate enhancement.
- New "request edit" workflow for `validated` invoices — captured here as a follow-up if usage feedback warrants it.

</followup>
</content>
