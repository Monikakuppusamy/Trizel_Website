# Specification: Invoice Validation Against Approved Rate Cards V1

## Goal

Complete the V1 product flow by connecting approved rate cards to invoice validation, updating the existing rate-validation service to work with the redesigned rate card schema (rate_card_lane_pairs, rate_card_charges, approval_status), and enabling auto-triggered and manual validation with tolerance thresholds, multi-currency handling, charge segment matching, and discrepancy resolution.

## User Stories

- As a shipper, I want invoices from my LSPs to be automatically validated against the approved rate cards so that I can immediately see whether I am being charged correctly without manual comparison.
- As a shipper, I want to configure tolerance thresholds per vendor so that minor rounding differences do not trigger false discrepancies while genuine overcharges are flagged.
- As a shipper, I want invoices that arrive before a rate card is approved to be automatically validated once the rate card is approved so that no invoice falls through the cracks.

## Specific Requirements

**FR1: Rate Card Selection Logic**
- Auto-select the approved rate card using departure_date from extracted_data, falling back to invoice_date, then current date
- Filter rate cards by: `approval_status = 'approved'`, `is_active = true`, `vendor_account_id` matching the invoice's vendor
- Apply the existing lane precedence algorithm from `lane-precedence.service.ts`: spot rates > shorter validity > most recent created_at
- For backdated invoices (6+ months late), still match against the rate card that was valid at departure_date even if its effective_to has passed
- When neither departure_date nor invoice_date is available, flag the invoice for manual review instead of attempting validation
- During manual re-validation when multiple rate cards exist, provide a rate card selection option in the UI

**FR2: Charge Matching by Code AND Segment**
- Match invoice line items against rate card charges using BOTH `charge_code_id` AND `charge_segment` (ORG/PTP/DEST/MGMT) since the same charge code can exist across segments
- Update `findMatchingCharge()` in `rate-validation.service.ts` to filter charges by `charge_segment` in addition to `charge_code_id`
- The charge segment should be inferred from the extracted line item description or charge code metadata when not explicitly extracted
- Charges on the invoice that do not exist in the approved lane pair's charges must be flagged as "unapproved_charge" discrepancies
- Charges in the rate card but NOT on the invoice are NOT discrepancies (the invoice may not include all possible charges)

**FR3: Multi-Currency Exchange Rate Handling**
- Use the exchange rate extracted from the invoice by Gemini (stored in `extracted_data.exchange_rate`) as the primary conversion rate
- Compare the invoice's exchange rate against `rate_card_charges.exchange_rate_to_base` captured during rate card upload
- If the invoice exchange rate is higher than the stored rate card exchange rate, flag as an "exchange_rate_markup" discrepancy type
- If the invoice has no extracted exchange rate, fall back to the `exchange_rates` table for the invoice date and skip the exchange rate discrepancy check
- Store the exchange rate comparison details in `line_item_validations.match_criteria` JSONB for audit purposes

**FR4: Configurable Tolerance Thresholds**
- Support account-level default tolerance and per-vendor override tolerance
- Each tolerance config supports both percentage AND fixed amount with "whichever is greater" strategy: e.g., "within 5% OR $10, whichever is greater"
- Extend the existing `rate_matching_rules.match_config` JSONB structure to hold tolerance config: `{ tolerance: { rate_variance_percent: 5, amount_variance_fixed: 10, strategy: "whichever_greater" } }`
- Add a new `vendor_tolerance_overrides` table (or JSONB field on `vendor_relationships`) for per-vendor settings that override account defaults
- Tolerance evaluation: calculate both percentage-based and fixed-amount thresholds, then use the larger (more lenient) one to determine pass/fail

**FR5: Auto-Trigger Validation on Invoice Arrival**
- When extraction completes + vendor is matched + approved rate card exists, the invoice should be queued for validation
- The existing `get_pending_validations` RPC already picks up invoices in `processing` and `pending_rate_card` status -- no changes needed to the cron query
- The existing nightly cron at `/apps/web/app/api/cron/validate-invoices/route.ts` processes the queue -- only the validation service internals need updating
- If no approved rate card exists for the vendor/lane, set invoice status to `pending_rate_card` (already implemented in the service)

**FR6: Re-validation Flow**
- Manual re-validate button on the invoice detail page calls `validateInvoiceAction` which uses `force_refresh_validation` RPC to clear old results before re-running
- Auto-trigger on rate card approval: the existing `on_rate_card_approved()` database trigger fires `pg_notify('rate_card_approved', ...)` -- the application should update `pending_rate_card` invoices to `processing` status so the cron picks them up
- Add application-level listener (or cron check) that processes `queue_invoices_for_validation` RPC output when a rate card is approved, updating matching invoice statuses
- When re-validating, preserve existing `discrepancy_resolutions` with `status = 'approved'` and take them into account (already implemented in the service)

**FR7: Validation Results UI**
- Display clear pass/fail status per line item with color-coded indicators (green=pass, red=fail, yellow=pending)
- Show expected amount (from rate card) vs invoiced amount side-by-side for each line item
- Remove confidence scores from the UI display (internal metric only, not user-facing)
- Show the matched rate card name, lane pair route, and charge segment for each validated line item
- Display exchange rate comparison when multi-currency charges are present

**FR8: Discrepancy Resolution Workflow**
- Use the existing `DiscrepancyResolution` component at `/apps/web/app/home/[account]/invoices/[id]/_components/discrepancy-resolution.tsx`
- Support resolution types: `accept_billed`, `use_expected`, `adjust_rate`, `dispute` (already implemented)
- Task creation for shipper or LSP using existing `task-actions.ts` infrastructure
- Existing `completeResolutionAction` and `resolveLineItemAction` in `resolution-actions.ts` handle the resolution persistence and audit trail

**FR9: In-App Notifications**
- Send in-app notifications when validation completes (pass or fail)
- Send in-app notifications when discrepancies are found, including count and total overcharge amount
- Send in-app notifications when tasks are created from discrepancy resolution
- Use the existing notification infrastructure (Supabase Realtime if `enableNotifications` feature flag is true)

**FR10: Dashboard-Ready Validation Queries**
- Create database views or RPC functions that expose: validation pass rate, total discrepancy count, total savings identified, average validation duration, top discrepancy types by frequency, count of invoices in `pending_rate_card` status
- Extend the existing `DashboardData` interface in `dashboard-data.loader.ts` with a `validationStats` property
- These are data/query layer only for V1 -- the full dashboard UI is out of scope

## Visual Design

No visual assets were provided for this spec.

## Existing Code to Leverage

**Rate Validation Service (`/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/rate-validation.service.ts`)**
- 1631-line service that is the core validation engine; already queries `rate_cards` with `approval_status = 'approved'`, fetches `rate_card_lane_pairs` and `rate_card_charges`, translates vendor charge codes, and creates `invoice_line_items` during validation
- Key gap: `findMatchingCharge()` matches by `charge_code_id` only and does not filter by `charge_segment` -- must add segment matching
- Key gap: No tolerance threshold evaluation -- amount comparison uses hardcoded `0.01` threshold instead of configurable tolerances
- Key gap: No exchange rate comparison logic -- must add multi-currency handling with `exchange_rate_to_base` comparison
- The `validateInvoice()`, `validateExtractedLineItem()`, `getApplicableRateCards()`, `autoUpdateInvoiceStatus()`, and `createOrUpdateInvoiceLineItem()` methods form the validation pipeline and should be updated in-place

**Lane Precedence Service (`/Users/sanjeevkumar/apps/node-apps/trizel-ai/packages/features/team-accounts/src/server/services/lane-precedence.service.ts`)**
- Implements spot > shorter validity > most recent selection algorithm with `selectLaneByPrecedence()`, `compareLanesByPrecedence()`, and `explainLaneSelection()` functions
- Already integrated into the validation service via import -- no changes needed to this service itself
- Uses `LanePairForPrecedence` interface with `lane_type`, `lane_valid_from`, `lane_valid_to`, `created_at` fields

**Validation Cron (`/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/api/cron/validate-invoices/route.ts`)**
- Existing nightly cron that calls `get_pending_validations` RPC, marks invoices in-progress via `mark_validation_in_progress_by_invoice`, runs `validationService.validateInvoice()`, sends email notifications, and handles retry with exponential backoff
- The `get_pending_validations` RPC already picks up `processing` and `pending_rate_card` status invoices -- minimal changes needed
- Email notification sending via `InvoiceEmailService.sendValidationNotifications()` is already wired in

**Discrepancy Resolution & Task Actions (`/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/invoices/_lib/server/resolution-actions.ts` and `task-actions.ts`)**
- `resolveLineItemAction`, `completeResolutionAction`, `inviteApproversAction` already handle all resolution types with audit trail logging to both `validation_audit_log` and `invoice_audit_trail`
- Task creation, assignment, status tracking, and notifications are fully implemented in `task-actions.ts`
- `DiscrepancyResolution` component provides the UI modal with resolution type selection, custom rate input, reason/notes fields

**Database Schema: Rate Card Approval + Pending Validation Infrastructure**
- `pending_rate_card` status already exists in the `invoice_status` enum (migration `20251126112059`)
- `on_rate_card_approved()` trigger and `queue_invoices_for_validation()` RPC already exist for auto-triggering validation after rate card approval
- `get_pending_validations()`, `mark_validation_in_progress_by_invoice()`, and `mark_validation_failed_with_retry()` RPCs handle the validation queue lifecycle with retry logic

## Out of Scope

- Partner/subcontractor invoice validation (deferred beyond V1)
- Full validation dashboard UI build (V1 provides queries/views only, not rendered dashboard pages)
- Confidence scoring display to users (removed per user decision; internal metric only)
- `is_mandatory` flag enforcement on rate card charges (all ad-hoc charges flagged as discrepancies instead)
- Daily market exchange rate comparison (validation uses stored `rate_card_charges.exchange_rate_to_base`, not live market rates)
- Real-time websocket-based validation (cron batch + manual trigger is sufficient for V1)
- Bulk re-validation across multiple invoices from list view (per-invoice only in V1)
- Automated dispute escalation workflows beyond task creation
- Rate card negotiation/counter-offer flows
- Invoice payment processing or accounts payable integration
