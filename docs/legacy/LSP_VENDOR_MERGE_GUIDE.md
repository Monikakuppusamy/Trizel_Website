# LSP Vendor Account Merge Guide

## Overview

When an LSP (Logistics Service Provider) was previously invited as a vendor by shippers, they may have two separate accounts:
1. A vendor account with existing rate cards
2. A new LSP account for their business

This guide explains how to merge vendor rate cards to the LSP account.

## Problem Solved

- LSPs can consolidate their rate cards under their primary LSP account
- Maintains existing relationships with shippers
- Preserves all rate card data and approval status
- Allows LSPs to manage everything from one account

## Implementation

### 1. Database Functions

Created two key functions:

#### `merge_vendor_rate_cards_to_lsp(vendor_id, lsp_id)`
- Transfers all rate cards from vendor account to LSP account
- Updates vendor relationships to point to LSP account
- Maintains data integrity and audit trail

#### `check_vendor_relationships(account_id)`
- Checks if an account has vendor relationships
- Returns vendor relationship details and rate card count

### 2. UI Components

#### Merge Dialog
- Shows clear before/after visualization
- Lists affected shipper relationships
- Confirms the number of rate cards to transfer
- Provides clear warnings about the permanent nature

### 3. Process Flow

1. **Detection**: System checks if user has both vendor and LSP accounts
2. **Notification**: User sees option to merge in settings
3. **Review**: Dialog shows what will be transferred
4. **Confirmation**: User confirms the merge
5. **Execution**: Rate cards and relationships transferred
6. **Completion**: Page refreshes with consolidated data

## Testing Steps

### Setup Test Scenario

1. **Create Shipper Account**
   ```
   - Name: Test Shipper Co
   - Type: Shipper
   ```

2. **Invite Vendor**
   ```
   - From shipper account, go to Vendors
   - Invite vendor with email: lsp@example.com
   - Vendor code: LSP001
   ```

3. **Accept as Vendor**
   ```
   - Login/create account with lsp@example.com
   - Accept vendor invitation
   - Upload some rate cards
   ```

4. **Create LSP Account**
   ```
   - Same user creates new team account
   - Select type: LSP
   - Complete onboarding
   ```

### Execute Merge

1. **Check for Merge Option**
   - Login to LSP account
   - Go to Settings
   - Look for "Merge Vendor Account" option

2. **Review and Merge**
   - Click merge option
   - Review what will be transferred
   - Confirm merge

3. **Verify Results**
   - Check rate cards now show under LSP account
   - Verify vendor relationships maintained
   - Confirm shipper can still see rate cards

## SQL Verification

```sql
-- Check vendor relationships before merge
SELECT 
  vr.*,
  a.name as vendor_name,
  s.name as shipper_name
FROM vendor_relationships vr
JOIN accounts a ON a.id = vr.vendor_account_id
JOIN accounts s ON s.id = vr.shipper_account_id
WHERE vr.vendor_account_id = 'your-vendor-account-id';

-- Check rate cards before merge
SELECT COUNT(*) as rate_card_count
FROM rate_cards
WHERE vendor_account_id = 'your-vendor-account-id';

-- After merge, verify rate cards moved
SELECT COUNT(*) as rate_card_count
FROM rate_cards
WHERE vendor_account_id = 'your-lsp-account-id';
```

## Important Notes

1. **One-Way Operation**: Merge cannot be undone
2. **Permissions**: User must own both accounts
3. **Relationships Preserved**: Shipper connections maintained
4. **Rate Card Status**: Approval status preserved
5. **Vendor Account**: Remains but empty of rate cards

## Future Enhancements

1. **Auto-Detection**: Automatically prompt on LSP account creation
2. **Bulk Operations**: Merge multiple vendor accounts
3. **Relationship Management**: Choose which relationships to transfer
4. **Archive Option**: Optionally archive empty vendor account

---

*Implementation Date: July 12, 2025*
*Feature Status: Ready for Testing*