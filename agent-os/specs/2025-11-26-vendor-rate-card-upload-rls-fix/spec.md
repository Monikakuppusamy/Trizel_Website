# Specification: Vendor Rate Card Upload RLS Policy Fix

## Goal
Fix Row Level Security (RLS) policy errors that prevent vendors with active vendor_relationships from uploading rate cards to shipper accounts, and resolve associated column reference and query syntax errors.

## User Stories
- As a vendor (LSP), I want to upload rate cards via CSV to shipper accounts where I have an active vendor relationship so that I can provide my freight rates for validation
- As a vendor, I want the system to automatically create new carriers (shipping lines) during CSV upload so that I can include new carriers in my rate cards

## Specific Requirements

**carriers_insert RLS Policy Enhancement**
- Current policy only allows super_admin to insert carriers
- Vendors uploading rate cards need to create new carriers when shipping lines from CSV do not exist
- Add vendor relationship check: allow INSERT if user has an active vendor_relationship for any shipper account
- Policy should check vendor_relationships table for (vendor_account_id = user's account) with vendor_status = 'active'
- This allows any active vendor to create carriers since carriers are global/shared

**rate_card_lane_pairs_insert_policy Enhancement**
- Current policy only allows INSERT when `has_role_on_account(account_id)` is true
- Vendors do not have a direct role on shipper accounts, but have a vendor_relationship
- Add check: allow INSERT if user's account has an active vendor_relationship with the shipper_account_id matching the lane pair's account_id
- Pattern to follow: `EXISTS (SELECT 1 FROM vendor_relationships vr WHERE vr.vendor_account_id IN (SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()) AND vr.shipper_account_id = account_id AND vr.vendor_status = 'active')`

**rate_card_charges_insert_policy Enhancement**
- Same pattern as lane pairs - add vendor relationship check for INSERT
- Vendors need to insert charges when creating lane pairs during CSV upload
- Follow existing pattern from SELECT policy which already handles vendor access
- Add vendor relationship check to INSERT policy

**Fix container_sizes Column Reference**
- Error: "column container_sizes_1.container_size does not exist"
- Check actual schema: container_sizes table has `container_size` column (varchar(20))
- In rate-card-upload.ts line 766-769, code uses `.eq('size_code', containerSizeCode)`
- The correct column name is `container_size` not `size_code`
- Fix the query in getContainerTypeAndSizeIds function

**Fix query.and Syntax Error**
- Error: "query.and is not a function" in rate-card-vendor-actions.ts:814
- Supabase PostgREST client does not have an `.and()` method
- Current incorrect code: `query = query.and('condition1', 'condition2')`
- Replace with proper filter chaining using `.eq()` and `.or()` with filter strings
- Use pattern: `query.filter('column', 'operator', 'value')` or construct complex filters with `.or()` method

**Update rate_cards RLS Policies for Vendor INSERT**
- Current INSERT policy may also block vendors
- Ensure vendors can create rate_cards when they have an active vendor_relationship
- The rate_cards INSERT should check vendor_relationships table similar to lane pairs

## Visual Design
No visuals provided - this is a backend/database policy fix.

## Existing Code to Leverage

**vendor_relationships RLS pattern from vendor_relationships_vendor_view**
- Policy at /apps/web/supabase/migrations/20250108121001_vendor_management_system.sql
- Pattern: `vendor_account_id IN (SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid())`
- Use this pattern to check if current user belongs to a vendor account

**rate_card_lane_pairs_select_policy vendor check**
- At /apps/web/supabase/migrations/20250729035245_fix_rate_card_lane_pairs_charges_visibility.sql
- Already implements vendor relationship check for SELECT: checks if vendor_relationship_id links to user's vendor_account_id
- Adapt this pattern for INSERT policy

**rate_card_charges_select_policy pattern**
- Same file implements vendor check through lane pair and rate card joins
- Use similar join logic for INSERT policy but verify vendor can insert to the target shipper account

**has_role_on_account function**
- Existing helper at /apps/web/supabase/schemas/05-memberships.sql
- Use as fallback for direct account access alongside vendor relationship checks

**container_sizes schema**
- Schema at /apps/web/supabase/migrations/20250616120000_inaudit_schema.sql line 120-127
- Column is `container_size` (varchar(20) unique not null)
- Use this column name in queries

## Out of Scope
- Partner or subcontractor permissions (separate from vendor relationships)
- Billing or subscription changes
- Changes to rate card approval workflow
- UI changes to rate card upload interface
- Modifications to CSV parsing logic (beyond fixing column reference)
- Changes to rate card DELETE or UPDATE policies (only INSERT affected)
- Adding new vendor management features
- Performance optimization of RLS policies
- Modifications to super_admin capabilities
- Changes to personal account rate card handling
