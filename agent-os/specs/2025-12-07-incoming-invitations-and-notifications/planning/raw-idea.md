# Raw Idea: Incoming Invitations and Notifications

## Problem
When a shipper invites an LSP as a vendor, or when an LSP invites a shipper as a customer, the invited party has NO way to see these invitations in-app if they're already registered users. They only receive an email with a link. There's no:
1. In-app visibility of pending invitations they've received
2. Ability to accept/decline from within the app
3. Notifications when they receive an invitation
4. Notifications when their invitation is accepted/declined

## Current State
- Outgoing invitations UI exists (accounts can see invitations they SENT)
- Join flow works for existing users (adds to team, no duplicate)
- Only ONE notification exists: when vendor completes onboarding
- No "incoming invitations" UI anywhere

## Proposed Solution

### Phase 1: Incoming Invitations UI
1. **For LSPs** in `/home/[account]/vendors`:
   - Add "Received Invitations" tab/section
   - Show vendor invitations FROM shippers (where vendor_email matches LSP's email)
   - Actions: Accept, Decline
   - Accept creates the vendor relationship

2. **For Shippers** in `/home/[account]/customers`:
   - Add "Received Invitations" tab/section
   - Show customer invitations FROM LSPs (where customer_email matches shipper's email)
   - Actions: Accept, Decline
   - Accept creates the customer relationship

### Phase 2: Notification System
1. Create notifications when:
   - Invitation sent → notify recipient account
   - Invitation accepted → notify sender account
   - Invitation declined → notify sender account
2. Add notification bell icon in app header
3. Add notifications dropdown/page

### Phase 3: Dashboard Integration
1. Show pending invitations count on dashboard cards
2. Quick-action to view/respond to invitations

## Key Database Tables
- `vendor_invitations` - shipper invites LSP as vendor
- `customer_invitations` - LSP invites shipper as customer
- `vendor_relationships` - created when vendor invitation accepted
- `customer_relationships` - created when customer invitation accepted
- `notifications` - existing table, needs enhancement

## Reference Files
- Vendor invitations: `apps/web/app/home/[account]/vendors/`
- Customer invitations: `apps/web/app/home/[account]/customers/`
- Notifications service: `packages/features/notifications/`
- Join flow: `apps/web/app/join/`
