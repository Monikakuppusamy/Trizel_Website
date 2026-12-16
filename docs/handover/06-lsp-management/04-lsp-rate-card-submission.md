# LSP Rate Card Submission

## Overview

LSPs submit rate cards containing lane pairs (origin-destination routes) with associated charges. These go through an approval workflow before becoming available to assigned customers.

## Submission Flow

```mermaid
flowchart TD
    A[LSP logs into account] --> B[Navigate to Rate Cards]
    B --> C[Create / Upload rate card]
    C --> D[Rate card in 'draft' status]
    D --> E[Add lane pairs and charges]
    E --> F[Submit for approval]
    F --> G[Configure approval chain]
    G --> H[Rate card status: 'submitted']
    H --> I[Approvers notified in sequence]
    I --> J{All approved?}
    J -->|Yes| K[Status: 'approved']
    J -->|No - Rejected| L[Status: 'rejected']
    K --> M[Rate card active for customers]
    L --> N[LSP can revise and resubmit]
    N --> D

    style K fill:#4ade80
    style L fill:#f87171
```

## Rate Card Structure

### Core Table: `rate_cards`

| Column | Description |
|--------|-------------|
| id | Primary key (internal UUID) |
| rate_card_id | Human-readable identifier |
| rate_card_name | Display name |
| vendor_account_id | FK to LSP account |
| vendor_name | Cached vendor name |
| base_currency | Base currency for comparison |
| effective_from | Validity start date |
| effective_to | Validity end date (NULL = no expiry) |
| approval_status | draft, submitted, pending_approval, approved, rejected |
| approved_at | When approved |
| is_active | Soft delete flag |

### Lane Pairs: `rate_card_lane_pairs`

| Column | Description |
|--------|-------------|
| rate_card_id | FK to rate_cards |
| origin_location_code | Origin location |
| port_of_loading_code | Port of loading |
| port_of_discharge_code | Port of discharge |
| delivery_location_code | Delivery location |
| container_type_id | Container type reference |
| container_size_id | Container size reference |
| transport_mode_id | Sea, Air, Road, Rail |
| service_type_id | FCL, LCL, Express, etc. |

### Charges: `rate_card_charges`

| Column | Description |
|--------|-------------|
| lane_pair_id | FK to rate_card_lane_pairs |
| charge_code_id | FK to charge_codes |
| charge_amount | Amount in charge currency |
| charge_currency | Currency of the charge |
| charge_segment | Origin, Freight, Destination |
| base_currency_amount | Converted to base currency |
| exchange_rate_to_base | Rate used for conversion |

## Can LSPs Edit Submitted Rate Cards?

| Status | Can Edit? | Notes |
|--------|-----------|-------|
| draft | Yes | Full editing allowed |
| submitted | No | Must be rejected first or withdrawn |
| pending_approval | No | In approval chain |
| approved | Limited | Editing triggers re-approval (via trigger in `20250708210000_rate_card_update_approval_trigger.sql`) |
| rejected | Yes | Reverts to draft for editing |

## LSP View of Approval Status

### Vendor Dashboard

**Component:** `apps/web/app/home/[account]/_components/vendor-dashboard-client.tsx`

Shows:
- Total rate cards count
- Active (approved) rate cards
- Pending approval count
- Expired rate cards
- Recent submissions timeline

### Rate Card Detail Page

LSPs can see:
- Current approval status
- Approval chain progress (which approvers have responded)
- Comments from approvers
- Rejection reasons (if rejected)

**Approval history:** `apps/web/app/home/[account]/rate-cards/_components/rate-card-approval-history.tsx`

## LSP Notifications

LSPs receive notifications for:

| Event | Notification |
|-------|-------------|
| Rate card approved | In-app + email |
| Rate card rejected | In-app + email with rejection reason |
| Revision requested | In-app + email with comments |
| Customer assigned | In-app notification |
| Invitation received | Email with acceptance link |

## Customer Assignment

After approval, rate cards are assigned to specific customers:

**Table:** `rate_card_customer_assignments`

| Column | Description |
|--------|-------------|
| rate_card_id | FK to rate_cards |
| customer_account_id | FK to accounts (shipper) |
| is_active | Assignment active flag |

Only assigned customers can see the rate card in their Rate Comparison views.

## Auto-Rejection of Expired Rate Cards

Rate cards past their `effective_to` date are automatically handled:

1. **Cron job:** `apps/web/app/api/cron/auto-reject-expired-rates/route.ts`
2. Runs daily, rejects pending/submitted rate cards past expiry
3. Approved-but-expired cards are filtered from Rate Comparison queries (not rejected, just hidden)

## Key File References

| Purpose | File Path |
|---------|-----------|
| LSP rate card actions | `apps/web/app/home/[account]/rate-cards/_lib/server/lsp-rate-card-actions.ts` |
| Submit for approval dialog | `apps/web/app/home/[account]/rate-cards/_components/submit-for-approval-dialog.tsx` |
| Approval workflow schema | `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql` |
| Re-approval trigger | `apps/web/supabase/migrations/20250708210000_rate_card_update_approval_trigger.sql` |
| Vendor dashboard | `apps/web/app/home/[account]/_components/vendor-dashboard-client.tsx` |
| Approval history | `apps/web/app/home/[account]/rate-cards/_components/rate-card-approval-history.tsx` |
| Rate comparison (filtering) | `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-comparison.ts` |
| Auto-reject cron | `apps/web/app/api/cron/auto-reject-expired-rates/route.ts` |
| LSP lane pair permissions | `apps/web/supabase/migrations/20250803135500_add_lsp_lane_pair_permissions.sql` |

## Dashboard Role Detection

The team account home page determines which dashboard to show based on the user's role:

```
apps/web/app/home/[account]/page.tsx
  -> checkIsVendor()   -> VendorDashboard
  -> checkIsCustomer() -> CustomerDashboard
  -> checkIsPartner()  -> PartnerDashboard
  -> default           -> FreightDashboard (shipper)
```

**Check functions:**
- `apps/web/app/home/[account]/_lib/server/check-vendor-status.ts`
- `apps/web/app/home/[account]/_lib/server/check-customer-status.ts`
- `apps/web/app/home/[account]/_lib/server/check-partner-status.ts`
