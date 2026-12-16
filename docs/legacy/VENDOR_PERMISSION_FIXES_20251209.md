# Vendor Permission and Visibility Fixes - December 9, 2025

## Overview

This document captures critical fixes made to the vendor permission system in Trizel. These fixes address issues that occur when vendors (who join shipper teams with the "vendor" role using personal accounts) interact with rate cards.

## Root Cause Analysis

### The Core Issue: Personal Accounts Lack `accounts_memberships` Records

When a user creates an account in Trizel, the `kit.setup_new_user()` trigger creates a **personal account** with `is_personal_account = true`. However, the trigger that adds users to `accounts_memberships` (`kit.add_current_user_to_new_account`) only fires when `is_personal_account = false`.

This means:
- **Team accounts**: Have records in `accounts_memberships`
- **Personal accounts**: Do NOT have records in `accounts_memberships`

When vendors join a shipper's team using their personal accounts, they get added to the shipper's `accounts_memberships` (as a vendor role member). However, any permission checks that look up the vendor's own account (personal account) in `accounts_memberships` will fail because personal accounts don't have membership records.

### The Fix Pattern

All permission checks must use OR logic to check both:
1. `accounts_memberships.user_id` - for team account access
2. `accounts.primary_owner_user_id` - for personal account access

```sql
-- Example fix pattern
SELECT EXISTS (
  SELECT 1
  FROM public.vendor_relationships vr
  LEFT JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
  LEFT JOIN public.accounts a ON a.id = vr.vendor_account_id
  WHERE vr.id = v_vendor_relationship_id
  AND (
    -- Either user is a member of the vendor account (team accounts)
    am.user_id = auth.uid()
    OR
    -- Or user is the primary owner of the vendor account (personal accounts)
    a.primary_owner_user_id = auth.uid()
  )
);
```

## Migrations Created

### 1. Fix Vendor Rate Card Submission Permission
**File**: `20251209113148_fix_vendor_rate_card_submission_permission.sql`

**Issue**: Vendors with personal accounts got "You do not have permission to submit this vendor rate card" error when submitting rate cards for approval.

**Fix**: Updated `submit_rate_card_for_approval` function to check both `accounts_memberships` AND `primary_owner_user_id`.

### 2. Fix Vendor Manage Approvers Permission
**File**: `20251209114721_fix_vendor_manage_approvers_permission.sql`

**Issue**: Vendors got "You do not have permission to manage approvers for this rate card" when trying to add external approvers.

**Fix**: Applied the same permission check pattern to `update_rate_card_approvers` function.

### 3. Fix Vendor Create Version Permission
**File**: `20251209115554_fix_vendor_create_version_permission.sql`

**Issue**: Vendors got "You do not have permission to create versions of this rate card" when trying to create a new version of an approved rate card.

**Fix**: Updated `create_rate_card_version` function with comprehensive vendor permission checks:
- Check vendor_relationship_id with both membership and primary_owner
- Check vendor_account_id for LSP-assigned cards

### 4. Fix Lane Pair Summary Delete Handling
**File**: `20251209120305_fix_lane_pair_summary_delete_handling.sql`

**Issue**: Error "Lane pair not found: <uuid>" when deleting draft rate cards due to cascade delete order.

**Fix**:
- Modified `calculate_lane_pair_summary` to return NULL instead of throwing exception when lane pair is not found
- Updated `update_summary_on_charge_change` trigger to check if lane pair exists before calculating summary

### 5. Fix Vendor Notifications Visibility
**File**: `20251209120755_fix_vendor_notifications_visibility.sql`

**Issue**: Vendors could see all notifications for the account, including notifications for competitor vendors.

**Fix**: Updated RLS policies on `notifications` table so vendors only see:
- Notifications specifically addressed to them (`user_id = auth.uid()`)
- NOT general account-level notifications (which could include competitor vendor information)

```sql
CREATE POLICY "notifications_select" ON public.notifications
FOR SELECT TO authenticated
USING (
  -- User can always see notifications addressed to them specifically
  user_id = auth.uid()
  OR
  -- Non-vendor team members can see account-level notifications
  (
    account_id IS NOT NULL
    AND public.has_role_on_account(account_id)
    -- Exclude vendors from seeing general account notifications
    AND NOT EXISTS (
      SELECT 1 FROM public.accounts_memberships am
      WHERE am.user_id = auth.uid()
      AND am.account_id = notifications.account_id
      AND am.account_role = 'vendor'
    )
  )
  OR
  -- Personal account notifications
  (account_id IS NOT NULL AND account_id = auth.uid())
);
```

## UI Component Fixes

### 1. Submit for Approval Dialog
**File**: `apps/web/app/home/[account]/rate-cards/_components/submit-for-approval-dialog.tsx`

**Issue**: Vendor dropdown showed other vendors (competitors) in the approver selection.

**Fix**: Added filter to exclude users with 'vendor' role from the approver dropdown:
```typescript
const members: TeamMember[] = data
  .filter(membership =>
    membership.user_id !== currentUser?.id &&
    membership.role !== 'vendor' // Hide other vendors from the approver list
  )
```

### 2. Manage Approvers Dialog
**File**: `apps/web/app/home/[account]/rate-cards/_components/manage-approvers-dialog.tsx`

**Issue**: Same issue - vendors visible in team member dropdown.

**Fix**: Applied same filtering in both the Supabase query and JavaScript transform:
```typescript
// In query
.neq('account_role', 'vendor')

// In transform
.filter(membership =>
  membership.user_id !== currentUser?.id &&
  membership.account_role !== 'vendor'
)
```

### 3. Rate Card Approval Page
**File**: `apps/web/app/approve/rate-card/page.tsx`

**Issue**: After approving/rejecting a rate card, the page showed confusing "Already Responded" message.

**Fix**: Added contextual success/rejection messages with appropriate icons:
- Green checkmark and "Rate Card Approved" for approved cards
- Red X and "Rate Card Rejected" for rejected cards
- Fallback for other statuses

### 4. Rate Card Vendor Actions
**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`

**Issue**: After creating a new version, the action returned the entire JSON object instead of extracting the UUID, causing a 404 page with `[object Object]` in the URL.

**Fix**: Extract `new_rate_card_id` from the RPC response:
```typescript
const { data: result, error } = await client
  .rpc('create_rate_card_version', {
    p_rate_card_id: data.rate_card_id,
    p_reason: data.version_notes
  });

const newRateCardId = result?.new_rate_card_id;
```

## Testing Checklist

When testing vendor workflows, verify:

- [ ] Vendor can submit rate card for approval (personal account)
- [ ] Vendor cannot see other vendors in approver dropdown
- [ ] Vendor can add external approvers
- [ ] Vendor can manage approvers on their rate cards
- [ ] Approval page shows correct success/rejection messages
- [ ] Vendor can create new versions of approved rate cards
- [ ] New version redirects to correct URL (not [object Object])
- [ ] Vendor can delete draft rate cards without errors
- [ ] Vendor only sees notifications addressed to them
- [ ] Other team members can still see all appropriate notifications

## Future Considerations

1. **Partner Relationships**: Similar patterns may need to be applied to partner-related functions
2. **Customer Relationships**: When implementing LSP customer features, use the same permission check pattern
3. **Performance**: Consider adding indexes on frequently queried columns in permission checks
4. **Audit Trail**: Consider logging permission check failures for security monitoring
