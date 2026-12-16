# API & Server Entry-Point Reference

Every server entry point in the codebase: route handlers (`app/api/**`), Supabase edge functions,
crons, webhooks, and the exchange-rate subsystem. This is the "backend surface" catalog — use it to
find where a request is handled and how it is authenticated.

**Last reviewed:** 2026-11-30 (TRZ-360: `db/webhook` checks its secret first in constant time and logs none of it; the proxy's webhook list is exact and admits `invoices/trigger-validation`; before that 2026-11-23 TRZ-528: the `admin/applications/{shipper,lsp}` routes are removed; application review runs as server actions; before that 2026-11-19 TRZ-335 review: 403 `mfa_required` on an aal1 token for a person with an authenticator app, the desk refreshes before switching company and signs out on `pagehide`, §6; 2026-11-15 TRZ-335: the operations desk signs in, refreshes and signs out through Supabase Auth, §6; 2026-11-13 TRZ-334: the domestic backend API accepts Supabase Auth tokens, §6; earlier, TRZ-100: `invoices/trigger-validation` reads `SUPABASE_DB_WEBHOOK_SECRET` and refuses to run without it)

> See [Application architecture](./01-architecture.md) for the request lifecycle, and
> [Infra / DevOps](../infra/01-devops.md) for cron scheduling and env vars.

---

## Auth models used across the surface

| Tag | Mechanism | Notes |
|-----|-----------|-------|
| `auth:true` | `enhanceRouteHandler(fn, { auth:true })` | Requires a Supabase session; optional Zod `schema`; CSRF on mutations |
| `auth:false` | `enhanceRouteHandler(fn, { auth:false })` | Public shell; verification done manually inside (webhooks/cron) |
| `requireUser` | `requireUser(client)` | Manual session gate |
| `super-admin` | `isSuperAdmin(client)` / `requireSuperAdmin()` | Super-admin only |
| `RLS-only` | plain `getSupabaseServerClient()` | No explicit gate — relies entirely on Row Level Security |
| `session-check` | inline `client.auth.getUser()` → 401 | Manual login check, then RLS |
| `CRON_SECRET` | `Authorization: Bearer ${CRON_SECRET}` | **Conditional** on most handlers — see the ⚠ note below |
| `svix-sig` | Svix HMAC-SHA256 | Resend inbound email |
| `supabase-sig` | `X-Supabase-Event-Signature` | Supabase DB webhooks |
| `stripe-sig` / `vercel-sig` | Gateway / HMAC-SHA1 | Stripe / Vercel log drain |
| `magic-token` | UUID token in body (admin client) | Approval / invitation accept |

> ⚠ **CRON_SECRET is conditional on most crons** — they only enforce the bearer *if*
> `process.env.CRON_SECRET` is set (`if (process.env.CRON_SECRET) {…}`), so with the var **unset they
> are open**. Only `cron/billing` and `process-email-queue` fail closed. Treat this as a security
> gap to harden.

---

## 1. Route handlers (`apps/web/app/api/**`)

### Cron
| Path | Method | Purpose | Auth |
|------|--------|---------|------|
| `cron/process-emails` | GET, POST | Invoke edge fn `process-incoming-emails` (invoice email drain) | CRON_SECRET (cond.) |
| `cron/process-shipment-emails` | GET | Drain shipment emails via `processPendingShipmentEmails`; flag-gated; `runtime=nodejs` | CRON_SECRET (cond.) |
| `cron/validate-invoices` | GET, POST | Batch (50) invoice validation; promotes status; retry w/ backoff | CRON_SECRET (cond.) |
| `cron/auto-reject-expired-rate-cards` | GET | Reject pending rate cards past `effective_to` | CRON_SECRET (cond.) |
| `cron/rate-card-expiry-notifications` | GET | Email managers 2 days before / on expiry; idempotent; flag-gated | CRON_SECRET (cond.) |
| `cron/refresh-exchange-rates` | GET | Refresh OXR cache (§4). **NOT in vercel.json** | CRON_SECRET (cond.) |
| `cron/billing-cycle` | GET | Finalize billing cycles ended yesterday. **NOT in vercel.json** | CRON_SECRET (cond.) |
| `cron/billing` | GET | Usage-event processing + monthly finalize. **NOT in vercel.json** | CRON_SECRET (**strict**) |
| `process-email-queue` | GET | Drain `email_queue`. Not under `cron/`, **NOT in vercel.json** | CRON_SECRET (**strict**) |

### Webhooks
| Path | Method | Purpose | Verification |
|------|--------|---------|--------------|
| `email/ingest` | POST | Resend inbound mail → `incoming_emails` + attachments; prefix routes invoice/shipment; env-isolated | `svix-sig` (`NEXT_RESEND_WEBHOOK_SECRET`) |
| `db/webhook` | POST | Supabase DB webhook router | `supabase-sig` (`SUPABASE_DB_WEBHOOK_SECRET`) |
| `billing/webhook` | POST | Stripe billing events (admin client) | `stripe-sig` |
| `invoices/trigger-validation` | POST, GET | On rate-card approval → `queue_invoices_for_validation` + validate | `supabase-sig` (`SUPABASE_DB_WEBHOOK_SECRET`; refuses to run when unset) |
| `log-drain` | POST, GET | Vercel logs → Grafana OTLP | `vercel-sig` (`VERCEL_DRAIN_SECRET`) |

### Invoices
| Path | Method | Purpose | Auth |
|------|--------|---------|------|
| `invoices` | GET | List/query invoices | `auth:true` |
| `invoices/validate` | POST | Trigger validation (`immediate` sync or queued) | `auth:true` |
| `invoices/[invoiceId]/status` | PUT | Update status | `auth:true` |
| `approve` | POST | Magic-link invoice approval → `process_approval_response` | `magic-token` |

### Rate cards & charge templates
| Path | Method | Purpose | Auth |
|------|--------|---------|------|
| `rate-cards/coverage-timeline` | GET | Coverage timeline | `auth:true` |
| `rate-cards/export` | GET | Export CSV/Excel/PDF | RLS-only |
| `rate-cards/[id]/charges` | GET | Charges for a card | RLS-only |
| `rate-cards/[id]/upgrade-template` | POST | Upgrade to template version | `auth:true` |
| `rate-card-templates/[templateId]/customers` | GET | Customers assigned to a template | `auth:true` |
| `charge-templates` | GET, POST | List / create | `auth:true` |
| `charge-templates/[id]` | GET, PATCH, DELETE | CRUD one template | `auth:true` |
| `charge-templates/[id]/versions` | GET | Version history | `auth:true` |
| `charge-templates/[id]/search-rate-cards` | GET | Search rate cards for a template | RLS-only |
| `charge-templates/match` | GET | Match charges to templates | `auth:true` |
| `team-accounts/[accountId]/partners/rate-cards/import` | POST | Import partner rate cards | `auth:true` |

### Exchange rates, token usage, billing/usage
| Path | Method | Purpose | Auth |
|------|--------|---------|------|
| `exchange-rates` | GET | Rate lookup for currency pairs (+ account overrides) | `requireUser` |
| `token-usage/[accountId]` (+ `/details`, `/history`, `/export`) | GET | AI token metering dashboards | `auth:true` + super-admin / own-account |
| `billing/usage/[accountId]` | GET | Account usage | `requireUser` |
| `billing/alerts/[accountId]` (+ `/[alertId]`) | GET, POST, DELETE | Usage-alert CRUD | `auth:true` |
| `usage/track` | POST | Record usage event (`track_usage_event`) | `auth:true` |
| `pricing-tiers` | GET | Public pricing tiers + limits | RLS-only |

### Admin (super-admin gated)
All under `admin/*`, each gated by `isSuperAdmin` / `requireSuperAdmin` (exception: `admin/charge-codes`
uses a session-check).

| Path | Method | Purpose |
|------|--------|---------|
| `admin/accounts/create` · `.../[id]/billing` · `.../resend-invitation` | POST | Account creation / billing / re-invite |
| `admin/charge-codes` | GET | List active charge codes (session-check) |
| `admin/documents/[id]/{download,preview,status,url}` | GET/PATCH | Document access |
| `admin/email-sequences` (+ `/[id]`) | GET/POST/PUT/DELETE | Email sequence CRUD |
| `admin/incoterms` (+ `/[id]`) | GET/POST/PUT/DELETE | Incoterm CRUD |
| `admin/overage-rules` (+ `/[id]`) | GET/POST/PATCH/PUT/DELETE | Overage-rule CRUD |
| `admin/pricing-limits` (+ `/[limitId]`) | GET/POST/PUT/DELETE | Pricing-limit CRUD |
| `admin/pricing-tiers` (+ `/[id]`, `/[id]/limits`, `/[id]/toggle`) | GET/POST/PUT/DELETE/PATCH | Pricing-tier CRUD |
| `admin/platform-settings` | GET | Platform settings |
| `admin/transport-mode-mappings` | GET/POST/PUT/DELETE | Transport-mode mapping CRUD |

Application review has no API routes: it runs as server actions in `admin/account-applications` (the
`admin/applications/{shipper,lsp}` routes were removed with the older review screen by TRZ-528).

### Reference data, vendors/partners, incoming emails, misc
| Path | Method | Purpose | Auth |
|------|--------|---------|------|
| `reference-data/{service-types,container-sizes,container-types}` | GET | Dropdown feeders | RLS-only |
| `vendors` | GET | List vendors | `auth:true` |
| `vendor/charge-code-mappings` | GET/POST/PUT/DELETE | Vendor↔charge-code mapping CRUD | RLS-only |
| `lsp/[lspAccountId]/customers` | GET | LSP customers | `auth:true` |
| `team-accounts/[accountId]/customers` | GET | Team-account customers | RLS-only |
| `team-accounts/[accountId]/partners/invite` | POST | Invite partner | `auth:true` |
| `auth/partner-invitations/{accept,decline}` | POST | Partner invite accept/decline | `magic-token` |
| `incoming-emails` (+ `/[emailId]/status`) | GET, PUT | List / update ingested emails | `auth:true` |
| `health` · `version` | GET | Health check · build version | Public |
| `keystatic/[...params]` | GET, POST | Keystatic CMS | super-admin |

### Debug / test routes: removed (TRZ-315)
`debug-rate-comparison`, `debug-vendor-access`, `test-usage-limits`, `test/usage-alert` and the
`home/[account]/rate-cards/test-query` page were deleted. `apps/web/scripts/check-no-debug-routes.mjs`
runs before every `next build` (`build`, `build:prod`, `build:test`) and in CI
(`.github/workflows/no-debug-routes.yml`, built to run on every pull request), and fails the build if a routable segment is named for
debugging or testing, or a `preview`/`previews` segment appears outside the one allow-listed route (`api/admin/documents/[id]/preview`). The public `/preview/option1` to
`/preview/option4` landing-page variants were deleted too. `pnpm --filter web check:routes`
runs it on its own.

---

## 2. Edge functions (`apps/web/supabase/functions/`, Deno)

| Function | Trigger | Purpose |
|----------|---------|---------|
| `process-invoice` | Invoke (upload/retry) | Extract a single invoice PDF via Gemini 2.5 Flash; FX-enrich; token metering |
| `process-incoming-emails` | Invoked by `cron/process-emails` | Drain invoice emails (batch 5); Gemini extract; upsert invoices/lines; vendor match |
| `process-pending-invoices` | Invoke | Batch driver — dispatch `received` invoices for processing |
| `_shared/invoice-extraction-prompt.ts`, `process-invoice/fx-enrichment.ts` | — | Shared prompt + FX helper (prevent drift) |

Key env: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (`NEXT_SUPABASE_SERVICE_ROLE_KEY`),
`NEXT_GEMINI_API_KEY`/`GEMINI_API_KEY`/`SUPABASE_GEMINI_API_KEY` (+ per-account key via
`get_ai_provider_api_key`).

> ⚠ Both email/invoice functions fire-and-forget a `POST .../functions/v1/validate-invoice`, but
> **no `validate-invoice` function exists** in the repo — vestigial; real validation runs via the
> Next.js cron/service.

---

## 3. Crons — registered vs unregistered

`apps/web/vercel.json` registers **5** crons:

| Schedule | Path |
|----------|------|
| `0 */2 * * *` | `/api/cron/process-emails` |
| `0 */2 * * *` | `/api/cron/process-shipment-emails` |
| `0 16 * * *` | `/api/cron/validate-invoices` |
| `0 0 * * *` | `/api/cron/auto-reject-expired-rate-cards` |
| `0 */4 * * *` | `/api/cron/rate-card-expiry-notifications` |

⚠ **Handlers that exist but are NOT scheduled** (never run automatically unless triggered externally):
`/api/cron/refresh-exchange-rates` (FX cache refresh — most consequential), `/api/cron/billing-cycle`,
`/api/cron/billing`, `/api/process-email-queue`.

---

## 4. Exchange-rate / currency subsystem (cross-cutting)

Core service `rate-cards/_lib/server/exchange-rate-service.ts` (`ExchangeRateService`). Used by the
`api/exchange-rates` route, the `refresh-exchange-rates` cron, rate-card comparison, and invoice-audit
FX (mirrored in `process-invoice/fx-enrichment.ts`).

- **External:** Open Exchange Rates (`OPEN_EXCHANGE_RATES_APP_ID`). Free tier is **USD-base only**, so
  all non-USD pairs use cross-rate math (`FROM→TO = USD_TO / USD_FROM`).
- **Resolution priority** (`getRate`/`getRates`): ① account custom rate (`account_exchange_rates`,
  direct or reversed) → ② today's OXR cache (`exchange_rates`) → ③ live OXR fetch + cache → ④ most
  recent cached → ⑤ hardcoded fallback (~21 approx Feb-2026 rates). Missing rate returns sentinel
  `1.0` (skipped by `fillMissingBaseCurrencyAmounts` to avoid fabricating 1:1).
- **Caching:** `fetchAndCacheRates` upserts USD-based rows for the admin-managed `currencies` list
  (~150–200 codes); writes via admin client, reads via RLS. Conflict key
  `(base_currency, target_currency, rate_date, source)`.
- **Tables:** `exchange_rates` (platform OXR cache), `account_exchange_rates` (per-account overrides),
  `currencies` (managed code list / FK source).
- ⚠ Because `refresh-exchange-rates` is **unscheduled**, the cache is populated **lazily on first
  miss** rather than proactively.

---

## 5. Inbound webhook verification (summary)

| Webhook | Secret | Algorithm |
|---------|--------|-----------|
| `email/ingest` (Resend) | `NEXT_RESEND_WEBHOOK_SECRET` | Svix HMAC-SHA256 over `id.timestamp.body`, 5-min window |
| `db/webhook` (Supabase) | `SUPABASE_DB_WEBHOOK_SECRET` | Constant-time equality with the `X-Supabase-Event-Signature` header, checked first: a wrong or missing value is refused 401 before the body is read or answered, and an unset variable answers 500 and processes nothing. No log line carries the secret, the header sent, or any part of either (TRZ-360) |
| `billing/webhook` (Stripe) | gateway config | Stripe signature |
| `invoices/trigger-validation` (Supabase) | `SUPABASE_DB_WEBHOOK_SECRET` | Constant-time equality with the `X-Supabase-Event-Signature` header. No default: when the variable is unset the route answers 500 naming it and processes nothing (TRZ-100) |
| `log-drain` (Vercel) | `VERCEL_DRAIN_SECRET` | HMAC-SHA1 hex |

---

## 6. Domestic backend API (`domestic/packages/demo-api/server.ts`)

The one backend API the domestic clients (mobile, ops desktop, portal) call, per ADR-018 Amendment 1: a thin
Node HTTP service, row-level security on every request. Each request runs in one transaction as the caller
(`set local role authenticated`, `request.jwt.claims` set from the caller's identity), so RLS decides what it sees.

### Signing in (TRZ-334)

| Way in | When | How it resolves |
|--------|------|-----------------|
| **Supabase Auth access token** | Always, when the server has `SUPABASE_JWT_SECRET` (HS256) or `SUPABASE_URL` (ES256/RS256 from `<url>/auth/v1/.well-known/jwks.json`) | `Authorization: Bearer <access token>`. The token is verified on every request (signature, `exp` with 30 s leeway, `nbf`, `aud` contains `authenticated`, `role` is `authenticated`, `sub` is a user id, and `iss` when `SUPABASE_URL` is set). The company and persona come from the caller's own `accounts_memberships`, read as the caller; the persona is the canonical one for the platform role (`trz_personas_for_role`, dom062). The key set is cached for 10 minutes; a token naming an unknown key id fetches it again at most once every 30 s. A failed fetch keeps the last good keys in service for at most 6 hours after the last good fetch; past that they are dropped and token sign-in fails closed (503 `auth_unavailable`) until a fetch succeeds. One unusable key in the set is skipped and logged, never the whole set. Code: `supabaseToken.ts`. |
| **Demo sign-in** (`/auth/login`, `/auth/refresh`, `/auth/otp/*`) and `/debug/net` | Only in demo mode: the launcher sets `TRIZEL_DEMO_MODE=1` and `NODE_ENV` is not `production` (TRZ-322, `demoSignIn.ts`). Anything else, `NODE_ENV` left unset included, is off | The `field_personas` demo seats. When off, every one of these paths answers 404 `demo_sign_in_unavailable` for any method, and a demo bearer token is refused 401. |

**Choosing the company.** `x-account-id: <account uuid>` picks one of the caller's own seats. It is a selector, never
trusted on its own: a company the caller holds no domestic seat at, and a company that does not exist, get the
same 403. With one seat the header may be omitted.

| Answer | Meaning |
|--------|---------|
| 401 `invalid_token` | Not a valid token for a signed-in user (bad signature, wrong audience or role, another project, or no secret/URL configured) |
| 401 `token_expired` | The token's `exp` has passed |
| 503 `auth_unavailable` | The server holds no usable signing keys for an ES256/RS256 token (the key set cannot be fetched and none is cached, or the cached one is past 6 hours). A fixed message; the detail is in the server log only |
| 400 `invalid_account_id` | `x-account-id` is not a uuid |
| 403 `mfa_required` | The caller has a verified authenticator factor and the token is `aal1`. The web app's rule (`public.is_mfa_compliant()`), checked by the API itself on every request before the seat is read (TRZ-335) |
| 403 `account_not_available` | `x-account-id` names a company the caller has no domestic seat at |
| 403 `no_domestic_seat` | Valid token, but none of the caller's roles is a domestic operations seat |
| 409 `account_selection_required` | Seats at more than one company and no `x-account-id`; the body lists them (`accounts[]`) |

**Signing out.** `/auth/logout` ends demo sessions only. For a Supabase token the client must call Supabase
`signOut`, which ends the refresh token; the access token it already holds stays valid here until its `exp`
(Supabase's default is 1 hour, plus this server's 30 s leeway), because the token is checked by signature, not
looked up. Removing a membership, or changing its role, takes effect on the caller's next request, because the
seats are read on every request. Banning the user in Supabase Auth stops new sign-ins and refreshes, but this
server does not read the ban, so an access token issued before the ban keeps working until it expires.

### Headers on every request

- `x-contract-version` (required on protected routes): minimum 2, server 3. Version 2 answers are unchanged.
- **Version 3 adds the ADR-018 D6b envelope**: success `{ data, meta: { requestId, timestamp } }`, error
  `{ error: { code, message, details }, meta: { requestId } }` (`code` is the version 2 `error` in capitals,
  for example `INVALID_TOKEN`).
- `x-request-id`: every response carries one. A well-formed caller value (8 to 128 of `A-Z a-z 0-9 . _ : -`) is
  echoed, otherwise the server makes one. It prefixes the server's log lines. **Not yet** passed into
  `emit_domain_event` as the correlation id (the rest of D6b's chain).

Tests: `supabaseToken.test.ts` (verification and the key set cache, no network) and
`supabaseSession.integration.test.ts` (over HTTP, run by `domestic/scripts/cleanroom-verify.sh` step 8 with a JWT
secret generated for that run; it also starts a second server without `TRIZEL_DEMO_MODE` to prove the off state).

### The operations desk signs in through the platform (TRZ-335)

The operations desk (`domestic/packages/ui-harness`, `ops.html`) is the first client on the Supabase token path.
Built with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, it signs in with the person's Trizel account, the same
email and password as the web app:

1. `POST <supabase>/auth/v1/token?grant_type=password` (`src/shell/platformAuth.ts`, plain REST, no SDK).
2. If the account has a verified authenticator factor and the token is still `aal1`, the desk asks for the six-digit
   code (`/factors/:id/challenge`, then `/verify`) and continues only with the `aal2` pair. No API call is made on
   the `aal1` token, and the API would refuse one anyway (403 `mfa_required`).
3. `GET /auth/me` on this API. A 409 `account_selection_required` shows a company picker. The choice is then sent as
   `x-account-id` on every request, and "Switch company" in the user menu offers the list again. Any other refusal
   (403 `no_domestic_seat`, 503, and so on) ends the Supabase session at once, so a person who is turned away holds
   no live token.
4. On 401 `token_expired`, the desk refreshes at Supabase (`grant_type=refresh_token`) and retries once. This
   includes the `GET /auth/me` that "Switch company" makes, so switching after an idle hour does not sign the
   person out.
5. Sign out calls `POST <supabase>/auth/v1/logout?scope=local`. This ends this sign-in only, not the person's other
   devices. If the access token has already expired, the desk refreshes first and ends that session, so the refresh
   token is dead either way. The tokens are held in memory only, so a reload returns to sign-in; the desk also signs
   out on `pagehide` (a reload, a closed tab), with `keepalive`, so the reload does not leave the session alive at
   Supabase.

A production build without those two values fails (`vite build`); a demo bundle, which keeps the demo sign-in that
only an API in demo mode accepts (TRZ-322), is built on purpose with `--mode demo`. Tests:
`src/shell/tests/platformAuth.test.ts`, `platformSession.test.ts` and `deskBuild.test.ts` (no network). The page's security headers are
described in [DevOps §5](../infra/01-devops.md).

### Declared routes: the customer master (TRZ-031)

The customer routes (`/cus/reference`, `/cus/customers`, `/cus/customers/:id`, `/cus/customers/status`) are the
reference slice of ADR-018 Amendment 1 §10. Each is a row in `routes/cus.ts` `CUS_ROUTES` naming the permissions it
needs, and `declaredRoutes.ts` `runDeclared` is the only way a row reaches the database. Inside the caller's
transaction it checks the transaction is the caller (role `authenticated`, `auth.uid()` the token's user), then the
declared permission on the selected seat's company, then runs the handler. Reads need `customers.view` or
`customers.manage`; every write needs `customers.manage`.

| Answer | Meaning |
|--------|---------|
| 403 `forbidden` | The seat does not hold the permission the route declares; the message names it |
| 404 `not_found` | No such route under `/cus/`, or a customer id that is not on the selected company |
| 400 `bad_request` | A value the database refuses; `field`, `message` and `constraint` say which and why (dom086) |
| 409 `no_hard_delete` | `DELETE /cus/customers/:id` always: a customer is deactivated, never erased |
| 500 `internal` | The request was not running as the signed-in user; refused before any query |

Tests: `cusAccessCensus.test.ts` (every route through the real runner, no database) and
`customerMaster.integration.test.ts` (create, edit and list with Supabase tokens, the permission matrix, a person with
seats at two companies, and the declared table against `trz_write_paths`), both in cleanroom step 8.

---

## Security tech-debt callouts (from this survey)

1. **Unscheduled crons** — `refresh-exchange-rates`, `billing-cycle`, `billing`, `process-email-queue`
   never run automatically (FX cache refresh is the most consequential).
2. **`validate-invoice` edge function referenced but missing.**
3. ~~**Debug/test routes live in prod tree**~~ · **fixed (TRZ-315):** removed, and the build fails if
   one is added. The debug database functions behind them are dropped too
   (`20261103120000_drop_debug_rpc_functions.sql`), since PostgREST would still serve them at
   `/rest/v1/rpc/<name>`.
4. ~~**Weak default secret**~~ — fixed by TRZ-100 (2026-11-03): `invoices/trigger-validation` no longer falls back
   to a default, and reads `SUPABASE_DB_WEBHOOK_SECRET` like `db/webhook` instead of the undefined `SUPABASE_WEBHOOK_SECRET`.
   TRZ-360 closed its follow-ups: the proxy lets the database webhook reach `invoices/trigger-validation` (it was
   refused by the request-forgery check before), the webhook list in `apps/web/lib/webhook-paths.ts` matches exact paths,
   and `db/webhook` checks the secret first and logs no part of it. Rotating the secret in every environment is Sai's.
5. **Conditional CRON_SECRET** — most crons are open when `CRON_SECRET` is unset.
6. **RLS-only routes** — several routes (`reference-data/*`, `rate-cards/export`, `rate-cards/[id]/charges`,
   `team-accounts/[accountId]/customers`, `vendor/charge-code-mappings`, `pricing-tiers`,
   `charge-templates/[id]/search-rate-cards`) have no explicit login gate and rely entirely on RLS.

**Related:** [Application architecture](./01-architecture.md) ·
[Infra / DevOps](../infra/01-devops.md) · [Data model](../database/01-data-model.md)
