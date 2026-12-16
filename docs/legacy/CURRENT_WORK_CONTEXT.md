# Current Work Context - July 22, 2025

## 🎯 Active Work Session Summary - July 22, 2025

### Last Working On
**LSP-to-LSP Subcontractor Implementation** - Building the subcontractor management system for LSPs to outsource services to other LSPs

### Progress Update
1. **Completed Subcontractor List Page**
   - Integrated invitation dialog with list view
   - Created API endpoint for sending subcontractor invitations
   - Built subcontractor invitation acceptance page at `/auth/accept-subcontractor-invitation`
   - Created accept/decline API endpoints
   - Subcontractor-specific navigation already configured in navigation config

2. **Ready for Testing**
   - Subcontractors page shows active/pending/inactive tabs
   - Invitation dialog collects email, company name, markup percentage, and optional message
   - Invitation creates record with token and 7-day expiry
   - Acceptance flow validates token, expiry, and user email
   - Navigation limited for subcontractors (Dashboard, Relationship Details, Performance Metrics)

3. **Rate Card Aggregation Completed**
   - Created database migration for rate card aggregation system
   - Added `subcontractor_rate_cards_aggregated` view with markup calculation
   - Built `import_subcontractor_rate_card` function to copy rates with markup
   - Created UI for viewing aggregated subcontractor rate cards
   - Added import functionality to create new rate cards from subcontractor rates
   - Automatic markup application based on relationship configuration

### Current Features Completed ✅

#### July 22, 2025 Session (Part 5) - LSP Subcontractor System
1. **Database Schema for Subcontractors**
   - Created `subcontractor_invitations` table for invitation tracking
   - Created `subcontractor_relationships` table with markup configuration
   - Added `subcontractors.manage` permission to app_permissions enum
   - Created `subcontractor` role with hierarchy level 9 (between member and vendor)
   - Implemented automatic subcontractor code generation (SUB-001, SUB-002, etc.)
   - Added RLS policies for proper access control
   - Created helper functions: `is_subcontractor()`, `accept_subcontractor_invitation()`
   - Set up triggers for automatic relationship creation when team member added

2. **Navigation Menu Updates**
   - Added "Subcontractors" menu item to LSP navigation (after "My Customers")
   - Created subcontractor-specific navigation routes for limited access
   - Added `isSubcontractor` parameter throughout navigation configuration
   - Updated layout components to detect and pass subcontractor status
   - Created `checkIsSubcontractor()` function for role detection
   - Updated sidebar and mobile navigation to support subcontractor role
   - Created placeholder page at `/home/[account]/subcontractors`

3. **Database Migrations Applied**
   - Split permission addition into separate migration to handle PostgreSQL transaction requirements
   - Successfully applied all 4 migrations (permission, tables, permissions assignment, role)
   - Generated TypeScript types for new database schema
   - Verified subcontractor system is ready in database

4. **UI Components Implemented**
   - Created subcontractors list page with metrics cards and tabbed views
   - Built invitation dialog with form validation and markup slider
   - Implemented invitation acceptance page with email verification
   - Created API endpoints for invitation management
   - Integrated with existing navigation and permission systems

#### July 22, 2025 Session (Part 4)
1. **Document Upload System for KYC**
   - Created application detail page at `/home/upgrade-to-shipper/[applicationId]`
   - Shows application status with visual indicators
   - Document upload component for required KYC documents:
     - Company Registration Certificate
     - Tax ID Certificate
     - Bank Statement
   - File validation (PDF, JPEG, PNG only, max 10MB)
   - Storage in Supabase Storage bucket with RLS policies
   - Real-time status updates (pending, verified, rejected)
   - Automatic status change to "under_review" when all documents uploaded
   - Shows existing documents with upload date
   - Ready for super admin verification workflow

#### July 22, 2025 Session (Part 3)
1. **Pricing Management System**
   - Created comprehensive pricing tables in database
   - Built super admin UI at `/admin/pricing` for managing tiers
   - Edit/Create dialogs with feature toggles
   - Metered pricing rules management
   - Email sequence configuration
   - Public pricing page at `/pricing` (authenticated users only)
   - Detailed feature comparison table
   - Added pricing navigation links to all user dashboards

2. **Customer-to-Shipper Account Creation UI**
   - Created upgrade flow at `/home/upgrade-to-shipper`
   - Multi-step form wizard with progress tracking
   - Step 1: Company information (name, description)
   - Step 2: Business details (registration number, tax ID, contact info)
   - Step 3: Pricing plan selection with monthly/annual toggle
   - Integrated with pricing tiers from database
   - Shows upgrade prompt on customer dashboard when no shipper account exists
   - Application submitted to `shipper_account_applications` table
   - Confirmation page with next steps and expected timeline
   - Fixed database schema mismatch (applicant_user_id → user_id)
   - Changed business address from textarea to individual address fields
   - Fixed company_email required constraint issue
   - Ready for document upload integration in next phase

3. **Pricing Display Consolidation**
   - Consolidated all enterprise tiers into single "Enterprise" display
   - Shows "Custom" pricing instead of actual prices
   - Backend maintains multiple enterprise tiers (Standard, Plus, Custom)
   - Frontend shows only 3 tiers per customer type for cleaner UX
   - Enterprise CTA changed to "Contact Sales" instead of "Get Started"
   - Enterprise resources show as "Unlimited" in comparison table
   - Added enterprise contact option in upgrade forms

4. **Role-Based Pricing View Filtering**
   - Implemented intelligent pricing view based on user's account ownership
   - Users who own/are members of shipper accounts see only Shipper pricing
   - Users who own/are members of LSP accounts see only LSP pricing
   - Vendors (without their own accounts) see only LSP pricing
   - Customers (without their own accounts) see only Shipper pricing
   - Super admins and backoffice teams always see both pricing options
   - Users with both account types see both options with tab navigation
   - Single pricing view shows focused header instead of tabs
   - Improves user experience by showing relevant pricing only

#### July 22, 2025 Session (Part 1)
1. **Multi-Tier LSP Structure Design**
   - Designed LSP-to-LSP subcontractor relationships
   - Created clear distinction between customer vs subcontractor invitations
   - Defined rate card aggregation with markup system
   - Designed invoice flow through multi-tier supply chain
   - Created pricing model for multi-role entities (e.g., Geodis as both LSP and customer)

2. **Pricing & Billing System Design**
   - No free tier policy - all accounts require approval and payment
   - Metered billing with tiered overage pricing
   - Usage tracking and automatic email notifications at 80% and 100% limits
   - Document verification requirements (company registration, tax ID, bank statement)
   - Configurable email sequences for usage warnings

3. **Customer Access Without Paid Account**
   - Customers in LSP accounts get free "customer" role with limited features
   - Can view invoices but validation results are blurred
   - "You could save $X,XXX" upgrade prompts
   - Tracking engagement events for conversion

4. **Customer-to-Shipper Account Creation Flow**
   - Multi-step form for customers to create shipper accounts
   - Company details collection and document upload
   - Pricing tier selection with clear feature comparison
   - Application tracking system with status updates
   - Super admin approval queue with document verification
   - Automatic email setup on approval

#### July 19, 2025 Session
1. **LSP Customer Management System**
   - Created customer invitation tracking system
   - Implemented customer relationships similar to vendor relationships
   - Added customer dashboard for viewing assigned rate cards
   - Integrated with existing team invitation system
   - Auto-generates customer codes (C001, C002, etc.)

2. **Role Filtering Implementation**
   - Created role filtering logic based on account type
   - LSP accounts only see LSP-specific roles
   - Shipper accounts only see shipper-specific roles
   - Backend/system roles hidden from client views
   - Updated role labels to be concise and context-appropriate

#### July 17, 2025 Session
1. **Vendor Rate Card Update Permissions**
   - Fixed RLS policy incorrectly checking for vendor account membership
   - Corrected policy to check vendor role in shipper team
   - Fixed transport_mode_id and agreement_type not saving
   - Enhanced error handling for permission failures

2. **Accordion Charges Display Fix**
   - Fixed charges showing as 0.00 in view mode
   - Corrected field name mismatches (charge_amount vs amount)
   - Updated accordion component to use proper database fields
   - Added fallbacks for missing charge information

#### January 14, 2025 Session
1. **Smart Update Logic for Rate Cards**
   - Replaced destructive delete-all-recreate pattern
   - Implemented intelligent update/create/delete for lane pairs and charges
   - Prevents duplicate lane pairs when editing

2. **Transport Mode Persistence Fix**
   - Fixed transport_mode_id not saving to database
   - Resolved account ID filtering issue for vendor rate cards
   - Added comprehensive logging for debugging

3. **Vendor Account Filtering**
   - Fixed updateRateCard to use vendor_account_id for LSP accounts
   - Fixed getRateCardById lane pair queries
   - Ensures correct account context for all operations

4. **Delete Rate Card Functionality**
   - Created DeleteRateCardDialog component
   - Added delete button for draft rate cards
   - Integrated into rate card list view

#### Previous Session (January 11, 2025)
1. **Rate Card Versioning System**
   - Automatic version numbering (V1, V2, V3, etc.)
   - Parent-child relationships between versions
   - Protection against editing approved rate cards
   - Version history tab with timeline view
   - Create new version dialog with notes

2. **Archive/Reactivate Functionality**
   - Manual archive control (not automatic)
   - Archive dialog with optional notes
   - Status badges showing Active/Archived/Expired/Upcoming
   - Independent version archiving
   - Existing shipment protection

### Key Understanding Achieved

#### July 19, 2025 Session
1. **Customer Account Structure**: Customers access LSP accounts with "customer" role, similar to vendors
2. **Rate Card Assignment**: Uses existing mechanism - account_id = customer, vendor_account_id = LSP
3. **No New Fields Needed**: Don't need customer_account_id column - reuse existing assignment
4. **Role Visibility**: Account type determines which roles are visible in UI
5. **Backend Roles**: Hidden from all client views for cleaner UX

#### July 17, 2025 Session
1. **Vendor Account Structure**: Vendors don't have separate accounts - they're users with "vendor" role in shipper teams
2. **Personal Accounts**: Personal account ID equals user ID for vendor relationships
3. **RLS Policy Fix**: Must check vendor role in shipper team, not vendor account membership
4. **Field Naming**: Database uses charge_amount, charge_currency; UI components must match

#### January 14, 2025 Session
1. **Account ID Architecture**: Vendor rate cards have dual account structure:
   - `account_id`: The LSP's account ID (owner)
   - `vendor_account_id`: The vendor's account ID (submitter)
2. **Smart Update Pattern**: Always update existing records instead of delete-all-recreate
3. **RLS Filtering**: Must check correct account field based on account type
4. **Transport Mode**: Column exists but wasn't saving due to query constraints

#### Previous Understanding
1. **Versioning Requirements**: Each approved rate card needs versioning to maintain contract integrity
2. **Archive vs Delete**: Archive keeps data for existing shipments while preventing new usage
3. **Database Columns**: Using `last_modified` instead of `updated_at` throughout the system
4. **Permission System**: Vendors can create versions of their own rate cards
5. **UI Pattern**: "Create New Version" replaces "Edit" button for approved rate cards

### Files Recently Modified

#### July 22, 2025 Session (Part 5) - LSP Subcontractor System
1. **Database Migrations**
   - `/apps/web/supabase/migrations/20250722000001_create_subcontractor_relationships.sql` - Core tables
   - `/apps/web/supabase/migrations/20250722000002_add_subcontractor_permissions.sql` - Permissions
   - `/apps/web/supabase/migrations/20250722000003_create_subcontractor_role.sql` - Role setup

2. **Navigation Updates**
   - `/apps/web/config/team-account-navigation-enhanced.config.tsx` - Added subcontractor routes
   - `/apps/web/app/home/[account]/layout.tsx` - Added isSubcontractor detection
   - `/apps/web/app/home/[account]/_components/team-account-layout-sidebar.tsx` - Updated props
   - `/apps/web/app/home/[account]/_components/team-account-layout-mobile-navigation.tsx` - Updated props
   - `/apps/web/app/home/[account]/_lib/server/check-subcontractor-status.ts` - New role check

3. **UI Implementation**
   - `/apps/web/app/home/[account]/subcontractors/page.tsx` - Main subcontractors page
   - `/apps/web/app/home/[account]/subcontractors/_components/subcontractors-list-view.tsx` - List view component
   - `/apps/web/app/home/[account]/subcontractors/_components/invite-subcontractor-dialog.tsx` - Invitation dialog
   - `/apps/web/app/home/[account]/subcontractors/_lib/server/get-subcontractors.ts` - Server functions
   - `/apps/web/app/api/team-accounts/[accountId]/subcontractors/invite/route.ts` - Invitation API
   - `/apps/web/app/auth/accept-subcontractor-invitation/page.tsx` - Acceptance page
   - `/apps/web/app/api/auth/subcontractor-invitations/accept/route.ts` - Accept API
   - `/apps/web/app/api/auth/subcontractor-invitations/decline/route.ts` - Decline API

4. **Rate Card Aggregation**
   - `/apps/web/supabase/migrations/20250722000004_create_subcontractor_rate_card_aggregation.sql` - Aggregation system
   - `/apps/web/app/home/[account]/subcontractors/rate-cards/page.tsx` - Rate cards view page
   - `/apps/web/app/home/[account]/subcontractors/rate-cards/_lib/server/get-aggregated-rate-cards.ts` - Fetch aggregated rates
   - `/apps/web/app/home/[account]/subcontractors/rate-cards/_components/subcontractor-rate-cards-view.tsx` - Rate cards UI
   - `/apps/web/app/api/team-accounts/[accountId]/subcontractors/rate-cards/import/route.ts` - Import API

5. **Documentation**
   - `/docs/LSP_SUBCONTRACTOR_IMPLEMENTATION.md` - Implementation guide
   - `/docs/CURRENT_WORK_CONTEXT.md` - Updated with progress

#### July 19, 2025 Session
1. **Customer Management**
   - `/apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql` - Customer tables
   - `/apps/web/supabase/migrations/20250719000003_create_customer_relationship_triggers.sql` - Auto-creation triggers
   - `/apps/web/app/home/[account]/customers/page.tsx` - Customer list page
   - `/apps/web/app/home/[account]/customers/_components/*.tsx` - Customer UI components
   - `/apps/web/app/home/[account]/_components/customer-dashboard.tsx` - Customer view

2. **Role Filtering**
   - `/apps/web/app/home/[account]/settings/roles/_lib/role-filters.ts` - Filtering logic
   - `/apps/web/app/home/[account]/settings/roles/page.tsx` - Updated to pass account type
   - `/apps/web/app/home/[account]/settings/roles/_components/roles-list.tsx` - Uses filtering
   - `/packages/features/team-accounts/src/components/members/roles-data-provider.tsx` - Account type based filtering
   - `/packages/features/team-accounts/src/lib/role-helpers.ts` - Updated role labels

#### July 17, 2025 Session
1. `/apps/web/supabase/migrations/20250717000008_fix_vendor_role_based_rate_card_update.sql`
   - Fixed RLS policy for vendor rate card updates
2. `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`
   - Enhanced debugging and error handling for vendor updates
   - Fixed response to include all fields after update
3. `/apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx`
   - Fixed charge display with correct field names
4. `/docs/VENDOR_RATE_CARD_UPDATE_DEBUG.md`
   - Created comprehensive debugging documentation

#### January 14, 2025 Session
1. `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`
   - Fixed updateRateCard account filtering
   - Added smart update logic for lane pairs
   - Enhanced logging for debugging
2. `/apps/web/app/home/[account]/rate-cards/_components/delete-rate-card-dialog.tsx`
   - New component for deleting draft rate cards
3. `/apps/web/app/home/[account]/rate-cards/_components/rate-card-list-with-selection.tsx`
   - Integrated delete functionality
4. `/apps/web/app/home/[account]/rate-cards/_lib/types/rate-card-redesigned.ts`
   - Added transport_mode_id to interfaces

#### Previous Session (January 11, 2025)
1. `/apps/web/supabase/migrations/20250711190000_rate_card_versioning_system.sql` - Core versioning implementation
2. `/apps/web/app/home/[account]/rate-cards/_components/create-version-dialog.tsx` - Version creation UI
3. `/apps/web/app/home/[account]/rate-cards/_components/rate-card-version-history.tsx` - Version timeline
4. `/apps/web/app/home/[account]/rate-cards/_components/archive-rate-card-dialog.tsx` - Archive/reactivate UI
5. `/apps/web/app/home/[account]/rate-cards/_components/rate-card-status-badge.tsx` - Status display component

### Key Features Implemented
1. **Version Creation** - Approved rate cards can be versioned instead of edited
2. **Version History Tab** - Shows all versions with timeline and relationships
3. **Archive Functionality** - Manual control over rate card active status
4. **Status Badges** - Visual indicators for Active/Archived/Expired/Upcoming
5. **Permission Controls** - Vendors can version their own rate cards
6. **Database Triggers** - Prevent editing of approved rate cards
7. **Archive Notes** - Optional documentation when archiving
8. **Reactivation** - Archived rate cards can be brought back online

### Key Decisions Made
- No automatic archiving when new versions are approved
- Each version can be independently archived/reactivated
- Existing shipments continue using archived rate cards
- Version numbers increment automatically (V1, V2, V3)
- Archive notes are stored as internal comments

### Current Implementation Status
- ✅ Rate card versioning system complete
- ✅ Archive/reactivate functionality working
- ✅ Version history visualization implemented
- ✅ Status badges showing card state
- ✅ Permission system for version creation
- ✅ Database triggers preventing approved card edits
- ✅ Import fixes for Supabase hooks
- ✅ Column name alignment (last_modified)

### SQL Quick Fix Available
Run the contents of `/ARCHIVE_FEATURE_SQL.sql` directly in Supabase SQL editor to implement archive functionality without database reset.

### Testing Instructions
1. Create and approve a rate card
2. Click "Create New Version" button (replaces Edit)
3. Make changes and save as new version
4. View version history tab to see timeline
5. Archive a rate card using Archive button
6. Verify status badge shows "Archived"
7. Reactivate and verify it's active again

### Commands to Remember
```bash
# Development
pnpm dev
pnpm supabase:web:reset
pnpm supabase:web:typegen

# Testing
pnpm lint && pnpm format
pnpm typecheck
```

### Business Context
- Problem: Approved rate cards represent contracts and shouldn't be edited directly
- Solution: Implemented versioning system with manual archive control
- Value: Maintains contract integrity while allowing flexibility for updates

## Previous Sessions
- **January 10, 2025**: Rate card approval workflow with notifications
- **January 9, 2025**: Lane pair validity for multiple vendors
- **January 8, 2025**: Fixed vendor rate card upload RLS policies

## 🔗 Related Documentation
- `/docs/SETUP_COMPLETE.md` - Overall platform status (Updated July 22)
- `/docs/PRICING.md` - Updated pricing strategy with implementation details (v3.0)
- `/docs/CUSTOMER_ONBOARDING_IMPLEMENTATION.md` - LSP customer management implementation
- `/docs/ROLE_FILTERING_IMPLEMENTATION.md` - Role visibility filtering details
- `/docs/VENDOR_RATE_CARD_UPDATE_DEBUG.md` - July 17 vendor fixes documentation
- `/docs/MILESTONE_COMPLETION_JANUARY_2025.md` - Detailed milestone report
- `/docs/TRIZEL_ARCHITECTURE_PLANNING.md` - Updated with progress
- `/docs/RATE_CARD_VENDOR_FIX_SUMMARY.md` - January 14 fixes documentation
- `/docs/USING_CLAUDE_AGENTS_GUIDE.md` - How to use agents effectively
- `/ARCHIVE_FEATURE_SQL.sql` - Quick fix for archive functionality
- `/RATE_CARD_ARCHIVE_FEATURE.md` - Detailed implementation guide

## 🚀 How to Revive Context in a New Session

### Option 1: Reference This Document
Start your new session with:
```
"Continue from the work context in /docs/CURRENT_WORK_CONTEXT.md. I need to work on [specific task]"
```

### Option 2: Provide Key Context
Include in your first message:
1. **What you were working on**: "Rate card vendor fixes - transport mode not saving"
2. **Key insight**: "The issue was vendor_account_id vs account_id filtering"
3. **Current task**: "Now I need to test the approval workflow"
4. **Relevant files**: "Main work in rate-card-actions.ts"

### Option 3: Use Git Context
```
Current branch: fix-type-errors
Last commit: "fix transport mode saving for vendor rate cards"
Working on: Rate card approval notifications
```

### Best Practices for Context Revival
1. **Be specific about the problem**: Don't just say "continue rate card work"
2. **Mention key technical details**: "Vendor rate cards use vendor_account_id for filtering"
3. **State what's working/not working**: "Transport mode now saves, but approval emails aren't sending"
4. **Reference any error messages**: Include full error text
5. **Mention your account type**: "Testing as vendor account" vs "Testing as LSP"

## 💡 Using Agents Effectively

See the full guide: `/docs/USING_CLAUDE_AGENTS_GUIDE.md`

### Quick Tips:
- **Use agents for**: Searching patterns, investigating bugs, understanding features
- **Use direct tools for**: Reading specific files, making edits, running commands
- **Launch multiple agents**: For parallel research tasks
- **Be specific**: Tell agents exactly what to find and how to report

### Example Agent Usage:
```
"Search for all rate card approval logic and explain how email notifications are triggered when a vendor submits a rate card for approval"
```

## 🔧 Quick Context for Common Issues

### Vendor Rate Card Permission Issues
```
Problem: Vendor can't update their rate card
Key: Vendors are users with "vendor" role, not separate accounts
Fix: Check RLS policy - should verify vendor role in shipper team
Migration: 20250717000008_fix_vendor_role_based_rate_card_update.sql
Debug: Check user role in accounts_memberships table
```

### Vendor Rate Card Issues
```
Problem: [Describe issue]
Key: Vendor rate cards have account_id (LSP) and vendor_account_id (vendor)
Check: updateRateCard and getRateCardById for account filtering
Files: rate-card-actions.ts, rate-card-vendor-actions.ts
```

### Transport Mode Issues
```
Problem: Transport mode not saving/loading
Key: Check transport_mode_id in form data and database insert/update
Migration: 20250713120000_rate_card_transport_mode_phase1.sql
Debug: Add logging to form submission and server actions
```

### Lane Pair Issues
```
Problem: Duplicates or not loading
Key: Smart update pattern vs delete-all-recreate
Check: syncChargesForLanePair function
Pattern: Update existing, create new, delete removed
```

### Accordion Display Issues
```
Problem: Charges showing as 0.00
Key: Field name mismatch - DB uses charge_amount, UI expects amount
Fix: Update component to use correct field names
File: lane-pairs-accordion.tsx
```