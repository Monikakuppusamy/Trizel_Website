# Specification: Incoming Invitations and Notifications

## Goal
Enable team accounts to view and respond to incoming vendor/customer invitations sent to them, with an in-app notification system to alert users of new invitations and invitation status changes.

## User Stories
- As an LSP team member, I want to see vendor invitations sent to my organization so that I can accept and establish vendor relationships with shippers.
- As a Shipper team member, I want to see customer invitations sent to my organization so that I can accept and establish customer relationships with LSPs.
- As a team member with appropriate permissions, I want to receive notifications when new invitations arrive or when invitation responses occur so that I can take timely action.

## Specific Requirements

**Received Vendor Invitations Tab (LSP View)**
- Add "Received" tab to the Vendors page at `/home/[account]/vendors/`
- Query `vendor_invitations` matching account email OR any team member email via new RPC function
- Display pending invitations only (status='pending', not expired)
- Show: shipper name, shipper email, sent date, expiry date, invitation message
- Action buttons: Accept, Decline (using transition states for loading)
- Accept creates `vendor_relationships` record and updates invitation status to 'accepted'
- Decline updates invitation status to 'declined' (new status value)

**Received Customer Invitations Tab (Shipper View)**
- Add "Received" tab to the Customers page at `/home/[account]/customers/`
- Query `customer_invitations` matching account email OR any team member email via new RPC function
- Display pending invitations only (status='pending', not expired)
- Show: LSP name, LSP email, sent date, expiry date, invitation message
- Action buttons: Accept, Decline (using transition states for loading)
- Accept creates `customer_relationships` record and updates invitation status to 'accepted'
- Decline updates invitation status to 'declined' (new status value)

**Database RPC Functions**
- `get_received_vendor_invitations(p_account_id uuid)`: Returns pending vendor invitations where `vendor_email` matches account email or any member's email
- `get_received_customer_invitations(p_account_id uuid)`: Returns pending customer invitations where `customer_email` matches account email or any member's email
- `accept_received_vendor_invitation(p_invitation_id uuid, p_accepting_account_id uuid)`: Creates vendor relationship, updates invitation status, sets vendor_account_id
- `accept_received_customer_invitation(p_invitation_id uuid, p_accepting_account_id uuid)`: Creates customer relationship, updates invitation status, sets customer_account_id
- `decline_received_invitation(p_invitation_id uuid, p_invitation_type text)`: Updates status to 'declined' for either invitation type

**Database Schema Changes**
- Add 'declined' to `vendor_invitations.status` CHECK constraint
- Add 'declined' to `customer_invitations.status` CHECK constraint
- Add RLS policies allowing invited accounts to SELECT their received invitations
- Add notification trigger function to create notifications when invitations are sent/responded

**Notification Creation**
- When vendor invitation created: notify LSP team members with `invites.manage` permission
- When customer invitation created: notify Shipper team members with `invites.manage` permission
- When invitation accepted: notify sender account members with `invites.manage` permission
- When invitation declined: notify sender account members with `invites.manage` permission
- Use existing `notifications` table with appropriate `type`, `body`, and `link` fields

**Notification Display**
- Notifications fetched on page load (not real-time for initial implementation)
- Notification body should include sender/receiver name and action taken
- Notification link should navigate to relevant vendors/customers page
- Notifications persist until dismissed by user

**Server Actions**
- `acceptReceivedVendorInvitationAction`: Calls RPC, handles errors, triggers router refresh
- `acceptReceivedCustomerInvitationAction`: Calls RPC, handles errors, triggers router refresh
- `declineReceivedInvitationAction`: Calls RPC for either type, handles errors, triggers router refresh
- All actions use `enhanceAction` pattern with proper Zod validation schemas

## Visual Design

No visual assets provided. Follow existing UI patterns from:
- Tab structure from `VendorsListClient` component (All Vendors, Active, Inactive, Invitations tabs)
- Table layout from `InvitationsTable` component with consistent column structure
- Badge styling using existing `getStatusBadge` helper patterns
- Action buttons using `Button` component with `variant="outline"` for secondary actions
- Empty states using `EmptyState` component with relevant icons

## Existing Code to Leverage

**VendorsListClient Component**
- Located at `apps/web/app/home/[account]/vendors/_components/vendors-list-client.tsx`
- Provides tab structure pattern with `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`
- `InvitationsTable` sub-component pattern for displaying invitation rows
- Action handlers using `useTransition` for pending states and `router.refresh()` for updates

**CustomersListClient Component**
- Located at `apps/web/app/home/[account]/customers/_components/customers-list-client.tsx`
- Similar tab/table structure for customer invitations display
- `handleResendInvitation` and `handleCancelInvitation` patterns for action handling
- Statistics cards pattern for showing pending invitation counts

**Vendor Server Actions**
- Located at `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions-improved.ts`
- `enhanceAction` pattern with Zod schema validation
- RPC call patterns for `accept_vendor_invitation`
- Error handling and response structure (`{ success: true }` or `{ success: false, error: string }`)

**Customer Server Actions**
- Located at `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`
- Permission checking using `client.rpc('has_permission', {...})`
- Logging with `getLogger()` for structured operation tracking

**Notifications Service**
- Located at `packages/features/notifications/src/server/notifications.service.ts`
- `createNotification` method accepting `Notification['Insert']` params
- Uses existing notifications table with `account_id`, `type`, `body`, `link`, `dismissed` fields

## Out of Scope
- Real-time notifications using Supabase Realtime (future enhancement)
- Email notifications for incoming invitations
- Notification bell/dropdown in app header (use existing notification page)
- Resending invitations from receiver's perspective
- Counter-offers or negotiation on invitation terms
- Bulk accept/decline multiple invitations at once
- Filtering or sorting received invitations
- Mobile-specific responsive design adjustments
- Push notifications to mobile devices
- Notification preferences or settings per user
