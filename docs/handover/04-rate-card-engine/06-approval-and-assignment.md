# Approval Workflow and Customer Assignment

## Overview

Rate cards go through a sequential multi-approver workflow before becoming active. Once approved, they are assigned to customer accounts and pending invoices are automatically re-queued for validation.

## Approval Workflow

### Database Schema

**File**: `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`

#### `rate_card_approvals` Table

| Column | Type | Description |
|--------|------|-------------|
| `id` | uuid | Primary key |
| `rate_card_id` | uuid | FK to rate card |
| `approval_token` | uuid | Unique token for approval link |
| `approver_email` | varchar(320) | Approver's email |
| `approver_name` | varchar(255) | Approver's display name |
| `approval_role` | varchar(100) | Role label (e.g., "Finance Manager") |
| `approval_sequence` | integer | Order in approval chain |
| `is_final_approver` | boolean | Whether this is the last approver |
| `approval_status` | text | `pending`, `approved`, `rejected` |
| `approved_at` | timestamptz | When action was taken |
| `comments` | text | Approver's notes |

**Unique constraint**: `(rate_card_id, approver_email, approval_sequence)`

#### `rate_card_comments` Table

Enables discussion between vendors and shippers during the approval process:

| Column | Type | Description |
|--------|------|-------------|
| `rate_card_id` | uuid | FK to rate card |
| `account_id` | uuid | Comment author's account |
| `user_id` | uuid | Comment author |
| `comment_text` | text | The comment |
| `comment_type` | text | `general`, `revision_request`, `approval`, `rejection` |
| `is_internal` | boolean | Whether visible only to the author's account |

### Approval Flow Diagram

```mermaid
sequenceDiagram
    participant Vendor as Vendor/LSP
    participant System
    participant A1 as Approver 1
    participant A2 as Approver 2 (Final)
    participant Invoices as Invoice Queue
    
    Vendor->>System: Submit rate card for approval
    Note over System: approval_status = 'submitted'
    System->>System: Create approval records (sequence 1, 2)
    System->>A1: Email notification with approval link
    
    alt Approver 1 Approves
        A1->>System: Approve (via token)
        System->>A2: Email notification (next in sequence)
        
        alt Approver 2 Approves (Final)
            A2->>System: Approve (via token)
            Note over System: approval_status = 'approved'
            System->>System: Assign to customers
            System->>Invoices: Re-queue pending_rate_card invoices
        else Approver 2 Rejects
            A2->>System: Reject with comments
            Note over System: approval_status = 'rejected'
            System->>Vendor: Rejection notification
        end
    else Approver 1 Rejects
        A1->>System: Reject with comments
        Note over System: approval_status = 'rejected'
        System->>Vendor: Rejection notification
    end
```

### Key Rules

1. **Sequential processing**: Approvers are notified one at a time based on `approval_sequence`
2. **Any rejection stops the chain**: If any approver rejects, the entire rate card is rejected
3. **Final approver triggers activation**: Only when the approver with `is_final_approver = true` approves does the rate card become active
4. **Comments preserved**: Both approvals and rejections can include comments, stored in `rate_card_comments`

## Database Functions

### `submit_rate_card_for_approval(p_rate_card_id, p_approvers)`

**Type**: SECURITY DEFINER (validates access to rate card)

Steps:
1. Verify the rate card exists and belongs to the current user's account
2. Verify it is in `draft` status
3. Delete any existing approval records (allows re-submission)
4. Create new `rate_card_approvals` records from the `p_approvers` JSONB array
5. Update `rate_cards.approval_status = 'submitted'` and set `submitted_at`

**Approvers JSONB format**:
```json
[
  { "email": "finance@shipper.com", "name": "Jane Finance", "role": "Finance", "sequence": 1, "is_final": false },
  { "email": "ceo@shipper.com", "name": "John CEO", "role": "CEO", "sequence": 2, "is_final": true }
]
```

### `process_rate_card_approval(p_approval_token, p_action, p_comments)`

**Type**: SECURITY DEFINER

Steps:
1. Look up the approval record by `approval_token` and verify the current user's email matches `approver_email`
2. Verify the approval is in `pending` status
3. If **reject**:
   - Update approval to `rejected`
   - Set rate card `approval_status = 'rejected'`
   - Create rejection comment
4. If **approve**:
   - Update approval to `approved`
   - If `is_final_approver`:
     - Set rate card `approval_status = 'approved'` and `approved_at`
     - Create approval comment
   - If not final:
     - Find next approver in sequence (`approval_sequence + 1`)
     - Trigger notification to next approver

## UI Components

### Submission

| Component | File | Purpose |
|-----------|------|---------|
| Submit dialog | `_components/submit-for-approval-dialog.tsx` | Configure approvers and submit |
| Manage approvers | `_components/manage-approvers-dialog.tsx` | Edit approval chain |
| Approval badge | `_components/rate-card-approval-badge.tsx` | Status indicator |
| Approval actions | `_components/rate-card-approval-actions.tsx` | Approve/reject buttons |
| Approval history | `_components/rate-card-approval-history.tsx` | Timeline of approvals |
| Pending list | `_components/pending-approvals-list.tsx` | List of pending approvals |
| Review dialog | `_components/rate-card-review-dialog.tsx` | Full review before approve/reject |

### Approval Page

**Route**: `apps/web/app/home/[account]/rate-cards/approve/page.tsx`
**Component**: `_components/rate-card-approval-view.tsx` in the `approve/` subdirectory

This page is accessed via the approval link in the notification email. It shows the full rate card details and provides approve/reject buttons.

### Email Notifications

**Service**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts`

Sends emails to approvers at each stage:
- First approver notification on submission
- Next approver notification on previous approval
- Vendor notification on final approval or rejection

## Customer Assignment

### Assignment Flow

```mermaid
flowchart TD
    A[Rate card approved] --> B{Auto-assign?}
    B -- Yes --> C[Create rate_card_customer_assignments<br/>for vendor's customers]
    B -- No --> D[LSP manually assigns]
    D --> E[assign-customers-dialog.tsx]
    E --> F[Select customers]
    F --> G[Optional: configure markup]
    G --> H[assignRateCardsToCustomersAction]
    H --> I[INSERT into rate_card_customer_assignments]
    
    C --> J[Customers can now see<br/>rate card in comparison]
    I --> J
```

### Automatic Assignment

When a rate card is approved and the LSP has existing vendor relationships:
- The system can automatically create `rate_card_customer_assignments` for all customers in the vendor relationship
- This is triggered by the approval handler

### Manual Assignment

**Dialog**: `_components/assign-customers-dialog.tsx`

1. Shows list of customers from vendor relationships
2. LSP selects which customers should receive the rate card
3. Optionally configures markup via `_components/assign-customers-with-markup-dialog.tsx`
4. Creates `rate_card_customer_assignments` records

**With markup**: The markup dialog (`_components/charge-markup-dialog.tsx`) allows LSPs to add a percentage or fixed markup to charges before assigning to customers, creating a "sell rate" from their "buy rate."

### Server Actions

**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`

Key actions:
- `assignRateCardsToCustomersAction` -- creates assignment records
- `removeCustomerAssignmentAction` -- deactivates an assignment
- `getAssignedCustomersAction` -- fetches current assignments

### RLS on Assignments

From `apps/web/supabase/migrations/20250714000000_consolidated_lsp_account_management.sql`:

- **SELECT**: Customer can see if they are the `customer_account_id`; LSP can see if they own the rate card via `vendor_account_id`
- **INSERT/UPDATE/DELETE**: Only the LSP that owns the rate card (via `vendor_account_id` membership) can manage assignments

## Post-Approval: Invoice Re-Queuing

**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-handler.ts`

### The Problem

When an invoice arrives but no approved rate card exists for its vendor, the invoice is set to `pending_rate_card` status. These invoices need to be automatically re-queued when the vendor's rate card is finally approved.

### The Solution: `handleRateCardApproval()`

```mermaid
flowchart TD
    A[Rate card approved] --> B[handleRateCardApproval called]
    B --> C[RPC: queue_invoices_for_validation<br/>p_vendor_account_id, p_shipper_account_id]
    C --> D{Pending invoices found?}
    D -- No --> E[Log: no pending invoices]
    D -- Yes --> F[UPDATE invoices<br/>SET status = 'processing'<br/>WHERE status = 'pending_rate_card']
    F --> G[Create audit trail entries]
    G --> H[Log: N invoices re-queued]
```

### Implementation Details

1. **Find pending invoices**: Calls `queue_invoices_for_validation` RPC which identifies invoices with:
   - `vendor_account_id` matching the approved rate card's vendor
   - `status = 'pending_rate_card'`
   - Belonging to the shipper account

2. **Update status**: Sets matching invoices to `processing` status with a note explaining the re-queue

3. **Idempotency**: Only updates invoices currently in `pending_rate_card` status, so calling the function multiple times is safe

4. **Audit trail**: Creates audit entries for each re-queued invoice documenting:
   - Previous status (`pending_rate_card`)
   - New status (`processing`)
   - Reason (rate card approval)
   - Rate card ID that triggered the re-queue

5. **Processing**: The nightly cron job (or real-time trigger) picks up `processing` invoices and runs them through the validation engine with the now-available rate card

## Rate Card Status Lifecycle

```mermaid
stateDiagram-v2
    [*] --> draft: Created
    draft --> submitted: Submit for approval
    submitted --> approved: All approvers approve
    submitted --> rejected: Any approver rejects
    rejected --> draft: Revise and resubmit
    approved --> draft: Create new version
    
    note right of approved
        On approval:
        - Assign to customers
        - Re-queue pending invoices
        - Set is_active = true
    end note
    
    note right of rejected
        On rejection:
        - Notify vendor
        - Add rejection comments
        - Can revise and resubmit
    end note
```

### Status Values

| Status | Description |
|--------|-------------|
| `draft` | Initial state, editable |
| `submitted` | Waiting for approvals |
| `approved` | Fully approved, active for validation |
| `rejected` | Rejected by an approver |
| `revision_requested` | Approver asked for changes (variant of rejection) |

## Notification Service

**File**: `apps/web/app/home/[account]/rate-cards/_lib/server/notification-service.ts`

Handles all notifications related to rate card workflows:
- Approval request emails
- Approval/rejection notifications
- Assignment notifications to customers
- Re-queue notifications to shipper admins

## Related Components

| Component | Purpose |
|-----------|---------|
| `rate-card-status-badge.tsx` | Visual status indicator (color-coded) |
| `rate-card-source-badge.tsx` | Shows whether rate card is self-created or vendor-uploaded |
| `rate-card-dashboard.tsx` | Overview with counts by status |
| `rate-card-stats-cards.tsx` | Statistics cards (approved, pending, etc.) |
| `customer-rate-cards-view.tsx` | Customer's view of assigned rate cards |
