# Spec Requirements: Incoming Invitations and Notifications

## Initial Description

Build a feature that allows team accounts to view and respond to incoming vendor/customer invitations sent to them, with an in-app notification system to alert users of new invitations.

Currently, when a shipper invites an LSP as a vendor (or an LSP invites a shipper as a customer), the invited party has no way to see or respond to these invitations within the platform. This feature addresses that gap.

## Requirements Discussion

### First Round Questions

**Q1:** For invitation matching - should we match incoming invitations by comparing the invitation email against the team account's email field, or should we also check member emails (users in accounts_memberships)?

**Answer:** Match by comparing invitation email against the **account's email** field in accounts table. For team accounts, also check if any team member's email (from auth.users via accounts_memberships) matches. This ensures invitations are visible whether sent to the company email or an individual's email.

**Q2:** Should incoming invitations be visible at the personal account level or only at the team account level?

**Answer:** Show incoming invitations at the **team account level only**. Personal accounts don't participate in vendor/customer relationships - these are B2B features. The invitation should appear in the team account's vendors/customers page if any member's email or the account email matches.

**Q3:** When an invitation is accepted, should we immediately create the vendor/customer relationship, or should there be an additional onboarding step (collecting additional details)?

**Answer:** **Immediately create the relationship** without additional onboarding. The accepting party is already verified. For vendors: create `vendor_relationships` record. For customers: create `customer_relationships` record. Update invitation status to 'accepted'.

**Q4:** For the UI, should we add a new "Received Invitations" tab to existing pages, create a dedicated notifications/inbox page, or use a popover/dropdown approach?

**Answer:** Use a **new "Received" tab** within the existing pages:
- Vendors page: Add "Received Invitations" tab showing vendor invites from shippers
- Customers page: Add "Received Invitations" tab showing customer invites from LSPs
- Keep consistent with existing tab patterns in the codebase

**Q5:** When declining an invitation, should we require a reason, or just update the status silently?

**Answer:** Update status to 'declined'. **No reason required** - keep it simple. The sender can see the declined status and choose to re-invite if needed.

**Q6:** For notifications, should we implement real-time push notifications (using Supabase Realtime), or is a simpler approach (polling/on-page-load check) sufficient for the initial implementation?

**Answer:** Start with **simple approach** - notifications fetched on page load. Real-time can be a future enhancement. Use existing notifications table structure.

**Q7:** Who should receive the notification about new invitations - just the primary owner, or all team members with relevant permissions?

**Answer:** Notify **all team members with relevant permissions** (e.g., `invites.manage` or `settings.manage`), not just the primary owner. This ensures the right people see the notification.

**Q8:** Should notifications be auto-deleted after a certain period, or persist indefinitely until manually dismissed?

**Answer:** Notifications should **persist** but can be marked as "dismissed". Keep for audit purposes. Don't auto-delete.

### Existing Code to Reference

**Similar Features Identified:**

- Feature: Tab patterns - Path: `apps/web/app/home/[account]/vendors/_components/vendors-list-client.tsx` - Already has tabs for "All Vendors", "Active", "Inactive", "Invitations"
- Feature: Invitation cards - Path: `apps/web/app/home/[account]/vendors/_components/vendors-list-client.tsx` - `InvitationsTable` component with resend/cancel actions
- Feature: Customer list tabs - Path: `apps/web/app/home/[account]/customers/_components/customers-list-client.tsx` - Similar pattern with invitations section
- Feature: Notification service - Path: `packages/features/notifications/src/server/notifications.service.ts` - Basic service for creating notifications
- Feature: Vendor acceptance - Path: `apps/web/supabase/migrations/20250108121001_vendor_management_system.sql` - `accept_vendor_invitation` RPC function
- Feature: Customer relationships - Path: `apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql` - Customer invitation and relationship tables

**Backend patterns to reference:**
- Vendor invitations table: `vendor_invitations` with status enum ('pending', 'accepted', 'rejected', 'expired', 'cancelled')
- Customer invitations table: `customer_invitations` with same status enum
- Notification table: `notifications` with `account_id`, `type`, `body`, `link`, `dismissed` fields
- RLS policies for role-based access

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
Follow existing UI patterns from the vendors/customers pages. The `VendorsListClient` and `CustomersListClient` components provide the visual template.

## Requirements Summary

### Functional Requirements

**Invitation Discovery:**
- Query for incoming vendor invitations by matching `vendor_invitations.vendor_email` against:
  - Current team account's `accounts.email` field
  - Any team member's email from `auth.users` via `accounts_memberships`
- Query for incoming customer invitations by matching `customer_invitations.customer_email` against:
  - Current team account's `accounts.email` field
  - Any team member's email from `auth.users` via `accounts_memberships`
- Only show invitations with status = 'pending' and not expired

**Invitation Display:**
- Add "Received Invitations" tab to the Vendors page (for LSP accounts viewing shipper invites)
- Add "Received Invitations" tab to the Customers page (for Shipper accounts viewing LSP invites)
- Display: sender name, sender email, sent date, expires date, invitation message
- Action buttons: Accept, Decline

**Invitation Acceptance:**
- For vendor invitations (LSP accepting shipper's invite):
  - Create `vendor_relationships` record linking shipper and LSP
  - Update `vendor_invitations.status` to 'accepted'
  - Update `vendor_invitations.responded_at` and `vendor_invitations.vendor_account_id`
- For customer invitations (Shipper accepting LSP's invite):
  - Create `customer_relationships` record linking LSP and shipper
  - Update `customer_invitations.status` to 'accepted'
  - Update `customer_invitations.responded_at` and `customer_invitations.customer_account_id`

**Invitation Decline:**
- Update invitation status to 'declined' (need to add this status to both tables)
- Update `responded_at` timestamp
- No reason required

**Notification System:**
- When invitation is created, create notification for all eligible team members
- Notification targets: team members with `invites.manage` or `settings.manage` permission
- Use existing `notifications` table structure
- Notification includes link to relevant page (vendors or customers)
- Notifications persist until dismissed

### Reusability Opportunities

**Components to potentially reuse:**
- `InvitationsTable` pattern from `vendors-list-client.tsx` for displaying received invitations
- `Tabs` component pattern already in use on both pages
- `getStatusBadge` helper function pattern
- `DropdownMenu` with actions pattern

**Backend patterns to follow:**
- `accept_vendor_invitation` RPC function as template for decline and customer acceptance
- Notification service pattern from `packages/features/notifications/src/server/notifications.service.ts`
- RLS policies pattern from existing invitation tables

### Scope Boundaries

**In Scope:**
- Add "Received Invitations" tab to Vendors page (LSP view)
- Add "Received Invitations" tab to Customers page (Shipper view)
- Database function to find incoming invitations matching account/member emails
- Accept invitation action creating appropriate relationship
- Decline invitation action updating status
- Create notifications when new invitations are sent
- Fetch and display notifications on page load
- Mark notifications as dismissed

**Out of Scope:**
- Real-time notifications (future enhancement)
- Email notifications for new invitations (could be added later)
- Invitation re-send from receiver's perspective
- Counter-offers or negotiation on invitations
- Bulk accept/decline actions
- Filtering/sorting received invitations
- Mobile-specific UI considerations

### Technical Considerations

**Database Changes:**
- Add 'declined' status to `vendor_invitations.status` CHECK constraint
- Add 'declined' status to `customer_invitations.status` CHECK constraint
- Create database function to find incoming invitations for an account
- Create RLS policies allowing invited accounts to view their incoming invitations
- Create trigger/function to generate notifications when invitations are created

**Integration Points:**
- Extend existing vendors page with new tab
- Extend existing customers page with new tab
- Leverage existing notifications infrastructure
- Use existing `has_permission` function for notification targeting

**Existing System Constraints:**
- Must work within existing RLS security model
- Must use existing notification table schema
- Must integrate with existing tab UI patterns
- Use `enhanceAction` pattern for server actions

**Similar Code Patterns to Follow:**
- Server actions: `vendor-actions-improved.ts`, `customer-actions.ts`
- RPC functions: `accept_vendor_invitation` in vendor management migration
- Component structure: `VendorsListClient`, `CustomersListClient`
- Table display: `InvitationsTable` component pattern
