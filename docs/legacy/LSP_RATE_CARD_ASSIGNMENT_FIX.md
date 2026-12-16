# LSP Rate Card Customer Assignment Fix

## Issues Fixed

### 1. Customer Not Showing in Rate Card List
**Problem**: After assigning rate cards to customers, the customer column showed "Not Assigned" even though the rate card was created for the customer.

**Root Cause**: 
- The query in `getRateCardsWithVendorInfo` wasn't fetching customer information
- The UI was only checking `vendor_relationship` for customer info, but LSP rate cards don't have vendor relationships

**Fix**:
- Added `customer:account_id` join to the query to fetch customer account details
- Updated UI to check both `customer?.name` and `vendor_relationship?.shipper_account?.name`
- Added customer field to the RateCard TypeScript interface

### 2. Lane Pairs and Charges Not Copying
**Problem**: When assigning rate cards to customers, lane pairs showed as 0 and charges weren't copied.

**Root Cause**:
- Spreading the entire lanePair object included system fields that shouldn't be copied
- Same issue with charges - included fields like `id`, `created_at` that cause conflicts

**Fix**:
- Destructured lane pair to exclude system fields before copying
- Destructured charges to exclude system fields
- Added error logging for debugging failed copies

## Code Changes

### 1. `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`
```typescript
// Added customer join to query
customer:account_id (
  id,
  name,
  slug
),
```

### 2. `/apps/web/app/home/[account]/rate-cards/_components/rate-card-list-with-selection.tsx`
```typescript
// Updated customer display logic
{rateCard.customer?.name || 
 rateCard.vendor_relationship?.shipper_account?.name || 
 'Not Assigned'}

// Added customer to interface
customer?: {
  id: string;
  name: string;
  slug: string;
} | null;
```

### 3. `/apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts`
```typescript
// Fixed lane pair copying
const {
  id,
  created_at,
  updated_at,
  charges,
  ...lanePairData
} = lanePair;

// Fixed charge copying
const {
  id,
  created_at,
  updated_at,
  lane_pair_id,
  ...chargeData
} = charge;
```

## Testing Steps

1. Upload rate cards from LSP account
2. Select rate cards and assign to customers
3. Verify:
   - Customer name shows correctly in the list
   - Lane pairs count is correct
   - Click on the rate card to verify charges are copied

## Key Points

- LSP rate cards use `account_id` to link to customers (not vendor_relationship)
- When copying data, always exclude system-generated fields
- The UI needs to handle both vendor and LSP rate card display patterns