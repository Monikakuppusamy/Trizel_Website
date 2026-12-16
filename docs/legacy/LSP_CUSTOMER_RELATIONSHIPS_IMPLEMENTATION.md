# LSP Customer Relationships Implementation

## Overview
This document describes how vendor relationships are automatically copied to customer relationships when an LSP account is created, allowing LSPs to see their existing shipper relationships as customers.

## Problem Statement
When vendors create LSP accounts, their existing vendor relationships (where they serve shippers) were not visible in the LSP's "My Customers" page. This was because:
1. Vendor relationships are tied to personal accounts (for vendor access to shipper accounts)
2. LSP customer views only looked at direct customer_relationships table
3. No automatic migration of relationships when vendor becomes an LSP

## Solution Implemented

### 1. Database Function: `copy_vendor_to_customer_relationships`
Created a function that copies vendor relationships to customer relationships:
- Location: `/apps/web/supabase/migrations/20250720000001_copy_vendor_to_customer_relationships.sql`
- Parameters:
  - `p_personal_account_id`: The vendor's personal account ID
  - `p_lsp_account_id`: The newly created LSP team account ID
- Functionality:
  - Validates both accounts exist and are owned by the current user
  - Copies all active vendor relationships to customer relationships
  - Maps vendor fields to customer fields appropriately
  - Prevents duplicate entries

### 2. Integration with LSP Account Creation
Updated the LSP account creation action to automatically copy relationships:
- File: `/apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts`
- When creating an LSP account:
  1. Creates the LSP team account
  2. Checks if user has vendor relationships in their personal account
  3. Automatically copies these to customer relationships for the LSP account
  4. Logs the operation for tracking

### 3. Unified Customer View
The existing `lsp_all_customers_view` already supports showing both:
- Direct customer relationships (new model)
- Vendor relationships (existing model)
- Location: `/apps/web/supabase/migrations/20250720000002_create_unified_customers_view.sql`

## Benefits

1. **Seamless Transition**: Vendors becoming LSPs automatically see their existing customers
2. **Preserved Vendor Access**: Original vendor relationships remain intact for shipper account access
3. **Independent Management**: LSPs can manage customers independently of their vendor role
4. **No Manual Migration**: Automatic process during LSP account creation

## Usage Flow

1. **Vendor Invitation Flow**:
   - Shipper invites vendor → Creates vendor_relationship with personal account
   - Vendor can access shipper account with "vendor" role
   - Vendor can create/edit rate cards in shipper account

2. **LSP Account Creation**:
   - Vendor creates LSP team account
   - System automatically copies vendor relationships to customer relationships
   - LSP can now see shippers in "My Customers" page

3. **Dual Access**:
   - As vendor: Access shipper accounts to manage rate cards
   - As LSP: Manage shippers as customers in LSP dashboard

## Testing

1. Create a vendor relationship (shipper invites vendor)
2. Vendor creates an LSP account
3. Check LSP's "My Customers" page - should show the shipper
4. Verify vendor can still access shipper account as vendor

## Future Considerations

1. **Manual Migration Tool**: For existing LSPs who want to import vendor relationships
2. **Relationship Sync**: Option to keep vendor and customer relationships in sync
3. **Bulk Operations**: Support for migrating multiple vendor accounts to one LSP

## Related Files

- Migration: `/apps/web/supabase/migrations/20250720000001_copy_vendor_to_customer_relationships.sql`
- LSP Creation: `/apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts`
- Unified View: `/apps/web/supabase/migrations/20250720000002_create_unified_customers_view.sql`
- Customer List: `/apps/web/app/home/[account]/customers/_components/customers-list-view.tsx`