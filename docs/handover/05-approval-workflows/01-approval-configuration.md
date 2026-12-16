# Multi-Level Approval Configuration

## Database Schema

### Invoice Approval Tables

**`invoice_approval_requests`** - Core table for invoice approval workflow.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| invoice_id | uuid | FK to invoices |
| account_id | uuid | FK to accounts |
| requested_by | uuid | FK to auth.users |
| approver_email | text | Email of approver |
| approver_user_id | uuid | FK to auth.users (NULL for external) |
| is_team_member | boolean | Whether approver is internal |
| approval_type | text | Type of approval requested |
| approval_context | text | Context/message for approver |
| status | text | 'pending', 'approved', 'rejected', 'expired', 'cancelled' |
| responded_at | timestamptz | When approver responded |
| response_notes | text | Approver's comments |
| magic_token | uuid | Token for external magic link |
| token_expires_at | timestamptz | Magic link expiry |

- Migration: `apps/web/supabase/migrations/20250628120000_invoice_approval_system.sql`

**`invoice_approval_audit`** - Full audit trail for all approval actions.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| invoice_id | uuid | FK to invoices |
| account_id | uuid | FK to accounts |
| action | text | Action performed |
| action_by | uuid | Who performed it |
| action_at | timestamptz | When |
| previous_status | text | Status before action |
| new_status | text | Status after action |
| comments | text | Action comments |
| metadata | jsonb | Additional context |
| ip_address | text | For external approvals |
| user_agent | text | For external approvals |

- Migration: `apps/web/supabase/migrations/20250629000000_consolidated_invoice_approval_system.sql`

**`invoice_approval_tokens`** - Magic link token management.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| invoice_id | uuid | FK to invoices |
| account_id | uuid | FK to accounts |
| token | uuid | Unique magic link token |
| approver_email | text | Target email |
| expires_at | timestamptz | Token expiry (configurable) |
| used_at | timestamptz | When token was used |
| used_by | text | Who used it |

### Rate Card Approval Tables

**`rate_card_approvals`** - Sequential multi-approver workflow.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| rate_card_id | uuid | FK to rate_cards |
| approval_token | uuid | Magic link token |
| approver_email | text | Approver's email |
| approver_name | text | Display name |
| approval_role | text | Role in approval chain |
| approval_sequence | int | Order in chain (1, 2, 3...) |
| is_final_approver | boolean | Last approver in chain |
| approval_status | text | 'pending', 'approved', 'rejected' |
| approved_at | timestamptz | When approved |
| comments | text | Approver comments |

- Schema: `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`

**`rate_card_comments`** - Communication during approval.

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| rate_card_id | uuid | FK to rate_cards |
| account_id | uuid | FK to accounts |
| user_id | uuid | FK to auth.users |
| user_name | text | Display name |
| user_email | text | Email |
| comment_text | text | The comment |
| comment_type | text | 'general', 'revision_request', 'approval', 'rejection' |
| is_internal | boolean | Hidden from external parties |

## Approval Settings

Approval configuration is stored per-account in `accounts.settings` (JSONB):

```json
{
  "approval_link_validity_hours": 48
}
```

- Configurable range: 1-168 hours (default: 48)
- UI: `apps/web/app/home/[account]/settings/_components/approval-settings.tsx`
- Action: `updateApprovalSettingsAction()` in `apps/web/app/home/[account]/settings/_lib/server/settings-actions.ts`

## Permission Requirements

| Action | Required Permission |
|--------|-------------------|
| Create approval request | `invoices.process` |
| Approve/reject invoices | `invoices.approve` |
| Update approval settings | `settings.manage` |
| Submit rate card for approval | `rate_cards.manage` |

## RLS Policies

**invoice_approval_requests:**
- SELECT: Account members OR matching approver_email
- INSERT: Users with `invoices.process` permission
- UPDATE: Approvers updating their own requests

**invoice_approval_audit:**
- SELECT: Account members only
- INSERT: Users with `settings.manage` permission

**invoice_approval_tokens:**
- SELECT: Public (allows anonymous token validation for magic links)

**rate_card_approvals:**
- SELECT: Approvers via email match OR vendors/shippers with rate card access

**rate_card_comments:**
- SELECT/INSERT: Users with access to the rate card
