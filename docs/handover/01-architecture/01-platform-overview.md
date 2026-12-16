# Platform Overview

## What is Trizel?

Trizel is a B2B logistics marketplace platform that connects **Shippers** (freight forwarders and importers/exporters) with **LSPs** (Logistics Service Providers). The platform's core product -- branded "InAudit" internally -- provides automated freight invoice auditing, rate card management, shipment tracking, and purchase order management.

The platform operates as a multi-tenant SaaS application where each business (shipper or LSP) operates within its own team account, with Row Level Security (RLS) enforcing strict data isolation at the database level.

---

## Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | Next.js (App Router, Turbopack) | 15 |
| UI Library | React (with React Compiler) | 19 |
| Language | TypeScript (strict mode) | 5.x |
| Styling | Tailwind CSS | 4 |
| Database | PostgreSQL via Supabase | 17 |
| Auth | Supabase Auth (PKCE, email/password, magic link) | - |
| Storage | Supabase Storage | - |
| Monorepo | Turborepo | - |
| Package Manager | pnpm | - |
| Testing | Playwright (e2e) | - |
| Starter Kit | MakerKit (commercial Next.js SaaS kit) | - |

### Hosting

- **Application**: Vercel with auto-deploy from `main` branch
- **Database & Auth**: Supabase (managed PostgreSQL with connection pooling)
- **Email**: Resend for transactional email delivery

---

## Monorepo Structure

The project uses Turborepo to manage a monorepo with three top-level directories: `apps/`, `packages/`, and `tooling/`.

### Applications (`apps/`)

```
apps/
  web/          # Main SaaS application (port 3000)
  dev-tool/     # Development utilities (port 3010)
  e2e/          # Playwright end-to-end tests
```

- **`apps/web`** is the primary Next.js application containing all routes, API endpoints, Supabase schemas, migrations, and seed data.
- **`apps/dev-tool`** provides developer utilities for local testing and debugging.
- **`apps/e2e`** contains Playwright test suites for end-to-end testing.

### Shared Packages (`packages/`)

All packages use the `@kit/` namespace for imports.

| Package | Import | Purpose |
|---------|--------|---------|
| `supabase` | `@kit/supabase` | Supabase client factories, types, database type generation |
| `ui` | `@kit/ui` | Shadcn-based component library (Button, Card, Dialog, etc.) |
| `features/auth` | `@kit/auth` | Authentication components and utilities |
| `features/team-accounts` | `@kit/team-accounts` | Team account management, workspace context, invitations |
| `features/accounts` | `@kit/accounts` | Personal account management, workspace context |
| `features/admin` | `@kit/admin` | Super admin dashboard and guards |
| `billing` | `@kit/billing` | Billing gateway abstraction |
| `email-templates` | `@kit/email-templates` | React Email templates |
| `mailers` | `@kit/mailers` | Email sending abstraction (Resend integration) |
| `notifications` | `@kit/notifications` | In-app notification system |
| `shared` | `@kit/shared` | Logger, utilities, shared types |
| `next` | `@kit/next` | Next.js utilities (enhanceAction, enhanceRouteHandler) |
| `i18n` | `@kit/i18n` | Internationalization settings and utilities |
| `otp` | `@kit/otp` | One-time password for sensitive operations |
| `database-webhooks` | `@kit/database-webhooks` | Database webhook handler |
| `monitoring` | `@kit/monitoring` | Error tracking and monitoring |
| `analytics` | `@kit/analytics` | Analytics integration |
| `token-usage` | `@kit/token-usage` | AI token usage tracking |
| `policies` | `@kit/policies` | Content security policies |
| `cms` | `@kit/cms` | Content management (Keystatic) |
| `mcp-server` | `@kit/mcp-server` | MCP server utilities |

### Tooling (`tooling/`)

Contains shared build configurations: ESLint, Prettier, TypeScript, and Tailwind configs used across all apps and packages.

---

## Route Organization

The Next.js App Router uses route groups (parenthesized directories) and dynamic segments to organize the application:

```
apps/web/app/
  (marketing)/          # Public pages: landing, blog, docs, contact, pricing
  (auth)/               # Authentication: sign-in, sign-up, password-reset, callback
  home/
    (user)/             # Personal account context (dashboard, settings, billing)
    [account]/          # Team account context ([account] = team slug)
  admin/                # Super admin section (AdminGuard protected)
  api/                  # API route handlers
  invite/               # Invitation acceptance flow
  join/                 # Team joining flow
```

### Key Route Details

- **`(marketing)/`** -- Public-facing pages. Uses `SiteHeader`/`SiteFooter`. Checks auth state to show login/dashboard links conditionally.
- **`(auth)/`** -- Authentication pages (sign-in, sign-up, verify-email, password-reset). No sidebar layout.
- **`home/(user)/`** -- Personal account dashboard. Uses `useUserWorkspace()` for context. Contains personal settings, billing.
- **`home/[account]/`** -- Team account workspace. The `[account]` param is the team **slug** (not UUID). Uses `useTeamAccountWorkspace()` for context. Contains: invoices, rate cards, carriers, vendors, customers, shipments, purchase orders, settings, members, billing.
- **`admin/`** -- Super admin panel. Protected by `AdminGuard` component that checks `is_super_admin()`. Contains account management, subscription approvals, system configuration.
- **`api/`** -- REST API endpoints for webhooks, email ingestion, admin operations, external integrations.

### Dynamic Dashboard Routing

The team account home page (`home/[account]/page.tsx`) dynamically selects the dashboard component based on the user's role:

1. **Partner** users see `PartnerDashboard`
2. **Customer** users (on LSP accounts) see `CustomerDashboard`
3. **Vendor** users see `VendorDashboard`
4. **Default** (account owners/admins) see `FreightDashboard`

---

## Configuration Files

All configuration lives in `apps/web/config/`:

| File | Purpose |
|------|---------|
| `app.config.ts` | Application name, description, URLs, general settings |
| `feature-flags.config.ts` | Feature toggles parsed from `NEXT_PUBLIC_*` env vars via Zod |
| `auth.config.ts` | Auth provider settings, redirect paths |
| `paths.config.ts` | Route path constants used across the app |
| `billing-lsp.config.ts` | Billing plans and pricing for LSP accounts |
| `billing-shipper.config.ts` | Billing plans and pricing for Shipper accounts |
| `billing.config.ts` | Shared billing configuration |
| `team-account-navigation-enhanced.config.tsx` | Sidebar navigation items for team accounts |
| `personal-account-navigation.config.tsx` | Sidebar navigation for personal accounts |

### Feature Flags

Feature flags are defined in `feature-flags.config.ts` using Zod validation. Key flags:

- `enableSignup` -- Public signup (default: `false` for invite-only)
- `enableTeamAccounts` / `enableTeamCreation` -- Team account features
- `enablePricing` / `enableFaq` -- Marketing page sections
- `enableEnhancedInvoiceExtraction` -- Advanced invoice data extraction
- `enableCookieConsent` / `enableClarity` -- Privacy and analytics
- `enableNotifications` / `realtimeNotifications` -- Notification system

---

## Component Organization Pattern

Each route directory follows a consistent organization:

```
app/home/[account]/invoices/
  page.tsx                    # Route page (Server Component)
  _components/                # Route-specific React components
    invoice-list.tsx
    invoice-detail.tsx
  _lib/                       # Client-side utilities
    schemas.ts                # Zod validation schemas
    types.ts                  # TypeScript types
    server/                   # Server-only utilities
      server-actions.ts       # Server Actions (mutations)
      invoice.service.ts      # Business logic services
```

- **`_components/`** -- Route-specific components. Prefixed with `_` to exclude from Next.js routing.
- **`_lib/`** -- Client-safe utilities (schemas, types, constants).
- **`_lib/server/`** -- Server-only code (imported with `import 'server-only'`). Contains Server Actions and service classes.

Global shared components live in `packages/ui/` (UI primitives) and `packages/features/` (feature-level components like auth forms, team management).

---

## Development Commands

```bash
# Start development
pnpm dev                        # All apps in parallel
pnpm --filter web dev           # Web app only (port 3000)
pnpm --filter dev-tool dev      # Dev tools only (port 3010)

# Build
pnpm build                      # Build all apps

# Code quality
pnpm lint                       # ESLint across all packages
pnpm format                     # Prettier formatting
pnpm typecheck                  # TypeScript type checking
pnpm test                       # Run test suites

# Database
pnpm supabase:web:start         # Start local Supabase
pnpm supabase:web:typegen       # Generate TypeScript types from schema
pnpm --filter web supabase migration new <name>   # Create new migration
pnpm --filter web supabase db push                 # Apply migrations
```

**Critical warning**: Never run `pnpm supabase:web:reset` or any database reset command -- it destroys all data including user accounts and test data.

---

## Environment Variables

The application uses two categories of environment variables:

- **`NEXT_PUBLIC_*`** -- Exposed to the client bundle. Used for feature flags, Supabase URL/anon key, app URLs.
- **Server-only** -- Never exposed to client. Includes `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, API secrets.

Key variables are documented in `.env.example` at the project root.
