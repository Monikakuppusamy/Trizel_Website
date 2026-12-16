# LSP Rate Card RLS Policy Fix

## Issue Description

When an LSP (Logistics Service Provider) attempts to create a rate card for a customer account, the operation fails with the following error:

```
new row violates row-level security policy for table "rate_cards"
```

This occurs because the existing RLS policy doesn't account for LSPs creating rate cards for their customers where:
- The `account_id` is the customer's account
- The `vendor_account_id` is the LSP's account
- The LSP user doesn't have `rate_cards.manage` permission on the customer's account

## Root Cause

The existing `rate_cards_insert` policy only allowed:
1. Users with `rate_cards.manage` permission on the target `account_id`
2. Vendors creating rate cards through `vendor_relationship_id`

It didn't account for the LSP use case where they create rate cards for multiple customers.

## Solution

The migration `20250714120000_fix_lsp_rate_card_creation.sql` updates all rate_cards RLS policies to include a third condition:

```sql
-- LSPs can create rate cards for customer accounts where vendor_account_id is their account
(
    vendor_account_id IS NOT NULL
    AND vendor_account_id IN (
        SELECT account_id 
        FROM public.accounts_memberships 
        WHERE user_id = auth.uid()
    )
    -- Verify the LSP account is actually an LSP type
    AND EXISTS (
        SELECT 1 
        FROM public.accounts 
        WHERE id = vendor_account_id 
        AND account_type = 'lsp'
    )
    -- Optionally verify the target account is a shipper/customer type
    AND EXISTS (
        SELECT 1 
        FROM public.accounts 
        WHERE id = account_id 
        AND account_type IN ('shipper', 'customer')
    )
)
```

## Updated Policies

### INSERT Policy
- Allows LSPs to create rate cards where they are the `vendor_account_id`
- Validates the LSP account type
- Optionally validates the customer account type

### SELECT Policy
- Allows LSPs to view rate cards where they are the `vendor_account_id`
- Maintains existing permissions for regular users and vendors

### UPDATE Policy
- Allows LSPs to update rate cards where they are the `vendor_account_id`
- Preserves all existing permission checks

### DELETE Policy
- Allows LSPs to delete their own draft rate cards (not approved ones)
- Maintains the approval status check for protection

## Testing

After applying the migration:

1. Reset your local database:
```bash
pnpm supabase:web:reset
```

2. Test LSP rate card creation:
```typescript
// As an LSP user
const { data, error } = await supabase
  .from('rate_cards')
  .insert({
    rate_card_name: 'Customer Rate Card',
    account_id: customerAccountId,      // Customer's account
    vendor_account_id: lspAccountId,    // LSP's account
    // ... other fields
  });
```

## Related Files

- `/apps/web/supabase/migrations/20250714120000_fix_lsp_rate_card_creation.sql` - The fix migration
- `/apps/web/supabase/migrations/20250708190000_fix_vendor_rate_card_access.sql` - Previous vendor fix
- `/apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts` - LSP rate card server actions