# Raw Idea: Invoice Validation Against Approved Rate Cards (V1 Last Leg)

## Description

Complete the V1 flow by connecting approved rate cards to invoice validation. The core validation engine exists (rate-validation.service.ts, 1631 lines) but was built before the rate card schema redesign. Need to:

1. Update validation to work with current rate_card_lane_pairs/rate_card_charges/approval_status schema
2. Auto-trigger validation when invoice arrives from a vendor with approved rate card
3. Handle edge cases: multi-currency charges, tolerance thresholds, missing/extra charges, partial lane matches
4. Create dummy test invoices in local Supabase for testing
5. Clear validation results UI showing pass/fail per charge line with discrepancy details

## Context

Existing specs from 2025-10-02, 2025-11-22, 2025-11-26, 2025-11-30 cover parts of this but need consolidation for V1 scope.

## Date Captured

2026-02-19
