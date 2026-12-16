# Customer Portal and RBAC Implementation

## Overview
This document outlines the implementation of customer role-based access control (RBAC) and portal features for the Trizel platform, completed on July 21, 2025.

## Background
The platform needed to support customers (shippers) accessing LSP accounts with limited permissions. Previously, customers were being invited with "member" role which gave them full access to LSP features.

## Implementation Summary

### 1. Customer Role Implementation
- Utilized existing "customer" role (hierarchy level 24) with limited permissions
- Updated all invitation flows to use "customer" role instead of "member"
- Customer role permissions include:
  - `rate_cards.view` - View assigned rate cards
  - `invoices.view` - View invoices
  - `analytics.view` - View analytics

### 2. Navigation Restrictions
Created customer-specific navigation in `team-account-navigation-enhanced.config.tsx`:
```typescript
const getCustomerRoutes = (account: string) => [
  {
    label: 'Customer Portal',
    children: [
      { label: 'Dashboard', path: `/home/${account}`, Icon: <LayoutDashboard /> },
      { label: 'Rate Cards', path: `/home/${account}/rate-cards`, Icon: <DollarSign /> },
      { label: 'Shipments', path: `/home/${account}/shipments`, Icon: <Truck /> },
      { label: 'Analytics', path: `/home/${account}/analytics`, Icon: <TrendingUp /> },
    ],
  },
];
```

### 3. Customer Detection System
- Created `checkIsCustomer()` function to identify customer role users
- Integrated customer checks throughout the layout system
- Added `isCustomer` prop to sidebar and navigation components

### 4. Customer-Specific Views

#### Customer Dashboard (`customer-dashboard.tsx`)
- Simplified dashboard showing:
  - Welcome message
  - Quick stats (active rate cards, shipments, spend)
  - Quick action buttons
  - Recent activity feed

#### Customer Rate Cards View (`customer-rate-cards-view.tsx`)
- Filtered view showing only rate cards assigned to the customer
- Automatic filtering by customer account ID
- Read-only access (no create/edit/delete capabilities)
- Full search and filter functionality within assigned rate cards

### 5. Email Invitation Fixes
Fixed the resend invitation functionality:
- Created overloaded `add_invitations_to_account` function for admin client
- Modified resend to delete and recreate invitations (triggers INSERT webhook)
- Proper email delivery through webhook system

### 6. Database Changes

#### Migration: `20250720000005_fix_invitation_function_admin_client.sql`
```sql
CREATE OR REPLACE FUNCTION public.add_invitations_to_account(
  account_slug text,
  invitations public.invitation[],
  invited_by_user_id uuid
) RETURNS public.invitations[]
```

## Technical Architecture

### Role Hierarchy
- Customer role (24) - Lowest privilege level
- Limited to viewing assigned resources
- Cannot access team management, settings, or billing

### Data Access Pattern
For customers viewing rate cards:
1. Customer's personal account ID is retrieved
2. Rate cards are filtered where:
   - `vendor_account_id` = LSP account ID
   - `account_id` = Customer's account ID
3. This ensures customers only see rate cards assigned to them

### Security Implementation
- Row Level Security (RLS) enforces access at database level
- UI components check role before rendering features
- Navigation dynamically adjusts based on role
- API endpoints validate permissions

## Key Files Modified

### Core Role Implementation
- `/app/home/[account]/layout.tsx` - Added customer role detection
- `/app/home/[account]/page.tsx` - Customer dashboard routing
- `/config/team-account-navigation-enhanced.config.tsx` - Customer navigation

### Customer Components
- `/app/home/[account]/_components/customer-dashboard.tsx` - Main dashboard
- `/app/home/[account]/_components/customer-dashboard-client.tsx` - Client component
- `/app/home/[account]/rate-cards/_components/customer-rate-cards-view.tsx` - Rate cards view

### Supporting Functions
- `/app/home/[account]/_lib/server/check-customer-status.ts` - Role detection
- `/app/home/[account]/customers/_lib/server/customer-actions.ts` - Invitation handling

## Usage Flow

### Customer Invitation Process
1. LSP clicks "Invite Customer" in My Customers page
2. Enters customer email and company name
3. System creates:
   - Customer invitation record
   - Team invitation with "customer" role
4. Customer receives email invitation
5. Customer joins LSP account with limited access

### Customer Experience
1. Customer logs in and selects LSP account
2. Sees simplified "Customer Portal" navigation
3. Can view:
   - Dashboard with relevant metrics
   - Rate cards assigned to them
   - Shipments (when implemented)
   - Analytics (when implemented)
4. Cannot access:
   - Team members/settings
   - Create/edit rate cards
   - Billing information
   - Other customers

## Benefits
1. **Security**: Customers can't access sensitive LSP data
2. **Usability**: Simplified interface for customer needs
3. **Scalability**: Easy to add more customer-specific features
4. **Flexibility**: LSPs can invite multiple customers with proper isolation

## Next Steps
1. Implement shipments view for customers
2. Add customer-specific analytics dashboards
3. Create invoice viewing functionality
4. Add email notifications for rate card assignments
5. Implement customer profile management
6. Add activity tracking and audit logs

## Related Documentation
- [Rate Cards Implementation](./RATE_CARDS_IMPLEMENTATION_SUMMARY.md)
- [Customer Relationship Management](./LANE_PAIR_VALIDITY_IMPLEMENTATION.md)
- [Platform Setup](./SETUP_COMPLETE.md)