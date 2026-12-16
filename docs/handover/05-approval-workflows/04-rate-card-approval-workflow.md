# Rate Card Approval Workflow

## Overview

Rate cards use a sequential multi-approver workflow. When a rate card is submitted, it passes through an ordered chain of approvers. Each approver must approve before the next is notified. If any approver rejects, the entire chain stops and the rate card is rejected.

## Flow Diagram

```mermaid
flowchart TD
    A[Rate Card Created / Draft] --> B[Submit for Approval]
    B --> C[Create approval chain]
    C --> D[Notify Approver #1]
    D --> E{Approver #1 Decision}
    E -->|Approve| F{Is Final Approver?}
    E -->|Reject| G[Rate Card Rejected]
    F -->|No| H[Notify Approver #2]
    F -->|Yes| I[Rate Card Approved]
    H --> J{Approver #2 Decision}
    J -->|Approve| K{Is Final Approver?}
    J -->|Reject| G
    K -->|No| L[Notify Next Approver...]
    K -->|Yes| I
    I --> M[Re-queue pending invoices for validation]
    G --> N[Vendor notified, can resubmit]

    style I fill:#4ade80
    style G fill:#f87171
```

## Submission

### UI Component

**Dialog:** `apps/web/app/home/[account]/rate-cards/_components/submit-for-approval-dialog.tsx`

The submission dialog allows:
- Adding approvers with email addresses
- Setting approval sequence (order)
- Designating the final approver
- Adding context/message

### Server Action

**Action:** `submitRateCardForApprovalAction()` in rate card server actions

Calls the database function:

```sql
submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb
  -- jsonb array: [{email, name, role, sequence, is_final}]
)
```

The function:
1. Creates `rate_card_approvals` records for each approver
2. Generates unique `approval_token` per approver
3. Sets `approval_sequence` ordering
4. Marks last as `is_final_approver = true`
5. Updates rate card `approval_status` to `'submitted'`

### Schema

**File:** `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`

## Approval Processing

### Database Function

```sql
process_rate_card_approval(
  p_approval_token uuid,
  p_action text,        -- 'approve' or 'reject'
  p_comments text
)
```

Logic:
1. Validate token matches a pending approval
2. If **rejected**:
   - Set approval status to 'rejected'
   - Set rate card `approval_status` to `'rejected'`
   - Store rejection comments
   - Create `rate_card_comments` entry (type: 'rejection')
3. If **approved** and **not final approver**:
   - Set this approval to 'approved'
   - Notify the next approver in sequence
   - Create `rate_card_comments` entry (type: 'approval')
4. If **approved** and **is final approver**:
   - Set rate card `approval_status` to `'approved'`
   - Set `approved_at` timestamp
   - Trigger post-approval handler

### Retrieval Function

```sql
get_rate_card_for_approval(p_approval_token uuid)
```

Returns rate card details for the approval page, validated via token.

## Approval UI

### Internal Team Approval Page

**Route:** `/home/[account]/rate-cards/[id]/approve`

**File:** `apps/web/app/home/[account]/rate-cards/[id]/approve/page.tsx`

Shows:
- Rate card summary (name, vendor, effective dates)
- Lane pairs with charges
- Approval chain status
- Approve/Reject form with comments

### Token-Based Approval Page

**Route:** `/home/[account]/rate-cards/approve?token={uuid}`

**File:** `apps/web/app/home/[account]/rate-cards/approve/page.tsx`

Validates the approval token and renders the approval form for the specific approver.

## Post-Approval Handler

**File:** `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-handler.ts`

**Function:** `handleRateCardApproval()`

When a rate card is fully approved:
1. Re-queues pending invoices from the same vendor for validation
2. Calls RPC: `queue_invoices_for_validation()`
3. Creates audit trail entries

This ensures that invoices waiting on rate card data get re-processed once the rate card is approved.

## Email Notifications

**Service:** `RateCardApprovalEmailService` in `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts`

Sends emails:
- To approvers in sequence (only the current approver)
- Uses template: `renderRateCardApprovalEmail()`
- Contains magic link for approval

## Re-Approval on Updates

**Migration:** `apps/web/supabase/migrations/20250708210000_rate_card_update_approval_trigger.sql`

If an approved rate card is modified, a trigger can reset the approval status, requiring re-approval through the chain.

## Rate Card Status Flow

```mermaid
stateDiagram-v2
    [*] --> draft: Created/Uploaded
    draft --> submitted: Submit for Approval
    submitted --> approved: All approvers approve
    submitted --> rejected: Any approver rejects
    rejected --> draft: Revise and resubmit
    approved --> draft: Modified (re-approval trigger)

    note right of approved
        Triggers invoice re-validation
    end note
```

## Key File References

| Purpose | File Path |
|---------|-----------|
| Approval schema | `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql` |
| Re-approval trigger | `apps/web/supabase/migrations/20250708210000_rate_card_update_approval_trigger.sql` |
| Submit dialog | `apps/web/app/home/[account]/rate-cards/_components/submit-for-approval-dialog.tsx` |
| Internal approval page | `apps/web/app/home/[account]/rate-cards/[id]/approve/page.tsx` |
| Token approval page | `apps/web/app/home/[account]/rate-cards/approve/page.tsx` |
| Post-approval handler | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-handler.ts` |
| Email service | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-approval-email.service.ts` |
| Approval history UI | `apps/web/app/home/[account]/rate-cards/_components/rate-card-approval-history.tsx` |
