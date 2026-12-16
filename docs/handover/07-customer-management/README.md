# Section 07: Customer (Shipper) Management

## Overview

In Trizel, "customers" are shipper companies that consume services from LSP (Logistics Service Provider) accounts. A customer accesses the LSP's workspace with restricted permissions, seeing only dashboards, rate cards, shipments, and analytics relevant to their relationship.

## Customer Role Definition

The `customer` role is defined in the database at **hierarchy level 24** -- the lowest authority level in the system. It was added in migration `20250109000002_add_customer_role.sql`.

**Permissions granted to the customer role:**

| Permission        | Description                                   |
|-------------------|-----------------------------------------------|
| `rate_cards.view` | View rate cards assigned to them by the LSP   |
| `invoices.view`   | View invoices related to their shipments      |
| `analytics.view`  | View analytics dashboards for their data      |

The customer role is intentionally restrictive -- customers cannot manage rate cards, invite members, change settings, or perform any write operations on the LSP account.

**Key file:** `apps/web/supabase/migrations/20250109000002_add_customer_role.sql`

## Customer Invitation Flow

The LSP invites a shipper to become their customer through the following steps:

### 1. LSP User Initiates Invitation

The LSP user opens the Customers section and clicks "Invite Customer." This triggers `inviteCustomerAction` in:

```
apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts
```

The action:
- Validates the current user has `invites.manage` permission on the LSP account
- Checks the account is type `lsp` (feature only available for LSP accounts)
- Checks for existing pending invitations to avoid duplicates
- Checks for cross-invitations (whether the shipper already invited this LSP as a vendor)
- Creates a record in the `customer_invitations` table
- Also creates a standard team invitation for the `customer` role
- Sends a customer invitation email with a `/join` link

### 2. Schema: InviteCustomerSchema

```typescript
const InviteCustomerSchema = z.object({
  accountSlug: z.string(),
  email: z.string().email(),
  customerName: z.string(),
  message: z.string().optional(),
});
```

### 3. Invitation Email

The email is rendered by `renderCustomerInviteEmail` from `@kit/email-templates` and sent via the configured mailer. The link format is:

```
{SITE_URL}/join?invite_token={token}
```

### 4. Customer Accepts Invitation

The customer clicks the link, signs in (or creates an account), and accepts the invitation. This creates an `accounts_memberships` record with `account_role = 'customer'` linking the shipper user to the LSP account.

## Received Invitations Flow

Shippers can also discover and accept invitations through the "Received" tab in their own workspace.

**Key file:** `apps/web/app/home/[account]/customers/_lib/server/received-customer-invitation-actions.ts`

### Actions Available

| Action | Schema | Description |
|--------|--------|-------------|
| `getReceivedCustomerInvitations` | `{ accountId: uuid }` | Fetch pending invitations sent to this shipper |
| `acceptReceivedCustomerInvitation` | `{ invitationId: uuid, acceptingAccountId: uuid }` | Accept an invitation, creating the relationship |
| `declineReceivedCustomerInvitation` | `{ invitationId: uuid }` | Decline an invitation |

The accept action calls the RPC `accept_received_customer_invitation`, which:
- Creates the customer relationship between LSP and shipper
- Creates the `accounts_memberships` entry with `customer` role
- Returns `{ success, lsp_name, relationship_id, message }`

### ReceivedCustomerInvitation Type

```typescript
type ReceivedCustomerInvitation = {
  id: string;
  lsp_account_id: string;
  customer_email: string;
  customer_name: string;
  invitation_message: string | null;
  invitation_token: string;
  created_at: string;
  expires_at: string;
  lsp_name: string;
  lsp_email: string | null;
  lsp_picture_url: string | null;
  lsp_slug: string | null;
};
```

## Customer Dashboard

When a customer user navigates to `/home/[account]` (where `[account]` is the LSP slug), the page detects their role and renders `CustomerDashboard` instead of the standard `FreightDashboard`.

**Detection logic in:** `apps/web/app/home/[account]/page.tsx`

```typescript
const [isVendor, isCustomer, isPartner] = await Promise.all([
  checkIsVendor(user.id, workspace.account.id),
  checkIsCustomer(user.id, workspace.account.id),
  checkIsPartner(user.id, workspace.account.id)
]);

if (isPartner) DashboardComponent = PartnerDashboard;
else if (isCustomer && workspace.account.account_type === 'lsp') DashboardComponent = CustomerDashboard;
else if (isVendor) DashboardComponent = VendorDashboard;
else DashboardComponent = FreightDashboard;
```

**Customer status check:** `apps/web/app/home/[account]/_lib/server/check-customer-status.ts`

This function queries `accounts_memberships` for the user/account pair and returns `true` if `account_role === 'customer'`.

**Dashboard components:**
- Server component: `apps/web/app/home/[account]/_components/customer-dashboard.tsx`
- Client component: `apps/web/app/home/[account]/_components/customer-dashboard-client.tsx`

The customer dashboard shows:
- Rate cards assigned to this customer by the LSP
- Rate card statistics (active, expiring, total)
- Recent activity feed
- LSP information
- Link to the shipper's own account (if they have one)

## Customer Onboarding

### Path 1: Business Account Creation by Super Admin

1. Super admin creates a shipper account via `/admin/accounts/create`
2. API endpoint: `POST /api/admin/accounts/create` calls `create_account_for_business` RPC
3. An invitation email is sent to the primary contact
4. Contact clicks the email link, lands on `/auth/verify-email` (client-side verification to avoid email pre-fetcher consuming the token)
5. After verification, redirected to `/claim-business/[token]`
6. The `claimBusinessAccountAction` calls `claim_business_account_ownership` RPC to transfer ownership

**Key files:**
- `apps/web/app/api/admin/accounts/create/route.ts`
- `apps/web/app/claim-business/_lib/server/server-actions.ts`
- `apps/web/app/claim-business/[token]/page.tsx`
- `apps/web/app/auth/verify-email/page.tsx`

### Path 2: LSP Invites Existing Shipper

1. LSP invites customer via `inviteCustomerAction`
2. Shipper user accepts through the `/join` link or "Received Invitations" tab
3. Membership is created with `customer` role on the LSP account

### Password Setup

For admin-created accounts, the user may need to set a password after claiming. The verify-email page handles the redirect chain:

```
Email link -> /auth/verify-email?token_hash=xxx&next=/claim-business/xxx
  -> verifyOtp client-side
  -> redirect to /claim-business/[token]
  -> claim ownership
  -> redirect to /update-password or /home/[slug]
```

## Cross-Invitation Detection

The `inviteCustomerAction` includes logic to detect cross-invitations: if the shipper has already invited this LSP as a vendor, the system can detect and handle this scenario to avoid conflicting relationships.

## Vendor-to-Customer Sync

When a vendor relationship is created, a database trigger (`sync_vendor_to_customer_relationship`) automatically creates a corresponding customer relationship. This ensures bidirectional visibility.

**Key migrations:**
- `20260331000001_sync_vendor_to_customer_relationship.sql`
- `20260331100355_fix_customer_code_collision_in_sync_trigger.sql`

Caution: the sync trigger has had issues with `customer_code` collisions -- if the auto-generated customer code already exists, the trigger must handle this gracefully (the fix migration addresses this).

## Key Files Summary

| Purpose | Path |
|---------|------|
| Customer invitation action | `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts` |
| Received invitations action | `apps/web/app/home/[account]/customers/_lib/server/received-customer-invitation-actions.ts` |
| Customer status check | `apps/web/app/home/[account]/_lib/server/check-customer-status.ts` |
| Customer dashboard (server) | `apps/web/app/home/[account]/_components/customer-dashboard.tsx` |
| Customer dashboard (client) | `apps/web/app/home/[account]/_components/customer-dashboard-client.tsx` |
| Claim business flow | `apps/web/app/claim-business/_lib/server/server-actions.ts` |
| Customer role migration | `apps/web/supabase/migrations/20250109000002_add_customer_role.sql` |
| Customer relationships | `apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql` |
| Vendor-to-customer sync | `apps/web/supabase/migrations/20260331000001_sync_vendor_to_customer_relationship.sql` |
