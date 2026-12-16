# TRIZEL Architecture Planning & Implementation

## Overview
TRIZEL is a freight marketplace platform connecting shippers with logistics service providers (LSPs/vendors). The platform enables shippers to manage vendors, request quotes, validate invoices, and analyze spending, while LSPs can manage rate cards, submit invoices, and serve their customers.

## Core Architecture Decisions

### 1. Multi-Tenant Architecture
- **Personal Accounts**: Individual user accounts (auth.users.id = accounts.id)
- **Team Accounts**: Shared workspaces with members, roles, and permissions
- **Account Types**: 
  - `shipper`: Companies that need to ship goods
  - `lsp`: Logistics service providers offering freight services

### 2. Role-Based Access Control (RBAC)

#### System Roles (Platform-Provided)
System roles are predefined and cannot be modified:

**Shipper Roles:**
- `owner`: Full control over account and team
- `shipper_account_manager`: Full control over Shipper account (owner-level permissions)
- `shipper_procurement_manager`: Manage RFQs, negotiate rates, and approve vendors
- `shipper_operations_coordinator`: Create shipments and manage daily operations
- `shipper_finance_controller`: Approve invoices and manage budgets
- `shipper_auditor`: Review invoices and access audit trails

**LSP Roles:**
- `lsp_owner`: Full control over LSP account, pricing, and team
- `lsp_account_manager`: Full control over LSP account (owner-level permissions)
- `lsp_operations_manager`: Manage rate cards and operational settings
- `lsp_billing_specialist`: Process invoices and handle billing
- `lsp_viewer`: Read-only access to approved data

**Cross-Account Roles:**
- `vendor`: LSPs accessing shipper accounts (limited access)
- `customer`: Shippers accessing LSP accounts (customer portal access)

#### Custom Roles (Organization-Defined)
Organizations can create custom roles with:
- Custom role names (lowercase, underscores only)
- Display names for UI presentation
- Descriptions
- Hierarchy levels (50-999, lower = higher authority)
- Granular permissions selection

### 3. Permission System

Permissions are granular and grouped by feature area:

**Vendor Management:**
- `vendors.view`: View vendor list and details
- `vendors.manage`: Add, edit, remove vendors
- `vendors.invite`: Send vendor invitations

**Rate Cards:**
- `rate_cards.view`: View rate cards
- `rate_cards.create`: Create new rate cards
- `rate_cards.edit`: Edit existing rate cards
- `rate_cards.approve`: Approve/reject rate cards
- `rate_cards.delete`: Delete rate cards

**Invoices:**
- `invoices.view`: View invoices
- `invoices.create`: Create invoices
- `invoices.approve`: Approve/reject invoices
- `invoices.export`: Export invoice data

**Analytics:**
- `analytics.view`: View analytics dashboards
- `analytics.export`: Export analytics data

**Team Management:**
- `members.view`: View team members
- `members.manage`: Add, remove, update members
- `roles.manage`: Create and manage custom roles

**Settings:**
- `settings.view`: View account settings
- `settings.manage`: Update account settings
- `billing.view`: View billing information
- `billing.manage`: Update billing and subscriptions

### 4. Database Schema

#### Core Tables
- `accounts`: All accounts (personal and team)
- `accounts_memberships`: Team memberships with roles
- `roles`: System-defined roles
- `role_permissions`: Permissions for system roles
- `account_custom_roles`: Organization-defined custom roles
- `account_role_permissions`: Permissions for custom roles

#### Key Views & Functions
- `team_account_workspace`: Returns workspace data with permissions
- `has_permission()`: Check if user has specific permission
- `has_role_on_account()`: Check if user has role on account
- `is_cross_account_type_invitation()`: Handle vendor/customer invitations

### 5. Navigation & UI Architecture

#### Dynamic Navigation
Navigation adapts based on:
- Account type (shipper vs LSP)
- User role and permissions
- Cross-account access (vendor/customer)

#### Workspace Contexts
- `UserWorkspaceContext`: Personal account context
- `TeamAccountWorkspaceContext`: Team account context with permissions

## Implementation Milestones

### Milestone 1: Vendor Management System ✅
- Vendor invitations with email notifications
- Vendor onboarding flow
- Vendor profile management
- Status tracking (pending, active, inactive, suspended)
- Rate card CSV/Excel upload by vendors
- Approval workflow for vendor rate cards

### Milestone 2: Cross-Account Access ✅
- Bidirectional invitation system
- LSPs can invite shippers as customers
- Shippers can invite LSPs as vendors
- Limited access based on relationship type

### Milestone 3: Flexible Role Management ✅
**Completed Features:**
- Custom role creation with granular permissions
- Role hierarchy system (1-999 levels)
- Visual distinction between system and custom roles
- Role management UI with CRUD operations
- Protection against modifying system roles
- Validation against system role name conflicts

**Technical Implementation:**
- Database tables: `account_custom_roles`, `account_role_permissions`
- Server actions with Zod validation
- React components with TypeScript
- Permission-based UI visibility
- Integrated with existing RBAC system

### Milestone 4: Business Account Onboarding ✅
**Completed Features:**
- Admin-driven business account creation (shippers/LSPs)
- Invitation-based onboarding with temporary ownership pattern
- Auto-claim functionality when email matches
- Business invitation email templates with localization
- Re-send invitation functionality
- Clean ownership transfer without admin pollution

**Technical Implementation:**
- Database functions: `create_account_for_business`, `claim_business_account_ownership`, `resend_business_invitation`
- API routes for account creation and invitation resending
- Email templates using React Email components
- RLS policies maintaining security during onboarding

### Milestone 5: Rate Card Management (Partially Complete)
**Completed:**
- Multi-modal rate card creation (road, air, sea)
- CSV/Excel bulk upload
- Approval workflow with notifications
- Rate card validity periods (effective_from, effective_to)

**Pending:**
- Lane pair validity periods
- Support for multiple LSPs on same lane with different validity periods
- Version control for rate changes

### Milestone 6: LSP Customer Management (Pending)
**Requirements:**
- LSPs can invite shippers as customers
- Customer portal within LSP accounts
- Customer-specific rate cards and pricing
- Limited customer access to view their rates and submit inquiries
- Customer dashboard showing their specific rates

**Technical Needs:**
- Extend invitation system for customer invitations
- Create customer-specific views and permissions
- Customer portal UI components
- Rate card filtering by customer

### Milestone 7: Enhanced Rate Card Features (Pending)
**Lane Pair Validity:**
- Add validity periods to individual lane pairs
- Support multiple LSPs for same lane with different validity periods
- Example: CEVA active Jan-June 2025 for CNSHA-AUMEL, GEODIS active July-Dec 2025
- Conflict detection and resolution
- Visual timeline for lane coverage

**Technical Implementation Needed:**
- Add `valid_from` and `valid_to` columns to `rate_card_lane_pairs` table
- Update validation logic to check lane pair validity
- UI for managing lane pair validity periods
- Reports showing lane coverage gaps

### Milestone 8: Invoice Validation System (Planned)
- Invoice submission by vendors
- Automated validation against rate cards with lane pair validity
- Approval workflow
- Audit trail

### Milestone 9: Analytics Dashboard (Planned)
- Spend analytics by vendor, lane, mode
- Performance metrics
- Custom report generation
- Data export capabilities

## Security Architecture

### Row Level Security (RLS)
All tables have RLS enabled with policies based on:
- User authentication
- Account membership
- Role permissions
- Cross-account relationships

### Key Security Patterns
```sql
-- Example: Check permissions
public.has_permission(auth.uid(), account_id, 'permission_name')

-- Example: Check account membership
public.has_role_on_account(account_id, role_name)

-- Example: Cross-account access
public.is_cross_account_type_invitation(account_id, role_name)
```

### Storage Security
Storage buckets validate access using account_id in path structure

## Development Patterns

### Server Components (Preferred)
- Default for initial data loading
- Automatic RLS protection
- Better performance

### Client Components
- Interactive features requiring hooks
- Real-time updates
- Form handling

### Server Actions
- Always use `enhanceAction` wrapper
- Zod schema validation
- Automatic error handling

### Form Handling
- React Hook Form + Zod
- Client-side validation
- Server-side validation
- Toast notifications for feedback

## Configuration

### Feature Flags
- `enableTeamAccounts`: Enable team functionality
- `enableTeamAccountBilling`: Enable team billing
- `enableNotifications`: Enable notification system

### Environment Variables
- Supabase connection
- Email service configuration
- Storage configuration
- Feature toggles

## Future Enhancements

### Phase 1 (Current)
- ✅ Vendor management
- ✅ Cross-account access
- ✅ Flexible role system
- 🔄 Rate card management
- 🔄 Basic notifications

### Phase 2 (Next)
- Invoice validation engine
- Advanced analytics
- Bulk operations
- API integrations

### Phase 3 (Future)
- Mobile applications
- Advanced reporting
- AI-powered insights
- Marketplace features

## Technical Stack
- **Frontend**: Next.js 15, React 19, TypeScript, Tailwind CSS
- **Backend**: Supabase (PostgreSQL, Auth, Storage)
- **State Management**: React Query, React Hook Form
- **UI Components**: Shadcn/ui, Custom components
- **Monitoring**: Logging, error tracking
- **Testing**: Playwright (E2E), Unit tests

## Best Practices

### Code Organization
- Feature-based structure
- Shared packages for reusability
- Clear separation of concerns
- Type safety throughout

### Performance
- Server-side rendering where possible
- Parallel data fetching
- Optimistic updates
- Efficient caching strategies

### Security
- RLS on all tables
- Input validation
- CSRF protection
- Secure authentication flows

## Recent Session Summary (January 10, 2025)

### What We Accomplished:
1. **Business Account Onboarding System**:
   - Created admin-driven business account creation to solve the chicken-egg problem
   - Implemented invitation-based onboarding with temporary ownership
   - Built auto-claim functionality for seamless user experience
   - Created professional business invitation email templates
   - Added re-send invitation functionality with proper URL handling

2. **Key Problems Solved**:
   - **Chicken-egg problem**: Superadmin can create business accounts without becoming a member
   - **Clean ownership transfer**: Account ownership transfers cleanly to invited user
   - **Email rendering issues**: Fixed email template structure for proper display
   - **Invitation URL issues**: Corrected URL generation for proper domain handling

### What Needs to Be Done Next:

1. **LSP Customer Management**:
   - Currently NOT implemented
   - LSPs need ability to invite shippers as customers
   - Customer portal for shippers to view their specific rates
   - Customer-specific pricing and rate cards

2. **Lane Pair Validity Periods**:
   - Currently rate cards have validity (effective_from, effective_to)
   - Need to add validity to individual lane pairs
   - Support multiple LSPs for same lane with different periods
   - Example: CEVA (Jan-June), GEODIS (July-Dec) for same lane

3. **How Customer in LSP Account Will Work**:
   - **Invitation Flow**: LSP invites shipper company as a customer
   - **Access Level**: Customer role with limited permissions (view rates, submit inquiries)
   - **Rate Visibility**: Customers only see their negotiated rates, not all LSP rates
   - **Portal Features**:
     - View assigned rate cards
     - Check rates for specific lanes
     - Submit rate inquiries
     - View rate validity periods
     - Export rate sheets

### Complete Flow to Test:
1. **Shipper Onboarding**:
   - Admin creates shipper account → Invitation sent → User claims account → Setup complete

2. **LSP Onboarding**:
   - Admin creates LSP account → Invitation sent → User claims account → Setup complete

3. **Vendor Relationship**:
   - Shipper invites LSP as vendor → LSP accepts → LSP uploads rate cards → Shipper approves

4. **Customer Relationship** (Not yet implemented):
   - LSP invites shipper as customer → Shipper accepts → Views customer portal

5. **Invoice Flow**:
   - LSP submits invoice → System validates against rates → Shipper approves → Payment

---

Last Updated: January 10, 2025