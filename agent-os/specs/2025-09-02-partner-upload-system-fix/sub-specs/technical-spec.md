# Technical Specification

This is the technical specification for the spec detailed in @agent-os/specs/2025-09-02-partner-upload-system-fix/spec.md

> Created: 2025-09-02
> Version: 1.0.0

## Upload Method Analysis

### Current Upload Methods Identified

1. **ExcelUpload (Bulk Import)** - ❌ No preview, RLS errors
   - Location: `_components/excel-upload.tsx`
   - Used in: `page-subcontractor.tsx` (partners), `page-vendor.tsx`
   - Backend: `bulkImportRateCards` → `rate-card-bulk-import-fixed.ts`
   - Issues: No partner role detection, no preview, sets wrong fields

2. **VendorRateCardUpload** - ✅ Has preview, better UX 
   - Location: `_components/vendor-rate-card-upload.tsx`
   - Backend: Uses batch actions (`uploadLSPRateCardBatchAction`, `uploadRateCardBatchAction`)
   - Features: Preview, validation, better error handling

3. **VendorRateCardUploadImproved** - ✅ Best version with preview
   - Location: `_components/vendor-rate-card-upload-improved.tsx`  
   - Used in: `/upload` page
   - Backend: `fastUploadRateCardsAction`
   - Features: Preview, validation, batch processing

### Root Cause of Partner Upload Issues

**Issue 1: Partner Role Not Detected**
`rate-card-bulk-import-fixed.ts` treats all LSP users the same:
```typescript
// Current code in rate-card-bulk-import-fixed.ts (line ~103)
.insert({
  account_id: accountId,  // ✅ Correct
  // ... other fields ...
  // ❌ Missing: partner_relationship_id for partners
  // ❌ Problem: No partner role detection
})
```

**Issue 2: Wrong Component Used**
Partners use `page-subcontractor.tsx` → `ExcelUploadWrapper` → `ExcelUpload` (no preview)
Should use: `VendorRateCardUploadImproved` (with preview)

**Issue 3: Field Mapping Missing**
For partners, the INSERT should use:
- `account_id`: LSP account (72f37f1e-7b7b-4a1a-b519-a0e34f8af34e)
- `partner_relationship_id`: Partner relationship (bd9ef497-1ff3-4a45-80c0-f898bf6b9b5c)
- `vendor_account_id`: NULL (not set for partners)

## Technical Requirements

### 1. Replace Bulk Import with Improved Upload

**File**: `apps/web/app/home/[account]/rate-cards/page-subcontractor.tsx`

**Change:**
```typescript
// Replace this import
import { ExcelUploadWrapper } from './_components/excel-upload-wrapper';

// With this import  
import { VendorRateCardUploadImproved } from './_components/vendor-rate-card-upload-improved';

// Replace this component usage
<ExcelUploadWrapper 
  accountId={accountId}
  accountSlug={accountSlug}
  isSubcontractor={true}
/>

// With this component usage
<VendorRateCardUploadImproved 
  accountSlug={accountSlug}
  isVendor={false}  // Partners are not vendors
  accountType="lsp"
/>
```

### 2. Add Partner Detection to Upload Backend

**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts`

**Current Logic (line ~63):**
```typescript
} else if (account.account_type === 'lsp') {
  vendorRelationshipId = 'lsp-upload';  // ❌ Wrong for partners
  vendorAccountId = account.id;         // ❌ Wrong for partners  
}
```

**Fixed Logic:**
```typescript
} else if (account.account_type === 'lsp') {
  // Check if user is a partner in this LSP account
  const { data: userMembership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('account_id', account.id)
    .eq('user_id', user.id)
    .single();

  if (userMembership?.account_role === 'partner') {
    // Partner upload logic
    const { data: partnerRel } = await client
      .from('partner_relationships')
      .select('id')
      .eq('primary_lsp_account_id', account.id)
      .eq('partner_user_id', user.id)
      .single();
    
    if (partnerRel) {
      vendorRelationshipId = `partner-${partnerRel.id}`;
      partnerRelationshipId = partnerRel.id;
      vendorAccountId = null;  // Partners don't use vendor_account_id
    } else {
      throw new Error('Partner relationship not found');
    }
  } else {
    // Regular LSP upload logic
    vendorRelationshipId = 'lsp-upload';
    vendorAccountId = account.id;
  }
}
```

### 3. Update createRateCardsInDatabase Function

**File**: `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload/index.ts`

**Function Signature Update:**
```typescript
export async function createRateCardsInDatabase(
  client: SupabaseClient<Database>,
  rateCardGroups: any[],
  vendorRelationshipId: string,
  accountId: string,
  vendorAccountId: string | null,
  partnerRelationshipId?: string | null  // 🆕 Add partner relationship parameter
) {
```

**Rate Card Insert Update:**
```typescript
// In the rate card insert logic
const rateCardData = {
  account_id: accountId,
  rate_card_id: rateCardId,
  rate_card_name: group.name,
  // ... other fields ...
  
  // 🆕 Conditional field mapping based on user type
  ...(partnerRelationshipId && { 
    partner_relationship_id: partnerRelationshipId 
  }),
  ...(vendorAccountId && !partnerRelationshipId && { 
    vendor_account_id: vendorAccountId 
  }),
};
```

### 4. Dashboard Data Fix

**Issue**: Partner dashboard "recent rate cards" missing data
**Cause**: Different queries used between dashboard and Rate Cards page  
**Fix**: Use same query logic for both views

## Implementation Steps

1. **Replace upload component** in `page-subcontractor.tsx`
2. **Add partner detection** to `fast-upload-actions.ts` 
3. **Update createRateCardsInDatabase** with partner field mapping
4. **Align dashboard queries** to match Rate Cards page
5. **Remove old ExcelUpload references** to avoid confusion

This will provide partners with preview functionality and fix the RLS policy violations.

## External Dependencies

- Supabase client for database operations
- React components for UI updates
- TypeScript for type safety
- Partner relationship data model