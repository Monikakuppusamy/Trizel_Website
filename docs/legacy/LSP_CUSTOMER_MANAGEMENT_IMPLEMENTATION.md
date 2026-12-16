# LSP Customer Management Implementation

## Overview
This document summarizes the implementation of the LSP customer management system, which allows LSPs to invite and manage their shipper customers, mirroring the vendor onboarding approach.

## Key Components Implemented

### 1. Database Structure

#### customer_invitations table
- Tracks invitations sent by LSPs to shippers
- Fields: id, lsp_account_id, customer_email, customer_name, invitation_token, status, expires_at, etc.
- 30-day expiration period like vendor invitations

#### customer_relationships table  
- Manages relationships between LSPs and their customers
- Fields: id, lsp_account_id, customer_account_id, customer_name, customer_code, customer_status, etc.
- Auto-generates customer codes (e.g., "ABC-C0001")

### 2. Customer List Page (/home/[account]/customers)
- **Statistics Cards**: Total, Active, Pending, Inactive customers
- **Pending Invitations Table**: Shows pending invitations with resend/cancel actions
- **Active Customers Table**: Lists all customers with their details
- **Invite Customer Dialog**: Send invitations to new customers

### 3. Invitation Flow
1. LSP clicks "Invite Customer" and fills out form
2. Creates customer_invitations record AND standard team invitation
3. Customer receives email with invitation link
4. Customer accepts and is added with 'customer' role
5. Automatic customer_relationships record creation via trigger

### 4. Customer Dashboard
When a customer (shipper) accesses an LSP account, they see:
- Welcome message and LSP branding
- Statistics: Total rate cards, active rate cards, pending approvals
- Table of assigned rate cards (view-only access)
- Quick action buttons for viewing rate cards and requesting quotes

### 5. Rate Card Assignment
- Uses existing rate card assignment system
- LSPs create copies of rate cards assigned to customer accounts
- Tracks via account_id (customer) and vendor_account_id (LSP)
- No new fields needed - leverages existing structure

### 6. Permissions & Access Control
- Customers have 'customer' role (hierarchy level 3)
- View-only permissions for rate cards
- Can view analytics and submit RFQs (future features)
- Cannot edit or create rate cards

## Key Files Created/Modified

### New Files
1. `/apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql`
2. `/apps/web/supabase/migrations/20250719000003_create_customer_relationship_triggers.sql`
3. `/apps/web/app/home/[account]/customers/page.tsx`
4. `/apps/web/app/home/[account]/customers/_components/customers-list-view.tsx`
5. `/apps/web/app/home/[account]/customers/_components/customers-list-client.tsx`
6. `/apps/web/app/home/[account]/customers/_components/invite-customer-dialog.tsx`
7. `/apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`
8. `/apps/web/app/home/[account]/_components/customer-dashboard.tsx`
9. `/apps/web/app/home/[account]/_components/customer-dashboard-client.tsx`
10. `/apps/web/app/home/[account]/_lib/server/check-customer-status.ts`
11. `/apps/web/app/api/lsp/[lspAccountId]/customers/route.ts`

### Modified Files
1. `/apps/web/app/home/[account]/page.tsx` - Added customer dashboard check
2. `/apps/web/public/locales/en/teams.json` - Added customer translations

## Integration Points

### With Existing Systems
1. **Team Invitation System**: Uses standard createInvitationsAction for email invites
2. **Rate Card Assignment**: Leverages existing assign-customers-dialog component
3. **Navigation**: "My Customers" already exists in LSP navigation menu
4. **Permissions**: Uses existing customer role from previous migrations

### Key Design Decisions
1. **Hybrid Approach**: Like vendors, uses both custom tables AND team membership
2. **Auto-acceptance**: For existing accounts (future enhancement)
3. **View-only Access**: Customers can only view assigned rate cards
4. **No Special Pricing**: LSPs edit rate cards directly, no markup system needed

## Testing Checklist
- [ ] LSP can invite customers via email
- [ ] Customer receives invitation email
- [ ] Customer can accept invitation and join LSP account
- [ ] Customer relationship is automatically created
- [ ] Customer sees custom dashboard in LSP account
- [ ] Customer can view assigned rate cards (read-only)
- [ ] LSP can see customer list and statistics
- [ ] LSP can resend/cancel pending invitations
- [ ] Rate card assignment works correctly

## Future Enhancements
1. Auto-accept invitations for existing shipper accounts
2. Customer-specific pricing adjustments
3. RFQ system for non-assigned lanes
4. Customer analytics and reporting
5. Bulk customer invitation
6. Customer tier management