# Design Decisions

This document explains the key architectural choices made in the Trizel platform and the reasoning behind each.

---

## 1. Why Supabase

**Decision**: Use Supabase as the backend platform (database, auth, storage, edge functions).

**Reasoning**:
- **Row Level Security** is a first-class feature -- critical for multi-tenant data isolation without application-layer filtering
- **Authentication** is built-in with PKCE flow, email/password, magic links, MFA support
- **Storage** with bucket-level RLS policies for document management (invoices, shipment docs)
- **Realtime** subscriptions for notifications and live updates
- **Type generation** from the database schema ensures TypeScript types stay in sync
- **Managed PostgreSQL** eliminates database operations overhead
- Single platform reduces integration complexity compared to assembling auth + database + storage separately

---

## 2. Why MakerKit as a Starter Kit

**Decision**: Build on MakerKit, a commercial Next.js SaaS starter kit.

**Reasoning**:
- Provides production-ready **team accounts**, **roles**, **permissions**, **invitations**, and **billing** out of the box
- Well-structured monorepo with clear package boundaries (`@kit/*` namespace)
- Implements security best practices (PKCE auth, RLS patterns, CSRF protection)
- Saves 3-6 months of boilerplate development for standard SaaS features
- Active maintenance with Next.js 15 and React 19 support

**Trade-offs**:
- Locked into MakerKit's patterns for core features (accounts, memberships, billing)
- Upgrading MakerKit versions requires careful merging with custom extensions
- Some abstractions add indirection (e.g., `enhanceAction` wrapping server actions)

---

## 3. Shared Tenancy with RLS (Not Schema-per-Tenant)

**Decision**: All tenants share the same database schema, isolated by RLS policies.

**Reasoning**:
- Current scale (< 100 business accounts) does not require physical isolation
- Single schema simplifies migrations -- one migration applies to all tenants
- Type generation produces one set of types instead of per-tenant schemas
- Cross-tenant admin queries (super admin dashboard, analytics) are straightforward
- Supabase RLS is performant with proper indexes on `account_id` columns

**Future consideration**: If a customer requires dedicated data isolation (compliance/regulatory), the plan is a hybrid approach where high-security tenants get separate Supabase projects while the shared instance serves standard customers.

---

## 4. PKCE Bypass for Admin-Created Invitations

**Decision**: Use `admin.generateLink()` to create non-PKCE verification tokens for invited users.

**Reasoning**:
- Standard Supabase auth uses PKCE flow where the verification link must be opened in the same browser that initiated the request
- For admin-created invitations, there is no "initiating browser" -- the admin creates the account and sends the link
- `admin.generateLink()` produces a token that works in any browser, enabling seamless email-based onboarding
- The generated link redirects through `/auth/callback` which exchanges the token for a session

**Security mitigation**:
- Tokens have a configurable expiry (default: 24 hours)
- Token is single-use (consumed on first verification)
- After verification, user is redirected to set their password

---

## 5. Manual Billing Provider with Admin Approval

**Decision**: Implement a `manual` billing provider with a `subscription_requests` approval workflow instead of direct Stripe checkout.

**Reasoning**:
- Trizel is a B2B platform where pricing is negotiated per-customer, not self-serve
- Enterprise customers require purchase orders, custom terms, and invoiced billing
- The `subscription_requests` table captures the requested plan, and an admin approves/activates it
- This avoids the complexity of Stripe checkout for a business model that does not fit self-serve SaaS

**How it works**:
1. LSP or shipper selects a pricing tier during onboarding
2. A `subscription_request` record is created with status `pending`
3. Super admin reviews and approves/rejects in the admin panel
4. On approval, a `subscription` record is created with `billing_provider = 'manual'`

The MakerKit billing gateway abstraction (`@kit/billing`) supports Stripe, Lemon Squeezy, and Paddle if self-serve billing is needed later.

---

## 6. Invite-Only Signup

**Decision**: Public signup is disabled by default (`NEXT_PUBLIC_ENABLE_SIGNUP=false`).

**Reasoning**:
- Trizel is a B2B platform where accounts are provisioned by admins
- Prevents unauthorized account creation and reduces abuse
- Onboarding flow: Admin creates business account -> generates invite link -> user clicks link -> sets password -> accesses workspace
- The `enableSignup` feature flag can be toggled for specific deployments if needed

---

## 7. Feature Flags for Gradual Rollout

**Decision**: Use Zod-validated feature flags from environment variables.

**Reasoning**:
- Feature flags allow enabling/disabling features per deployment (staging vs production)
- Zod validation catches misconfiguration at build time rather than runtime
- No external feature flag service dependency (LaunchDarkly, etc.)
- Flags are defined in `apps/web/config/feature-flags.config.ts` with clear defaults and descriptions

**Current flags include**: signup toggle, billing toggles, notification modes, pricing page visibility, cookie consent, analytics, enhanced invoice extraction.

---

## 8. Client-Side Email Verification Page

**Decision**: The verify-email page is a client component that processes the verification token in the browser.

**Reasoning**:
- Email security scanners (Microsoft SafeLinks, Proofpoint, etc.) pre-fetch links in emails to check for malware
- If verification were handled server-side on page load, these scanners would consume the one-time token before the actual user clicks the link
- By using a client-side page, the token is only processed when a real browser executes JavaScript
- The page shows a "Click to verify" button rather than auto-verifying on load

---

## 9. Server Actions for All Mutations

**Decision**: All data mutations go through Next.js Server Actions wrapped with `enhanceAction`.

**Reasoning**:
- `enhanceAction` provides a consistent pattern: Zod validation + auth check + CAPTCHA support
- Server Actions are type-safe end-to-end (schema defines input, return type defines output)
- No need to create separate API routes for form submissions
- Progressive enhancement: forms work without JavaScript (important for reliability)
- Centralized error handling pattern

**Convention**: Server actions live in `_lib/server/server-actions.ts` within each route directory.

---

## 10. Account Type on Accounts Table

**Decision**: Add `account_type` column (`'shipper'` | `'lsp'`) to the accounts table instead of a separate business entity table.

**Reasoning**:
- Simplifies queries -- no join needed to determine account type
- RLS policies can directly check `account_type` for type-specific access rules
- The accounts table is already the central entity for all authorization checks
- Navigation, dashboard selection, and feature gating all depend on `account_type`

**Trade-off**: Personal accounts have `account_type = null`, requiring null checks in type-specific logic.

---

## 11. Slug-Based Team Routing (Not UUID)

**Decision**: Team account routes use the slug (`/home/ceva-freight/`) not the UUID.

**Reasoning**:
- Human-readable URLs improve usability and bookmarkability
- Slugs are auto-generated from the account name via `kit.slugify()`
- Uniqueness is enforced by a database constraint
- The slug is used to look up the account in the `team_account_workspace` RPC function

**Constraint**: Personal accounts have `slug = null` (enforced by a check constraint). Only team accounts have slugs.

---

## 12. Parallel Data Fetching in Server Components

**Decision**: Use `Promise.all()` for all independent data fetches in server components.

**Reasoning**:
- Next.js server components execute on the server, so network latency to Supabase is minimal but not zero
- Sequential fetching (await one, then await next) adds up: 3 queries x 50ms = 150ms
- Parallel fetching reduces to the longest single query: max(50ms, 50ms, 50ms) = 50ms
- The team account home page, for example, fetches workspace data, user data, vendor/customer/partner status all in parallel

**Pattern**:
```typescript
const [user, workspace] = await Promise.all([
  requireUserInServerComponent(),
  loadTeamWorkspace(account),
]);
```
