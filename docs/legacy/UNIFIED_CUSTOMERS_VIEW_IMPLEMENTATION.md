# Unified Customers View Implementation

## Overview
Fixed the LSP customers page to show both:
1. Direct customer relationships (new model)
2. Existing vendor relationships where LSP is the vendor (existing model)

## Problem
When an LSP views their customers page, they were only seeing customers from the new `customer_relationships` table. However, existing customers who had already added the LSP as a vendor (stored in `vendor_relationships`) were not visible.

## Solution
Created a unified view `lsp_all_customers_view` that combines data from both sources:

### Database Changes

#### 1. Created Unified View (Migration: 20250719000007_create_unified_customers_view.sql)
```sql
CREATE OR REPLACE VIEW public.lsp_all_customers_view AS
-- Direct customer relationships
SELECT from customer_relationships
UNION ALL
-- Vendor relationships where LSP is the vendor
SELECT from vendor_relationships 
WHERE vendor_account_id = LSP account
```

Key mappings for vendor relationships:
- `vendor_account_id` → `lsp_account_id` (the LSP)
- `shipper_account_id` → `customer_account_id` (the customer)
- `vendor_code` → `customer_code`
- `vendor_status` → `customer_status`

### UI Changes

#### 1. Updated Customers List View
- Changed from `lsp_customers_view` to `lsp_all_customers_view`
- Updated statistics query to use unified view
- Both relationship types now counted in totals

#### 2. Added Visual Indicator
- Customers from vendor relationships show a "Vendor" badge
- Helps differentiate between relationship types
- Located in customer name column

### Implementation Files
1. `/apps/web/supabase/migrations/20250719000007_create_unified_customers_view.sql`
2. `/apps/web/app/home/[account]/customers/_components/customers-list-view.tsx`
3. `/apps/web/app/home/[account]/customers/_components/customers-list-client.tsx`

## Benefits
1. **Complete Customer View**: LSPs can now see ALL their customers regardless of how the relationship was created
2. **Backward Compatibility**: Existing vendor relationships continue to work
3. **Unified Experience**: Both types of customers appear in the same list
4. **Clear Differentiation**: Visual badge indicates relationship type

## Testing
1. Create an LSP account
2. Have a shipper add the LSP as a vendor
3. Navigate to LSP's customers page
4. Verify the shipper appears with "Vendor" badge
5. Create new customer invitations
6. Verify both types appear in the list

## Notes
- Rate card count for vendor relationships queries `rate_cards` table where `approval_status = 'approved'`
- Customer relationships currently show 0 rate cards (placeholder for future implementation)
- The unified view respects RLS policies from both underlying tables