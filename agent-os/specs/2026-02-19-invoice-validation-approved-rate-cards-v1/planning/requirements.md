# Spec Requirements: Invoice Validation Against Approved Rate Cards V1

## Initial Description

Complete the V1 flow by connecting approved rate cards to invoice validation. The core validation engine exists (rate-validation.service.ts, 1631 lines) but was built before the rate card schema redesign. Need to:

1. Update validation to work with current rate_card_lane_pairs/rate_card_charges/approval_status schema
2. Auto-trigger validation when invoice arrives from a vendor with approved rate card
3. Handle edge cases: multi-currency charges, tolerance thresholds, missing/extra charges, partial lane matches
4. Create dummy test invoices in local Supabase for testing
5. Clear validation results UI showing pass/fail per charge line with discrepancy details

Existing specs from 2025-10-02, 2025-11-22, 2025-11-26, 2025-11-30 cover parts of this but need consolidation for V1 scope.

## Requirements Discussion

### First Round Questions

**Q1:** Should validation auto-trigger when an invoice arrives and has extraction complete, vendor matched, and an approved rate card exists?
**Answer:** Yes, auto-trigger when invoice arrives + extraction complete + vendor matched + approved rate card exists.

**Q2:** How should the system select which rate card to validate against when multiple versions exist?
**Answer:** Use effective dates + lane precedence. Flag for manual selection when rate card expired (invoices arriving 6+ months late).

**Q3:** How should multi-currency charges be handled during validation?
**Answer:** Use LSP's exchange rate from invoice to recalculate. Flag if LSP's rate is higher than stored rate.

**Q4:** What tolerance thresholds should be used for rate matching?
**Answer:** User-configurable thresholds.

**Q5:** How should missing or extra charges (charges on invoice but not in rate card, or vice versa) be handled?
**Answer:** No is_mandatory flag. Ad-hoc charges not in rate card = raise discrepancy. Task/review/approval flow handles resolution.

**Q6:** How should charge codes be matched -- by charge code alone, or by charge code AND segment?
**Answer:** Match BOTH charge code AND segment (same codes can exist across segments).

**Q7:** What should the validation results UI look like?
**Answer:** No confidence scores. Clear pass/fail per line with expected vs invoiced.

**Q8:** What test data should be used for seed data?
**Answer:** Use existing 4 LSPs + Lovisa shipper. Add seed data for all.

**Q9:** What is in/out of scope for V1?
**Answer:** Dispute workflow IS in scope. In-app notifications needed. DILO/WILO/MILO dashboard data availability. Partner/subcontractor NOT in V1.

**Q10:** Should validation auto re-trigger, support manual re-validate, or both?
**Answer:** Both auto-trigger on approval + manual re-validate button.

### Existing Code to Reference

**Similar Features Identified:**

- Feature: Rate Validation Service - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- Feature: Rate Validation Enhanced Service - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation-enhanced.service.ts`
- Feature: Lane Precedence Service - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`
- Feature: Validation Actions - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/validation-actions.ts`
- Feature: Resolution Actions - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/resolution-actions.ts`
- Feature: Task Actions - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/task-actions.ts`
- Feature: Discrepancy Resolution Component - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/[id]/_components/discrepancy-resolution.tsx`
- Feature: Validate Invoices Cron - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/cron/validate-invoices/route.ts`
- Feature: Rate Card Redesigned Types - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_lib/types/rate-card-redesigned.ts`
- Feature: Rate Card Approval Workflow Schema - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`
- Feature: Rate Validation Engine Schema - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations/20250624120003_rate_validation_engine_schema.sql`
- Feature: Exchange Rates Table - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations/20260218105656_create_exchange_rates.sql`
- Feature: Exchange Rate Cron - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/cron/refresh-exchange-rates/route.ts`
- Feature: Dashboard Data Loader - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/_lib/server/dashboard-data.loader.ts`
- Feature: Email Templates (validation, approval) - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/email-templates/src/emails/`

### Follow-up Questions

**Follow-up 1a:** How should backdated invoices be validated (invoices arriving months after shipping)?
**Answer:** Match against rate card valid at shipping date (departure_date), fallback to invoice_date, flag for manual if neither available.

**Follow-up 1b:** What happens when there is no approved rate card for a vendor/lane combination?
**Answer:** This scenario shouldn't arise. If no approved rate card exists, the customer hasn't awarded that lane to the LSP, so no invoice should come in for it.

**Follow-up 1c:** How should partial lane matches be handled (invoice has charges not in the approved lane pair)?
**Answer:** All charge items should be in the specific lane pair. If charges aren't in the approved lane pair, flag as discrepancy -- "Why is the LSP charging me for something I haven't approved?"

**Follow-up 1d:** How should multiple approved rate card versions for the same lane pair be handled?
**Answer:** Auto-select based on shipping date. If user wants to re-validate with multiple rate cards available, show select option.

**Follow-up 2a:** Where does the exchange rate come from on the invoice?
**Answer:** Already in Gemini extraction.

**Follow-up 2b:** Which stored rate should the exchange rate be compared against?
**Answer:** Use `exchange_rate_to_base` from `rate_card_charges` (captured during upload), NOT daily market rates.

**Follow-up 2c:** What if the invoice has no exchange rate?
**Answer:** Use `exchange_rates` table rate for invoice date, skip exchange rate discrepancy check.

**Follow-up 3a:** How should re-validation be triggered when a rate card gets approved?
**Answer:** Change invoice status to pending (or similar) when rate card gets approved, let nightly cron pick it up for validation. Check existing cron mechanism.

**Follow-up 3b:** Should both manual re-validate button AND auto-trigger be supported?
**Answer:** Yes.

**Follow-up 3c:** How should validation audit/history be captured?
**Answer:** Everything must be captured. Don't miss history. Existing audit already captures this.

**Follow-up 4a:** At what level should tolerance thresholds be configured?
**Answer:** Account-level defaults with per-vendor overrides. Yes.

**Follow-up 4b:** Should tolerance support both percentage AND fixed amount?
**Answer:** Yes. "Within 5% OR $10, whichever is greater." Build on existing `rate_matching_rules.match_config`.

**Follow-up 5a:** How should the dashboard integrate with validation data?
**Answer:** Not fully functionalized yet. This spec should ensure validation data/queries are available for dashboards to consume.

**Follow-up 5b:** What dashboard metrics are needed?
**Answer:** Pass rate, discrepancies, savings, avg validation time, top discrepancy types, pending rate card invoices -- confirmed.

**Follow-up 6a:** How does discrepancy handling work?
**Answer:** There is a discrepancy modal. User can create tasks for shipper or LSP. Need to verify existing implementation.

**Follow-up 6b:** Does bulk resolve exist?
**Answer:** Yes, it exists already. Confirm existing functionality.

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
N/A

## V1 Product Flow (End-to-End)

### Flow 1: Invoice Arrives with Approved Rate Card Available

1. **Invoice Upload/Receipt** -- Invoice enters system (email ingestion or manual upload)
2. **AI Extraction** -- Gemini extracts line items, charge codes, amounts, exchange rates, departure_date, origin/destination
3. **Vendor Matching** -- System identifies vendor_account_id from invoice data
4. **Rate Card Lookup** -- System finds approved rate cards for this vendor with matching lane pairs
   - Uses departure_date (fallback: invoice_date) to filter by effective dates
   - Applies lane precedence: spot rates > shorter validity > most recent
   - Matches by charge code AND segment
5. **Validation Execution** -- For each extracted line item:
   - Translate vendor charge code to Trizel charge code (via vendor_charge_code_mappings or direct match)
   - Find matching rate_card_charge by charge_code_id + charge_segment in the selected lane pair
   - Compare invoiced amount vs expected amount (rate_card_charge.charge_amount)
   - Apply tolerance thresholds (account-level defaults, per-vendor overrides)
   - If within tolerance: PASS. If outside tolerance: DISCREPANCY
   - Charges on invoice but NOT in rate card: DISCREPANCY ("unapproved charge")
   - Multi-currency: use invoice exchange rate to convert, compare against rate_card_charges.exchange_rate_to_base, flag if invoice rate is higher
6. **Results Storage** -- Save to invoice_validation_results + line_item_validations
7. **Status Update** -- Auto-update invoice status: validated (all pass) or discrepancy_found
8. **Notifications** -- In-app notification + email to relevant users
9. **Discrepancy Resolution** -- User opens discrepancy modal, can:
   - Accept billed amount
   - Use expected (rate card) amount
   - Adjust rate manually
   - Create task for shipper or LSP
   - Dispute the charge
10. **Re-validation** -- Manual button available; auto-triggered if rate card is updated/approved

### Flow 2: Invoice Arrives with NO Approved Rate Card

1. Invoice uploaded, extracted, vendor matched
2. No approved rate card found for vendor/lane combination
3. Invoice status set to `pending_rate_card`
4. Processing notes: "Awaiting vendor rate card approval"
5. When rate card is later approved:
   - Nightly cron picks up `pending_rate_card` invoices
   - Runs validation against newly approved rate card
   - Updates invoice status accordingly

### Flow 3: Re-validation After Rate Card Approval

1. Rate card approval event fires (via process_rate_card_approval function)
2. System identifies invoices with `pending_rate_card` status for that vendor
3. Updates those invoices' status to trigger cron pickup
4. Nightly cron runs validation on these invoices
5. Alternatively, user clicks manual "Re-validate" button on invoice detail page

## Requirements Summary

### Functional Requirements

- **FR1: Rate Card Selection** -- Auto-select approved rate card based on shipping date (departure_date), fallback to invoice_date. Use lane precedence algorithm (spot > shorter validity > most recent).
- **FR2: Charge Matching** -- Match by charge_code_id AND charge_segment within the selected lane pair. Every charge on the invoice must exist in the approved lane pair; charges not found are flagged as discrepancies.
- **FR3: Multi-Currency Handling** -- Use exchange rate from invoice (extracted by Gemini). Compare against `exchange_rate_to_base` from `rate_card_charges`. Flag if invoice exchange rate is higher than stored rate. Fallback to `exchange_rates` table if invoice has no exchange rate.
- **FR4: Tolerance Thresholds** -- Account-level defaults with per-vendor overrides. Support both percentage and fixed amount ("within 5% OR $10, whichever is greater"). Build on existing `rate_matching_rules.match_config` JSONB structure.
- **FR5: Auto-Trigger Validation** -- When invoice extraction completes + vendor matched + approved rate card exists, auto-queue for validation via cron or immediate execution.
- **FR6: Re-validation** -- Both manual button (on invoice detail page) and auto-trigger when rate card gets approved. On rate card approval, move `pending_rate_card` invoices to a status the cron picks up.
- **FR7: Validation Results UI** -- Clear pass/fail per line item. Show expected vs invoiced amounts. No confidence scores. Color-coded status indicators.
- **FR8: Discrepancy Resolution** -- Use existing discrepancy modal. Resolution types: accept_billed, use_expected, adjust_rate, dispute. Task creation for shipper or LSP.
- **FR9: In-App Notifications** -- Notify relevant users when validation completes, when discrepancies are found, when tasks are created.
- **FR10: Dashboard Data Availability** -- Expose queries/views for: pass rate, total discrepancies, savings, avg validation time, top discrepancy types, count of pending_rate_card invoices.
- **FR11: Audit Trail** -- All validation runs, re-validations, manual overrides, and resolution actions must be captured in validation_audit_log.
- **FR12: Backdated Invoice Support** -- Match against rate card valid at departure_date. Flag for manual review if neither departure_date nor invoice_date is available.

### Reusability Opportunities

- **Rate Validation Service** (`rate-validation.service.ts`, 1631 lines) -- core engine exists, needs updating to work with redesigned schema (rate_card_lane_pairs, rate_card_charges, approval_status)
- **Lane Precedence Service** (`lane-precedence.service.ts`) -- already implements spot > shorter validity > most recent selection logic
- **Validate Invoices Cron** (`/api/cron/validate-invoices/route.ts`) -- already handles batch processing with retry logic, needs minor updates for new pending_rate_card status
- **Discrepancy Resolution Component** (`discrepancy-resolution.tsx`) -- existing modal with accept/expected/adjust/dispute resolution types
- **Task Actions** (`task-actions.ts`) -- existing task creation, assignment, and notification system
- **Resolution Actions** (`resolution-actions.ts`) -- existing resolution schemas and server actions
- **Validation Actions** (`validation-actions.ts`) -- existing validate, get results, override, and check-needs-validation actions
- **Rate Matching Rules Table** (`rate_matching_rules`) -- existing JSONB config for tolerance, charge code mappings
- **Exchange Rates Table** -- global table with daily rates from Open Exchange Rates API, already populated by cron
- **Rate Card Approval Workflow** (schema 61) -- existing approval_status field on rate_cards table
- **Dashboard Data Loader** -- existing interface structure can be extended for validation metrics
- **Email Templates** -- existing invoice-validation.email.tsx and validation-summary.email.tsx

### Scope Boundaries

**In Scope:**
- Updating rate-validation.service.ts to work with current rate_card_lane_pairs/rate_card_charges schema
- Auto-triggering validation when conditions are met (extraction complete + vendor matched + approved rate card)
- Multi-currency charge validation with exchange rate comparison
- User-configurable tolerance thresholds (account-level + per-vendor overrides)
- Charge code + segment matching within lane pairs
- "Unapproved charge" discrepancy detection (charges not in rate card)
- Re-validation: manual button + auto-trigger on rate card approval
- Validation results UI with pass/fail per line (no confidence scores)
- Discrepancy resolution workflow (existing modal + task creation)
- In-app notifications for validation events
- Dashboard-ready queries/views for validation metrics (pass rate, discrepancies, savings, etc.)
- Audit trail for all validation actions
- Backdated invoice support (match against rate card valid at shipping date)
- Seed data for testing (4 LSPs + Lovisa shipper)

**Out of Scope:**
- Partner/subcontractor invoice validation (deferred beyond V1)
- Fully functionalized validation dashboard (V1 provides data/queries only, not full UI)
- Confidence scoring (removed per user decision)
- is_mandatory flag on charges (ad-hoc charges flagged as discrepancies instead)
- Daily market rate comparison for exchange rates (use stored rate card exchange rate)
- Real-time validation (cron-based batch + manual trigger is sufficient for V1)

### Technical Considerations

- **Schema Migration Required**: The `rate-validation.service.ts` currently queries `rate_cards` with old schema references. Must update to query `rate_card_lane_pairs` -> `rate_card_charges` with `approval_status = 'approved'` filter.
- **Charge Segment Matching**: Current service matches by charge_code_id only. Must add charge_segment (ORG/PTP/DEST/MGMT) as a required matching criterion since same charge codes can exist across segments.
- **Exchange Rate Sources**: Three tiers: (1) invoice-extracted rate, (2) `rate_card_charges.exchange_rate_to_base`, (3) `exchange_rates` table fallback for invoice date.
- **Tolerance Config Structure**: Extend existing `rate_matching_rules.match_config` JSONB to support: `{ tolerance: { rate_variance_percent: 5, amount_variance_fixed: 10, strategy: "whichever_greater" } }`. Support account-level defaults + per-vendor overrides.
- **Cron Integration**: Existing cron at `/api/cron/validate-invoices/route.ts` calls `get_pending_validations` RPC. This RPC must be updated to also pick up invoices with `pending_rate_card` status that now have approved rate cards.
- **Rate Card Approval Trigger**: When `process_rate_card_approval` sets `approval_status = 'approved'`, add logic to find invoices in `pending_rate_card` status for that vendor and update their status to trigger cron pickup.
- **Vendor Charge Code Translation**: Existing `translateChargeCode` method already handles vendor-specific mappings. Confirm it works with the redesigned charge_codes table structure.
- **Invoice Status Enum**: Current enum: 'received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid'. The `pending_rate_card` status already exists in the service logic but may need to be added to the enum or handled as a text column.
- **Database Types**: After any schema changes, run `pnpm supabase:web:typegen` to regenerate TypeScript types.
- **RLS Policies**: All new tables/queries must respect existing RLS patterns using `has_role_on_account()` and `has_permission()`.
- **Existing Test Coverage**: Lane precedence has tests (`lane-precedence.test.ts`). Task actions have tests. Extraction actions have tests. New validation logic needs tests following existing patterns.

### Key Architecture Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Rate card selection | Departure date + lane precedence | Most accurate for backdated invoices |
| Exchange rate source for comparison | `rate_card_charges.exchange_rate_to_base` | User explicitly chose stored rate over daily market rates |
| Exchange rate fallback | `exchange_rates` table for invoice date | When invoice has no exchange rate extracted |
| Charge matching granularity | Charge code + segment | Same charge codes can appear in different segments |
| Tolerance strategy | "Whichever is greater" (% OR fixed) | More lenient approach avoids false positives |
| Tolerance levels | Account defaults + per-vendor overrides | Flexibility for vendor-specific agreements |
| Missing charges handling | Flag as discrepancy (no is_mandatory) | Simpler model, task workflow handles resolution |
| Extra charges handling | Flag as "unapproved charge" discrepancy | All charges must be in approved lane pair |
| Re-validation trigger | Cron-based (nightly) + manual button | Leverages existing cron infrastructure |
| Validation UI | Pass/fail per line, no confidence scores | Cleaner, more decisive UX |
| Dashboard integration | Data/queries only (V1) | Full dashboard UI deferred |
| Audit | Full history capture | Leverages existing validation_audit_log |

### Edge Cases and Hidden Requirements

1. **Expired Rate Card + Late Invoice**: Invoice arrives 6+ months after shipping. Rate card for that period may have expired. System should still match against the rate card that was valid at departure_date, even if it has since expired (effective_to has passed).

2. **No departure_date AND no invoice_date**: Flag for manual review. Cannot determine which rate card version to use.

3. **Rate Card Approved After Invoice Arrival**: Invoice sits in `pending_rate_card` status. Nightly cron picks it up after rate card approval. Must handle the case where multiple invoices for the same vendor are pending.

4. **Multiple Rate Cards for Same Lane, Same Date**: Lane precedence algorithm resolves: spot > shorter validity > most recent. If user wants to override, show rate card selection dropdown during re-validation.

5. **Charge Code Exists in Multiple Segments**: E.g., "Documentation Fee" as ORG and DEST. Matching must consider both charge_code_id AND charge_segment. If invoice has "Documentation Fee" at origin, it must match the ORG-segment charge in the rate card.

6. **Exchange Rate Higher on Invoice Than Stored**: Flag as a specific discrepancy type. The LSP may be using a less favorable exchange rate. This is a real-world scenario where LSPs pad exchange rates.

7. **Invoice Exchange Rate Missing**: Use `exchange_rates` table rate for the invoice date. Skip exchange rate discrepancy check (since there is no invoice rate to compare).

8. **Charges on Invoice Not in Rate Card**: Treat as "unapproved charge" discrepancy. The shipper hasn't agreed to pay for this charge. User resolves via task/dispute workflow.

9. **Rate Card Has Charges Not on Invoice**: This is NOT a discrepancy -- the invoice may simply not include all possible charges. Only flag if the charge is expected based on the service scope.

10. **Concurrent Validation Runs**: If cron and manual trigger both attempt to validate the same invoice, the existing `unique_invoice_validation` constraint on invoice_validation_results handles this. The `mark_validation_in_progress_by_invoice` RPC should prevent duplicates.

11. **Tolerance Threshold Edge Case**: "Within 5% OR $10, whichever is greater" means: if 5% of expected = $3, and the actual difference is $7, it passes (because $10 > $3, and $7 < $10). Both thresholds must be evaluated and the more lenient one applied.

12. **Re-validation Preserving Resolution History**: When re-validating, existing approved discrepancy_resolutions should be preserved and taken into account. The current service already checks for existing resolutions.

### Test Data Requirements

- **Accounts**: Use existing 4 LSPs + Lovisa shipper from the database
- **Rate Cards**: Seed approved rate cards with diverse lane pairs, charge segments, multi-currency charges
- **Invoices**: Create test invoices covering:
  - Perfect match (all charges within tolerance)
  - Overcharge discrepancy
  - Undercharge discrepancy
  - Missing charge (charge not in rate card)
  - Multi-currency charges with exchange rate differences
  - Backdated invoice (departure_date 6+ months ago)
  - Invoice with no departure_date (fallback to invoice_date)
  - Invoice for vendor with no approved rate card (pending_rate_card)
- **Exchange Rates**: Seed exchange rates in `exchange_rates` table for test dates
- **Charge Codes**: Ensure charge codes exist across segments (ORG, PTP, DEST, MGMT) for matching tests
- **Tolerance Rules**: Seed `rate_matching_rules` with account-level and vendor-override configurations

### Open Questions

1. **Invoice status enum**: Is `pending_rate_card` already in the database enum, or is it only handled as a string in the service code? May need a migration to add it to the `invoice_status` enum type.

2. **Rate card approval trigger mechanism**: The current `process_rate_card_approval` SQL function sets `approval_status = 'approved'` on the rate_cards table. Should the trigger to update `pending_rate_card` invoices be: (a) a database trigger on rate_cards, (b) application-level logic after the RPC call, or (c) handled entirely by the nightly cron scanning for newly-approved rate cards?

3. **Discrepancy modal existing state**: The `discrepancy-resolution.tsx` component exists and has resolution types (accept_billed, use_expected, adjust_rate, dispute). Need to verify it integrates correctly with the updated validation results and task creation workflow.

4. **Bulk validation operations**: The existing bulk selection UI (`invoice-list-with-bulk-selection.tsx`) exists. Should bulk re-validation be supported in V1, or is it per-invoice only?

5. **Notification delivery**: Are in-app notifications delivered via the existing Supabase Realtime notifications system? Need to confirm the notification infrastructure is ready for validation events.

6. **Dashboard queries**: Should dashboard validation metrics be implemented as database views (for performance) or as application-level queries? The existing `dashboard-data.loader.ts` fetches data at the application level.
