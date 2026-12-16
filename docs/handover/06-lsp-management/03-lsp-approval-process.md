# LSP Approval Process

> **Removed by TRZ-528 (24 Nov 2026):** `admin/applications` and the `/api/admin/applications/{shipper,lsp}` routes no longer exist; applications are reviewed at `admin/account-applications` (`docs/business/07-admin-master-data.md`).

## Overview

LSPs go through a two-stage approval process:

1. **Application Review** - Platform admins review and approve the LSP account application
2. **Profile Verification** - LSP profile details are verified (ongoing)

## LSP Application Flow

```mermaid
flowchart TD
    A[User creates LSP account] --> B[lsp_account_applications record created]
    B --> C[Status: submitted]
    C --> D[Admin reviews in /admin/applications]
    D --> E{Admin Decision}
    E -->|Approve| F[Status: approved]
    E -->|Reject| G[Status: rejected]
    F --> H[Subscription activated]
    H --> I[LSP can access platform features]
    G --> J[LSP notified of rejection]

    style F fill:#4ade80
    style G fill:#f87171
```

## LSP Account Applications

### Table: `lsp_account_applications`

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| applicant_user_id | uuid | User who created the LSP |
| company_name | text | Company name from application |
| company_email | text | Contact email |
| created_lsp_account_id | uuid | The LSP account that was created |
| requested_pricing_tier_id | uuid | Selected pricing plan |
| status | text | submitted, approved, rejected, pending_review |
| reviewed_by | uuid | Admin who reviewed |
| review_notes | text | Admin notes |
| created_at | timestamptz | Application date |

### Admin Review Interface

**Route:** `/admin/applications`

**Component:** `apps/web/app/admin/applications/_components/lsp-applications-list.tsx`

Platform super admins can:
- View all pending LSP applications
- See company details and requested plan
- Approve or reject with notes
- Approval triggers subscription activation

## Profile Verification

### Verification Status

The `lsp_profiles.verification_status` field tracks ongoing verification:

| Status | Description |
|--------|-------------|
| `pending` | Profile submitted, not yet reviewed |
| `under_review` | Admin is reviewing |
| `verified` | Profile verified by admin |
| `rejected` | Verification failed |

### Verification Fields

| Field | Description |
|-------|-------------|
| verification_status | Current status |
| verified_by | Admin user ID |
| verification_notes | Admin comments |

## What Can LSPs Do Before/After Approval?

### Before Application Approval

| Feature | Access |
|---------|--------|
| Complete onboarding wizard | Yes |
| View dashboard | Limited |
| Submit rate cards | No |
| Accept vendor invitations | No |
| Access platform features | No |

### After Application Approval

| Feature | Access |
|---------|--------|
| Full platform access | Yes |
| Submit rate cards | Yes |
| Accept vendor invitations | Yes |
| Manage customers | Yes |
| View invoices (as vendor) | Yes |

### After Profile Verification

Profile verification is separate from application approval. It adds a "verified" badge and may unlock additional features like:
- Higher rate card limits
- Priority in vendor listings
- Access to premium features

## Subscription Flow

When an LSP application is approved:

1. Admin approves in `/admin/applications`
2. `subscription_requests` record is processed
3. Subscription activated based on selected pricing tier
4. LSP billing config: `apps/web/config/billing-lsp.config.ts`
5. Uses `manual` billing provider with `subscription_requests` approval flow

## Key File References

| Purpose | File Path |
|---------|-----------|
| Admin applications list | `apps/web/app/admin/applications/_components/lsp-applications-list.tsx` |
| LSP profiles migration | `apps/web/supabase/migrations/20250712000000_lsp_profiles.sql` |
| Account creation with application | `apps/web/supabase/migrations/20250712003000_enable_vendor_lsp_account_creation.sql` |
| LSP billing config | `apps/web/config/billing-lsp.config.ts` |
| LSP permissions | `apps/web/supabase/migrations/20250801223413_grant_lsp_account_permissions.sql` |
