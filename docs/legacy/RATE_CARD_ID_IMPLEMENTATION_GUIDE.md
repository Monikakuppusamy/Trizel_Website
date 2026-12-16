# Rate Card ID Implementation Guide

## Overview

This guide explains how to implement the new rate card ID generation strategy in the existing rate card creation forms.

## Implementation Steps

### 1. Update Rate Card Creation Form

Replace the existing rate card ID field in `rate-card-creation-form.tsx` with the new `RateCardIdField` component.

#### Before:
```tsx
<FormField
  control={form.control}
  name="rate_card_id"
  render={({ field }) => (
    <FormItem>
      <FormLabel>Rate Card ID *</FormLabel>
      <FormControl>
        <Input placeholder="e.g., RC-2024-001" {...field} />
      </FormControl>
      <FormMessage />
    </FormItem>
  )}
/>
```

#### After:
```tsx
import { RateCardIdField } from './rate-card-id-field';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

// Inside the component, get account info:
const { account } = useTeamAccountWorkspace();

// Determine account type based on account data
const accountType = account.account_type === 'lsp' ? 'lsp' : 
                   account.account_type === 'vendor' ? 'vendor' : 'shipper';

// Replace the FormField with:
<FormField
  control={form.control}
  name="rate_card_id"
  render={({ field, fieldState }) => (
    <FormItem>
      <FormControl>
        <RateCardIdField
          value={field.value}
          onChange={field.onChange}
          accountSlug={accountSlug}
          accountType={accountType}
          accountName={account.name}
          vendorCode={vendorCode} // if available
          customerSlug={selectedCustomerSlug} // if vendor submitting to customer
          vendorRelationshipId={form.watch('vendor_relationship_id')}
          disabled={isEditing}
          error={fieldState.error?.message}
        />
      </FormControl>
    </FormItem>
  )}
/>
```

### 2. Update Bulk Import Functions

Update the bulk import functions to use the new ID generator.

#### In `rate-card-upload.ts`:

```typescript
import { generateRateCardIdWithRandom } from './rate-card-id-generator';

// Replace the existing ID generation:
// OLD:
rate_card_id: `RC-${Date.now()}-${Math.random().toString(36).substring(7)}`

// NEW:
rate_card_id: generateRateCardIdWithRandom({
  accountType: isVendor ? 'vendor' : 'lsp',
  accountSlug: accountSlug,
  accountName: accountName,
  vendorCode: vendorCode,
  customerSlug: customerSlug
})
```

### 3. Update Vendor Rate Card Upload

For vendor-specific rate card uploads, ensure the vendor code and customer information are passed:

```typescript
// In vendor rate card upload action
const rateCardId = await generateRateCardId({
  accountType: 'vendor',
  accountId: vendorAccountId,
  accountSlug: vendorSlug,
  accountName: vendorName,
  vendorCode: vendorRelationship.vendor_code,
  customerSlug: shipperAccount.slug,
  vendorRelationshipId: vendorRelationship.id
}, supabase);
```

### 4. Update Display Components

Update components that display rate card IDs to use the display formatter:

```typescript
import { getDisplayRateCardId } from '../_lib/rate-card-id-generator';

// In rate card list or detail views:
<span>{getDisplayRateCardId(rateCard.rate_card_id)}</span>
```

### 5. Add Migration for Existing Rate Cards

For existing rate cards, you can add a display_id column or update the display logic:

```sql
-- Add display_id column (optional)
ALTER TABLE public.rate_cards
ADD COLUMN display_id text GENERATED ALWAYS AS (
  CASE 
    WHEN rate_card_id ~ '^(LSP|VRC|SRC)-' THEN rate_card_id
    ELSE 'LEGACY-' || rate_card_id
  END
) STORED;
```

## Testing Scenarios

### 1. LSP Creating General Rate Card
- Account Type: LSP
- Expected ID Format: `LSP-MAERSK-20250113-001`

### 2. Vendor Creating Rate Card for Customer
- Account Type: Vendor
- Vendor Code: FEDEX
- Customer: NIKE
- Expected ID Format: `VRC-FEDEX-NIKE-20250113-001`

### 3. Shipper Creating Internal Rate Card
- Account Type: Shipper
- Expected ID Format: `SRC-APPLE-20250113-001`

### 4. Bulk Import
- Should use random suffix for concurrency
- Expected ID Format: `LSP-DHL-20250113-A7B2`

## Benefits of Implementation

1. **Immediate Context**: Users can identify the source and purpose of rate cards at a glance
2. **Better Organization**: Natural sorting by type, account, and date
3. **Improved Filtering**: Easy to filter by prefix or account code
4. **Audit Trail**: Creation date embedded in the ID
5. **Reduced Errors**: Clear identification prevents using wrong rate cards

## Rollback Plan

If needed, the system can be rolled back by:
1. Removing the new ID generation logic
2. Reverting to the old timestamp-based format
3. Existing IDs remain valid (no data migration required)