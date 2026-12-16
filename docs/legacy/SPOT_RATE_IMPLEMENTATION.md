# Spot Rate Implementation Documentation

## Overview
Spot rates are customer-specific temporary rates that override regular lane pair rates for a specified period. This feature is available only to LSP accounts and allows them to offer custom pricing to specific customers.

## Key Features

### 1. Database Schema
- **Lane Type Field**: Added `lane_type` column to `rate_card_lane_pairs` table with values 'regular' and 'spot'
- **Customer Association**: Added `customer_account_id` to link spot rates to specific customers
- **Spot Reference**: Added `spot_reference` field for tracking spot rate quotes/contracts
- **Original Lane Tracking**: Added `original_lane_pair_id` to link spot rates back to their regular lane pairs
- **RLS Policies**: Implemented row-level security to ensure spot rates are only visible to relevant parties

### 2. Components Created

#### CreateSpotRateDialog (`create-spot-rate-dialog.tsx`)
- Modal dialog for creating new spot rates
- Form validation using Zod schema
- Fields: customer selection, spot reference, charge amount, validity period, and notes
- Integrates with server actions for creation

#### SpotRatesList (`spot-rates-list.tsx`)
- Displays spot rates in a card-based layout
- Shows customer name, validity period, and status (active/upcoming/expired)
- Includes edit and delete actions
- Visual indicators for spot rate status

#### Spot Rates Management Page (`[id]/spot-rates/page.tsx`)
- Dedicated page for managing all spot rates for a rate card
- Three views: By Lane Pair, By Customer, All Spot Rates
- Overview cards showing total, active spot rates and customer count
- Accessible only to LSP accounts

### 3. Server Actions
Added the following functions to `rate-card-actions.ts`:

```typescript
- createSpotRate(): Creates a new spot rate lane pair with associated charges
- updateSpotRate(): Updates existing spot rate details
- deleteSpotRate(): Removes a spot rate (with CASCADE for charges)
- getSpotRatesForRateCard(): Fetches all spot rates for a rate card
```

### 4. Database Migration
Created migration `20250724231912_add_original_lane_pair_id_for_spot_rates.sql`:
- Adds tracking fields for spot rates
- Creates function `get_applicable_rate_for_invoice()` to prioritize spot rates over regular rates
- Creates view `active_spot_rates` for easy querying
- Implements RLS policies for proper access control

### 5. Invoice Integration
The spot rate system is designed to integrate with the invoice validation system:
- When validating an invoice, the system first checks for applicable spot rates
- If a spot rate exists for the customer and is valid for the invoice date, it's used
- Otherwise, the regular rate applies

## Access Control

### Who Can View Spot Rates:
1. **LSP Account Members**: Can view and manage all spot rates for their rate cards
2. **Customer Account Members**: Can view spot rates assigned to their account
3. **Vendors**: Cannot access spot rate functionality

### Who Can Create/Edit/Delete:
- Only LSP account members with appropriate permissions

## UI/UX Flow

1. **Access Point**: From Rate Card Detail page → "Manage Spot Rates" button (LSP accounts only)
2. **Creation Flow**: 
   - Select lane pair → Click "Add Spot Rate"
   - Fill in customer, reference, amount, validity
   - Submit to create spot rate
3. **Management**: View by lane pair or customer, edit/delete as needed

## Future Enhancements

1. **Bulk Import**: Allow importing spot rates from CSV/Excel
2. **Approval Workflow**: Add approval process for spot rates above certain thresholds
3. **Notification System**: Alert customers when spot rates are created/modified
4. **Analytics**: Track spot rate usage and profitability
5. **API Integration**: Expose spot rate creation via API for external systems

## Migration Order Fixes

During implementation, we discovered several migration ordering issues that were causing dependency errors:

### Issue 1: billing_cycles Table Dependencies
Some migrations had incorrect timestamps (January 2025) causing them to run before the `billing_cycles` table was created. The following migrations were renamed:

- `20250124000002_add_usage_summary_view.sql` → `20250724230002_add_usage_summary_view.sql`
- `20250124000001_update_usage_summary_with_pricing_tiers.sql` → `20250724230001_update_usage_summary_with_pricing_tiers.sql`
- `20250124000003_dynamic_pricing_limits_system.sql` → `20250724230003_dynamic_pricing_limits_system.sql`
- `20250124000004_create_usage_email_sequences.sql` → `20250724230004_create_usage_email_sequences.sql`
- `20250124000006_add_get_pricing_tier_limits_function.sql` → `20250724230006_add_get_pricing_tier_limits_function.sql`
- `20250724210831_connect_usage_alerts_to_email_sequences.sql` → `20250724230831_connect_usage_alerts_to_email_sequences.sql`

### Issue 2: usage_email_sequences Table Missing
Created a fix migration `20250724234019_ensure_usage_email_sequences_table.sql` to ensure the table exists before other migrations reference it.

### Issue 3: usage_metrics Enum Ordering
The migration `20250724230000_add_usage_summary_view.sql` was trying to use the `usage_metrics` enum before it was created. Renamed it to `20250724230002_add_usage_summary_view.sql` to run after enum creation.

### Resolution Status
✅ All migrations now apply successfully in the correct order
✅ Database schema is properly established
⚠️ Minor seed data issue with invalid invoice_status value "submitted" (non-blocking)

This ensures migrations run in the correct order with proper dependencies and all tables are created before being referenced.