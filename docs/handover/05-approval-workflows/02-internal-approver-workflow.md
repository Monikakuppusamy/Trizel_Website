# Internal Approver Workflow

## Flow Diagram

```mermaid
sequenceDiagram
    participant R as Requester
    participant DB as Database
    participant N as Notification System
    participant A as Internal Approver

    R->>DB: createApprovalRequestAction()
    DB->>DB: create_approval_request() RPC
    DB->>N: Create notification (type: approval_request)
    N->>A: In-app notification badge
    A->>A: Click notification link
    A->>DB: Load invoice detail + approval context
    A->>DB: processApprovalResponseAction()
    DB->>DB: process_approval_response() RPC
    DB->>DB: Create audit trail entry
    DB->>N: Create notification for requester
    N->>R: "Approval response received"
```

## Step-by-Step Workflow

### 1. Requesting Approval

The requester opens an invoice detail page and clicks "Request Approval".

**UI Component:** `apps/web/app/home/[account]/invoices/[id]/_components/approval-request-form.tsx`

The form allows:
- Selecting team members by email
- Adding external approver emails
- Providing approval context/message
- Choosing approval type

**Server Action:** `createApprovalRequestAction()` in `apps/web/app/home/[account]/invoices/_lib/server/approval-actions.ts`

This calls the database RPC function:
```sql
create_approval_request(
  p_invoice_id uuid,
  p_account_id uuid,
  p_approver_emails text[],
  p_approval_type text,
  p_approval_context text,
  p_message text
)
```

The function:
1. Checks if each email belongs to a team member
2. Creates `invoice_approval_requests` records
3. For team members: sets `is_team_member = true`, `approver_user_id` populated
4. For external: generates `magic_token` with configurable expiry
5. Returns the created approval request records

### 2. Notification

For internal approvers, a notification is created in the `notifications` table:

| Field | Value |
|-------|-------|
| type | `'approval_request'` |
| user_id | Approver's user ID |
| related_entity | `'invoice'` |
| related_entity_id | Invoice ID |
| link | `/home/{account}/invoices/{invoiceId}?approval={approvalId}` |

The approver sees a badge count in the navigation bar showing pending approvals.

### 3. Reviewing and Approving

The approver clicks the notification and is taken to the invoice detail page.

**UI Components:**
- `apps/web/app/home/[account]/invoices/[id]/_components/pending-approvals.tsx` - Shows all pending/completed approval requests
- `apps/web/app/home/[account]/invoices/[id]/_components/approval-action-bar.tsx` - Approve/Reject buttons

The approver sees:
- Full invoice details (vendor, amounts, line items)
- Approval context/message from requester
- Any previous approval responses
- Approve/Reject buttons with optional comments field

### 4. Processing Response

**Server Action:** `processApprovalResponseAction()` in `apps/web/app/home/[account]/invoices/_lib/server/approval-actions.ts`

Calls RPC:
```sql
process_approval_response(
  p_approval_id uuid,
  p_approved boolean,
  p_response_notes text,
  p_magic_token uuid  -- NULL for internal approvers
)
```

The function:
1. Validates the approver matches the request
2. Updates `invoice_approval_requests` status to 'approved' or 'rejected'
3. Sets `responded_at` timestamp
4. Stores `response_notes`
5. Creates an `invoice_approval_audit` entry
6. Creates a notification for the original requester

### 5. Cancelling Requests

Requesters can cancel pending approval requests:

**Function:** `cancel_approval_request(p_approval_id, p_user_id)`
- Validates the user has permission to cancel
- Sets status to 'cancelled'
- Creates audit trail entry

## Key File References

| Purpose | File Path |
|---------|-----------|
| Approval request form | `apps/web/app/home/[account]/invoices/[id]/_components/approval-request-form.tsx` |
| Pending approvals display | `apps/web/app/home/[account]/invoices/[id]/_components/pending-approvals.tsx` |
| Approval action bar | `apps/web/app/home/[account]/invoices/[id]/_components/approval-action-bar.tsx` |
| Server actions | `apps/web/app/home/[account]/invoices/_lib/server/approval-actions.ts` |
| Email service | `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts` |

## Database Functions

| Function | Purpose |
|----------|---------|
| `create_approval_request()` | Create approval requests for multiple approvers |
| `process_approval_response()` | Process approve/reject response |
| `cancel_approval_request()` | Cancel a pending request |
| `get_pending_approvals_count(p_user_id)` | Count pending approvals for badge |
| `approve_invoice(p_invoice_id, p_comments, p_ignore_discrepancies)` | Direct invoice approval with optional discrepancy override |
| `reject_invoice(p_invoice_id, p_comments)` | Reject invoice (comments required) |
| `cancel_invoice_approval(p_invoice_id, p_reason)` | Cancel invoice approval (pending/rejected only) |
