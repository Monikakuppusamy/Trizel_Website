---
slug: vendor-portal-rate-card-scope
date: 2026-04-20
status: in_progress
branch: fix/trz8-rate-card-access-denied
---

# Vendor Portal Rate Card Scope Fix

## Problem
Cross-tenant rate card leak when an LSP vendor user views a specific customer portal (e.g. Lovisa):

1. **List query** (`getRateCardsWithVendorInfo` in `rate-card-vendor-actions.ts`): the second OR condition `and(vendor_account_id.in.(...),approval_status.neq.draft)` has no `account_id` scope, so it returns LSP-assigned cards for ALL customer portals.

2. **Detail access** (`getRateCardById` in `rate-card-actions.ts`): the relaxed-vendor fallback (membership check on `vendor_account_id`) runs even when `account_id ≠ accountId`, granting cross-tenant access. For non-lsp portal accounts (customer/shipper portals where vendor is invited), there is no handler at all — `hasAccess` stays false.

## Fixes
1. Scope the second OR arm to `account_id.eq.${accountId}`.
2. Add a post-type-check fallback in `getRateCardById`: grant access when user is a member of `vendor_account_id` AND `rateCardData.account_id === accountId`.

## Constraints
- Do NOT modify the LSP paying customer portal path (lsp branch, `account_type === 'lsp'`).
- Typecheck after edits.
