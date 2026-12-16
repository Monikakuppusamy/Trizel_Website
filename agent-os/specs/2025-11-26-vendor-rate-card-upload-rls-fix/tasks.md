# Task Breakdown: Vendor Rate Card Upload RLS Policy Fix

## Overview
Total Tasks: 14
Feature Goal: Fix Row Level Security (RLS) policy errors that prevent vendors with active vendor_relationships from uploading rate cards to shipper accounts, and resolve associated column reference and query syntax errors.

## Task List

### Database Layer

#### Task Group 1: RLS Policy Migration for Vendor Rate Card Upload
**Dependencies:** None

- [x] 1.0 Complete RLS policy migration for vendor rate card upload
  - [ ] 1.1 Ask user to create migration file
    - Run: `pnpm --filter web supabase migration new fix_vendor_rate_card_upload_rls`
    - File will be created at: `/apps/web/supabase/migrations/[timestamp]_fix_vendor_rate_card_upload_rls.sql`
  - [x] 1.2 Write carriers INSERT policy enhancement
    - Drop existing policy: `DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;`
    - Create new policy that allows INSERT for:
      - Super admins: `public.is_super_admin()`
      - Active vendors: Users who have an active vendor_relationship for any shipper account
    - Policy pattern:
      ```sql
      CREATE POLICY "carriers_insert" ON public.carriers
      FOR INSERT TO authenticated
      WITH CHECK (
        public.is_super_admin()
        OR
        EXISTS (
          SELECT 1 FROM public.vendor_relationships vr
          WHERE vr.vendor_account_id IN (
            SELECT account_id FROM public.accounts_memberships
            WHERE user_id = auth.uid()
          )
          AND vr.vendor_status = 'active'
        )
      );
      ```
  - [x] 1.3 Write rate_card_lane_pairs INSERT policy enhancement
    - Drop existing policy: `DROP POLICY IF EXISTS "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs;`
    - Create new policy that allows INSERT for:
      - Direct account access: `public.has_role_on_account(account_id)`
      - Vendor relationship access: User's vendor account has active relationship with shipper account
    - Policy pattern:
      ```sql
      CREATE POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs
      FOR INSERT TO authenticated
      WITH CHECK (
        public.has_role_on_account(account_id)
        OR
        EXISTS (
          SELECT 1 FROM public.vendor_relationships vr
          WHERE vr.vendor_account_id IN (
            SELECT am.account_id FROM public.accounts_memberships am
            WHERE am.user_id = auth.uid()
          )
          AND vr.shipper_account_id = account_id
          AND vr.vendor_status = 'active'
        )
      );
      ```
  - [x] 1.4 Write rate_card_charges INSERT policy enhancement
    - Drop existing policy: `DROP POLICY IF EXISTS "rate_card_charges_insert_policy" ON public.rate_card_charges;`
    - Create new policy that allows INSERT for:
      - Direct account access: `public.has_role_on_account(account_id)`
      - Vendor relationship access: User's vendor account has active relationship with shipper account
    - Policy pattern (same as lane pairs):
      ```sql
      CREATE POLICY "rate_card_charges_insert_policy" ON public.rate_card_charges
      FOR INSERT TO authenticated
      WITH CHECK (
        public.has_role_on_account(account_id)
        OR
        EXISTS (
          SELECT 1 FROM public.vendor_relationships vr
          WHERE vr.vendor_account_id IN (
            SELECT am.account_id FROM public.accounts_memberships am
            WHERE am.user_id = auth.uid()
          )
          AND vr.shipper_account_id = account_id
          AND vr.vendor_status = 'active'
        )
      );
      ```
  - [x] 1.5 Add comments documenting policy changes
    - Add COMMENT ON POLICY statements explaining vendor access patterns
  - [ ] 1.6 Ask user to apply migration
    - Run: `pnpm --filter web supabase db push`
  - [ ] 1.7 Ask user to regenerate TypeScript types
    - Run: `pnpm supabase:web:typegen`

**File Paths:**
- Migration SQL prepared at: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/agent-os/specs/2025-11-26-vendor-rate-card-upload-rls-fix/implementation/migration.sql`

**Reference Files:**
- Existing vendor RLS pattern: `/apps/web/supabase/migrations/20250108121001_vendor_management_system.sql` (line 103-123)
- Existing lane pairs SELECT policy with vendor check: `/apps/web/supabase/migrations/20250729035245_fix_rate_card_lane_pairs_charges_visibility.sql`
- Current carriers INSERT policy: `/apps/web/supabase/migrations/20250618120001_final_carriers_global_migration.sql` (line 47-48)
- Current lane pairs INSERT policy: `/apps/web/supabase/migrations/20250803135000_fix_lane_pair_rls_policies.sql` (line 42-46)

**Acceptance Criteria:**
- Vendors with active vendor_relationships can insert carriers during CSV upload
- Vendors with active vendor_relationships can insert lane pairs to shipper accounts
- Vendors with active vendor_relationships can insert charges to shipper accounts
- Existing super_admin access is preserved for carriers
- Existing direct account access is preserved for lane pairs and charges

---

### Code Fixes Layer

#### Task Group 2: Fix Container Size Column Reference
**Dependencies:** None (can run in parallel with Task Group 1)

- [x] 2.0 Fix container_sizes column reference in rate-card-upload.ts
  - [x] 2.1 Analyze the error
    - Error: "column container_sizes_1.container_size does not exist"
    - Current code at line 766-769 uses `.eq('size_code', containerSizeCode)`
    - The container_sizes table has column `container_size` (varchar(20)) per schema at `/apps/web/supabase/migrations/20250616120000_inaudit_schema.sql` (line 122)
  - [x] 2.2 Verify actual column name in database schema
    - Check container_sizes table schema confirms column is `container_size` not `size_code`
  - [x] 2.3 Update the query in getContainerTypeAndSizeIds function
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`
    - Location: Around line 766-769 in the `getContainerTypeAndSizeIds` function
    - Change from: `.eq('size_code', containerSizeCode)`
    - Change to: `.eq('container_size', containerSizeCode)`
  - [x] 2.4 Verify the fix compiles without type errors
    - Run: `pnpm typecheck`

**File Path:**
- `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`

**Acceptance Criteria:**
- Container size queries use correct column name `container_size`
- TypeScript compilation passes
- Container sizes can be looked up correctly during CSV upload

---

#### Task Group 3: Fix Query Syntax Error in Rate Card Vendor Actions
**Dependencies:** None (can run in parallel with Task Groups 1 and 2)

- [x] 3.0 Fix query.and syntax error in rate-card-vendor-actions.ts
  - [x] 3.1 Analyze the error
    - Error: "query.and is not a function" at line 814
    - Supabase PostgREST client does not have an `.and()` method
    - Current incorrect pattern: `query = query.and('condition1', 'condition2')`
  - [x] 3.2 Identify affected code locations
    - File: `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`
    - Lines around 814-827 in `getRateCardsWithVendorInfo` function
    - The `.and()` method is being used but does not exist
  - [x] 3.3 Fix the query syntax
    - Replace `.and()` calls with proper Supabase filter patterns
    - Options to fix:
      - Use `.filter()` with proper syntax
      - Use `.or()` with filter strings
      - Chain multiple `.eq()` calls
    - Recommended fix: Use `.or()` with compound filter string or restructure query
    - Example fix pattern:
      ```typescript
      // Instead of: query = query.and('condition1', 'condition2')
      // Use: query = query.filter('column', 'op', 'value')
      // Or construct complex filters with proper .or() syntax
      ```
  - [x] 3.4 Test the fix compiles without type errors
    - Run: `pnpm typecheck`

**File Path:**
- `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`

**Acceptance Criteria:**
- No `.and()` method calls in the codebase
- Query filters use valid Supabase PostgREST syntax
- TypeScript compilation passes
- Rate card listing works correctly for all user types

---

### Testing Layer

#### Task Group 4: Test Review and Verification
**Dependencies:** Task Groups 1, 2, 3

- [ ] 4.0 Verify all fixes work correctly
  - [ ] 4.1 Verify RLS policy changes
    - Test vendor can upload rate cards via CSV to shipper account
    - Test vendor can create new carriers during upload
    - Test vendor can create lane pairs for shipper account
    - Test vendor can create charges for shipper account
    - Test non-vendors still cannot access shipper data
  - [ ] 4.2 Verify container_size column fix
    - Test CSV upload correctly looks up container sizes
    - Test various container types (20GP, 40HC, etc.) are resolved correctly
  - [ ] 4.3 Verify query syntax fix
    - Test rate card listing works for LSP accounts
    - Test rate card listing works for shipper accounts
    - Test rate card listing works for vendors
    - Test filtering by customer works correctly
  - [ ] 4.4 Verify no regressions
    - Test existing rate card upload functionality still works
    - Test LSP rate card upload still works
    - Test rate card approval workflow still functions
    - Test rate card visibility rules are maintained

**Manual Testing Steps:**
1. Log in as a vendor user with active vendor_relationship
2. Navigate to shipper account's rate cards page
3. Upload a CSV file with rate card data
4. Verify carriers are created (or matched) successfully
5. Verify lane pairs are created successfully
6. Verify charges are created successfully
7. Verify the rate card appears in the list
8. Test as shipper user to verify they can see vendor-submitted rate cards
9. Test as LSP user to verify their functionality is not affected

**Acceptance Criteria:**
- All manual test scenarios pass
- No error messages related to RLS violations
- No error messages related to column references
- No error messages related to query syntax
- Rate card upload completes successfully for vendors

---

## Execution Order

Recommended implementation sequence:

1. **Task Group 1: RLS Policy Migration** - Create and apply database migration
2. **Task Group 2: Container Size Fix** - Can run in parallel with Group 1
3. **Task Group 3: Query Syntax Fix** - Can run in parallel with Groups 1 and 2
4. **Task Group 4: Testing** - After all code changes are complete

**Notes:**
- Task Groups 1, 2, and 3 are independent and can be worked on in parallel
- Task Group 4 must wait for all other groups to complete
- Migration must be applied before testing RLS policy changes
- TypeScript types must be regenerated after migration before testing

---

## Key Files Summary

| File | Purpose |
|------|---------|
| `/apps/web/supabase/migrations/[new]_fix_vendor_rate_card_upload_rls.sql` | New migration for RLS policy fixes |
| `/apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` | Fix container_size column reference (line 769) |
| `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts` | Fix query.and syntax error (line 814) |

---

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
