# Vendor Rate Card Access Fix

This document describes the fixes implemented to allow vendors to upload rate cards including lane pairs and charges.

## Problem

Vendors were unable to insert into `rate_card_lane_pairs` and `rate_card_charges` tables because:
1. They are not "members" of the shipper account
2. They are connected via the `vendor_relationships` table
3. The existing RLS policies only checked for account membership

## Solution

We implemented a simpler approach using helper functions and updated RLS policies:

### 1. Helper Functions

- **`is_vendor_for_account(account_id, user_id)`**: Checks if a user is an active vendor for a specific shipper account
- **`can_manage_vendor_rate_card(rate_card_id, user_id)`**: Checks if a user can manage a specific vendor rate card

### 2. Simplified RLS Policies

For both `rate_card_lane_pairs` and `rate_card_charges`:
- **SELECT**: Allow if user has role on account OR is the vendor
- **INSERT**: Allow if user has permission OR is the vendor
- **UPDATE**: Allow if user has permission OR is the vendor
- **DELETE**: Allow if user has permission OR is the vendor (and rate card is not approved)

### 3. Automatic Account ID Setting

Added triggers to automatically set the correct `account_id`:
- `set_lane_pair_account_from_rate_card`: Sets account_id on lane pairs to match the rate card
- `set_charge_account_from_lane_pair`: Sets account_id on charges to match the lane pair
- `set_weight_bracket_account_from_charge`: Sets account_id on weight brackets to match the charge

### 4. Debug Functions

- **`debug_vendor_rate_card_access(rate_card_id)`**: Helps diagnose why a vendor might not have access
- **`list_vendor_accessible_rate_cards()`**: Lists all rate cards a vendor has access to
- **`validate_vendor_lane_pair_insert(rate_card_id, account_id)`**: Validates if a vendor can insert a lane pair

### 5. Vendor Status View

Created `vendor_rate_card_upload_status` view to help vendors see their rate card upload status including:
- Rate card details
- Shipper information
- Lane pair count
- Charge count
- Approval status

## Migration Files

1. `20250711000002_simplify_vendor_rate_card_access.sql` - Main RLS policy updates
2. `20250711000003_add_vendor_rate_card_debug_functions.sql` - Debug helper functions
3. `20250711000005_add_vendor_insert_triggers.sql` - Automatic account_id triggers

## Testing

To test vendor access, run these queries as a vendor user:

```sql
-- Check access to a rate card
SELECT * FROM debug_vendor_rate_card_access('rate-card-id');

-- List all accessible rate cards
SELECT * FROM list_vendor_accessible_rate_cards();

-- View upload status
SELECT * FROM vendor_rate_card_upload_status;

-- Insert a lane pair (account_id will be set automatically)
INSERT INTO rate_card_lane_pairs (
  rate_card_id,
  origin_port_id,
  destination_port_id,
  transit_time_days,
  valid_from,
  valid_to
) VALUES (
  'rate-card-id',
  'origin-port-id',
  'destination-port-id',
  7,
  now(),
  now() + interval '1 year'
);
```

## Key Benefits

1. **Simplified Logic**: Uses helper functions instead of complex inline queries
2. **Automatic Data Integrity**: Triggers ensure correct account_id values
3. **Better Debugging**: Debug functions help identify access issues
4. **Vendor Visibility**: Status view shows upload progress
5. **Secure**: Vendors can only manage their own rate cards in draft/submitted/rejected status