# Section 08: Admin Features

> **Removed by TRZ-528 (24 Nov 2026):** `admin/applications` and the `/api/admin/applications/{shipper,lsp}` routes no longer exist; applications are reviewed at `admin/account-applications` (`docs/business/07-admin-master-data.md`).

## Overview

The super admin section (`/admin/*`) provides platform-wide management capabilities. Only users with the `super-admin` role in their `raw_app_meta_data` can access these pages. Access is enforced at two levels: middleware (proxy.ts) and component-level (`AdminGuard` HOC).

## Admin Access Control

### Middleware Protection

In `apps/web/proxy.ts`, the `adminMiddleware` function intercepts all `/admin` routes:

```typescript
async function adminMiddleware(request: NextRequest, response: NextResponse) {
  if (!request.nextUrl.pathname.startsWith('/admin')) return;

  const { data, error } = await getUser(request, response);
  if (!data?.claims || error) {
    return NextResponse.redirect(new URL(pathsConfig.auth.signIn, request.nextUrl.origin).href);
  }

  const client = createMiddlewareClient(request, response);
  const userIsSuperAdmin = await isSuperAdmin(client);

  if (!userIsSuperAdmin) {
    return NextResponse.redirect(new URL('/404', request.nextUrl.origin).href);
  }
}
```

Non-admin users are redirected to `/404` -- they never see the admin UI.

### Component-Level Protection (AdminGuard)

Every admin page is wrapped with `AdminGuard` from `packages/features/admin/src/components/admin-guard.tsx`:

```typescript
export function AdminGuard<Params extends object>(Component: LayoutOrPageComponent<Params>) {
  return async function AdminGuardServerComponentWrapper(params: Params) {
    const client = getSupabaseServerClient();
    const isUserSuperAdmin = await isSuperAdmin(client);

    if (!isUserSuperAdmin) {
      notFound();
    }

    return <Component {...params} />;
  };
}
```

Usage pattern for all admin pages:

```typescript
function AdminPricingPage() {
  return (
    <>
      <PageHeader title="Pricing Management" />
      <PageBody><PricingTiersManager /></PageBody>
    </>
  );
}

export default AdminGuard(AdminPricingPage);
```

### Super Admin Detection

The `isSuperAdmin` function checks `raw_app_meta_data` on the auth user for a `super-admin` role. This is set directly in the Supabase auth system (not via the roles table).

**Key file:** `packages/features/admin/src/lib/server/utils/is-super-admin.ts`

Database-level enforcement via `public.is_super_admin()` function defined in `apps/web/supabase/schemas/14-super-admin.sql` provides permissive RLS policies so super admins can read all tables.

## Admin Layout

The admin section has its own layout with a dedicated sidebar navigation:

- **Layout:** `apps/web/app/admin/layout.tsx`
- **Sidebar:** `apps/web/app/admin/_components/admin-sidebar.tsx`
- **Mobile nav:** `apps/web/app/admin/_components/mobile-navigation.tsx`

## Account Management

### Listing Accounts

**Route:** `/admin/accounts`
**File:** `apps/web/app/admin/accounts/page.tsx`

Lists all team accounts (LSP and shipper) with their status, subscription state, and member count.

### Viewing Account Details

**Route:** `/admin/accounts/[id]`
**File:** `apps/web/app/admin/accounts/[id]/page.tsx`

Shows detailed account information including:
- Account metadata (name, slug, type, created date)
- Primary owner details
- Team members and roles
- Subscription status
- Usage statistics

### Creating Business Accounts

**Route:** `/admin/accounts/create`
**File:** `apps/web/app/admin/accounts/create/page.tsx`
**Form component:** `apps/web/app/admin/accounts/create/_components/create-business-account-form.tsx`
**API endpoint:** `apps/web/app/api/admin/accounts/create/route.ts`

The create flow:

1. Admin fills in the form with:
   - `accountName` (string, 2-50 chars)
   - `accountType` (enum: `lsp` or `shipper`)
   - `primaryContactEmail` (valid email)
   - `primaryContactName` (optional)
   - `pricingTierId` (optional UUID)

2. API handler (`POST /api/admin/accounts/create`):
   - Validates caller is super admin
   - Calls `create_account_for_business` RPC (creates account + business invitation)
   - If `pricingTierId` is provided, creates an auto-approved `subscription_requests` record
   - Sends invitation email via `renderBusinessInvitationEmail` + mailer
   - If email auth link generation fails, falls back to magic link

3. The invited user receives an email and follows the claim-business flow (see Section 07).

### Resending Invitations

**API endpoint:** `apps/web/app/api/admin/accounts/resend-invitation/route.ts`

Allows re-sending the business invitation email for accounts that haven't been claimed yet.

### Account Billing Management

**Route:** `/admin/accounts/[id]/billing`
**File:** `apps/web/app/admin/accounts/[id]/billing/page.tsx`

Manage billing for a specific account:
- Assign/change pricing tier
- Configure billing cycle (monthly/annual)
- View billing history

**API endpoint:** `apps/web/app/api/admin/accounts/[id]/billing/route.ts`

## Pricing Tier Management

**Route:** `/admin/pricing`
**File:** `apps/web/app/admin/pricing/page.tsx`
**Components:** `apps/web/app/admin/pricing/_components/pricing-tiers-manager.tsx`

Capabilities:
- Create pricing tiers for LSP and Shipper account types
- Set monthly and annual prices
- Define resource limits per tier (e.g., max invoices, max rate cards, max team members)
- Configure overage pricing rules
- Toggle tier availability (active/inactive)

**API endpoints:**
- `apps/web/app/api/admin/pricing-tiers/route.ts` -- CRUD for tiers
- `apps/web/app/api/admin/pricing-tiers/[id]/route.ts` -- Single tier operations
- `apps/web/app/api/admin/pricing-tiers/[id]/limits/route.ts` -- Tier resource limits
- `apps/web/app/api/admin/pricing-tiers/[id]/toggle/route.ts` -- Enable/disable tier
- `apps/web/app/api/admin/pricing-limits/route.ts` -- Limits management
- `apps/web/app/api/admin/overage-rules/route.ts` -- Overage pricing rules

## Subscription Management

**Route:** `/admin/subscription-requests`
**File:** `apps/web/app/admin/subscription-requests/page.tsx`

The platform uses a **manual billing provider** with a subscription request approval flow:
1. Account owner requests a subscription (choosing a pricing tier)
2. Request lands in `/admin/subscription-requests` with status `pending`
3. Super admin reviews and approves or rejects
4. On approval, the subscription becomes active and the account gains access

This avoids integrating with Stripe for the initial launch -- billing is managed manually.

## Account Applications

**Route:** `/admin/account-applications`
**File:** `apps/web/app/admin/account-applications/page.tsx`

Review and manage account applications:
- View submitted applications with documents
- Approve or reject applications
- Review uploaded documents

**Detail view:** `apps/web/app/admin/account-applications/[type]/[id]/page.tsx`
**Components:** `apps/web/app/admin/account-applications/_components/`

Also available at the legacy route:
- **Route:** `/admin/applications`
- **File:** `apps/web/app/admin/applications/page.tsx`

## Master Data Management

### Charge Codes

**Route:** `/admin/charge-codes`
**Key files:**
- `apps/web/app/admin/charge-codes/page.tsx`
- `apps/web/app/admin/charge-codes/_lib/charge-codes-actions.ts`
- `apps/web/app/admin/charge-codes/_components/` (CRUD dialogs, table, import)

### Currencies

**Route:** `/admin/currencies`
**Key files:**
- `apps/web/app/admin/currencies/page.tsx`
- `apps/web/app/admin/currencies/_lib/server/currency-actions.ts`
- `apps/web/app/admin/currencies/_components/`

### Service Types

**Route:** `/admin/service-types`
**Key files:**
- `apps/web/app/admin/service-types/page.tsx`
- `apps/web/app/admin/service-types/_lib/service-types-actions.ts`
- `apps/web/app/admin/service-types/_components/`

### Carriers

**Route:** `/admin/carriers`
**Key files:**
- `apps/web/app/admin/carriers/page.tsx`
- `apps/web/app/admin/carriers/_components/` (includes tabs, CRUD dialogs)

### Countries

**Route:** `/admin/countries`
**Key files:**
- `apps/web/app/admin/countries/page.tsx`
- `apps/web/app/admin/countries/_lib/server/country-actions.ts`

### Locations

**Route:** `/admin/locations`
**Key files:**
- `apps/web/app/admin/locations/page.tsx`
- `apps/web/app/admin/locations/_components/` (CRUD, import, export)

### Incoterms

**Route:** `/admin/incoterms`
**Key files:**
- `apps/web/app/admin/incoterms/page.tsx`
- `apps/web/app/admin/incoterms/_components/incoterms-table.tsx`

### Transport Mode Mappings

**Route:** `/admin/transport-mode-mappings`
**File:** `apps/web/app/admin/transport-mode-mappings/page.tsx`

### Tax Management

**Route:** `/admin/tax-management`
**Key files:**
- `apps/web/app/admin/tax-management/_lib/tax-actions.ts`
- `apps/web/app/admin/tax-management/_components/` (tax types, jurisdictions)

### Units of Measurement

**Route:** `/admin/uom-management`
**Key files:**
- `apps/web/app/admin/uom-management/_lib/uom-actions.ts`
- `apps/web/app/admin/uom-management/_components/` (UOM, container sizes)

## Usage Analytics

**Routes:**
- `/admin/usage` -- Usage overview
- `/admin/usage/analytics` -- Detailed analytics
- `/admin/usage/realtime` -- Real-time usage monitoring

**Key files:**
- `apps/web/app/admin/usage/_components/usage-overview-client.tsx`
- `apps/web/app/admin/usage/page.tsx`
- `apps/web/app/admin/usage/analytics/page.tsx`
- `apps/web/app/admin/usage/realtime/page.tsx`

## Email Sequences

**API endpoints:**
- `apps/web/app/api/admin/email-sequences/route.ts`
- `apps/web/app/api/admin/email-sequences/[id]/route.ts`

Manage automated email sequences for usage alerts, onboarding, etc.

## Key Files Summary

| Purpose | Path |
|---------|------|
| AdminGuard HOC | `packages/features/admin/src/components/admin-guard.tsx` |
| isSuperAdmin utility | `packages/features/admin/src/lib/server/utils/is-super-admin.ts` |
| Admin middleware | `apps/web/proxy.ts` (adminMiddleware function) |
| Admin layout | `apps/web/app/admin/layout.tsx` |
| Admin sidebar | `apps/web/app/admin/_components/admin-sidebar.tsx` |
| Create account API | `apps/web/app/api/admin/accounts/create/route.ts` |
| Super admin DB policies | `apps/web/supabase/schemas/14-super-admin.sql` |
| Super admin setup | `apps/web/supabase/schemas/56-super-admin-setup.sql` |
