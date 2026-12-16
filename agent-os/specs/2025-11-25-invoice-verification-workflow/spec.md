# Specification: Invoice Verification Workflow

## Goal
Enable an intermediate verification workflow between Shipper and LSP/Vendor after AI invoice extraction, allowing shippers to assign correction tasks for discrepancies or clarifications that LSPs/Vendors can respond to before final approval.

## User Stories
- As a shipper, I want to assign correction tasks to LSPs/Vendors when AI extraction has errors so that they can provide accurate data before I approve the invoice
- As an LSP/Vendor, I want to see invoices requiring my attention and complete assigned tasks so that invoices can proceed to approval

## Specific Requirements

**Task System Extension to Comments**
- Add new comment type `action_item` to existing `invoice_comments` table with fields: `assignee_user_id`, `assignee_account_id` (for LSP accounts), `due_date`, `task_status`, `task_category_id`
- Task states: `open`, `in_progress`, `resolved`, `cancelled`
- Support linking tasks to specific line items via existing `line_item_id` field
- Tasks can target either internal vendor role users OR external LSP accounts via `vendor_relationships`

**Task Categories Management**
- Create `task_categories` table with predefined categories: "Incorrect charge code", "Wrong amount", "Missing information", "Clarification needed", "Other"
- Categories are account-scoped (stored per shipper account)
- Allow dynamic creation by users with task assignment capability (anyone who can create tasks)
- Categories function like tags/badges - simple name-based lookup

**Task Assignment Flow**
- Default assignee selection: Auto-select admin/approver role user in dropdown, allow selection of other team members with invoice roles
- For internal vendors: Select from shipper account members with `vendor` role
- For external LSPs: Select from `vendor_relationships` table, then optionally drill into LSP team members
- Assignment creates notification (both in-app and email)

**Task Resolution Behavior**
- Auto-complete tasks when related data changes occur (e.g., line item charge code corrected, discrepancy resolution submitted)
- Manual completion available for clarification-type tasks (no data change triggers)
- Track who completed and when via `resolved_by` and `resolved_at` fields
- Override authority: Only `invoices.admin` permission or account `owner` role can force-close/override tasks

**Invoice Approval Blocking**
- Open tasks block invoice approval flow - approval button disabled with explanation
- Add `has_open_tasks` computed check function that queries open action_item comments
- `invoices.admin` and `owner` roles can bypass block with override confirmation dialog

**LSP/Vendor Invoice Visibility**
- Add "Invoices" menu item to LSP account navigation (alongside existing items)
- LSPs see invoices where they have assigned tasks OR are connected via `vendor_relationships`
- Dashboard section showing actionable tasks count and quick links
- Extend existing `vendor_relationships` RLS to grant invoice read access when tasks exist

**Task Dashboard View**
- Aggregate view showing all assigned tasks across invoices for current user
- Filter by: status (open/in_progress/resolved/cancelled), category, due date
- Sort by: due date, created date, invoice number
- Quick navigation to related invoice detail page
- Available to both shipper users (see all account tasks) and LSP/Vendor users (see assigned tasks)

**Notifications Integration**
- Use existing `notifications` table with new body templates for task assignment/completion
- Email notifications via existing email module for invoice workflows
- Notification body includes: invoice number, task description, due date, link to invoice
- In-app notification visible in bell icon menu

**Escalation Configuration (Account Settings)**
- Add `task_escalation_days` to account settings JSON (default: null = disabled)
- When set, tasks open beyond X days trigger escalation notification to account owner/admin
- Implement via scheduled function or webhook trigger

## Visual Design
No visual assets provided.

## Existing Code to Leverage

**Invoice Comments System (`invoice_comments` table and `comment-actions.ts`)**
- Extend existing table by adding task-specific columns (no new table needed)
- Follow existing pattern in `addCommentAction`, `updateCommentAction` for task actions
- Reuse `InvoiceCommentsClient` component patterns for task display and interaction
- Existing RLS policies cover invoice-level access; extend for cross-account task visibility

**Rate Card Approval Workflow (`61-rate-card-approval-workflow.sql`)**
- Pattern for `rate_card_comments` RLS allowing cross-party visibility (vendor and shipper)
- Use similar policy structure for task visibility across shipper/LSP accounts
- Follow notification creation pattern from `process_rate_card_approval` function

**Vendor Status Check (`check-vendor-status.ts`)**
- Reuse `checkIsVendor` function for determining user's vendor relationship to account
- Two-method check: role-based (`vendor` role in `accounts_memberships`) OR `vendor_relationships` table
- Apply same pattern for determining task assignability targets

**Existing Notifications Table (`11-notifications.sql`)**
- Use existing `notifications` table structure with `account_id`, `type`, `body`, `link`
- Follow existing `notification_type` enum patterns (may need new values for task events)
- Existing RLS allows account members to read/dismiss notifications

**Invoice Approval Requests (`invoice_approval_requests` table)**
- Pattern for approval blocking and magic link tokens
- Reuse `approval_context` JSONB pattern for storing task metadata
- Follow existing notification creation within SQL functions

## Out of Scope
- Automated task creation by AI - tasks are manual assignment only for V1
- Bulk task assignment across multiple invoices
- Task templates for common correction scenarios
- SLA reporting and analytics on task resolution times
- Task dependencies or sequencing (all tasks independent)
- Complex multi-step approval chains (single assignment model only)
- Escalation workflows beyond simple notification after X days
- @LSP/@shipper team mention syntax for broadcasting tasks (individual assignment only)
- Custom notification preferences per task type
- Task reassignment workflow (delete and recreate instead)
