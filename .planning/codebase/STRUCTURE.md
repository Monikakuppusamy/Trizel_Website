# Codebase Structure

**Analysis Date:** 2026-03-25

## Directory Layout

```
trizel-ai/
├── apps/
│   ├── web/              # Main Next.js 15 SaaS application (port 3000)
│   ├── dev-tool/         # Development utilities app (port 3010)
│   └── e2e/              # Playwright end-to-end tests
├── packages/
│   ├── analytics/        # @kit/analytics - Analytics integration
│   ├── billing/          # Billing subsystem (core, gateway, stripe, lemon-squeezy, manual)
│   ├── cms/              # CMS subsystem (core, keystatic, wordpress, types)
│   ├── database-webhooks/# @kit/database-webhooks - Supabase webhook handler
│   ├── email-templates/  # @kit/email-templates - Email templates
│   ├── features/         # Feature packages (accounts, admin, auth, invoices, notifications, storage, team-accounts, usage-tracking)
│   ├── i18n/             # @kit/i18n - Internationalization
│   ├── mailers/          # Mailer subsystem (core, nodemailer, resend, shared)
│   ├── mcp-server/       # @kit/mcp-server - MCP server integration
│   ├── monitoring/       # Monitoring subsystem (core, api, sentry)
│   ├── next/             # @kit/next - Next.js utilities (enhanceAction, enhanceRouteHandler)
│   ├── otp/              # @kit/otp - One-time password/token system
│   ├── policies/         # @kit/policies - Policy utilities
│   ├── shared/           # @kit/shared - Shared utilities (logger, events)
│   ├── supabase/         # @kit/supabase - Supabase client factories & types
│   ├── token-usage/      # @kit/token-usage - AI token usage tracking
│   └── ui/               # @kit/ui - UI component library (shadcn + makerkit)
├── tooling/
│   ├── eslint/           # Shared ESLint config
│   ├── prettier/         # Shared Prettier config
│   ├── scripts/          # Build/dev scripts
│   └── typescript/       # Shared TypeScript config
├── turbo/                # Turborepo generators and templates
├── docs/                 # Project documentation
├── agent-os/             # AI agent configuration (specs, standards, workflows)
├── csv_templates/        # CSV import templates
├── scripts/              # Utility scripts (SQL files)
└── supabase/             # Root-level Supabase config (branches, snippets)
```

## Apps/Web Structure

```
apps/web/
├── app/                           # Next.js App Router
│   ├── layout.tsx                 # Root layout (theme, i18n, providers)
│   ├── (marketing)/               # Public pages (landing, blog, docs, pricing, contact)
│   │   ├── layout.tsx             # Marketing layout with header/footer
│   │   ├── _components/           # Shared marketing components
│   │   ├── (legal)/               # Legal pages (terms, privacy, cookies)
│   │   ├── blog/                  # Blog with [slug] dynamic routes
│   │   ├── changelog/             # Changelog pages
│   │   ├── contact/               # Contact form
│   │   ├── docs/                  # Documentation pages
│   │   ├── faq/                   # FAQ page
│   │   └── pricing/               # Pricing page
│   ├── auth/                      # Auth pages (sign-in, sign-up, callback, verify, password-reset)
│   │   ├── accept-partner-invitation/  # Partner invitation acceptance
│   │   ├── vendor-onboarding/     # Vendor onboarding flow
│   │   └── callback/              # OAuth callback handler
│   ├── (auth)/                    # Auth route group (onboarding flows)
│   │   ├── onboarding/lsp/        # LSP onboarding
│   │   └── vendor-onboarding/     # Vendor onboarding
│   ├── home/                      # Authenticated area
│   │   ├── (user)/                # Personal account context
│   │   │   ├── layout.tsx         # Personal layout with workspace provider
│   │   │   ├── page.tsx           # Personal dashboard
│   │   │   ├── _components/       # Personal account components
│   │   │   ├── _lib/server/       # Personal account server utils
│   │   │   ├── applications/      # Account upgrade applications
│   │   │   ├── billing/           # Personal billing
│   │   │   ├── settings/          # Personal settings
│   │   │   ├── upgrade-to-lsp/    # LSP upgrade flow
│   │   │   ├── upgrade-to-shipper/# Shipper upgrade flow
│   │   │   └── usage/             # Usage tracking
│   │   └── [account]/             # Team account context (slug-based)
│   │       ├── layout.tsx         # Team layout with workspace provider + role detection
│   │       ├── page.tsx           # Team dashboard (role-based: Freight/Vendor/Customer/Partner)
│   │       ├── _components/       # Shared team components (sidebar, nav, header)
│   │       ├── _lib/              # Shared team utils
│   │       │   ├── server/        # Server-side (workspace loader, role checks, queries)
│   │       │   └── __tests__/     # Tests
│   │       ├── analytics/         # Analytics dashboard
│   │       ├── billing/           # Team billing
│   │       ├── charge-codes/      # Charge code management
│   │       ├── charge-templates/  # Charge template management
│   │       ├── connections/       # Account connections
│   │       ├── customer-rates/    # Customer rate management
│   │       ├── customers/         # Customer management with [id] detail
│   │       ├── invoices/          # Invoice management (list, [id] detail, upload)
│   │       │   ├── _components/   # Invoice UI components
│   │       │   ├── _lib/          # Invoice logic (hooks, schemas, server actions, utils)
│   │       │   ├── [id]/          # Invoice detail page
│   │       │   └── upload/        # Invoice upload
│   │       ├── members/           # Team member management
│   │       ├── my-rate-cards/     # Vendor's own rate cards
│   │       ├── partners/          # Partner management with [id] detail
│   │       ├── pending-activation/# Account pending activation page
│   │       ├── rate-cards/        # Rate card management (list, [id], new, upload, approve, compare)
│   │       │   ├── _components/   # Rate card UI components
│   │       │   ├── _lib/          # Rate card logic (server actions, types, utils)
│   │       │   └── _hooks/        # Rate card hooks
│   │       ├── rfqs/              # Request for quotes
│   │       ├── services/          # Service management
│   │       ├── settings/          # Team settings (profile, banking, certifications, etc.)
│   │       ├── shipments/         # Shipment tracking (list, [shipmentId], upload, MBL, container)
│   │       ├── subscription-status/# Subscription status
│   │       ├── tasks/             # Task management
│   │       ├── upgrade/           # Account upgrade
│   │       ├── usage/             # Usage tracking
│   │       ├── validations/       # Invoice validations
│   │       ├── vendor-onboarding/ # Vendor onboarding within team
│   │       ├── vendor-profile/    # Vendor profile
│   │       └── vendors/           # Vendor management
│   ├── admin/                     # Super admin section
│   │   ├── layout.tsx             # Admin layout with sidebar
│   │   ├── page.tsx               # Admin dashboard (AdminGuard protected)
│   │   ├── _components/           # Admin navigation components
│   │   ├── account-applications/  # Account application review
│   │   ├── accounts/              # Account management ([id] detail, create)
│   │   ├── applications/          # Application review (LSP, shipper)
│   │   ├── carriers/              # Global carrier management
│   │   ├── charge-codes/          # Global charge code management
│   │   ├── countries/             # Country reference data
│   │   ├── currencies/            # Currency management
│   │   ├── incoterms/             # Incoterms management
│   │   ├── locations/             # Location reference data
│   │   ├── pricing/               # Platform pricing config
│   │   ├── service-types/         # Service type management
│   │   ├── subscription-requests/ # Subscription request review
│   │   ├── tax-management/        # Tax configuration
│   │   ├── transport-mode-mappings/# Transport mode mappings
│   │   ├── uom-management/        # Units of measurement
│   │   └── usage/                 # Usage analytics (realtime, analytics)
│   ├── api/                       # API routes
│   │   ├── admin/                 # Admin API endpoints
│   │   ├── auth/                  # Auth-related endpoints
│   │   ├── billing/               # Billing endpoints (usage, alerts, webhook)
│   │   ├── charge-templates/      # Charge template CRUD + matching
│   │   ├── cron/                  # Cron job endpoints (billing, email processing, validation, exchange rates)
│   │   ├── db/webhook/            # Supabase database webhook handler
│   │   ├── email/ingest/          # Email ingestion endpoint
│   │   ├── exchange-rates/        # Exchange rate endpoints
│   │   ├── health/                # Health check
│   │   ├── incoming-emails/       # Incoming email management
│   │   ├── invoices/              # Invoice API (CRUD, validation, status)
│   │   ├── lsp/                   # LSP-specific endpoints
│   │   ├── rate-card-templates/   # Rate card template endpoints
│   │   ├── rate-cards/            # Rate card API (CRUD, export, coverage)
│   │   ├── reference-data/        # Reference data endpoints (containers, services)
│   │   ├── team-accounts/         # Team account endpoints
│   │   ├── token-usage/           # Token usage tracking API
│   │   ├── usage/                 # Usage tracking endpoints
│   │   ├── vendor/                # Vendor endpoints
│   │   ├── vendors/               # Vendor management API
│   │   └── version/               # App version endpoint
│   ├── approve/                   # Public rate card approval pages
│   ├── claim-business/            # Business claim flow
│   ├── healthcheck/               # Health check page
│   ├── identities/                # Identity management
│   ├── join/                      # Team join/accept invitation
│   ├── keystatic/                 # Keystatic CMS admin
│   ├── onboarding/                # Onboarding flows (LSP)
│   ├── teams/                     # Team creation (new-lsp)
│   └── update-password/           # Password update page
├── components/                    # Global shared components
│   ├── root-providers.tsx         # Client-side provider tree
│   ├── app-logo.tsx               # App logo component
│   ├── auth-provider.tsx          # Auth context provider
│   ├── react-query-provider.tsx   # React Query provider
│   ├── analytics-provider.tsx     # Analytics provider
│   ├── clarity-provider.tsx       # Microsoft Clarity provider
│   └── cookie-consent-banner.tsx  # Cookie consent UI
├── config/                        # App configuration
│   ├── app.config.ts              # App name, theme, URLs
│   ├── auth.config.ts             # Auth configuration
│   ├── billing.config.ts          # Billing plans configuration
│   ├── billing-lsp.config.ts      # LSP-specific billing config
│   ├── billing-shipper.config.ts  # Shipper-specific billing config
│   ├── feature-flags.config.ts    # Feature flag definitions
│   ├── paths.config.ts            # URL path definitions
│   ├── personal-account-navigation.config.tsx  # Personal nav menu
│   ├── team-account-navigation.config.tsx      # Team nav menu
│   └── team-account-navigation-enhanced.config.tsx  # Enhanced team nav (role-aware)
├── lib/                           # Shared utilities
│   ├── cookie-consent/            # Cookie consent logic
│   ├── hooks/                     # Shared React hooks
│   ├── i18n/                      # i18n setup (settings, resolver, server instance)
│   ├── invoices/                  # Invoice calculation utils
│   ├── middleware/                 # Middleware utils (API usage tracking)
│   ├── rate-cards/                # Rate card calculation utils
│   ├── server/                    # Server-only utilities
│   ├── services/                  # Shared services (metered billing)
│   └── utils/                     # General utilities
├── supabase/                      # Supabase configuration
│   ├── config.toml                # Supabase project config
│   ├── schemas/                   # Schema definitions (38 files, numbered 00-69)
│   ├── migrations/                # Applied migrations
│   ├── seed.sql                   # Development seed data
│   ├── seeds/                     # Additional seed files
│   └── templates/                 # Email templates (invite, confirm, reset, etc.)
├── public/                        # Static assets
│   └── locales/                   # Translation files per locale
├── styles/                        # Global CSS
├── content/                       # CMS content (Keystatic)
├── test/                          # Test utilities
├── test-invoices/                 # Test invoice files
├── scripts/                       # Utility scripts
└── packages/                      # App-level package overrides
```

## Directory Purposes

**`apps/web/app/home/[account]/`:**
- Purpose: All team account features, the core of the application
- Contains: Route segments for every domain feature (invoices, rate-cards, shipments, vendors, etc.)
- Key files: `layout.tsx` (workspace loading, role detection), `page.tsx` (role-based dashboard)

**`apps/web/app/home/[account]/_lib/server/`:**
- Purpose: Shared server-side utilities for the team account context
- Contains: Workspace loader, role check functions, dashboard queries
- Key files: `team-account-workspace.loader.ts`, `check-vendor-status.ts`, `check-customer-status.ts`, `check-partner-status.ts`, `check-subcontractor-status.ts`

**`apps/web/app/admin/`:**
- Purpose: Platform super admin management
- Contains: CRUD for reference data (carriers, locations, countries, currencies), account management, application review, usage analytics
- Key files: Every `page.tsx` wrapped with `AdminGuard` HOC

**`apps/web/supabase/schemas/`:**
- Purpose: Database schema definitions in dependency order
- Contains: 38 SQL files numbered 00-69
- Key ranges: 00-17 (MakerKit core), 29-30 (subcontractor markups), 50-56 (InAudit domain), 60-69 (extensions: rate-card approval, shipment tracking, documents)

**`packages/features/`:**
- Purpose: Shared feature packages extracted from the MakerKit platform
- Contains: accounts, admin, auth, invoices, notifications, storage, team-accounts, usage-tracking
- Pattern: Each has `src/components/`, `src/hooks/`, `src/server/`, `src/schema/`

**`packages/ui/src/`:**
- Purpose: UI component library
- Contains: `shadcn/` (shadcn-ui components), `makerkit/` (custom components like `If`, `Trans`, `ProfileAvatar`), shared hooks
- Key exports: `@kit/ui/button`, `@kit/ui/card`, `@kit/ui/if`, `@kit/ui/trans`, `@kit/ui/sonner`

## Key File Locations

**Entry Points:**
- `apps/web/app/layout.tsx`: Root layout (theme, providers, i18n)
- `apps/web/app/home/[account]/layout.tsx`: Team account layout (workspace, role detection)
- `apps/web/app/home/(user)/layout.tsx`: Personal account layout
- `apps/web/app/admin/layout.tsx`: Admin layout

**Configuration:**
- `apps/web/config/feature-flags.config.ts`: Feature toggles
- `apps/web/config/paths.config.ts`: URL path definitions
- `apps/web/config/team-account-navigation-enhanced.config.tsx`: Role-aware navigation config
- `apps/web/config/billing.config.ts`: Billing plan definitions
- `apps/web/config/app.config.ts`: App name, theme
- `apps/web/supabase/config.toml`: Supabase project configuration
- `apps/web/lib/i18n/i18n.settings.ts`: i18n language and namespace config

**Core Logic (Domain Features):**
- `apps/web/app/home/[account]/invoices/_lib/server/`: Invoice server actions (upload, validate, approve, comment, status)
- `apps/web/app/home/[account]/rate-cards/_lib/server/`: Rate card server actions (CRUD, upload, approve, export, compare)
- `apps/web/app/home/[account]/shipments/_lib/`: Shipment management logic
- `apps/web/app/home/[account]/vendors/_lib/`: Vendor management logic
- `apps/web/app/home/[account]/customers/_lib/`: Customer management logic
- `apps/web/app/home/[account]/partners/_lib/`: Partner management logic

**Platform Logic (Shared Packages):**
- `packages/next/src/actions/index.ts`: `enhanceAction` (server action wrapper)
- `packages/next/src/routes/index.ts`: `enhanceRouteHandler` (API route wrapper)
- `packages/supabase/src/clients/`: Supabase client factories (server, browser, admin, middleware)
- `packages/supabase/src/require-user.ts`: Authentication requirement utility
- `packages/database-webhooks/src/server/services/`: Webhook handling and routing
- `packages/shared/src/logger/`: Structured logging (pino)
- `packages/features/admin/src/components/admin-guard.tsx`: Admin page protection HOC

**Testing:**
- `apps/e2e/tests/`: Playwright E2E tests
- `apps/web/app/home/[account]/invoices/_lib/__tests__/`: Invoice unit tests
- `apps/web/app/home/[account]/rate-cards/_lib/__tests__/`: Rate card unit tests
- `apps/web/app/home/[account]/_lib/__tests__/`: Shared team utils tests
- `apps/web/app/api/cron/refresh-exchange-rates/__tests__/`: Cron endpoint tests
- `apps/web/lib/invoices/__tests__/`: Invoice calculation tests
- `apps/web/lib/rate-cards/__tests__/`: Rate card calculation tests

**Database Schemas (Key Files):**
- `apps/web/supabase/schemas/03-accounts.sql`: Account model (personal + team)
- `apps/web/supabase/schemas/05-memberships.sql`: Account memberships and role checks
- `apps/web/supabase/schemas/06-roles-permissions.sql`: Permission system
- `apps/web/supabase/schemas/50-inaudit-core.sql`: Core domain tables (countries, locations, carriers, organizations, invoices, rate cards, lane pairs, charge codes)
- `apps/web/supabase/schemas/51-inaudit-permissions.sql`: Domain-specific permissions
- `apps/web/supabase/schemas/52-inaudit-rls-policies.sql`: RLS policies for domain tables
- `apps/web/supabase/schemas/61-rate-card-approval-workflow.sql`: Rate card approval workflow
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql`: Shipment tracking tables
- `apps/web/supabase/schemas/66-master-bills.sql`: Master bill of lading tables

## Naming Conventions

**Files:**
- Components: `kebab-case.tsx` (e.g., `freight-dashboard.tsx`, `invoice-detail-page.tsx`)
- Server actions: `kebab-case.ts` with descriptive suffix (e.g., `invoice-actions.ts`, `upload-actions.ts`)
- Schemas: `kebab-case.ts` (e.g., `create-invoice.schema.ts`)
- SQL schemas: `NN-descriptive-name.sql` (e.g., `50-inaudit-core.sql`)

**Directories:**
- Private route dirs: `_components/`, `_lib/`, `_hooks/`, `_actions/`
- Route groups: `(group-name)/` (e.g., `(marketing)`, `(user)`, `(auth)`, `(legal)`)
- Dynamic segments: `[param]/` (e.g., `[account]`, `[id]`, `[slug]`)

## Where to Add New Code

**New Domain Feature (e.g., "quotes"):**
- Route pages: `apps/web/app/home/[account]/quotes/page.tsx`
- UI components: `apps/web/app/home/[account]/quotes/_components/`
- Server actions: `apps/web/app/home/[account]/quotes/_lib/server/`
- Client hooks: `apps/web/app/home/[account]/quotes/_lib/hooks/`
- Zod schemas: `apps/web/app/home/[account]/quotes/_lib/schemas/`
- Types: `apps/web/app/home/[account]/quotes/_lib/types.ts`
- Tests: `apps/web/app/home/[account]/quotes/_lib/__tests__/` or `apps/web/app/home/[account]/quotes/__tests__/`

**New API Endpoint:**
- Route handler: `apps/web/app/api/quotes/route.ts`
- With params: `apps/web/app/api/quotes/[quoteId]/route.ts`
- Use `enhanceRouteHandler` wrapper

**New Database Table:**
- Schema definition: `apps/web/supabase/schemas/70-quotes.sql` (next available number)
- Migration: `apps/web/supabase/migrations/<timestamp>_create_quotes.sql`
- After applying: run `pnpm supabase:web:typegen` to regenerate types

**New Admin Page:**
- Route: `apps/web/app/admin/quotes/page.tsx`
- Wrap with `AdminGuard`: `export default AdminGuard(QuotesAdminPage)`
- Components: `apps/web/app/admin/quotes/_components/`

**New Shared Package:**
- Package: `packages/features/quotes/` with `src/`, `package.json` (name: `@kit/quotes`)
- Register in `pnpm-workspace.yaml` (automatic via `packages/**`)

**New Navigation Item:**
- Team nav: `apps/web/config/team-account-navigation-enhanced.config.tsx`
- Personal nav: `apps/web/config/personal-account-navigation.config.tsx`
- Admin nav: `apps/web/app/admin/_components/admin-sidebar.tsx`

**New Translation Keys:**
- Add to `apps/web/public/locales/en/<namespace>.json`
- Use via `<Trans i18nKey="namespace:key" />`

**Shared UI Component:**
- shadcn-style: `packages/ui/src/shadcn/`
- Custom: `packages/ui/src/makerkit/`

**Shared Utility:**
- App-specific: `apps/web/lib/utils/`
- Cross-package: `packages/shared/src/`

## Special Directories

**`_components/`:**
- Purpose: Route-specific React components (not exposed as routes)
- Generated: No
- Committed: Yes
- Convention: Prefix with `_` prevents Next.js from treating as route segment

**`_lib/`:**
- Purpose: Route-specific logic (client-side hooks, schemas, types)
- Generated: No
- Committed: Yes

**`_lib/server/`:**
- Purpose: Server-only code (actions, loaders, queries, services)
- Generated: No
- Committed: Yes
- Note: Files here should import `'server-only'` to prevent client bundling

**`.next/`:**
- Purpose: Next.js build output
- Generated: Yes
- Committed: No

**`apps/web/supabase/migrations/`:**
- Purpose: Database migration files (applied in order)
- Generated: Via `supabase migration new` or `supabase:db:diff`
- Committed: Yes

**`packages/supabase/src/database.types.ts`:**
- Purpose: Auto-generated TypeScript types from database schema
- Generated: Via `pnpm supabase:web:typegen`
- Committed: Yes

**`apps/web/content/`:**
- Purpose: CMS content managed by Keystatic
- Generated: No (manually authored)
- Committed: Yes

**`agent-os/`:**
- Purpose: AI agent configuration, specs, standards, workflows
- Generated: No
- Committed: Yes

## Key Packages

| Package | Path | Purpose |
|---------|------|---------|
| `@kit/ui` | `packages/ui/` | UI component library (shadcn + makerkit) |
| `@kit/next` | `packages/next/` | `enhanceAction`, `enhanceRouteHandler` wrappers |
| `@kit/supabase` | `packages/supabase/` | Supabase client factories, types, auth helpers |
| `@kit/auth` | `packages/features/auth/` | Auth components, hooks, captcha |
| `@kit/accounts` | `packages/features/accounts/` | Personal account API, components, hooks |
| `@kit/team-accounts` | `packages/features/team-accounts/` | Team account API, components, hooks, services |
| `@kit/admin` | `packages/features/admin/` | Admin dashboard, `AdminGuard` HOC |
| `@kit/notifications` | `packages/features/notifications/` | Notification components and hooks |
| `@kit/database-webhooks` | `packages/database-webhooks/` | Database webhook handler/router |
| `@kit/shared` | `packages/shared/` | Logger, events, shared utilities |
| `@kit/i18n` | `packages/i18n/` | i18n settings factory |
| `@kit/otp` | `packages/otp/` | OTP generation/verification for sensitive ops |
| `@kit/billing` | `packages/billing/core/` | Billing core abstractions |
| `@kit/billing-gateway` | `packages/billing/gateway/` | Billing provider gateway |
| `@kit/stripe` | `packages/billing/stripe/` | Stripe integration |
| `@kit/monitoring` | `packages/monitoring/api/` | Monitoring API layer |
| `@kit/sentry` | `packages/monitoring/sentry/` | Sentry error tracking |
| `@kit/token-usage` | `packages/token-usage/` | AI token usage tracking |
| `@kit/email-templates` | `packages/email-templates/` | Email template rendering |
| `@kit/mailers` | `packages/mailers/core/` | Mailer abstractions |
| `@kit/analytics` | `packages/analytics/` | Analytics integration |

## Feature Organization Pattern

Each domain feature follows the same co-location pattern within its route segment:

```
apps/web/app/home/[account]/<feature>/
├── page.tsx                    # Main page (Server Component)
├── layout.tsx                  # Optional feature layout
├── _components/                # Feature-specific React components
│   ├── feature-list.tsx        # List view component
│   ├── feature-detail.tsx      # Detail view component
│   └── feature-form.tsx        # Form component (typically 'use client')
├── _lib/
│   ├── types.ts                # TypeScript types/interfaces
│   ├── schemas/                # Zod validation schemas
│   ├── hooks/                  # React hooks (client-side)
│   ├── utils/                  # Utility functions
│   ├── __tests__/              # Unit tests
│   └── server/                 # Server-only code
│       ├── feature-actions.ts  # Server actions ('use server')
│       ├── feature-queries.ts  # Data loading functions
│       └── __tests__/          # Server-side tests
├── [id]/                       # Dynamic detail route
│   └── page.tsx                # Detail page
├── new/                        # Creation route
│   └── page.tsx                # Creation page
└── upload/                     # Upload route (if applicable)
    └── page.tsx                # Upload page
```

## Database Schema Organization

Schemas are numbered for dependency ordering:

| Range | Category | Key Files |
|-------|----------|-----------|
| 00-02 | Foundation | `00-privileges.sql`, `01-enums.sql`, `02-config.sql` |
| 03-07 | Accounts & Auth | `03-accounts.sql`, `04-roles.sql`, `05-memberships.sql`, `06-roles-permissions.sql`, `07-invitations.sql` |
| 08-16 | Platform | `08-billing-customers.sql`, `09-subscriptions.sql`, `11-notifications.sql`, `14-super-admin.sql`, `16-storage.sql` |
| 17 | Seed | `17-roles-seed.sql` |
| 29-30 | Subcontractors | `29-subcontractor-charge-code-markups.sql`, `30-update-subcontractor-aggregation-with-charge-markups.sql` |
| 50-56 | InAudit Core | `50-inaudit-core.sql` (domain tables), `51-inaudit-permissions.sql`, `52-inaudit-rls-policies.sql`, `53-inaudit-roles-seed.sql`, `54-inaudit-functions.sql` |
| 60-69 | Extensions | `61-rate-card-approval-workflow.sql`, `62-ai-token-tracking.sql`, `63-shipment-tracking-core.sql`, `66-master-bills.sql`, `67-shipment-documents-core.sql` |

---

*Structure analysis: 2026-03-25*
