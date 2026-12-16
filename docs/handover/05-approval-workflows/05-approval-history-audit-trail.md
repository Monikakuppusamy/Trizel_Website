# Approval History & Audit Trail

## Invoice Approval Audit

### Table: `invoice_approval_audit`

Every approval action creates an audit record capturing:

| Field | Description |
|-------|-------------|
| invoice_id | Which invoice |
| account_id | Which account |
| action | What happened (e.g. 'approved', 'rejected', 'cancelled', 'requested') |
| action_by | Who performed it (user ID) |
| action_at | When (timestamp) |
| previous_status | Invoice status before |
| new_status | Invoice status after |
| comments | Any notes/comments |
| metadata | Additional context (JSONB) |
| ip_address | Client IP (for external approvals) |
| user_agent | Browser info (for external approvals) |

**Migration:** `apps/web/supabase/migrations/20250629000000_consolidated_invoice_approval_system.sql`

### What Gets Logged

| Event | action value | Details |
|-------|-------------|---------|
| Approval requested | `'requested'` | Who requested, who was asked |
| Approved (internal) | `'approved'` | Approver ID, comments |
| Approved (external) | `'approved'` | Magic token used, IP, user agent |
| Rejected | `'rejected'` | Rejection reason (required) |
| Cancelled | `'cancelled'` | Cancellation reason |
| Expired | `'expired'` | Token expiry time |

### RLS

- SELECT: Account members only (requires `has_role_on_account`)
- INSERT: Users with `settings.manage` permission

## Rate Card Approval History

### Table: `rate_card_approvals`

Each record in the approval chain tracks:

| Field | Value When Complete |
|-------|-------------------|
| approval_status | 'approved' or 'rejected' |
| approved_at | Timestamp of decision |
| comments | Approver's notes |

### Table: `rate_card_comments`

All communication during approval is logged:

| Field | Description |
|-------|-------------|
| comment_type | 'general', 'revision_request', 'approval', 'rejection' |
| is_internal | Whether visible to external parties |
| user_name / user_email | Who commented |
| comment_text | The content |

### UI Component

**Approval history display:** `apps/web/app/home/[account]/rate-cards/_components/rate-card-approval-history.tsx`

Shows:
- Full approval chain with sequence numbers
- Each approver's status (pending/approved/rejected)
- Response timestamps
- Comments at each stage

## Can Approvals Be Revoked?

### Invoice Approvals
- **Pending requests** can be cancelled by the requester via `cancel_approval_request()`
- **Completed approvals** (approved/rejected) cannot be revoked
- **Invoice status** can be changed via `cancel_invoice_approval()` for pending/rejected invoices

### Rate Card Approvals
- **Individual approvals** in the chain cannot be revoked once submitted
- **The entire rate card** can be reset to draft if modified (via re-approval trigger)
- The re-approval trigger in `20250708210000_rate_card_update_approval_trigger.sql` handles this

## Querying Approval History

### Get pending approvals for a user
```sql
SELECT * FROM invoice_approval_requests
WHERE approver_user_id = auth.uid()
AND status = 'pending';
```

### Get pending approval count (badge)
```sql
-- RPC function
get_pending_approvals_count(p_user_id uuid) RETURNS integer
```

### Get full audit trail for an invoice
```sql
SELECT * FROM invoice_approval_audit
WHERE invoice_id = :invoice_id
ORDER BY action_at DESC;
```

### Get rate card approval chain status
```sql
SELECT * FROM rate_card_approvals
WHERE rate_card_id = :rate_card_id
ORDER BY approval_sequence ASC;
```

## Notification Integration

Approval events create entries in the `notifications` table:

| Event | Notification Recipient |
|-------|----------------------|
| Approval requested (internal) | The approver |
| Approval response received | The requester |
| Rate card approval needed | Next approver in chain |
| Rate card fully approved | Rate card owner/submitter |

Notification type: `'approval_request'` / `'approval_response'`
