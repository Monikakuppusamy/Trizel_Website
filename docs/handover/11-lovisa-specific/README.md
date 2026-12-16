# Section 11: Lovisa-Specific

## Overview

Lovisa is Trizel's first paying customer, with a go-live target of **May 1, 2026**. Lovisa is a global fashion jewellery retailer that operates as a shipper, using CEVA FREIGHT AUSTRALIA PTY LTD as their LSP (Logistics Service Provider).

## Account Details

| Property | Value |
|----------|-------|
| Account Name | Lovisa corp |
| Account Type | `shipper` |
| Connected LSP | CEVA FREIGHT AUSTRALIA PTY LTD |
| LSP Account ID | `b54c1ae3-af69-477d-a9ae-c87926e17ca6` |
| Billing Provider | `manual` (subscription_requests approval flow) |

## Relationship Structure

```
Lovisa corp (shipper)
  |
  |--- customer_relationship ---> CEVA FREIGHT AUSTRALIA PTY LTD (LSP)
  |
  |--- vendor_relationship <---- CEVA FREIGHT AUSTRALIA PTY LTD (LSP)
```

Lovisa accesses the CEVA account as a customer (with `customer` role, hierarchy level 24) to view rate cards, invoices, and analytics. CEVA appears on Lovisa's account as a vendor.

## Subscription Model

Lovisa uses the **manual billing provider** with the subscription request approval flow:

1. Super admin creates the Lovisa account via `/admin/accounts/create`
2. A pricing tier is assigned during account creation (auto-approved subscription request)
3. The subscription is tracked in the `subscription_requests` table with status `approved`
4. Access is validated by the `check_subscription_access` RPC in middleware

There is no Stripe integration for Lovisa -- billing is handled manually/offline.

## Onboarding Flow

### Step 1: Account Creation

Super admin (Nagi) creates the Lovisa account:
- Navigate to `/admin/accounts/create`
- Fill in: account name "Lovisa corp", type "shipper", primary contact email
- Optionally select a pricing tier
- Submit creates the account + sends invitation email

### Step 2: Invitation & Claim

- Lovisa's primary contact receives a business invitation email
- Clicks the link, which routes through `/auth/verify-email` (client-side token verification)
- After verification, redirected to `/claim-business/[token]`
- Claims ownership of the account via `claim_business_account_ownership` RPC
- Sets their password if needed

### Step 3: LSP Connection

- CEVA FREIGHT AUSTRALIA invites Lovisa as a customer (or the relationship is established by the admin)
- The `sync_vendor_to_customer_relationship` trigger ensures bidirectional visibility
- Lovisa can now see CEVA's rate cards, invoices, and shared data

### Step 4: Dashboard Access

Once onboarded, Lovisa users access:
- Their own shipper dashboard at `/home/lovisa-corp` (FreightDashboard)
- CEVA's workspace as a customer at `/home/ceva-freight-australia-pty-ltd` (CustomerDashboard)

## Custom CSV Templates

Lovisa has specific rate card formats that are supported through custom CSV templates. These templates are stored in the repository and handle Lovisa's particular data structure for rate card imports.

**Location:** Rate card upload components in `apps/web/app/home/[account]/rate-cards/upload/`

The upload system supports multiple CSV formats and can parse Lovisa-specific column mappings for freight rates, surcharges, and service-level data.

## Balance Feature

A balance/credit tracking feature has been requested by Lovisa. Requirements have been gathered but implementation has not yet started. This feature would track:
- Credit balances against invoiced amounts
- Payment reconciliation
- Outstanding balance reporting

This is a future feature and should not block the May 1 go-live.

## Key Contacts

| Name | Role | Context |
|------|------|---------|
| Tyrone | Lovisa stakeholder | Primary business contact |
| Chris | Lovisa stakeholder | Operational contact |
| Nagi | Trizel admin | Super admin managing the platform |

## Known Issues and Considerations

### Rate Card Dropdown

Lovisa users need to see rate cards relevant to their account in dropdown selectors. This requires:
- A `customer_relationships` record linking Lovisa to CEVA
- The `lsp_customers_view` to include Lovisa
- Rate cards to be assigned/shared with Lovisa's account

If rate cards are not showing in dropdowns, check:
1. `customer_relationships` table has the correct LSP-to-shipper link
2. Rate cards have the correct `customer_account_id` or are marked as shared

### Shipper-to-Shipper Invite Guard

There was a bug where shipper accounts could accidentally invite other shipper accounts. The fix (in `91e2c62d`) ensures the guard checks `primary_owner_user_id` rather than just membership to determine if the invited user owns a shipper account.

### Vendor-Customer Sync

The `sync_vendor_to_customer_relationship` trigger automatically creates customer relationships when vendor relationships are established. A fix for `customer_code` collisions was applied in `20260331100355_fix_customer_code_collision_in_sync_trigger.sql`.

## Timeline

| Milestone | Target Date | Status |
|-----------|-------------|--------|
| Account creation | Completed | Done |
| Onboarding flow | Completed | Done |
| Rate card upload | Completed | Done |
| Invoice processing | In progress | Active development |
| Balance feature | TBD | Requirements gathered |
| Go-live | May 1, 2026 | Target |

## Key Files

| Purpose | Path |
|---------|------|
| Admin account creation | `apps/web/app/api/admin/accounts/create/route.ts` |
| Claim business flow | `apps/web/app/claim-business/[token]/page.tsx` |
| Customer dashboard | `apps/web/app/home/[account]/_components/customer-dashboard.tsx` |
| Rate card upload | `apps/web/app/home/[account]/rate-cards/upload/page.tsx` |
| Subscription check | `apps/web/proxy.ts` (checkSubscriptionAccessMiddleware) |
| Vendor-customer sync | `apps/web/supabase/migrations/20260331000001_sync_vendor_to_customer_relationship.sql` |
