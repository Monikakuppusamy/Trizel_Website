# External Approver Workflow

## Flow Diagram

```mermaid
sequenceDiagram
    participant R as Requester
    participant DB as Database
    participant E as Email Service
    participant X as External Approver
    participant API as /api/approve

    R->>DB: createApprovalRequestAction()
    DB->>DB: Generate magic_token + expiry
    DB->>E: sendApprovalRequestEmail()
    E->>X: Email with magic link
    X->>X: Click link: /approve?token={uuid}
    X->>DB: Validate token (invoice_approval_requests lookup by magic_token)
    DB-->>X: Invoice details + approval form
    X->>API: POST /api/approve (approve/reject)
    API->>DB: process_approval_response(token)
    DB->>DB: Create audit trail entry
    DB->>R: Notification: "Response received"
    API-->>X: Confirmation page
```

## Magic Link System

External approvers (people not logged into Trizel) receive approval requests via email with a magic link. No login is required.

### Token Generation

When `create_approval_request()` detects a non-team-member email:
1. Generates a UUID magic token
2. Sets expiry based on account settings (`approval_link_validity_hours`, default 48 hours)
3. Stores in `invoice_approval_requests.magic_token` and `invoice_approval_tokens`

### Email Notification

**Service:** `ApprovalEmailService` in `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts`

**Method:** `sendApprovalRequestEmail()`

Uses the email template: `renderInvoiceApprovalEmail()` from `@kit/email-templates`

The email contains:
- Invoice summary (vendor, amount, date)
- Approval context message from requester
- Magic link button: `/approve?token={uuid}`
- Expiry notice

### External Approval Page

**Route:** `/approve?token={magic_token}`

**Page:** `apps/web/app/approve/page.tsx`

This is a public route (no authentication required). The page:

1. Extracts `token` from URL query params
2. Looks the token up in `invoice_approval_requests` (the old `debug_approval_request()` RPC was removed, TRZ-315)
3. Checks:
   - Token exists and matches a pending request
   - Token has not expired (`token_expires_at > now()`)
   - Request has not already been responded to
4. If valid: renders the approval form with invoice details
5. If invalid/expired: shows appropriate error message

**Approval Form:** `apps/web/app/approve/_components/approval-response-form.tsx`

Displays:
- Invoice reference and amount
- Vendor name
- Approval context from requester
- Approve / Reject buttons
- Optional comments field

### API Endpoint

**Route:** `POST /api/approve`

**File:** `apps/web/app/api/approve/route.ts`

Request body:
```json
{
  "approval_id": "uuid",
  "approved": true,
  "response_notes": "Looks good, approved.",
  "magic_token": "uuid"
}
```

Processing:
1. Validates request body
2. Calls `process_approval_response()` RPC with the magic token
3. The RPC function validates the token matches the approval request
4. Updates status, creates audit entry, notifies requester
5. Returns success/failure response

### Security Considerations

| Concern | Mitigation |
|---------|------------|
| Token guessing | UUID v4 tokens (122 bits of entropy) |
| Token expiry | Configurable 1-168 hours (default 48h) |
| Token reuse | `used_at` tracked, single-use enforcement |
| Request tampering | Token validated server-side via RPC |
| Information exposure | Only shows invoice summary, not full details |
| RLS bypass | `invoice_approval_tokens` has public SELECT for token validation |

### What Happens if External Approver Doesn't Respond

1. Token expires after configured hours (default 48)
2. Approval request status remains 'pending'
3. Requester can:
   - View pending status on the invoice detail page
   - Cancel the expired request
   - Send a new approval request
4. No automatic follow-up emails (manual re-request required)

## Key File References

| Purpose | File Path |
|---------|-----------|
| Public approval page | `apps/web/app/approve/page.tsx` |
| Approval response form | `apps/web/app/approve/_components/approval-response-form.tsx` |
| API endpoint | `apps/web/app/api/approve/route.ts` |
| Email service | `apps/web/app/home/[account]/invoices/_lib/server/approval-email.service.ts` |
| Email template | `@kit/email-templates` (renderInvoiceApprovalEmail) |
