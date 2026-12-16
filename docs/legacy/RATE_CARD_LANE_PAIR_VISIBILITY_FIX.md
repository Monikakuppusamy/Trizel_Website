# Rate Card Lane Pair Visibility Fix Documentation

## Issue Summary
Date: 2025-08-02

LSPs couldn't see lane pairs for draft rate cards they assigned to customers, while customers could see them. This was due to incorrect account ownership of lane pairs.

## Root Cause

### The Bug
In `assignRateCardsToCustomersAction` (lsp-rate-card-actions.ts):
- Line 389 was using `customerId` instead of `customerAccountId`
- This could assign rate cards to user IDs instead of account IDs
- Lane pairs were sometimes created with customer account ID instead of LSP account ID

### Data Inconsistency Found
```sql
-- Approved rate card (working correctly):
Rate Card Account: Lovisa Corp (customer)
Lane Pairs Account: ABC Logistics (LSP) ✓

-- Draft rate card (problematic):
Rate Card Account: Lovisa Corp (customer)
Lane Pairs Account: Lovisa Corp (customer) ❌
```

## The Fix

### 1. Code Fix Applied
```typescript
// Line 389 - Fixed:
account_id: customerAccountId, // Was: customerId

// Lines 458, 493 - Already correct:
account_id: data.lspAccountId, // LSP owns lane pairs
```

### 2. Manual Data Fix
```sql
-- Fix draft rate card lane pairs ownership
UPDATE rate_card_lane_pairs
SET account_id = '1619dd13-2d7e-48a0-8b5e-90b731ea53d3' -- ABC Logistics (LSP)
WHERE rate_card_id = '2a0c5685-feed-4c56-9a74-5daae00363da'; -- Draft rate card

-- Fix associated charges
UPDATE rate_card_charges
SET account_id = '1619dd13-2d7e-48a0-8b5e-90b731ea53d3' -- ABC Logistics (LSP)
WHERE lane_pair_id IN (
    SELECT id FROM rate_card_lane_pairs 
    WHERE rate_card_id = '2a0c5685-feed-4c56-9a74-5daae00363da'
);
```

## Design Pattern

### Ownership Model
1. **Rate Cards**: Owned by customer account (for visibility in their dashboard)
2. **Lane Pairs & Charges**: Owned by LSP account (creator maintains control)
3. **Visibility**: RLS policies handle cross-account access through relationships

### RLS Policy Logic
```sql
-- Lane pairs are visible if:
1. Direct access: has_role_on_account(account_id)
2. Indirect access: User can see the parent rate card
   - Through customer assignment
   - Through vendor relationship
   - Through vendor account access
```

## Scenarios Covered

### 1. LSP → External Customer
- Rate card owned by customer account
- Lane pairs owned by LSP account
- Both parties have visibility through RLS

### 2. Customer Role in LSP Account
- User has role in LSP account
- Can see LSP-owned lane pairs directly
- Can see rate cards assigned to LSP

### 3. Vendor Role in Shipper Account
- Different code path (vendor rate cards)
- Lane pairs owned by shipper account
- Handled by `getRateCardById` logic

## Verification Query
```sql
-- Check rate card ownership pattern
SELECT 
    rc.rate_card_id,
    rc.approval_status,
    a1.name as rate_card_owner,
    a2.name as lane_pair_owner,
    rc.account_id = lp.account_id as ownership_match
FROM rate_cards rc
LEFT JOIN rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
LEFT JOIN accounts a1 ON a1.id = rc.account_id
LEFT JOIN accounts a2 ON a2.id = lp.account_id
WHERE rc.vendor_account_id IS NOT NULL -- LSP-assigned cards
ORDER BY rc.created_at DESC;
```

## Prevention
1. Always use `customerAccountId` (resolved from user/account ID)
2. LSP-created lane pairs always use `lspAccountId`
3. RLS policies handle visibility across accounts