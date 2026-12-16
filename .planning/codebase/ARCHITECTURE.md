# Architecture

**Analysis Date:** 2026-03-25

## Pattern Overview

**Overall:** Modular Monolith (Turborepo monorepo with a single Next.js 15 App Router application backed by Supabase)

**Key Characteristics:**
- Multi-tenant SaaS with personal accounts and team accounts
- Authorization enforced at the database level via Supabase Row Level Security (RLS)
- Server Components as default rendering strategy; Client Components only for interactivity
- Feature code co-located with routes using `_components/` and `_lib/` conventions
- Shared platform logic extracted into `@kit/*` packages (MakerKit foundation)
- Domain-specific logic lives in `apps/web/app/home/[account]/` route segments
- Event-driven side effects via Supabase database webhooks

## Layers

**Presentation Layer (React Components):**
- Purpose: Render UI, handle user interaction
- Location: `apps/web/app/` (route components), `apps/web/app/*/_components/` (feature components), `packages/ui/src/` (shared UI)
- Contains: Server Components, Client Components, page layouts
- Depends on: Data layer (server actions, loaders), UI kit
- Used by: End users via browser

**Data Access Layer (Server Actions & Loaders):**
- Purpose: Fetch and mutate data with authentication and validation
- Location: `apps/web/app/*/_lib/server/` (route-specific), `packages/features/*/src/server/` (shared features)
- Contains: Server actions (`'use server'`), data loaders (cached with `React.cache()`), service classes
- Depends on: Supabase client, Zod schemas
- Used by: Server Components (loaders), Client Components (actions via forms/transitions)

**API Layer (Route Handlers):**
- Purpose: External API endpoints, webhooks, cron jobs
- Location: `apps/web/app/api/`
- Contains: REST endpoints using `enhanceRouteHandler`, webhook handlers, cron triggers
- Depends on: Supabase client, domain services
- Used by: External services, cron scheduler, database webhooks

**Database Layer (Supabase/PostgreSQL):**
- Purpose: Data persistence, authorization via RLS, business logic via SQL functions
- Location: `apps/web/supabase/schemas/` (schema definitions), `apps/web/supabase/migrations/` (applied migrations)
- Contains: Tables, RLS policies, SQL functions, triggers, enums
- Depends on: PostgreSQL, Supabase extensions
- Used by: All server-side code via Supabase client

**Package Layer (Shared Libraries):**
- Purpose: Reusable platform code shared across apps
- Location: `packages/`
- Contains: Auth, billing, UI components, monitoring, i18n, database webhooks
- Depends on: Supabase SDK, Next.js, React
- Used by: `apps/web`, `apps/dev-tool`

## Data Flow

**Server Component Page Load (Primary Pattern):**

1. Browser requests route (e.g., `/home/acme-corp/invoices`)
2. Next.js App Router matches `app/home/[account]/invoices/page.tsx`
3. Layout chain executes: root layout -> `home/[account]/layout.tsx` (loads workspace via `loadTeamWorkspace()`)
4. `loadTeamWorkspace()` calls `getSupabaseServerClient()` which reads auth cookies
5. Supabase client queries with RLS enforced (user can only access authorized data)
6. Server Component renders HTML, streams to browser
7. `TeamAccountWorkspaceContextProvider` makes workspace available to child Client Components

**Server Action Mutation:**

1. Client Component calls server action (e.g., `updateInvoiceStatusAction(data)`)
2. `enhanceAction` wrapper from `@kit/next/actions` validates Zod schema and authenticates user
3. Action function receives validated data + authenticated user
4. Action queries/mutates Supabase (RLS enforced)
5. Action calls `revalidatePath()` to refresh cached data
6. Client receives response

**Database Webhook Event:**

1. Database trigger fires on table change (e.g., INSERT on `subscriptions`)
2. Supabase sends POST to `/api/db/webhook` with signed payload
3. `DatabaseWebhookHandlerService` verifies signature
4. `DatabaseWebhookRouterService` routes by table name to handler
5. Handler executes side effects (e.g., send email, update billing)

**API Route Handler:**

1. External request hits `/api/invoices/validate`
2. `enhanceRouteHandler` validates Zod schema, authenticates user (optional)
3. Handler function receives `{ request, body, user, params }`
4. Returns `NextResponse.json()`

**State Management:**
- Server state: React Server Components with `React.cache()` for request-level dedup
- Client state: React Query (`@tanstack/react-query`) for server state cache
- Workspace context: `TeamAccountWorkspaceContextProvider` / `UserWorkspaceContextProvider` via React Context
- URL state: Next.js App Router params and search params
- UI state: Local component state, cookies (layout style, sidebar state)

## Key Abstractions

**enhanceAction (Server Actions):**
- Purpose: Wraps server actions with auth check, Zod validation, and optional CAPTCHA
- Location: `packages/next/src/actions/index.ts`
- Pattern: Higher-order function that returns an async function
- Usage: Every server action in the app uses this wrapper

**enhanceRouteHandler (API Routes):**
- Purpose: Wraps API route handlers with auth check and Zod validation
- Location: `packages/next/src/routes/index.ts`
- Pattern: Higher-order function returning Next.js route handler
- Usage: Every API route uses this wrapper

**Workspace Loaders:**
- Purpose: Load authenticated user + account data for layouts
- Examples: `apps/web/app/home/[account]/_lib/server/team-account-workspace.loader.ts`, `apps/web/app/home/(user)/_lib/server/load-user-workspace.ts`
- Pattern: `React.cache()` wrapped async function, called in layout, data passed via Context Provider

**Supabase Client Factory:**
- Purpose: Create typed Supabase clients for different contexts
- Location: `packages/supabase/src/clients/`
- Variants:
  - `server-client.ts` - Server Components/Actions (RLS enforced)
  - `browser-client.ts` - Client Components (RLS enforced)
  - `server-admin-client.ts` - Bypasses RLS (admin operations only)
  - `middleware-client.ts` - Middleware context

**Database Webhook Router:**
- Purpose: Route database change events to appropriate handlers
- Location: `packages/database-webhooks/src/server/services/database-webhook-router.service.ts`
- Pattern: Switch on `body.table` to dispatch to handler methods

## Entry Points

**Root Layout:**
- Location: `apps/web/app/layout.tsx`
- Triggers: Every page load
- Responsibilities: Sets up theme, i18n, CSP nonce, wraps in `RootProviders`

**Root Providers (Client):**
- Location: `apps/web/components/root-providers.tsx`
- Triggers: Client hydration
- Responsibilities: Monitoring, analytics, React Query, i18n, auth, theme, cookie consent

**Team Account Layout:**
- Location: `apps/web/app/home/[account]/layout.tsx`
- Triggers: Any team account page navigation
- Responsibilities: Loads workspace, determines user role (vendor/customer/partner/subcontractor), renders sidebar/header layout, provides `TeamAccountWorkspaceContextProvider`

**Personal Account Layout:**
- Location: `apps/web/app/home/(user)/layout.tsx`
- Triggers: Personal account page navigation
- Responsibilities: Loads user workspace, renders sidebar/header layout, provides `UserWorkspaceContextProvider`

**Admin Layout:**
- Location: `apps/web/app/admin/layout.tsx`
- Triggers: Admin page navigation
- Responsibilities: Renders admin sidebar (pages individually protected by `AdminGuard`)

**Database Webhook Endpoint:**
- Location: `apps/web/app/api/db/webhook/route.ts`
- Triggers: Supabase database webhooks on table changes
- Responsibilities: Verify signature, route to handler service

**Cron Endpoints:**
- Location: `apps/web/app/api/cron/`
- Triggers: External cron scheduler
- Responsibilities: Auto-reject expired rate cards, process emails, validate invoices, refresh exchange rates, billing cycle

## Multi-Tenancy Model

**Account Types:**
- **Personal Account**: Created automatically on user signup (`is_personal_account = true`, `accounts.id = auth.users.id`). Used for user settings, billing, upgrade applications.
- **Team Account (LSP)**: Logistics Service Provider organization. Manages invoices, rate cards, shipments, vendors, customers, partners.
- **Team Account (Shipper)**: Shipper organization. Manages freight invoices and vendor relationships.

**User Roles Within Team Accounts:**
- **Owner**: Full access, primary account holder
- **Member roles**: invoice_admin, invoice_approver, invoice_processor, invoice_viewer
- **External roles**: vendor, customer, subcontractor, partner (users invited into an account with limited access)

**Data Isolation:**
- All domain tables have `account_id` FK to `public.accounts`
- RLS policies use `public.has_role_on_account(account_id)` to verify membership
- Permission-based access uses `public.has_permission(user_id, account_id, permission)`
- External users (vendors, customers, partners) access data through relationship tables (`vendor_relationships`, `customer_relationships`, `partner_relationships`)

**Permission System:**
- Defined as `app_permissions` enum in `apps/web/supabase/schemas/01-enums.sql`
- Domain permissions in `apps/web/supabase/schemas/51-inaudit-permissions.sql`
- Mapped to roles in `public.role_permissions` table
- Checked via `public.has_permission()`, convenience functions like `public.can_manage_invoices()`, `public.can_approve_invoices()`

## Error Handling

**Strategy:** Fail-fast with structured logging

**Patterns:**
- Server actions throw errors that propagate to the client (caught by `toast.promise()`)
- Supabase query errors checked with `if (error) throw error` pattern
- `enhanceAction` / `enhanceRouteHandler` handle auth failures with redirect
- Monitoring via `@kit/monitoring` (Sentry integration available)
- Structured logging via `@kit/shared/logger` (pino)

## Cross-Cutting Concerns

**Authentication:**
- Supabase Auth with email/password, magic links, MFA (TOTP)
- Auth state managed by Supabase client reading cookies
- `requireUser()` from `@kit/supabase/require-user` used in server context
- MFA verification via `isAal2()` / `isMfaCompliant()` helpers

**Authorization:**
- Primary: Supabase RLS policies on every table
- Secondary: `AdminGuard` HOC for super admin pages
- Helper functions: `has_role_on_account()`, `has_permission()`, `is_account_owner()`, `is_super_admin()`
- External role checks: `checkIsVendor()`, `checkIsCustomer()`, `checkIsPartner()`, `checkIsSubcontractor()` in `apps/web/app/home/[account]/_lib/server/`

**Internationalization:**
- `i18next` with `react-i18next`
- `Trans` component from `@kit/ui/trans` for rendering translations
- Translation files in `apps/web/public/locales/<locale>/<namespace>.json`
- Namespaces: common, auth, account, teams, billing, marketing, admin
- `withI18n` HOC wraps page/layout components

**Validation:**
- Zod schemas for all user input
- `enhanceAction` and `enhanceRouteHandler` validate schemas before handler execution
- Config objects validated with Zod (paths, feature flags)

**Feature Flags:**
- Defined in `apps/web/config/feature-flags.config.ts`
- Read from `NEXT_PUBLIC_*` environment variables
- Validated with Zod schema

**Logging:**
- `@kit/shared/logger` (pino-based)
- Pattern: `const logger = await getLogger(); logger.info(ctx, message)`
- Context object includes operation name and relevant IDs

---

*Architecture analysis: 2026-03-25*
