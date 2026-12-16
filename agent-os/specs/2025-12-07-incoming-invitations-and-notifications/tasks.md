# Task Breakdown: Incoming Invitations and Notifications

## Overview
Total Tasks: 32
Total Task Groups: 7

This feature enables team accounts to view and respond to incoming vendor/customer invitations sent to them, with an in-app notification system to alert users of new invitations and invitation status changes.

## Task List

### Phase 1: Database Layer

#### Task Group 1: Database Schema and RPC Functions
**Dependencies:** None

- [ ] 1.0 Complete database layer for received invitations
  - [ ] 1.1 Write 4-6 focused tests for RPC functions
    - Test `get_received_vendor_invitations` returns correct invitations matching account/member emails
    - Test `get_received_customer_invitations` returns correct invitations matching account/member emails
    - Test `accept_received_vendor_invitation` creates relationship and updates status
    - Test `accept_received_customer_invitation` creates relationship and updates status
    - Test `decline_received_invitation` updates status correctly
    - Test RLS policies allow invited accounts to view their received invitations
  - [x] 1.2 Create migration for adding 'declined' status to invitation enums
    - File: `apps/web/supabase/migrations/20251207111328_add_received_invitations_functions.sql`
    - Add 'declined' to `vendor_invitations.status` CHECK constraint using ALTER TABLE
    - Add 'declined' to `customer_invitations.status` CHECK constraint using ALTER TABLE
    - Note: Both tables use CHECK constraints, not enums, so use ALTER TABLE DROP CONSTRAINT/ADD CONSTRAINT pattern
  - [x] 1.3 Create RPC function `get_received_vendor_invitations(p_account_id uuid)`
    - Returns pending vendor invitations where `vendor_email` matches:
      - Account email from `accounts.email` where `id = p_account_id`
      - Any team member email from `auth.users` via `accounts_memberships`
    - Filter: status='pending', expires_at > now()
    - Return fields: id, shipper_account_id, vendor_email, vendor_name, invitation_message, created_at, expires_at, shipper account details (name, email, picture_url)
    - Use SECURITY DEFINER with proper access validation
  - [x] 1.4 Create RPC function `get_received_customer_invitations(p_account_id uuid)`
    - Returns pending customer invitations where `customer_email` matches:
      - Account email from `accounts.email` where `id = p_account_id`
      - Any team member email from `auth.users` via `accounts_memberships`
    - Filter: status='pending', expires_at > now()
    - Return fields: id, lsp_account_id, customer_email, customer_name, invitation_message, created_at, expires_at, LSP account details (name, email, picture_url)
    - Use SECURITY DEFINER with proper access validation
  - [x] 1.5 Create RPC function `accept_received_vendor_invitation(p_invitation_id uuid, p_accepting_account_id uuid)`
    - Validate invitation exists and is pending
    - Validate accepting account is an LSP account
    - Validate user has permission on accepting account
    - Create `vendor_relationships` record with auto-generated vendor_code
    - Update invitation: status='accepted', responded_at=now(), vendor_account_id=p_accepting_account_id
    - Return success/error response
  - [x] 1.6 Create RPC function `accept_received_customer_invitation(p_invitation_id uuid, p_accepting_account_id uuid)`
    - Validate invitation exists and is pending
    - Validate accepting account is a shipper account
    - Validate user has permission on accepting account
    - Create `customer_relationships` record with auto-generated customer_code
    - Update invitation: status='accepted', responded_at=now(), customer_account_id=p_accepting_account_id
    - Return success/error response
  - [x] 1.7 Create RPC function `decline_received_invitation(p_invitation_id uuid, p_invitation_type text)`
    - Accept invitation_type as 'vendor' or 'customer'
    - Validate invitation exists and is pending
    - Validate user has role on the account that matches the invitation email
    - Update status to 'declined', set responded_at=now()
    - Return success/error response
  - [x] 1.8 Add RLS policies for received invitations
    - Add SELECT policy on `vendor_invitations` allowing accounts where their email matches `vendor_email`
    - Add SELECT policy on `customer_invitations` allowing accounts where their email matches `customer_email`
  - [ ] 1.9 Ensure database layer tests pass
    - Run ONLY the 4-6 tests written in 1.1
    - Verify migrations apply successfully
    - Verify RPC functions work correctly
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 4-6 tests written in 1.1 pass
- All RPC functions return expected data
- 'declined' status works in both invitation tables
- RLS policies allow proper access for received invitations
- Migrations apply without errors

---

### Phase 2: Server Actions

#### Task Group 2: Vendor Invitation Server Actions (LSP receiving from Shippers)
**Dependencies:** Task Group 1

- [x] 2.0 Complete server actions for received vendor invitations
  - [ ] 2.1 Write 3-4 focused tests for vendor invitation server actions
    - Test `getReceivedVendorInvitationsAction` returns invitations for account
    - Test `acceptReceivedVendorInvitationAction` creates relationship successfully
    - Test `declineReceivedVendorInvitationAction` updates status correctly
    - Test permission validation works correctly
  - [x] 2.2 Create server actions file
    - File: `apps/web/app/home/[account]/vendors/_lib/server/received-vendor-invitation-actions.ts`
    - Add 'use server' directive
    - Import enhanceAction, getSupabaseServerClient, getLogger, zod schemas
  - [x] 2.3 Implement `getReceivedVendorInvitationsAction`
    - Schema: `{ accountId: z.string().uuid() }`
    - Call RPC `get_received_vendor_invitations`
    - Use `enhanceAction` with `auth: true`
    - Return invitations array or error
    - Add structured logging
  - [x] 2.4 Implement `acceptReceivedVendorInvitationAction`
    - Schema: `{ invitationId: z.string().uuid(), acceptingAccountId: z.string().uuid() }`
    - Verify user has `invites.manage` permission on accepting account
    - Call RPC `accept_received_vendor_invitation`
    - Use `enhanceAction` with `auth: true`
    - Return success/error response
    - Add structured logging
    - Creates notification for sender (shipper) when invitation is accepted
  - [x] 2.5 Implement `declineReceivedVendorInvitationAction`
    - Schema: `{ invitationId: z.string().uuid() }`
    - Call RPC `decline_received_invitation` with type='vendor'
    - Use `enhanceAction` with `auth: true`
    - Return success/error response
    - Add structured logging
    - Creates notification for sender (shipper) when invitation is declined
  - [ ] 2.6 Ensure vendor server action tests pass
    - Run ONLY the 3-4 tests written in 2.1
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 3-4 tests written in 2.1 pass
- All server actions follow `enhanceAction` pattern
- Proper error handling and logging implemented
- Permission checks enforced

---

#### Task Group 3: Customer Invitation Server Actions (Shippers receiving from LSPs)
**Dependencies:** Task Group 1

- [x] 3.0 Complete server actions for received customer invitations
  - [ ] 3.1 Write 3-4 focused tests for customer invitation server actions
    - Test `getReceivedCustomerInvitationsAction` returns invitations for account
    - Test `acceptReceivedCustomerInvitationAction` creates relationship successfully
    - Test `declineReceivedCustomerInvitationAction` updates status correctly
    - Test permission validation works correctly
  - [x] 3.2 Create server actions file
    - File: `apps/web/app/home/[account]/customers/_lib/server/received-customer-invitation-actions.ts`
    - Add 'use server' directive
    - Import enhanceAction, getSupabaseServerClient, getLogger, zod schemas
  - [x] 3.3 Implement `getReceivedCustomerInvitationsAction`
    - Schema: `{ accountId: z.string().uuid() }`
    - Call RPC `get_received_customer_invitations`
    - Use `enhanceAction` with `auth: true`
    - Return invitations array or error
    - Add structured logging
  - [x] 3.4 Implement `acceptReceivedCustomerInvitationAction`
    - Schema: `{ invitationId: z.string().uuid(), acceptingAccountId: z.string().uuid() }`
    - Verify user has `invites.manage` permission on accepting account
    - Call RPC `accept_received_customer_invitation`
    - Use `enhanceAction` with `auth: true`
    - Return success/error response
    - Add structured logging
    - Creates notification for sender (LSP) when invitation is accepted
  - [x] 3.5 Implement `declineReceivedCustomerInvitationAction`
    - Schema: `{ invitationId: z.string().uuid() }`
    - Call RPC `decline_received_invitation` with type='customer'
    - Use `enhanceAction` with `auth: true`
    - Return success/error response
    - Add structured logging
    - Creates notification for sender (LSP) when invitation is declined
  - [ ] 3.6 Ensure customer server action tests pass
    - Run ONLY the 3-4 tests written in 3.1
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 3-4 tests written in 3.1 pass
- All server actions follow `enhanceAction` pattern
- Proper error handling and logging implemented
- Permission checks enforced

---

### Phase 3: UI Components

#### Task Group 4: Received Vendor Invitations UI (for LSP accounts)
**Dependencies:** Task Groups 1, 2

- [ ] 4.0 Complete UI for received vendor invitations
  - [ ] 4.1 Write 3-4 focused tests for UI components
    - Test `ReceivedVendorInvitationsTab` renders invitation list
    - Test Accept button triggers action and shows loading state
    - Test Decline button triggers action and shows loading state
    - Test empty state renders when no invitations
  - [ ] 4.2 Create `ReceivedVendorInvitationCard` component
    - File: `apps/web/app/home/[account]/vendors/_components/received-vendor-invitation-card.tsx`
    - Props: invitation data, onAccept callback, onDecline callback, isPending boolean
    - Display: shipper name, shipper email, sent date, expiry date, invitation message
    - Action buttons: Accept (primary), Decline (outline variant)
    - Use `useTransition` for loading states
    - Follow existing card styling patterns from VendorsListClient
  - [ ] 4.3 Create `ReceivedVendorInvitationsTab` component
    - File: `apps/web/app/home/[account]/vendors/_components/received-vendor-invitations-tab.tsx`
    - Props: invitations array, accountId, accountSlug
    - Map over invitations and render `ReceivedVendorInvitationCard` for each
    - Handle accept/decline actions with toast notifications
    - Use `router.refresh()` after successful actions
    - Show `EmptyState` when no invitations with Mail icon
    - Use Table layout matching existing `InvitationsTable` pattern
  - [ ] 4.4 Modify `VendorsListClient` to add "Received" tab
    - File: `apps/web/app/home/[account]/vendors/_components/vendors-list-client.tsx`
    - Add new prop: `receivedInvitations: ReceivedVendorInvitation[]`
    - Add "Received" tab to `TabsList` after "Invitations"
    - Add `TabsContent` for "received" tab rendering `ReceivedVendorInvitationsTab`
    - Update stats card to show received invitation count
  - [ ] 4.5 Update vendors page data loader to fetch received invitations
    - File: `apps/web/app/home/[account]/vendors/page.tsx`
    - Call `getReceivedVendorInvitationsAction` in parallel with existing data fetching
    - Pass received invitations to `VendorsListClient`
    - Only fetch if account type is 'lsp'
  - [ ] 4.6 Ensure vendor UI tests pass
    - Run ONLY the 3-4 tests written in 4.1
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 3-4 tests written in 4.1 pass
- "Received" tab appears in Vendors page for LSP accounts
- Invitations display correctly with all required fields
- Accept/Decline buttons work with proper loading states
- Toast notifications show success/error messages
- Empty state shows when no received invitations

---

#### Task Group 5: Received Customer Invitations UI (for Shipper accounts)
**Dependencies:** Task Groups 1, 3

- [ ] 5.0 Complete UI for received customer invitations
  - [ ] 5.1 Write 3-4 focused tests for UI components
    - Test `ReceivedCustomerInvitationsTab` renders invitation list
    - Test Accept button triggers action and shows loading state
    - Test Decline button triggers action and shows loading state
    - Test empty state renders when no invitations
  - [ ] 5.2 Create `ReceivedCustomerInvitationCard` component
    - File: `apps/web/app/home/[account]/customers/_components/received-customer-invitation-card.tsx`
    - Props: invitation data, onAccept callback, onDecline callback, isPending boolean
    - Display: LSP name, LSP email, sent date, expiry date, invitation message
    - Action buttons: Accept (primary), Decline (outline variant)
    - Use `useTransition` for loading states
    - Follow existing card styling patterns from CustomersListClient
  - [ ] 5.3 Create `ReceivedCustomerInvitationsTab` component
    - File: `apps/web/app/home/[account]/customers/_components/received-customer-invitations-tab.tsx`
    - Props: invitations array, accountId, accountSlug
    - Map over invitations and render `ReceivedCustomerInvitationCard` for each
    - Handle accept/decline actions with toast notifications
    - Use `router.refresh()` after successful actions
    - Show `EmptyState` when no invitations with Mail icon
    - Use Table layout matching existing invitation table patterns
  - [ ] 5.4 Modify `CustomersListClient` to add "Received" tab
    - File: `apps/web/app/home/[account]/customers/_components/customers-list-client.tsx`
    - Add new prop: `receivedInvitations: ReceivedCustomerInvitation[]`
    - Add "Received" tab to `TabsList` after "Invitations"
    - Add `TabsContent` for "received" tab rendering `ReceivedCustomerInvitationsTab`
    - Update stats card to show received invitation count
  - [ ] 5.5 Update customers page data loader to fetch received invitations
    - File: `apps/web/app/home/[account]/customers/page.tsx`
    - Call `getReceivedCustomerInvitationsAction` in parallel with existing data fetching
    - Pass received invitations to `CustomersListClient`
    - Only fetch if account type is 'shipper'
  - [ ] 5.6 Ensure customer UI tests pass
    - Run ONLY the 3-4 tests written in 5.1
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 3-4 tests written in 5.1 pass
- "Received" tab appears in Customers page for shipper accounts
- Invitations display correctly with all required fields
- Accept/Decline buttons work with proper loading states
- Toast notifications show success/error messages
- Empty state shows when no received invitations

---

### Phase 4: Notifications

#### Task Group 6: Notification Integration
**Dependencies:** Task Groups 1-5

- [ ] 6.0 Complete notification system for invitations
  - [ ] 6.1 Write 3-4 focused tests for notification functionality
    - Test notification is created when vendor invitation is sent
    - Test notification is created when customer invitation is sent
    - Test notification is created when invitation is accepted
    - Test notification is created when invitation is declined
  - [ ] 6.2 Create notification helper service
    - File: `apps/web/lib/server/invitation-notifications.ts`
    - Import `createNotificationsService` from `@kit/notifications`
    - Import `getSupabaseServerAdminClient` for bypassing RLS on insert
    - Create helper functions:
      - `notifyVendorInvitationReceived(lspAccountId, shipperName)`
      - `notifyCustomerInvitationReceived(shipperAccountId, lspName)`
      - `notifyInvitationAccepted(senderAccountId, accepterName, invitationType)`
      - `notifyInvitationDeclined(senderAccountId, declinerName, invitationType)`
    - Use notification body format: "[Name] has [action] your [type] invitation"
    - Use notification link format: `/home/[account]/vendors` or `/home/[account]/customers`
  - [ ] 6.3 Integrate notifications into invitation send actions
    - Modify existing `inviteVendorImprovedAction` in `vendor-actions-improved.ts`
      - After successful invitation creation, call `notifyVendorInvitationReceived`
    - Modify existing `inviteCustomerAction` in `customer-actions.ts`
      - After successful invitation creation, call `notifyCustomerInvitationReceived`
  - [x] 6.4 Integrate notifications into accept/decline actions
    - Modify `acceptReceivedVendorInvitationAction`
      - After successful acceptance, call `notifyInvitationAccepted`
    - Modify `acceptReceivedCustomerInvitationAction`
      - After successful acceptance, call `notifyInvitationAccepted`
    - Modify `declineReceivedVendorInvitationAction`
      - After successful decline, call `notifyInvitationDeclined`
    - Modify `declineReceivedCustomerInvitationAction`
      - After successful decline, call `notifyInvitationDeclined`
    - Note: Notifications are integrated directly in the server actions using adminClient
  - [ ] 6.5 Add notification type constants
    - File: `apps/web/lib/constants/notification-types.ts`
    - Define constants for invitation notification body templates
    - Define constants for notification link patterns
  - [ ] 6.6 Ensure notification tests pass
    - Run ONLY the 3-4 tests written in 6.1
    - Do NOT run the entire test suite at this stage

**Acceptance Criteria:**
- The 3-4 tests written in 6.1 pass
- Notifications are created when invitations are sent
- Notifications are created when invitations are accepted/declined
- Notifications appear in the existing notifications page
- Notification links navigate to correct pages

---

### Phase 5: Testing

#### Task Group 7: Test Review and Gap Analysis
**Dependencies:** Task Groups 1-6

- [ ] 7.0 Review existing tests and fill critical gaps only
  - [ ] 7.1 Review tests from Task Groups 1-6
    - Review the 4-6 tests written by database layer (Task 1.1)
    - Review the 3-4 tests written by vendor server actions (Task 2.1)
    - Review the 3-4 tests written by customer server actions (Task 3.1)
    - Review the 3-4 tests written by vendor UI (Task 4.1)
    - Review the 3-4 tests written by customer UI (Task 5.1)
    - Review the 3-4 tests written by notifications (Task 6.1)
    - Total existing tests: approximately 20-26 tests
  - [ ] 7.2 Analyze test coverage gaps for THIS feature only
    - Identify critical user workflows that lack test coverage:
      - End-to-end flow: LSP receives vendor invitation -> accepts -> relationship created
      - End-to-end flow: Shipper receives customer invitation -> accepts -> relationship created
      - Notification flow: invitation sent -> notification appears
    - Focus ONLY on gaps related to this spec's feature requirements
    - Do NOT assess entire application test coverage
  - [ ] 7.3 Write up to 8 additional strategic tests maximum
    - Add maximum of 8 new tests to fill identified critical gaps
    - Suggested tests:
      - Integration test: Complete vendor invitation acceptance flow
      - Integration test: Complete customer invitation acceptance flow
      - Test: Declined invitation cannot be accepted again
      - Test: Expired invitation not shown in received list
      - Test: User without permission cannot accept invitation
      - Test: Notification created for correct account
    - Do NOT write comprehensive coverage for all scenarios
    - Skip edge cases unless business-critical
  - [ ] 7.4 Run feature-specific tests only
    - Run ONLY tests related to this spec's feature
    - Expected total: approximately 28-34 tests maximum
    - Do NOT run the entire application test suite
    - Verify critical workflows pass

**Acceptance Criteria:**
- All feature-specific tests pass (approximately 28-34 tests total)
- Critical user workflows for this feature are covered
- No more than 8 additional tests added when filling in testing gaps
- Testing focused exclusively on this spec's feature requirements

---

## Execution Order

Recommended implementation sequence:

1. **Database Layer (Task Group 1)** - Foundation for all other work
   - Must complete migrations and RPC functions first
   - Other groups depend on database layer being ready

2. **Server Actions - Vendor (Task Group 2)** - Can start after Task Group 1
3. **Server Actions - Customer (Task Group 3)** - Can run in parallel with Task Group 2

4. **UI Components - Vendor (Task Group 4)** - Requires Task Groups 1, 2
5. **UI Components - Customer (Task Group 5)** - Requires Task Groups 1, 3
   - Task Groups 4 and 5 can run in parallel

6. **Notifications (Task Group 6)** - Requires Task Groups 1-5
   - Integrates with existing actions, so needs them complete first

7. **Testing (Task Group 7)** - Final phase after all implementation complete

## File Summary

### New Files to Create
- `apps/web/supabase/migrations/20251207111328_add_received_invitations_functions.sql` (CREATED)
- `apps/web/app/home/[account]/vendors/_lib/server/received-vendor-invitation-actions.ts` (CREATED)
- `apps/web/app/home/[account]/customers/_lib/server/received-customer-invitation-actions.ts` (CREATED)
- `apps/web/app/home/[account]/vendors/_components/received-vendor-invitation-card.tsx`
- `apps/web/app/home/[account]/vendors/_components/received-vendor-invitations-tab.tsx`
- `apps/web/app/home/[account]/customers/_components/received-customer-invitation-card.tsx`
- `apps/web/app/home/[account]/customers/_components/received-customer-invitations-tab.tsx`
- `apps/web/lib/server/invitation-notifications.ts`
- `apps/web/lib/constants/notification-types.ts`

### Existing Files to Modify
- `apps/web/app/home/[account]/vendors/_components/vendors-list-client.tsx`
- `apps/web/app/home/[account]/vendors/page.tsx`
- `apps/web/app/home/[account]/customers/_components/customers-list-client.tsx`
- `apps/web/app/home/[account]/customers/page.tsx`
- `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions-improved.ts`
- `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`

## Technical Notes

### Database Patterns
- Both `vendor_invitations` and `customer_invitations` use CHECK constraints for status, not enums
- Use SECURITY DEFINER functions with explicit permission validation for RPC
- Follow existing pattern from `accept_vendor_invitation` function

### UI Patterns
- Follow existing tab structure from `VendorsListClient` component
- Use `useTransition` for action pending states
- Use `toast` from `@kit/ui/sonner` for notifications
- Use `router.refresh()` to update data after actions
- Use `EmptyState` component for empty lists

### Server Action Patterns
- Use `enhanceAction` from `@kit/next/actions`
- Use Zod schemas for input validation
- Use `getLogger` for structured logging
- Check permissions with `client.rpc('has_permission', {...})`

### Notification Integration Notes
- Notifications for accept/decline are integrated directly in the server actions
- Uses `getSupabaseServerAdminClient()` to bypass RLS for notification insert
- Notification format: `{accountName} accepted/declined your vendor/customer invitation`
- Notification links point to `/home/{accountId}/vendors` or `/home/{accountId}/customers`
