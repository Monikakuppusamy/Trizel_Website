# Spec Requirements: Invoice Verification Workflow

## Initial Description

Once the invoice is uploaded and extracted, we need to have an intermediate workflow kind of thing between the LSP and shipper to make sure the invoice is correct and manually change few things which the extraction by AI missed or wrongly added or hallucinated. We have comments tab in that page and can we use that to assign a task or item to the LSP for action, example 'the charge code in the description is wrong, provide the correct charge code' etc.

## Requirements Discussion

### First Round Questions

**Q1:** I assume the task assignment will be built on top of the existing `invoice_comments` table which already has a `comment_type` field (GENERAL, DISCREPANCY, RESOLUTION, APPROVAL). Should we add a new comment type like "TASK" to differentiate actionable items from regular comments?

**Answer:** Yes, use existing structure and add a TASK type.

**Q2:** I'm thinking tasks should have states like: Open, In Progress, Resolved, Cancelled. Is that correct, or should we use simpler states (Open/Closed)?

**Answer:** Use detailed states: Open, In Progress, Resolved, Cancelled.

**Q3:** Should tasks be assignable to specific team members (individual assignment), or should they go to the entire LSP/Vendor team for anyone to pick up?

**Answer:** Both - individual assignment plus @LSP/@shipper team mentions.

**Q4:** I assume we need notification emails when tasks are assigned. Should we also have in-app notifications (the bell icon/notification panel)?

**Answer:** Yes, both email and in-app notifications (bell icon).

**Q5:** When a task is resolved, should it automatically update any related discrepancy status in the invoice? For example, if a charge code correction task is resolved, should the associated line item discrepancy be marked as resolved?

**Answer:** Yes, linking tasks to line items makes sense for automatic resolution.

**Q6:** Should there be a separate "Tasks" dashboard/page where users can see all their assigned tasks across invoices, or should tasks only be visible within each invoice's detail page?

**Answer:** Both - tasks visible in invoice detail AND a separate dashboard view for all assigned tasks.

**Q7:** I'm thinking of task categories like: "Charge Code Correction", "Amount Verification", "Document Request", "General Clarification". Should we allow custom categories, or stick to predefined ones?

**Answer:** Start with predefined categories but allow adding custom ones later.

**Q8:** What should happen if a task is not addressed within a certain timeframe? Should we have automatic reminders or escalation?

**Answer:** Yes, implement escalation to manager after X days configurable per account.

**Q9:** Is there anything specific that should NOT be part of this initial implementation? Any features to explicitly exclude for now?

**Answer:** Exclude automated task creation by AI for now - keep it manual assignment only for V1.

### Follow-up Questions

**Follow-up 1:** For LSP/Vendor invoice visibility, should they: (A) See a new "Invoices" menu item in their navigation showing invoices that require their attention, or (B) See tasks/action items on their existing dashboard without full invoice access?

**Answer:** Go with option A (new Invoices menu item) AND also implement option B (dashboard section with actionable tasks).

**Follow-up 2:** When a shipper assigns a task to "the LSP team", who specifically should receive the notification? (A) All team members, (B) Auto-assign to admin/approver as default option in dropdown then select any other member if needed, (C) Let shipper explicitly pick the assignee from available LSP team members?

**Answer:** Option B - Auto-assign to admin/approver as default option in dropdown, then they can select any other member if needed.

**Follow-up 3:** For task assignment targeting - you mentioned LSPs/Vendors. Can you clarify: When a shipper assigns a task, is it always to an LSP (external company with their own LSP account), or could it sometimes be to an internal team member with a "vendor" role within the shipper's own account?

**Answer:** A vendor is a team member of the shipper account itself with "Vendor" role. They don't necessarily have to have an LSP account always. There's documentation on this topic to analyze.

**Follow-up 4:** For task auto-completion: When the vendor/LSP makes a data change (like correcting a charge code), should the related task: (A) Auto-complete, (B) Move to "Pending Review" for shipper to verify, (C) Stay open until manually closed, (D) Combination: auto-complete on data changes but allow manual completion for clarification-type tasks?

**Answer:** Option D - Combination: auto-complete on data changes, but allow manual completion for clarification-type tasks.

**Follow-up 5:** Regarding task override/closure authority: If an LSP believes a discrepancy is actually correct (shipper made an error), who can override/close the task? (A) Tied to specific roles like `invoices.admin` and owner, (B) Any team member with task assignment capability, (C) Requires approval from both parties?

**Answer:** Option A - Tied to specific roles: `invoices.admin` and `owner` can override.

**Follow-up 6:** For dynamic category creation: Who should be able to create new task categories? (A) Only account owners/admins, (B) Anyone who can assign tasks, (C) Platform-wide (categories shared across all accounts)?

**Answer:** Option B - Anyone who can assign tasks can create new categories.

### Existing Code to Reference

**Similar Features Identified:**

Based on research, the following existing code provides relevant patterns:

- Feature: **Invoice Comments System** - Path: `/apps/web/app/home/[account]/invoices/[id]/_components/invoice-comments.tsx` and `/apps/web/app/home/[account]/invoices/_lib/server/comment-actions.ts`
  - Provides the foundation for the task system extension
  - Already has comment types and line item linking

- Feature: **Rate Card Approval Workflow** - Path: `/apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`
  - Pattern for multi-step workflows between parties
  - Comment system for shipper-vendor communication
  - Token-based approval patterns

- Feature: **Vendor Dashboard** - Path: `/apps/web/app/home/[account]/_components/vendor-dashboard.tsx`
  - Pattern for vendor-specific views within shipper accounts
  - Shows how to detect and handle vendor role users

- Feature: **Vendor Role Check** - Path: `/apps/web/app/home/[account]/_lib/server/check-vendor-status.ts`
  - Function to determine if user is a vendor in the account
  - Two methods: role-based check and vendor_relationships table

- Feature: **Customer Portal Implementation** - Path: documented in `/docs/CUSTOMER_PORTAL_AND_RBAC_IMPLEMENTATION.md`
  - Pattern for restricted role navigation
  - Role-specific dashboard and feature access

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
N/A

## Vendor Role Research Summary

### Critical Discovery: Vendor vs LSP Account Distinction

The system supports two distinct vendor relationship models:

**1. Vendor Role (Team Member)**
- A "vendor" is a user who is a **team member** of a shipper account with the role `vendor`
- Hierarchy level: 10 (lowest access level)
- Permissions: Limited to `settings.manage` (very minimal)
- Does NOT require an LSP account
- Created via invitation workflow from shipper
- Stored in: `accounts_memberships` table with `account_role = 'vendor'`

**2. LSP Account Relationship (External Company)**
- An LSP is a separate company account (`account_type = 'lsp'`)
- Connected to shippers via `vendor_relationships` table
- Requires: `shipper_account_id` (shipper) and `vendor_account_id` (LSP account)
- Has full rate card management, document access, etc.
- Created via vendor invitation acceptance with LSP account

**Relevant Helper Functions:**
- `public.is_vendor_member(user_id, account_id)` - Check if user has vendor role
- `public.checkIsVendor(userId, shipperAccountId)` - Server function checking both methods

**Implication for Invoice Verification:**
Tasks can be assigned to:
1. Internal vendor role team members (quick assignment, no external account)
2. External LSP accounts via vendor_relationships (full company relationship)

The task assignment UI should accommodate both scenarios:
- For internal vendors: Select from team members with vendor role
- For external LSPs: Select from vendor_relationships then to their team members

## Requirements Summary

### Functional Requirements

**Core Task System:**
- Extend existing `invoice_comments` table with new `TASK` comment type
- Task states: Open, In Progress, Resolved, Cancelled
- Link tasks to specific invoice line items for context
- Support individual assignment AND team mentions (@LSP/@shipper)
- Predefined task categories with ability to add custom categories dynamically

**Task Categories (Initial):**
- Charge Code Correction
- Amount Verification
- Document Request
- General Clarification
- (Custom categories creatable by anyone with task assignment capability)

**Assignment & Notification:**
- Default assignee: Admin/Approver role (dropdown with other members)
- Email notifications on assignment
- In-app notifications (bell icon)
- Configurable escalation after X days (per account setting)

**Task Resolution:**
- Auto-complete on related data changes (charge code corrections, etc.)
- Manual completion for clarification-type tasks
- Override authority: `invoices.admin` and `owner` roles only

**Vendor/LSP Access:**
- NEW "Invoices" menu item for vendors/LSPs showing invoices requiring attention
- Dashboard section with actionable tasks summary
- Support both internal vendors (role-based) and external LSPs (vendor_relationships)

**Task Dashboard:**
- Aggregate view of all assigned tasks across invoices
- Filter by status, category, assignee
- Quick navigation to related invoice

### Reusability Opportunities

**Components to reuse/extend:**
- `invoice_comments` table and components
- `InvoiceCommentsClient` component patterns
- Rate card approval workflow notification patterns
- Vendor dashboard patterns for vendor-specific views
- Customer portal navigation restriction patterns

**Backend patterns to follow:**
- `check-vendor-status.ts` for vendor detection
- `comment-actions.ts` for comment CRUD operations
- RLS policies from `rate_card_comments` for cross-party visibility
- Existing notification infrastructure

### Scope Boundaries

**In Scope:**
- Task type extension to invoice comments
- Task assignment to individuals and teams
- Task states and resolution workflow
- Notifications (email + in-app)
- Vendor/LSP invoice visibility (new menu item)
- Task dashboard view
- Predefined + custom task categories
- Auto-completion for data change tasks
- Manual completion for clarification tasks
- Escalation system (configurable timer)
- Override authority for admin/owner roles

**Out of Scope (V1):**
- Automated task creation by AI (explicitly excluded)
- Complex approval chains (single assignment model only)
- Task dependencies/sequencing
- Bulk task operations
- Task templates
- SLA reporting/analytics

### Technical Considerations

**Database Changes:**
- Extend `invoice_comments` table or create new `invoice_tasks` table
- Add task-specific fields: status, assignee, due_date, category, escalation_config
- New table for task categories (allow custom)
- Consider `task_assignments` table for multi-assignee support

**RLS Requirements:**
- Vendors can view invoices they have tasks on
- LSPs (via vendor_relationships) can view related invoices
- Task visibility follows invoice visibility rules
- Only authorized roles can override/close tasks

**Integration Points:**
- Existing notification system
- Existing invoice detail page
- New vendor/LSP navigation menu
- Dashboard components

**Existing Permissions to Leverage:**
- `invoices.view` - View invoices
- `invoices.process` - Process invoices
- `invoices.approve` - Approve invoices
- `invoices.admin` - Full invoice administration (override authority)

**Account Type Support:**
- Shipper accounts: Create and assign tasks
- LSP accounts (via vendor_relationships): Receive and resolve tasks
- Vendor role users: Receive and resolve tasks within shipper account

---

*Requirements gathered: 2025-11-25*
*Status: Complete - Ready for specification creation*
