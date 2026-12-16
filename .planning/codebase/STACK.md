# Technology Stack

**Analysis Date:** 2026-03-25

## Languages

**Primary:**
- TypeScript 5.9.3 - All application code, packages, and tooling
- SQL (PostgreSQL 17) - Database schemas, migrations, RLS policies, functions

**Secondary:**
- TypeScript/Deno - Supabase Edge Functions (`apps/web/supabase/functions/`)

## Runtime

**Environment:**
- Node.js >= 20.10 (`.nvmrc` specifies `20.10`)
- Deno - Supabase Edge Functions runtime

**Package Manager:**
- pnpm 10.19.0 (declared in `package.json` `packageManager` field)
- Lockfile: present (`pnpm-lock.yaml`, lockfileVersion 9.0)
- Catalog: pnpm workspace catalog for shared dependency versions (`pnpm-workspace.yaml`)

## Frameworks

**Core:**
- Next.js 16.1.5 - App Router with Turbopack dev server (`apps/web/next.config.mjs`)
- React 19.2.4 - UI rendering
- React Compiler - Available but currently **disabled** (`ENABLE_REACT_COMPILER = false` in `apps/web/next.config.mjs`)

**Testing:**
- Vitest 2.1.8 - Unit and integration tests (`apps/web/vitest.config.ts`)
- Testing Library (React 16.1.0, DOM 10.4.0, jest-dom 6.6.3) - Component testing
- Playwright 1.58.0 - End-to-end tests (`apps/e2e/package.json`)

**Build/Dev:**
- Turborepo 2.7.6 - Monorepo task orchestration (`turbo.json`)
- Turbopack - Next.js dev server bundler (configured in `apps/web/next.config.mjs`)
- @next/bundle-analyzer - Production bundle analysis

## Monorepo Structure

**Workspace Configuration:** `pnpm-workspace.yaml`
```
apps/*        - Applications (web, dev-tool, e2e)
packages/**   - Shared packages (nested)
tooling/*     - Build tools and configs
```

**Applications:**
- `apps/web` - Main Next.js SaaS application (port 3000)
- `apps/dev-tool` - Development utilities (port 3010), uses `@ai-sdk/openai`
- `apps/e2e` - Playwright E2E test suite

**Shared Packages (`packages/`):**
| Package | Purpose |
|---------|---------|
| `@kit/ui` | Shadcn/Radix component library |
| `@kit/supabase` | Supabase client wrappers, types, hooks |
| `@kit/auth` | Authentication utilities |
| `@kit/accounts` | Personal account features |
| `@kit/team-accounts` | Team account features |
| `@kit/admin` | Super admin features |
| `@kit/billing-gateway` | Billing provider abstraction (Stripe, LemonSqueezy, manual) |
| `@kit/billing` | Billing core types |
| `@kit/mailers` | Email provider abstraction (Resend, Nodemailer) |
| `@kit/email-templates` | React Email templates |
| `@kit/monitoring` | Error tracking abstraction (Sentry) |
| `@kit/analytics` | Analytics abstraction (pluggable providers) |
| `@kit/i18n` | Internationalization setup |
| `@kit/notifications` | In-app notification system |
| `@kit/database-webhooks` | Supabase DB webhook handlers |
| `@kit/cms` | CMS abstraction (Keystatic, WordPress) |
| `@kit/token-usage` | AI token usage tracking and display |
| `@kit/otp` | One-time password verification |
| `@kit/next` | Next.js utilities (enhanceAction, enhanceRouteHandler) |
| `@kit/shared` | Shared utilities, logger, registry pattern |
| `@kit/mcp-server` | MCP server implementation |

**Tooling (`tooling/`):**
| Package | Purpose |
|---------|---------|
| `@kit/eslint-config` | Shared ESLint configuration |
| `@kit/prettier-config` | Shared Prettier configuration |
| `@kit/tsconfig` | Shared TypeScript configuration |
| `tooling/scripts` | Build/dev scripts |

## Key Dependencies

**Critical:**
| Package | Version | Purpose |
|---------|---------|---------|
| `next` | 16.1.5 | Full-stack React framework |
| `react` / `react-dom` | 19.2.4 | UI rendering |
| `@supabase/supabase-js` | 2.93.1 | Database/auth client |
| `zod` | 3.25.76 (global override) | Schema validation |
| `react-hook-form` | 7.71.1 | Form state management |
| `@hookform/resolvers` | 5.2.2 | Zod resolver for forms |
| `@tanstack/react-query` | 5.90.20 | Client-side data fetching/caching |
| `@tanstack/react-table` | 8.21.3 | Data table rendering |

**UI:**
| Package | Version | Purpose |
|---------|---------|---------|
| `tailwindcss` | 4.1.18 | Utility-first CSS (v4) |
| `radix-ui` | 1.4.3 | Accessible UI primitives (via `@kit/ui`) |
| `lucide-react` | 0.563.0 | Icon library |
| `recharts` | 2.15.3 | Data visualization / charts |
| `cmdk` | 1.1.1 | Command palette |
| `sonner` | 2.0.7 | Toast notifications |
| `class-variance-authority` | 0.7.1 | Component variant styling |
| `tailwind-merge` | 3.4.0 | Tailwind class merging |

**Domain-Specific:**
| Package | Version | Purpose |
|---------|---------|---------|
| `leaflet` / `react-leaflet` | 1.9.4 / 5.0.0 | Map rendering (freight routes) |
| `xlsx` | 0.18.5 | Excel file import/export |
| `papaparse` | 5.5.3 | CSV parsing |
| `jspdf` / `jspdf-autotable` | 3.0.1 / 5.0.2 | PDF generation |
| `date-fns` | 4.1.0 | Date manipulation |
| `@hello-pangea/dnd` | 18.0.1 | Drag and drop |
| `react-dropzone` | 14.3.8 | File upload dropzone |
| `react-grid-layout` | 1.5.2 | Dashboard grid layout |
| `handlebars` | 4.7.8 | Email template rendering (in `@kit/database-webhooks`) |

**Infrastructure:**
| Package | Version | Purpose |
|---------|---------|---------|
| `pino` / `pino-pretty` | - / 13.0.0 | Structured logging |
| `@sentry/nextjs` | 10.37.0 | Error tracking (optional) |
| `stripe` | 20.2.0 | Payment processing |
| `@edge-csrf/nextjs` | 2.5.3-cloudflare-rc1 | CSRF protection |
| `@nosecone/next` | 1.0.0 | Security headers |
| `@marsidev/react-turnstile` | 1.4.1 | Cloudflare Turnstile captcha |
| `i18next` / `react-i18next` | 25.8.0 / 16.5.3 | Internationalization |
| `next-themes` | 0.4.6 | Dark/light mode |
| `@keystatic/next` | 5.0.4 | Keystatic CMS integration |

## Configuration

**TypeScript:**
- Strict mode enabled (`tsconfig.json`: `"strict": true`)
- `noUncheckedIndexedAccess: true` for safer index access
- Base config at `tooling/typescript/` extended by all packages
- Path aliases in `apps/web/tsconfig.json`: `~/*` -> `./app/*`, `~/config/*`, `~/lib/*`

**Build:**
- `apps/web/next.config.mjs` - Next.js config with Turbopack, optimizePackageImports, module aliases
- `apps/web/postcss.config.mjs` - PostCSS with Tailwind CSS v4, cssnano in production
- `turbo.json` - Turborepo task definitions with caching
- TypeScript build errors ignored in Next.js build (`ignoreBuildErrors: true`) - linting/typechecking done separately in CI

**Feature Flags:**
- `apps/web/config/feature-flags.config.ts` - Zod-validated feature flags from env vars
- Key flags: `enableTeamAccounts`, `enableSignup` (default false = invite-only), `enableEnhancedInvoiceExtraction`, `enableCookieConsent`, `enableClarity`

**Internationalization:**
- `apps/web/lib/i18n/i18n.settings.ts` - i18n configuration
- Default language: English (`en`)
- Namespaces: common, auth, account, teams, billing, marketing, admin
- Translation files: `apps/web/public/locales/<locale>/<namespace>.json`

## Database

**System:** PostgreSQL 17 (via Supabase)
- Local port: 54322
- Schema files: `apps/web/supabase/schemas/*.sql` (numbered for dependency ordering, 00-69+)
- Migrations: `apps/web/supabase/migrations/`
- Type generation: `supabase gen types typescript --local` -> `packages/supabase/src/database.types.ts` and `apps/web/lib/database.types.ts`
- Config: `apps/web/supabase/config.toml`

**Edge Functions (Deno):**
- `apps/web/supabase/functions/process-invoice/` - AI invoice extraction with Gemini
- `apps/web/supabase/functions/process-incoming-emails/` - Email ingestion and AI processing
- `apps/web/supabase/functions/process-pending-invoices/` - Batch invoice processing

## Platform Requirements

**Development:**
- Node.js >= 20.10
- pnpm 10.19.0
- Supabase CLI (local development)
- Docker (for local Supabase)

**Production:**
- Vercel (deployment target, `apps/web/vercel.json` with cron jobs)
- Supabase (hosted PostgreSQL, Auth, Storage, Edge Functions)
- Three environments: develop, qa, Production (deploy via GitHub Actions)

---

*Stack analysis: 2026-03-25*
