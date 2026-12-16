# Rate Card Update Ownership Fix

## Issue
When updating a rate card via the edit page, the `updateRateCardAction` in `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` is incorrectly setting the `account_id` for lane pairs.

## Current Code (INCORRECT)
```typescript
// Line 1254-1261
if (account?.account_type === 'lsp' && !rateCard?.vendor_relationship_id) {
  // LSP-created rate card (template or assignment)
  // Use the rate card's account_id (which could be the customer's account for assignments)
  lanePairAccountId = rateCard?.account_id || accountId; // ❌ WRONG - uses customer account
} else {
  // Vendor-submitted rate card - use the shipper account
  lanePairAccountId = rateCard?.account_id || accountId;
}
```

## Fixed Code (CORRECT)
```typescript
// For LSP rate cards, determine the correct account_id for lane pairs
let lanePairAccountId: string;

if (rateCard?.vendor_account_id) {
  // This is an LSP-assigned rate card
  // Lane pairs should be owned by the LSP (vendor_account_id)
  lanePairAccountId = rateCard.vendor_account_id;
} else if (account?.account_type === 'lsp' && !rateCard?.vendor_relationship_id) {
  // LSP creating their own rate card (not assigned to a customer)
  lanePairAccountId = accountId;
} else {
  // Regular rate card or vendor-submitted - use the rate card's account
  lanePairAccountId = rateCard?.account_id || accountId;
}
```

## Explanation
- For LSP-assigned rate cards (where `vendor_account_id` is set), lane pairs must be owned by the LSP
- This ensures the LSP can see and manage their lane pairs
- The customer (account_id) can see the rate card but the LSP owns the lane pairs

## Temporary Fix
A database trigger has been added to automatically fix ownership after updates, but the server action should be fixed to set the correct ownership from the start.