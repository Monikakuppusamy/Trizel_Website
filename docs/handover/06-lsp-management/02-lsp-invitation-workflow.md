# LSP Invitation Workflow

## Two-Way Invitation System

Trizel supports invitations in both directions:

| Direction | Table | Who Invites | Who Accepts |
|-----------|-------|-------------|-------------|
| Shipper invites LSP as vendor | `vendor_invitations` | Shipper account | LSP/Vendor account |
| LSP invites shipper as customer | `customer_invitations` | LSP account | Shipper/Customer account |

## Shipper -> LSP (Vendor Invitation)

### Flow Diagram

```mermaid
sequenceDiagram
    participant S as Shipper
    participant DB as Database
    participant E as Email Service
    participant V as Vendor/LSP

    S->>DB: inviteVendorAction()
    DB->>DB: Create vendor_invitations record
    DB->>E: sendVendorInvitationEmail()
    E->>V: Email with invitation link
    V->>V: Click link: /vendor-onboarding?token={token}

    alt Not logged in
        V->>V: Sign up / Create LSP account first
        V->>V: Return to invitation link
    end

    alt Logged in with shipper account
        V->>V: Error: must use LSP account
    end

    alt Logged in with LSP account
        V->>DB: completeVendorOnboardingAction()
        DB->>DB: Accept invitation
        DB->>DB: Create vendor_relationships record
        DB->>DB: Create membership (vendor role)
        DB->>S: Notification: vendor joined
    end
```

### Invitation UI

**Dialog:** `apps/web/app/home/[account]/vendors/_components/invite-vendor-dialog.tsx`

Fields:
- Vendor email (required)
- Vendor company name
- Custom invitation message

### Server Action

**Action:** `inviteVendorAction()` in `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions.ts`

Creates:
1. `vendor_invitations` record with unique token
2. Sends invitation email

### Email Service

**File:** `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts`

Email contains:
- Shipper company name
- Invitation message
- Acceptance link: `/vendor-onboarding?token={invitation_token}`
- 30-day expiry

### Vendor Onboarding (Acceptance)

**Route:** `/vendor-onboarding?token={token}`

**Flow Component:** `apps/web/app/(auth)/vendor-onboarding/_components/vendor-onboarding-flow.tsx`

**Form Component:** `apps/web/app/(auth)/vendor-onboarding/_components/vendor-onboarding-form.tsx`

Logic:
1. Validate invitation token
2. Check if user is logged in
3. If not logged in: prompt to sign in or create LSP account
4. If logged in with shipper account: show error
5. If logged in with LSP account: show onboarding form
6. On completion: call `completeVendorOnboardingAction()`

**Action:** `completeVendorOnboardingAction()` in `apps/web/app/(auth)/vendor-onboarding/_lib/server/vendor-onboarding-actions.ts`

### Auto-Relationship Creation

**Trigger:** `create_vendor_relationship_on_membership` in `apps/web/supabase/migrations/20250108142000_vendor_team_invitation_hook.sql`

When a vendor joins via invitation, a `vendor_relationships` record is automatically created linking the shipper and vendor accounts.

**Database Function:** `accept_vendor_invitation(invitation_token, vendor_account_id)`

## LSP -> Shipper (Customer Invitation)

### Invitation UI

**Dialog:** `apps/web/app/home/[account]/customers/_components/invite-customer-dialog.tsx`

### Database

**Table:** `customer_invitations`

**Relationships Table:** `customer_relationships`

| Column | Type | Description |
|--------|------|-------------|
| lsp_account_id | uuid | The LSP sending the invitation |
| customer_account_id | uuid | The shipper/customer accepting |
| customer_code | text | Auto-generated unique code |
| customer_name | text | Customer display name |
| customer_status | text | active, inactive, suspended |
| customer_category | text | Category classification |
| customer_tier | text | Service tier |

**Customer code generation:** `generate_customer_code(lsp_id)` RPC function

**Migration:** `apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql`

## Vendor Relationships Table

```sql
vendor_relationships (
  id uuid,
  shipper_account_id uuid,       -- The shipper
  vendor_account_id uuid,        -- The LSP/vendor
  vendor_code text,              -- Unique code
  vendor_name text,              -- Display name
  vendor_status text,            -- active, inactive, suspended
  vendor_category text,          -- Category classification
  vendor_tier text,              -- bronze, silver, gold, platinum
  performance_score numeric,     -- Overall score
  on_time_delivery_rate numeric, -- KPI
  damage_rate numeric,           -- KPI
  billing_accuracy_rate numeric, -- KPI
  payment_terms text,            -- Payment terms
  currency_code text,            -- Preferred currency
  vendor_data jsonb              -- Additional data
)
```

**Migration:** `apps/web/supabase/migrations/20250108121001_vendor_management_system.sql`

## Vendor Role

**Migration:** `apps/web/supabase/migrations/20250108150000_add_vendor_role.sql`

| Property | Value |
|----------|-------|
| Role name | `vendor` |
| Hierarchy level | 10 (lowest) |
| Default permission | `settings.manage` |

The vendor role is assigned when an LSP user joins a shipper's account as a vendor member. It provides limited access compared to owner/admin/member roles.

## Key File References

| Purpose | File Path |
|---------|-----------|
| Vendor invite dialog | `apps/web/app/home/[account]/vendors/_components/invite-vendor-dialog.tsx` |
| Vendor actions | `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions.ts` |
| Vendor invitation email | `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` |
| Vendor onboarding flow | `apps/web/app/(auth)/vendor-onboarding/_components/vendor-onboarding-flow.tsx` |
| Vendor onboarding form | `apps/web/app/(auth)/vendor-onboarding/_components/vendor-onboarding-form.tsx` |
| Vendor onboarding actions | `apps/web/app/(auth)/vendor-onboarding/_lib/server/vendor-onboarding-actions.ts` |
| Auto-relationship trigger | `apps/web/supabase/migrations/20250108142000_vendor_team_invitation_hook.sql` |
| Customer invite dialog | `apps/web/app/home/[account]/customers/_components/invite-customer-dialog.tsx` |
| Vendor management migration | `apps/web/supabase/migrations/20250108121001_vendor_management_system.sql` |
| Customer relationships | `apps/web/supabase/migrations/20250719000001_create_customer_relationships.sql` |
