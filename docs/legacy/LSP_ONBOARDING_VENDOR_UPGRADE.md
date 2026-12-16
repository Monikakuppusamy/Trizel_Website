# LSP Onboarding and Vendor-to-LSP Upgrade Documentation

## Overview

This document details the LSP (Logistics Service Provider) onboarding process, with special focus on the vendor-to-LSP upgrade flow that allows existing vendors to become full-service logistics providers.

## Key Features

### 1. Vendor Data Pre-filling

When a vendor creates an LSP account, their existing vendor profile data is automatically used to pre-fill the LSP onboarding forms:

- **Company Information**: Company name, TAX ID/number
- **Services**: Vendor services are mapped to freight modes
- **Coverage**: Operating regions are mapped to coverage areas
- **Contact Information**: Reused from vendor profile

### 2. Multi-Step Onboarding Wizard

The LSP onboarding consists of the following steps:
1. **Company Info**: Legal name, TAX ID, address, contact details
2. **Services**: Freight modes, service types, special capabilities
3. **Coverage**: Regions covered, primary ports
4. **Certifications**: Licenses, certifications, insurance
5. **Banking**: Banking details (encrypted storage)
6. **Pricing**: Select pricing tier and billing period
7. **Complete**: Final review and submission

### 3. Account Creation Flow

1. Vendor clicks "Create LSP Account" from their dashboard
2. System creates LSP account with `account_type = 'lsp'`
3. LSP profile is automatically created by database trigger
4. LSP application record is created for admin review
5. Vendor is redirected to onboarding wizard

## Database Schema

### Key Tables

1. **accounts**
   - `account_type`: Can be 'personal', 'shipper', 'lsp', or 'vendor'
   - Team accounts (LSP/shipper) don't store email to avoid conflicts
   - Unique constraint on LSP names (case-insensitive)

2. **lsp_profiles**
   - Stores all LSP-specific information
   - No pricing columns (handled via subscription_requests)
   - Includes address and contact fields

3. **lsp_account_applications**
   - Records LSP applications for admin review
   - Links to created LSP account via `created_lsp_account_id`
   - Stores `requested_pricing_tier_id` for billing

4. **subscription_requests**
   - Stores pricing tier selection and billing period
   - `plan_interval`: Required field ('month' or 'year')
   - Created during pricing step of onboarding

### Important Functions

1. **create_lsp_account(account_name text)**
   - Creates LSP account for authenticated user
   - Prevents duplicate LSP accounts per user
   - Prevents duplicate LSP names
   - Requires GRANT EXECUTE permission for authenticated users

## Implementation Details

### Vendor Profile Data Mapping

```typescript
// Maps vendor services to freight modes
function mapVendorServicesToFreightModes(services: any[]): string[] {
  const mapping: Record<string, string[]> = {
    'Ocean Freight': ['ocean'],
    'Air Freight': ['air'],
    'Road Transport': ['road'],
    'Rail Transport': ['rail'],
    'Warehousing': ['warehouse'],
    'Last Mile Delivery': ['last_mile']
  };
  // Implementation details...
}

// Maps vendor regions to coverage
function mapVendorRegionsToCoverage(regions: any[]): any {
  // Converts vendor operating_regions to LSP regions_covered format
}
```

### Key Files

1. **LSP Account Creation**
   - `/apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts`
   - Creates account, profile, and application
   - Handles vendor data migration

2. **Onboarding Wizard**
   - `/apps/web/app/onboarding/lsp/_components/lsp-onboarding-wizard.tsx`
   - Multi-step form with progress tracking
   - Handles pricing selection

3. **Pricing Step**
   - `/apps/web/app/onboarding/lsp/_components/pricing-step.tsx`
   - Displays pricing tiers with toggle for monthly/annual
   - Creates subscription request on selection

4. **Admin Approval**
   - `/apps/web/app/admin/account-applications/_lib/server/create-account-from-application.ts`
   - Handles existing accounts (doesn't recreate)
   - Approves subscription requests

## Common Issues and Solutions

### 1. Permission Denied for create_lsp_account

**Error**: `permission denied for function create_lsp_account`

**Solution**: Grant execute permission
```sql
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text) TO authenticated;
```

### 2. Email Constraint Violations

**Issue**: Vendor's email already exists in personal account

**Solution**: LSP accounts don't store email (set to NULL) since email is in auth.users

### 3. Missing Subscription Request

**Issue**: No subscription request created after onboarding

**Solution**: Ensure `plan_interval` is set (required field):
```typescript
plan_interval: billing_period || 'month'
```

### 4. Duplicate LSP Account Names

**Prevention**: Unique index on lowercase trimmed names:
```sql
CREATE UNIQUE INDEX idx_unique_lsp_account_name 
ON public.accounts(lower(trim(name))) 
WHERE account_type = 'lsp' AND is_personal_account = false;
```

## Security Considerations

1. **Row Level Security (RLS)**
   - LSP accounts follow standard RLS policies
   - Users can only access their own LSP accounts
   - Admin operations use SECURITY DEFINER carefully

2. **Data Encryption**
   - Banking details stored encrypted
   - Uses `update_lsp_banking_details` RPC function

3. **Permissions**
   - Vendors don't need team creation permissions
   - LSP account creation is a special flow
   - Admin approval required for activation

## Subscription Flow

1. **Creation**: Subscription request created during pricing step
2. **Approval**: Admin approves via application review
3. **Activation**: Manual billing setup in Stripe/payment provider
4. **Access**: Subscription required for full platform access

## Testing Checklist

- [ ] Vendor can create LSP account
- [ ] Vendor data pre-fills forms correctly
- [ ] All onboarding steps save properly
- [ ] Pricing selection creates subscription request
- [ ] Admin can approve LSP application
- [ ] Subscription activation works
- [ ] LSP can access platform after activation
- [ ] Email conflicts are handled
- [ ] Duplicate names are prevented

## Future Enhancements

1. Auto-approve trusted vendors
2. Bulk migrate vendor rate cards to LSP
3. Progressive onboarding (save and continue later)
4. Document upload during onboarding
5. Automated subscription provisioning