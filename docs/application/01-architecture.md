# Application Architecture — Code Structure

How the Trizel codebase is organised, the layers inside the monolith, how a request flows from
the browser to the database, and the conventions every feature follows.

> **Read this first if you are new.** It describes *both* the client and server sides, because
> Trizel is **one Next.js App Router monolith** — there is no separate backend service. For any
> feature, the UI, the server actions, the services and the database policies live together.

**Last reviewed:** 2026-11-30 (TRZ-533: the scratch files at the `apps/web` root are gone, the housekeeping note says so; before that 2026-11-26 TRZ-530, TRZ-531: a page for one kind of account refuses every other kind on the server, `requireAccountType`, and a test lists every page under `home/[account]`, §5; before that 2026-11-23 TRZ-526: `rfqs/`, `services/` and `analytics/` removed from the route tree; TRZ-527: `connections/` and `validations/` are closed addresses and leave the route tree; before that 2026-11-18 TRZ-359: list queries past 1,000 rows read with `fetchAllRows`, `docs/application/06-row-cap.md`; before that 2026-11-16 TRZ-357: the gate census)

---

## 1. What kind of application is this?

- A **single Next.js 16 (App Router) application** (`apps/web`) deployed to **Vercel** (serverless).
- Built on **MakerKit**, a commercial Next.js SaaS starter, then heavily extended for freight
  logistics. MakerKit provides team accounts, memberships, roles, invitations and billing; Trizel
  adds rate cards, invoice audit, shipments/POs, and the shipper/LSP relationship graph.
- **Supabase** (PostgreSQL + Auth + Storage + Edge Functions) is the backend platform.
  **Row Level Security (RLS)** in Postgres is the real authorization layer — the app rarely does
  manual access checks with the standard client.
- Organised as a **Turborepo monorepo** managed with **pnpm**.

There is no Express/Nest/Django server. What people usually call "the backend" is, here, five things:
**middleware (`proxy.ts`)**, **Server Actions**, **Route Handlers** (`app/api`), **Supabase Edge
Functions** (Deno), and **Postgres + RLS**. See §7 (request lifecycle).

### Tech stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React 19 (React Compiler), Tailwind CSS 4, shadcn/ui (`@kit/ui`) |
| Language | TypeScript (strict) |
| Database / Auth / Storage | Supabase (PostgreSQL 17, Supabase Auth PKCE, Storage buckets) |
| AI | Google Gemini 2.5 Flash (raw REST, no SDK) — invoice extraction only |
| Email | Resend (outbound + inbound ingestion) |
| Hosting | Vercel (app + cron) |
| Monorepo / package mgr | Turborepo + pnpm |
| Testing | Vitest (unit), Playwright (`apps/e2e`) |

---

## 2. Monorepo layout

```
trizel-ai/
├── apps/
│   ├── web/          # The main application (everything of substance lives here)
│   ├── dev-tool/     # Developer utilities (port 3010)
│   └── e2e/          # Playwright end-to-end tests
├── packages/         # Shared @kit/* packages (see §4)
├── tooling/          # Shared build config: eslint / prettier / typescript / scripts
├── docs/             # This documentation (+ legacy docs)
├── .planning/        # "GSD" milestone-tracking workflow (shipment-tracking track, historical)
├── .github/workflows/# CI/CD (see infra doc)
├── turbo.json        # Turborepo pipeline
├── pnpm-workspace.yaml
└── CLAUDE.md / AGENTS.md  # AI-assistant guidance (note: some references are stale)
```

- **`apps/web`** — the Next.js app: all routes, API endpoints, Supabase schemas/migrations/edge
  functions, config, and app-specific packages.
- **`apps/dev-tool`** — local developer utilities.
- **`apps/e2e`** — Playwright suites.
- **`packages/`** — reusable libraries under the `@kit/*` namespace.
- **`tooling/`** — shared eslint/prettier/tsconfig/tailwind + scripts.

---

## 3. Inside `apps/web`

```
apps/web/
├── app/                # Next.js App Router (routes, api, layouts) — see §5
├── components/         # App-level shared React components
├── config/             # Typed configuration (see §8)
├── content/            # Keystatic CMS content
├── lib/                # App-level utilities (i18n, billing helpers, env, server helpers)
├── public/             # Static assets + i18n locale JSON (public/locales/<lng>/<ns>.json)
├── styles/             # Global styles / Tailwind
├── supabase/           # Database + edge functions (see database & infra docs)
│   ├── schemas/        # Declarative schema mirror (00-82) — NOT the source of truth
│   ├── migrations/     # ~492 migrations — the REAL source of truth (timestamp order)
│   ├── functions/      # Deno Edge Functions (Gemini extraction, email processing)
│   ├── seed.sql / seeds/
│   └── config.toml
├── test/               # Vitest setup
├── proxy.ts            # Middleware (auth/session/CSRF/MFA) — see §6
├── instrumentation.ts  # Monitoring (Sentry) registration
├── vercel.json         # Cron schedules
├── next.config.mjs
└── package.json
```

> **Housekeeping note:** the loose scratch files that used to sit at the root of `apps/web` and in
> `apps/web/supabase/` (`debug_*.sql`, `check_*.sql`, `find_*.sql`, `test-*.sh`, `edge_functions.log`, a schema dump)
> were removed by #749 and TRZ-533. The two scripts left at the root are local-development tools documented in
> `docs/infra/01-devops.md` section 8: `serve-functions-local.sh` and `start-supabase-with-env.sh`. There is also a
> nested `apps/web/packages/` directory holding a partial copy of some shared code — prefer the canonical
> `packages/*` at the repo root when they overlap.

### Config-file quick map (`apps/web/config/`)

| File | Purpose |
|------|---------|
| `app.config.ts` | App name, URLs, general settings |
| `paths.config.ts` | Route path constants |
| `auth.config.ts` | Auth provider settings, redirect paths |
| `feature-flags.config.ts` | Zod-validated feature flags from `NEXT_PUBLIC_*` env vars |
| `billing-lsp.config.ts` / `billing-shipper.config.ts` | Static plan definitions per account type |
| `billing.config.ts` / `billing.sample.config.ts` | Personal/marketing billing config (MakerKit sample) |
| `team-account-navigation-enhanced.config.tsx` | The active sidebar nav factory (role/type aware) |
| `team-account-navigation.config.tsx` / `personal-account-navigation.config.tsx` | Older/personal nav |
| `hidden-nav-items.ts` | Nav items to hide |

---

## 4. The `@kit/*` package map

All shared packages import as `@kit/<name>`.

| Package | Import | Purpose |
|---------|--------|---------|
| `next` | `@kit/next` | `enhanceAction` (server actions) + `enhanceRouteHandler` (route handlers) |
| `supabase` | `@kit/supabase` | Supabase client factories (server/admin/browser/middleware) + generated `database.types.ts` |
| `ui` | `@kit/ui` | shadcn-based design system + MakerKit components (`Button`, `If`, `Trans`, `toast`, …) |
| `shared` | `@kit/shared` | Logger (`getLogger`), shared utilities |
| `i18n` | `@kit/i18n` | Internationalization settings |
| `features/accounts` | `@kit/accounts` | Personal-account API + `useUserWorkspace()` |
| `features/team-accounts` | `@kit/team-accounts` | Team accounts, workspace context, invitations, **`createRateValidationService`** (invoice validation) |
| `features/admin` | `@kit/admin` | Super-admin utilities (`isSuperAdmin`), `AdminGuard` |
| `features/auth` | `@kit/auth` | Auth flows & UI |
| `features/invoices` | `@kit/*` | Invoice feature package |
| `features/notifications` | `@kit/notifications` | In-app notifications |
| `features/storage` | `@kit/*` | Storage helpers |
| `features/usage-tracking` | `@kit/*` | Usage tracking feature |
| `billing` (+ `billing-gateway`, `stripe`, `lemon-squeezy`, `manual-billing`) | `@kit/billing*` | Billing abstraction; **manual** provider is the one actually used |
| `mailers` (+ `resend`, `nodemailer`, `mailers-shared`) | `@kit/mailers` | Email sending; Resend is the production sender |
| `email-templates` | `@kit/email-templates` | React-Email templates |
| `database-webhooks` | `@kit/database-webhooks` | Supabase DB-webhook verification + router |
| `token-usage` | `@kit/token-usage` | AI token metering (Gemini) — Trizel-specific |
| `monitoring` (+ core/sentry/api) | `@kit/monitoring` | Error monitoring / instrumentation |
| `analytics` | `@kit/analytics` | Analytics abstraction (currently a no-op Null provider) |
| `cms` (+ keystatic/wordpress) | `@kit/cms` | CMS abstraction (Keystatic active) |
| `otp` | `@kit/otp` | One-time passwords for sensitive ops |
| `policies` | `@kit/policies` | Legal/policy content |
| `mcp-server` | `@kit/mcp-server` | MakerKit dev MCP tooling (build-time, not runtime) |

---

## 5. Route organization (App Router)

Routes live under `apps/web/app/`. Parenthesised folders are **route groups** (no URL segment);
`[bracketed]` folders are **dynamic segments**; `_prefixed` folders are **excluded from routing**
(components/utilities).

```
app/
├── (marketing)/        # Public site: landing, blog, docs, contact, pricing
├── (auth)/             # sign-in, sign-up, password reset, callback, vendor-onboarding
├── home/
│   ├── (user)/         # Personal account: settings, billing, usage, upgrade-to-{lsp,shipper}, applications
│   └── [account]/      # TEAM account workspace — [account] is the team SLUG (not UUID). See below.
├── admin/              # Super-admin panel (AdminGuard): accounts, pricing, subscription-requests,
│                       #   + master data (carriers, countries, currencies, incoterms, locations, …)
├── api/                # Route handlers: crons, webhooks, email ingest, invoices, rate-cards, …
├── approve/            # External magic-link approval pages (invoices + rate cards)
├── onboarding/         # LSP onboarding wizard
├── join/ · invite* · identities/ · claim-business/  # Invitation / account-claim flows
├── auth/               # Auth callback + partner-invitation acceptance
├── teams/ · update-password/ · healthcheck/
├── layout.tsx · error.tsx · global-error.tsx · not-found.tsx · robots.ts · sitemap.xml
```

### The team workspace: `home/[account]/`

`[account]` is the account **slug**. `home/[account]/page.tsx` picks the dashboard by the user's
role (Partner → Customer → Vendor → default Freight — see the Accounts/RBAC business doc). The
workspace hosts ~27 feature areas, each its own folder:

```
home/[account]/
  invoices/  rate-cards/  my-rate-cards/  customer-rates/
  charge-codes/  charge-templates/  units-of-measurement/
  vendors/  customers/  partners/  vendor-onboarding/  vendor-profile/
  shipments/  purchase-orders/  assigned-pos/
  tasks/
  billing/  usage/  subscription-status/  upgrade/  pending-activation/
  members/  settings/
```

**Pages for one kind of account (TRZ-530, TRZ-531).** The menu shows an LSP account the LSP pages and a shipper
account the shipper pages, but an address works whether or not it is in the menu. So a page that belongs to one kind
of account calls `requireAccountType(accountSlug, 'lsp' | 'shipper')` (`home/[account]/_lib/server/require-account-type.ts`)
before it loads anything, and any other kind of account, or one with no type, gets 404. The check reuses the cached
workspace load, so it costs no query. A client-component page cannot run it, so a `layout.tsx` on its segment does
(`charge-templates/`, `settings/charge-code-mappings/`). The server pages still check for themselves, because Next.js
can render a page without running its layout again. `home/[account]/__tests__/page-account-types.test.ts` lists every
page as `lsp`, `shipper` or `shared`: a new page fails it until it is listed, and an `lsp` or `shipper` page fails it
until it makes the check. The classification follows the menu config; a shared page decides inside what it shows.

Closed addresses, which answer 404 because their page files are removed:
- `connections/` and `validations/` (TRZ-527), until they are built or retired; the unused validations components stay
  in `validations/_components`. `home/[account]/__tests__/closed-addresses.test.ts` lists them.
- LSP Web's coming-soon `rfqs/`, `services/` and `analytics/` pages, and `settings/banking` and `settings/certifications`
  (TRZ-526; banking and certifications are tabs of the Company Profile).
  `home/[account]/__tests__/lsp-closed-addresses.test.ts` lists them.

### API route handlers: `app/api/`

Key groups (full detail in the Infra doc):

- **`api/cron/*`** — `process-emails`, `process-shipment-emails`, `validate-invoices`,
  `auto-reject-expired-rate-cards`, plus (unregistered) `billing`, `billing-cycle`,
  `refresh-exchange-rates`.
- **`api/email/ingest`** — Resend inbound webhook (invoices + shipments).
- **`api/db/webhook`** — Supabase database webhooks router.
- **`api/billing/webhook`** — Stripe/billing webhook (dormant — manual billing is used).
- **`api/approve`** — external invoice approval endpoint.
- **`api/admin/*`** — super-admin operations (accounts, pricing tiers, master data).
- **`api/invoices/*`, `api/rate-cards/*`, `api/exchange-rates`, `api/token-usage/*`, …** — feature endpoints.
- **No debug or test routes.** The four debug/test API routes and the `rate-cards/test-query` page were
  removed (TRZ-315). `apps/web/scripts/check-no-debug-routes.mjs` runs before every `next build` and in CI
  (`no-debug-routes.yml`), and fails when a routable segment is named for debugging or testing (`debug`,
  `test`, `seed`, `e2e`, `dbg`, `dev`, `mock`, `sandbox`, `playground`, `scratch`, matched on word
  stems across camelCase, dots and percent-escapes) or a `preview`/`previews` segment appears outside the one allow-listed route (`api/admin/documents/[id]/preview`). The
  four `preview/option*` landing-page variants were deleted with it. Put test helpers in a
  private folder (`_lib`, `__tests__`), which the App Router does not serve.
- **Every route and server action names its gate (TRZ-357).** `apps/web/scripts/check-gate-census.mjs` fails the
  build, a push and the clean room when an exported route method or `'use server'` export is not declared in
  `apps/web/scripts/gate-census.json` with a gate its code bears out. See [Testing §6](./03-testing.md).

---

## 6. The per-feature folder convention

Every feature folder follows the same shape. This is the single most important pattern to learn —
it is why there is no separate "frontend" and "backend": **a feature's UI and its server logic sit
side by side.**

```
home/[account]/invoices/
├── page.tsx                     # Route entry — a Server Component (initial data fetch)
├── loading.tsx                  # Suspense fallback
├── [id]/                        # Nested dynamic route (invoice detail)
├── _components/                 # Route-specific React components (client + server)
│   ├── invoice-list.tsx
│   └── invoice-detail.tsx
└── _lib/                        # Route-specific utilities
    ├── schemas/                 # Zod validation schemas (input contracts)
    ├── types.ts                 # TypeScript types
    ├── invoice-status.ts        # Client-safe helpers/constants
    └── server/                  # SERVER-ONLY code (import 'server-only')
        ├── *-actions.ts         # Server Actions (mutations) — the write path
        ├── *.service.ts         # Business-logic services
        └── *-queries.ts         # Read helpers
```

- **`_components/`** — React components for this route. `'use client'` is added only where
  interactivity/hooks are needed; otherwise components are Server Components.
- **`_lib/`** — client-safe utilities: Zod schemas, types, pure helpers.
- **`_lib/server/`** — server-only logic (marked with `import 'server-only'`). This is where the
  "backend" of a feature lives: Server Actions (`enhanceAction`), services, and query helpers.

Global/shared UI lives in `packages/ui` (`@kit/ui`) and `apps/web/components/`. Cross-feature
business logic lives in `packages/features/*`.

---

## 7. Request lifecycle — how a request flows

There is no single "API layer." Depending on what's happening, one of these paths runs:

```
                          ┌─────────────────────────────────────────┐
  Browser ── request ───▶ │  proxy.ts (middleware)                  │
                          │  CSRF · Supabase session · MFA gate ·    │
                          │  super-admin gate · safe redirects       │
                          └───────────────┬─────────────────────────┘
                                          │
        ┌─────────────────────────────────┼──────────────────────────────────┐
        ▼                                 ▼                                    ▼
  READ (page render)              WRITE (mutation)                    EXTERNAL / MACHINE
  Server Component                Server Action                       Route Handler (app/api)
  page.tsx / layout.tsx          _lib/server/*-actions.ts             enhanceRouteHandler
  getSupabaseServerClient()      enhanceAction({auth, schema})        (crons, webhooks, email ingest)
        │                                 │                                    │
        │                          Service layer (_lib/server/*.service.ts) — business logic
        │                                 │                                    │
        └───────────────┬─────────────────┴────────────────────┬──────────────┘
                        ▼                                        ▼
              Supabase (PostgreSQL)                      Supabase Edge Functions (Deno)
              RLS = authorization                        Gemini extraction, email processing
              Storage buckets                            supabase/functions/*
```

1. **Middleware — `apps/web/proxy.ts`.** Runs on almost every request (see its `config.matcher`).
   Applies CSRF protection (`@edge-csrf/nextjs`), refreshes the Supabase session
   (`createMiddlewareClient`), enforces MFA (`checkRequiresMultiFactorAuthentication`), gates
   super-admin routes (`isSuperAdmin`), and computes safe redirects. *(Next.js renamed the
   middleware file to `proxy.ts`; older docs/`CLAUDE.md` still say `middleware.ts`.)*

2. **Reads — Server Components.** `page.tsx`/`layout.tsx` fetch data on the server via
   `getSupabaseServerClient()` (from `@kit/supabase/server-client`). Because the query runs as the
   authenticated user, **RLS automatically enforces access** — no manual authorization needed.
   Independent fetches use `Promise.all()` for parallelism.

3. **Writes — Server Actions.** All mutations go through `enhanceAction` (from `@kit/next/actions`,
   defined in `packages/next/src/actions/index.ts`), which wraps the action with **Zod input
   validation + authentication** (and optional CAPTCHA). Actions live in `_lib/server/*-actions.ts`.
   ```ts
   'use server';
   import { enhanceAction } from '@kit/next/actions';

   export const createRateCard = enhanceAction(
     async (data, user) => { /* data is validated, user is authenticated */ },
     { auth: true, schema: CreateRateCardSchema },
   );
   ```

4. **Route Handlers — `app/api/*`.** For machine/external callers (webhooks, crons, email ingest,
   REST endpoints) via `enhanceRouteHandler` (from `@kit/next/routes`,
   `packages/next/src/routes/index.ts`). Some are `auth:false` and verify their own secret/signature
   (cron `CRON_SECRET`, Resend Svix signature, Supabase webhook signature).

5. **Services.** Non-trivial business logic is extracted into `*.service.ts` classes/factories in
   `_lib/server/` or in `packages/features/*` (e.g. `createRateValidationService` in
   `@kit/team-accounts` powers invoice validation).

6. **Database + RLS.** PostgreSQL with RLS policies on every tenant-scoped table (keyed on
   `account_id`). The **admin client** (`getSupabaseServerAdminClient`) bypasses RLS and is used
   only in crons/webhooks/admin ops with manual authorization checks.

7. **Edge Functions (Deno).** `apps/web/supabase/functions/*` run AI extraction (Gemini) and email
   processing off the main request path (invoked by crons or fire-and-forget).

---

## 8. Key patterns & where they live

| Pattern | Import / location | Notes |
|---------|-------------------|-------|
| Server Action | `enhanceAction` from `@kit/next/actions` | Zod + auth wrapper for all mutations |
| Route Handler | `enhanceRouteHandler` from `@kit/next/routes` | For api routes, webhooks, crons |
| Server client (RLS) | `getSupabaseServerClient` from `@kit/supabase/server-client` | Default for reads/writes |
| Admin client (bypass RLS) | `getSupabaseServerAdminClient` | Crons/webhooks only — validate manually |
| Client data fetching | `useSupabase` + `@tanstack/react-query` | Interactive components |
| Forms | `react-hook-form` + `zodResolver` + `@kit/ui/form` | Schema in a separate file; submit calls a server action |
| Conditional rendering | `<If>` from `@kit/ui/if` | Preferred over inline ternaries |
| Translations | `<Trans>` from `@kit/ui/trans` | Locale JSON in `public/locales/<lng>/<ns>.json` |
| Logging | `getLogger` from `@kit/shared/logger` | Structured logs with a context object |
| Workspace context (team) | `useTeamAccountWorkspace()` from `@kit/team-accounts` | `{ account, user, accounts }` |
| Workspace context (personal) | `useUserWorkspace()` from `@kit/accounts` | `{ user, account }` |
| Types from DB | `Tables<'name'>` from `@kit/supabase/database` | Prefer inferring from generated types |
| Super-admin guard | `AdminGuard(Page)` from `@kit/admin/components/admin-guard` | Wraps admin pages |

---

## 9. Data-fetching & authorization model (summary)

- **Server Components are the default** for initial data loads; they inherit RLS.
- **RLS is the authorization layer.** With the standard client, trust RLS — do not add defensive
  app-level checks. With the **admin client**, you must validate everything manually.
- **Never pass sensitive data or server env vars to Client Components** (only `NEXT_PUBLIC_*` is
  client-safe).
- Validate all external input with **Zod** (server action schemas, route handler schemas, query
  params, cookies).
- **PostgREST cuts every response at 1,000 rows, silently.** A query that can match more pages for
  the screen (`.range`), counts in the database (`head: true`), or reads every row with
  `fetchAllRows` (`apps/web/lib/server/fetch-all-rows.ts`) and shows `truncated` with
  `ListCutNotice`. See [`06-row-cap.md`](./06-row-cap.md) (TRZ-359).

---

## 10. Conventions, gotchas & known tech debt

- **Source of truth for the schema is `migrations/`, not `schemas/`.** The `schemas/*.sql` files are
  a partially-maintained declarative mirror (with numbering collisions, e.g. two `52-` files) —
  many tables exist only in migrations. Always verify against `apps/web/supabase/migrations/`.
- **Middleware is `proxy.ts`**, not `middleware.ts` (the `CLAUDE.md` reference is stale).
- **Debug scratch files:** the debug routes are gone and the build refuses new ones (TRZ-315, see §5 and §3 of the DevOps doc).
  Loose `debug_*.sql` scratch files remain at the `apps/web/` root; they are not served or built, but
  are tech debt to clean up. The two debug database functions (`debug_vendor_rate_card_access`, which
  the removed `debug-vendor-access` route called, and `debug_line_item_validations`) are dropped by
  `20261103120000_drop_debug_rpc_functions.sql`, because PostgREST serves any executable function at
  `/rest/v1/rpc/<name>` whether or not an app route calls it.
- **Role lists are hard-coded in two TS files** (`packages/features/team-accounts/src/lib/role-helpers.ts`
  and `.../components/members/roles-data-provider.tsx`) and can drift from the DB `roles` table; keep
  them in sync when adding roles (see Accounts/RBAC business doc).
- **Two billing pricing sources** (static TS config vs DB `pricing_tiers`) — DB wins at runtime with
  a silent fallback to static (see Billing business doc).
- **Dark mode only** — use Tailwind semantic classes (`bg-background`, `text-muted-foreground`), not
  hard-coded colours.
- **Verification before commit:** `pnpm typecheck` → `pnpm lint` → `pnpm format`. Never run any
  Supabase reset command — it destroys data.

---

## Related docs

- **Business** modules: [`../business/`](../business/) — what each feature does and who can do it.
- **Database**: [`../database/01-data-model.md`](../database/01-data-model.md) — tables, enums, RLS.
- **Infra / DevOps**: [`../infra/01-devops.md`](../infra/01-devops.md) — deploy, crons, integrations.
