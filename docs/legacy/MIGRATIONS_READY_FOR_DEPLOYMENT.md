# Migrations Ready for Deployment

## Summary
All vendor rate card management issues have been resolved with the following migrations:

### 1. Delete Button and Functionality
- **Migration**: `20250714130000_fix_vendor_rate_card_delete.sql`
- **Purpose**: Fixes RLS policies to allow vendors to delete their draft rate cards
- **Changes**: Updates DELETE policies for rate_cards, lane_pairs, and charges tables

### 2. Vendor Personal Account Access
- **Migration**: `20250714210000_fix_vendor_personal_account_rate_card_access.sql`
- **Purpose**: Fixes RLS policies for vendors with personal accounts (user_id = account_id)
- **Changes**: Updates INSERT, UPDATE, and DELETE policies to recognize personal vendor accounts

## Testing Instructions

### 1. Apply Migrations
```bash
pnpm supabase:web:reset
```

### 2. Test Vendor Rate Card Upload
As a vendor user:
1. Go to Rate Cards page
2. Click "Upload CSV"
3. Select a properly formatted CSV file
4. Verify upload succeeds

### 3. Test Delete Functionality
As a vendor user:
1. Find a draft rate card you created
2. Click the delete button (trash icon)
3. Confirm deletion
4. Verify the rate card is removed

### 4. Test Edit Functionality
As a vendor user:
1. Click edit on a draft rate card
2. Make changes
3. Save the changes
4. Verify updates are applied

## Fixed Issues
1. ✅ Delete button now visible for vendor draft rate cards
2. ✅ Delete actually removes the rate card (not just showing success)
3. ✅ CSV upload works for vendors with personal accounts
4. ✅ No more RLS policy violations for vendor operations

## Key Changes Made
1. Fixed property name consistency (lanes vs lanePairs)
2. Updated RLS policies to handle personal vendor accounts
3. Fixed delete functionality in rate-card-actions.ts
4. Added proper vendor account ID resolution

## Notes
- Vendors with personal accounts have user_id = vendor_account_id
- Vendor rate cards have account_id = shipper's account ID
- All RLS policies now properly check vendor_relationship_id