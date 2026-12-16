# LSP-Vendor Profile Linking Implementation

## Overview

This feature automatically detects when an LSP (Logistics Service Provider) is invited as a vendor to a shipper's account and links their existing LSP profile. This prevents duplicate data entry and allows shippers to see their vendor's full LSP capabilities.

## Database Schema Changes

### Migration: `20250726093523_link_lsp_profiles_to_vendor_profiles.sql`

1. **New Column**: `vendor_relationships.linked_lsp_account_id`
   - References the LSP account when a vendor is also an LSP
   - Automatically populated by trigger on vendor relationship creation

2. **Key Functions**:
   - `detect_lsp_account_for_user(user_id)` - Finds LSP accounts for a user
   - `auto_link_lsp_to_vendor_relationship()` - Trigger function that links accounts
   - `vendor_should_show_lsp_profile(vendor_relationship_id)` - Check if vendor has LSP
   - `get_vendor_lsp_account_info(vendor_relationship_id)` - Get LSP details

## UI Components

### 1. Vendor Profile Display (`VendorLspProfileLink`)
- **Location**: `/app/home/[account]/vendors/_components/vendor-lsp-profile-link.tsx`
- **Purpose**: Shows LSP profile link on vendor profile pages
- **Features**:
  - Blue alert box indicating vendor is also an LSP
  - Direct links to view LSP profile and services
  - Only shows when vendor has linked LSP account

### 2. Vendor Onboarding Alert (`LspVendorAlert`)
- **Location**: `/app/home/[account]/vendor-onboarding/_components/lsp-vendor-alert.tsx`
- **Purpose**: Informs LSPs during vendor onboarding that their profile will be linked
- **Features**:
  - Detects existing LSP account during vendor profile creation
  - Shows different messages based on LSP profile completion status
  - Link to view existing LSP profile

## Integration Points

### 1. Vendor Profile Page
- **File**: `/app/home/[account]/vendor-profile/_components/vendor-profile-content.tsx`
- **Change**: Added `VendorLspProfileLink` component after company overview card

### 2. Vendor Onboarding Form
- **File**: `/app/home/[account]/vendor-onboarding/_components/vendor-onboarding-form.tsx`
- **Change**: Added `LspVendorAlert` at the top of the form

## How It Works

1. **LSP Creates Account**: User creates an LSP account and fills profile
2. **Shipper Invites as Vendor**: Shipper invites the same user as a vendor
3. **Automatic Detection**: When vendor relationship is created:
   - Trigger fires and checks if user has LSP account
   - Links the LSP account ID to vendor relationship
   - Adds metadata to vendor_data JSONB field
4. **Profile Display**: 
   - Vendor profile shows "View LSP Profile" option
   - Shipper can see full LSP capabilities
   - No duplicate data entry required

## Testing Steps

1. **Create LSP Account**:
   ```sql
   -- Check if user has LSP account
   SELECT * FROM accounts 
   WHERE account_type = 'lsp' 
   AND (primary_owner_user_id = 'USER_ID' OR id IN (
     SELECT account_id FROM accounts_memberships WHERE user_id = 'USER_ID'
   ));
   ```

2. **Create Vendor Invitation**:
   - As shipper, invite the LSP user as vendor
   - System should auto-detect and link

3. **Verify Linking**:
   ```sql
   -- Check vendor relationship
   SELECT * FROM vendor_relationships 
   WHERE vendor_account_id = 'VENDOR_ACCOUNT_ID'
   AND linked_lsp_account_id IS NOT NULL;
   ```

4. **UI Verification**:
   - Vendor profile should show LSP alert
   - Onboarding form should show LSP detection message

## Benefits

1. **No Duplicate Data**: LSPs don't need to re-enter profile information
2. **Enhanced Visibility**: Shippers can see vendor's full LSP capabilities
3. **Seamless Experience**: Automatic detection and linking
4. **Maintain Separation**: LSP and vendor profiles remain separate but linked

## Future Enhancements

1. Allow manual linking/unlinking of LSP accounts
2. Show LSP-specific metrics on vendor dashboard
3. Enable cross-promotion of LSP services to shippers
4. Add LSP badge/indicator in vendor lists