# Admin & Master Data

The super-admin control plane: who is an admin, what they can do to accounts and subscriptions, and the
global reference ("master") data that every tenant shares. Feature code lives under
`apps/web/app/admin/*` and `apps/web/app/api/admin/*`, with `@kit/admin` providing the guards.

**Last reviewed:** 2026-11-24 (TRZ-528: one application review screen, `admin/account-applications`; the older `admin/applications` and its `/api/admin/applications` routes are removed; approving or rejecting emails the applicant, the approval asking them to sign in to complete activation and a rejection carrying only the rejection reason; a decided application cannot be changed; before that 2026-11-12 TRZ-098: only a super admin writes `locations` directly, in the admin actions and in the database, `dom143`; the domestic airport door is an open residual)

> Prerequisites: [Accounts & RBAC](./01-accounts-rbac.md), [Billing & subscriptions](./05-billing-subscriptions.md).

---

## 1. Who is a super admin (access control)

**There is no `super_admins` table.** Super-admin authority is **claim-based + MFA**:

- `is_super_admin()` returns true only when the session is **AAL2 (MFA)** *and* the JWT
  `app_metadata.role === 'super-admin'`. A role claim alone (on a non-MFA session) is **not** enough.
- A super admin is created out-of-band via `create_super_admin_user(email)` (service-role only) — it sets
  the role in `app_metadata` on an existing `auth.users` row. The user must then enable MFA to actually
  pass the check. There is no UI for this.

**Enforcement layers (all funnel to `is_super_admin()`):**

| Guard | Where | Behaviour if not admin |
|-------|-------|------------------------|
| `AdminGuard(Page)` | wraps every admin page | `notFound()` (404) |
| `isSuperAdmin(client)` | inside API route handlers | 401/403 |
| `adminAction(fn)` | base MakerKit admin server actions | `notFound()` |
| `requireSuperAdmin()` | Trizel-specific actions/routes | redirect to `/404` |

After the check, admin operations use the **service-role admin client** (bypasses RLS). Super admins also
get read-only RLS visibility across core tables via `super_admins_access_*` policies. Admin routes are
`force-dynamic`.

---

## 2. Account management

**MakerKit user/account admin** (`@kit/admin`, all `adminAction` + service-role + logged): ban / reactivate
/ impersonate / delete user, delete account, create user, reset password, reset MFA. Accounts list &
detail at `admin/accounts/` (+ `/billing`, `/usage`).

**Admin-created business accounts** (`admin/accounts/create` → `POST /api/admin/accounts/create`):
creates an LSP/shipper team account via `create_account_for_business(...)` (returns account id, slug, and
an invitation URL), optionally injects an **auto-approved** `subscription_requests` row for a chosen tier,
and emails a business invitation. `resend-invitation` re-sends.

**Account application review** — one screen, `admin/account-applications` (sidebar "Applications", and the
dashboard's "Review Applications" button), super-admin gated, server actions
(`account-applications/_lib/server/application-actions.ts`). It reads `shipper_account_applications`
(`application_status`/`user_id`) and `lsp_account_applications` (`status`/`applicant_user_id`). An older second
screen, `admin/applications` with REST routes under `/api/admin/applications/{shipper,lsp}`, reviewed the same tables
and was removed by TRZ-528: those addresses answer 404.

Application lifecycle: `draft → submitted → under_review / documents_pending → approved / rejected`. On
**approve**, the reviewer creates the real `accounts` row and owner membership and, if a tier was selected,
creates/approves a subscription request (`create-account-from-application.ts`). A shipper's `shipper_profiles` row is
not created at approval: the profile settings page shows a basic profile until the first save creates it. KYC
documents (`account_documents`) stay linked to the application and are verified/rejected via
`admin/documents/[id]/*`.

**Decision emails (TRZ-528).** Approving or rejecting emails the applicant through the app's mail path
(`@kit/mailers`, sender `EMAIL_SENDER`; Resend on hosted environments) with the `account-application-decision`
template: an approval says the application is approved and asks the applicant to sign in to complete the activation
(the account is held on the pending-activation page until its subscription is active, so it does not say the account
is ready); a rejection gives the **rejection reason** the reviewer writes for the applicant. The reviewer's **review
notes** are internal: they are recorded with the review and never emailed. It goes to the applicant's sign-in address, or the application's company email when there is none. Marking an
application under review or documents pending sends nothing. **A decided application cannot be changed:** the status
update only applies while the application is submitted, documents pending or under review, so a second reviewer, a
double click or a stale tab is refused and no second email is sent. The decision is saved even if the email fails; the
review screen then warns that the applicant was not emailed, and the server log carries the reason. Each review is
logged as an `admin-audit` entry.

---

## 3. Subscription management (admin side)

The manual subscription lifecycle is **3 steps** (see also [Billing](./05-billing-subscriptions.md)):

```
 request (pending) ──approve──▶ approved ──activate──▶ activated
                    reviewSubscriptionRequest   activateSubscriptionRequest
                                                 (creates the real subscription)
```

- Only `is_super_admin()` may UPDATE `subscription_requests` (approve/reject).
- **Activation is the money step** — `activateSubscriptionRequest` creates the `billing_customers`
  (`provider:'manual'`), `subscriptions` (`billing_provider:'manual'`, active), and `subscription_items`
  rows, then flips the request to `activated`.
- Admin surface: `admin/subscription-requests/` (pending + approved-awaiting-activation).

**Pricing configuration** (all super-admin, via `api/admin/*`): pricing tiers (`pricing_tiers` — CRUD +
toggle + per-tier limits), the dynamic limit catalog (`pricing_limit_definitions` via
`/api/admin/pricing-limits`), and overage rules (`metered_pricing_rules` via `/api/admin/overage-rules`).
An admin can also set an account's plan directly (`POST /api/admin/accounts/[id]/billing`). See the
[API reference](../application/02-api-reference.md#admin-super-admin-gated) for the full route list.

---

## 4. Master data (platform configuration)

Most reference data is **global and shared across all tenants**, managed only by super admins. Each admin
page calls `isSuperAdmin()` and writes via the service-role client.

| Admin page | Table(s) | Notes |
|------------|----------|-------|
| Global Carriers | `carriers` | Has its own **pending-review sub-workflow** — non-admin uploads create `status='pending_review'` carriers; admins `approve` / `reject` / `merge` them (so uploads never silently create global carriers) |
| Countries | `countries` | ISO alpha-3 |
| Currencies | `currencies` | ISO codes; feeds exchange-rate caching |
| Incoterms | `inco_terms` | *(table is `inco_terms`, not `incoterms`)* |
| Locations | `locations` | UN/LOCODE / IATA, FK → countries. One list for the whole platform. Only a super admin writes it: the location and country actions are wrapped in `adminAction`, and the database refuses a direct INSERT, UPDATE or DELETE from anyone else (`dom143`, TRZ-098). An account's own staff add domestic airports through `trz_upsert_domestic_airport`, which needs `reference_data.manage` on their own account. The airport rows it inserts and updates (description, city, state, active) are part of the global list, so that door changes them for every tenant; whether account staff may do that is an open product decision |
| Service Types | `service_types` | FCL, LCL, Air Freight… |
| Units of Measure | `units_of_measurement`, `container_sizes` | |
| Transport-Mode Mappings | `transport_mode_container_mappings` | Maps each transport mode → allowed container types/sizes |
| Tax Configuration | `tax_jurisdictions`, `tax_types` (global); `account_tax_rates` (account) | See [Tax](./06-charge-codes-templates-tax.md#6-tax) |
| Charge Codes | `charge_codes` | See [Charge codes](./06-charge-codes-templates-tax.md#2-charge-codes-the-canonical-catalog) |

> Several of these (`carriers`, `service_types`, `locations`, `charge_codes`) were historically
> account-scoped and later **globalized**. The only account-scoped "master" data is `account_tax_rates`
> and `account_exchange_rates` (team-admin managed, surfaced in the admin tax UI).

---

## 5. Platform settings

A small key/value config table `app_config`, edited at `admin/platform-settings`. Current toggles:

| Key | Default | Effect |
|-----|:-------:|--------|
| `po_auto_accept_assignment` | false | Auto-accept PO→LSP assignments |
| `shipment_auto_generate` | false→(true read default) | Auto-generate shipments |

Reads via `GET /api/admin/platform-settings`; writes via the `updatePlatformSettingsAction` server action
(CSRF-safe). Usage-email sequences are configured separately in `email_sequences`/`email_sequence_steps`
(`admin/email-sequences` + `/api/admin/email-sequences`).

---

## 6. Who can do what

| Capability | Gate |
|------------|------|
| Everything under `/admin` | **Super admin** (JWT `role='super-admin'` + MFA/AAL2) |
| Create business accounts, review applications | Super admin |
| Approve/activate subscriptions, manage pricing tiers/limits/overage | Super admin |
| Manage all global master data | Super admin |
| Carrier pending-review approve/reject/merge | Super admin |
| Account tax rates / exchange rates | Team admin (`tax_rates.manage`; RLS) — surfaced in admin UI |

---

## Key files & references

- Guards: `packages/features/admin/` (`AdminGuard`, `isSuperAdmin`, `adminAction`),
  `apps/web/lib/server/require-super-admin.ts`. Super-admin definition: migration
  `20250302043537_mfa-rls-super-admin.sql`; creation `20250616120005_super_admin_setup.sql`.
- Account admin: `packages/features/admin/src/lib/server/admin-server-actions.ts`; admin-created accounts
  `api/admin/accounts/create` + RPC `create_account_for_business`.
- Applications: `admin/account-applications/_lib/server/` (decision email: `application-decision-email.ts`, template `account-application-decision.email.tsx` in `@kit/email-templates`); tables
  `shipper_account_applications`, `lsp_account_applications`, `account_documents`.
- Subscriptions/pricing: `billing/_lib/server/subscription-request-actions.ts`, `admin/pricing/`,
  `api/admin/pricing-tiers|pricing-limits|overage-rules/*`.
- Master data: `admin/{carriers,countries,currencies,incoterms,locations,service-types,uom-management,transport-mode-mappings,tax-management,charge-codes}/`.
- Platform settings: `admin/platform-settings/`; table `app_config`.

**Related:** [Billing & subscriptions](./05-billing-subscriptions.md) ·
[Charge codes, templates & tax](./06-charge-codes-templates-tax.md) ·
[API reference](../application/02-api-reference.md) · [Accounts & RBAC](./01-accounts-rbac.md)
