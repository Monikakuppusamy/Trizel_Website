---
status: complete
---

# Summary

Two targeted fixes for cross-tenant rate-card leakage in the vendor invited portal.

## Changes

### `rate-card-vendor-actions.ts` — list query
Added `account_id.eq.${accountId}` to the second arm of the OR filter in `getRateCardsWithVendorInfo`. Previously, LSP-assigned cards matched any customer portal for that LSP; now they only appear in the portal they belong to.

### `rate-card-actions.ts` — `getRateCardById`
Added a post-type-check fallback: if `hasAccess` is still false, grant access when the user is a member of `rateCardData.vendor_account_id` **and** `rateCardData.account_id === accountId`. Covers invited-vendor users in customer portals whose `account_type` is neither `lsp` nor `shipper`.

Typecheck clean for modified files. Pre-existing `charge-templates` errors unchanged.

Commit: `8e2d1f8a`
