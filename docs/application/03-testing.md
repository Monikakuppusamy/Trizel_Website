# Testing

How the project is tested: unit/integration with Vitest, end-to-end with Playwright, and the CI gates
that run on every PR.

**Last reviewed:** 2026-11-30 (TRZ-314: every call site of the service-role client is classified, the census or `service-role-sites.json`, §6; before that 2026-11-30 TRZ-314: the `self` gate, for an action that acts only for the signed-in caller, declared on `sendOtpEmailAction` and `createTeamAccountAction`, 2 left, §6; earlier the same day: leaving a team runs on the caller's session, the LSP onboarding and shipment import actions check `assertAccountAccess`, 4 left, §6; earlier the same day: the five invoice gaps closed with `assertInvoiceAccess` and `assertAccountAccess`, a task's assignee checked, and `addCommentAction`'s notification import made static, 8 left, §6; earlier the same day: the nine rate-card upload, create and update gaps closed with `assertRateCardUploadAccess`, `assertAccountAccess` and `assertRateCardAccess`, 13 left, §6; earlier the same day: three gaps with no sign-in check closed by `assert-access.ts`, and the two decline-invitation actions recognised as gated, three rate-comparison reads closed and an unused one deleted, 22 left, §6; before that 2026-11-19 TRZ-314: two more gaps get a permission check, 31 gaps left, §6; before that 2026-11-18 TRZ-314: nine exports in four server-side modules leave `'use server'` files, 33 gaps left, §6; before that 2026-11-16 TRZ-357: the gate census, §6; before that 2026-11-07 TRZ-326: the page timing run, `apps/e2e/perf/`)

> **Domestic Phase 1:** the cross-module test strategy (verification layers V1–V7, entry and exit
> gates, severity S1–S4 and the GitHub Issues defect register) is
> [`domestic/docs/test-strategy.md`](../../domestic/docs/test-strategy.md). This page covers the
> platform's own tooling.

---

## 1. Layers

| Layer | Tool | Where | What it covers |
|-------|------|-------|----------------|
| **Unit / integration** | Vitest | `apps/web/**/*.test.ts` (config `apps/web/vitest.config.ts`, setup `apps/web/test/setup.ts`) | Pure logic and service behaviour — parsers, validators, tolerance math, date parsing, the rate-validation read-only contract, etc. |
| **End-to-end** | Playwright | `apps/e2e/tests/` (config `apps/e2e/playwright.config.ts`) | Full user journeys through the running app |
| **Page timing** | Playwright | `apps/e2e/perf/` (config `apps/e2e/playwright.perf.config.ts`, `pnpm --filter web-e2e perf`) | Read-only load times of the main Lovisa pages, for TRZ-326; see [05-page-timing.md](./05-page-timing.md) |
| **Types** | `tsc` | all packages | Type safety as a gate |
| **Lint / format** | ESLint + Prettier | all packages | Style + correctness rules |

Test support lives in `apps/web/test/` — `fixtures/`, `stubs/`, `utils/`, and `setup.ts` (which pre-seeds
env vars like `NEXT_PUBLIC_EMAIL_INGEST_DOMAIN`).

---

## 2. Running tests

All commands are Turborepo-driven from the repo root:

```bash
pnpm test              # all tests
pnpm test:unit         # unit only
pnpm test:integration  # integration only
pnpm test:e2e          # Playwright e2e
pnpm test:coverage     # with coverage

# scope to one package
pnpm --filter web test
```

Quality gates before a PR: `pnpm typecheck` · `pnpm lint` · `pnpm format` · `pnpm test`.

---

## 3. End-to-end suites (`apps/e2e/tests/`)

The e2e tests encode the platform's critical journeys, notably the **onboarding relationship chain** and
the two core workflows:

| Spec | Journey |
|------|---------|
| `00-verify-totp-working` | MFA/TOTP baseline |
| `01-super-admin-creates-shipper` | Admin provisions a shipper account |
| `02-shipper-invites-vendor` | Shipper → LSP vendor invitation |
| `03-vendor-creates-lsp-account` | Vendor upgrades to a full LSP |
| `04-lsp-invites-customer` | LSP → shipper customer invitation |
| `05-customer-creates-shipper-account` | Customer onboarding |
| `06-invoice-validation-flow` | Upload → extract → validate → discrepancy |
| `08-rate-card-approval-flow` | Submit → approve a rate card |

Plus `account/` and `admin/` subfolders for scoped scenarios. These double as **executable
documentation** of the relationship model in [Accounts & RBAC](../business/01-accounts-rbac.md).

---

## 4. Writing tests — guidance

- **Unit-test pure logic close to the code** — e.g. the shipment date parser, `computeAtRiskTier`, the
  PO upload parser, tolerance evaluation. Prefer these over e2e for business rules.
- **Lock invariants with a test** where the codebase already does — e.g. the rate-validation service has
  a `read-only` test asserting it never writes `invoice_line_items`. Follow that pattern when a contract
  matters.
- **Reach for Playwright** for cross-cutting flows that span auth, RLS, and multiple screens (the
  onboarding chain is the canonical example).
- Use the shared `fixtures/` / `stubs/` rather than re-mocking Supabase per test.
- For Playwright specifics, the `/playwright-e2e` skill and `apps/e2e/AGENTS.md` have conventions.

---

## 5. CI

Measured 3 Nov 2026 (see [Infra / DevOps §3](../infra/01-devops.md#3-cicd-github-actions--githubworkflows)):
`workflow.yml` (security audit + typecheck with secrets injected + lint) is **disabled manually** in GitHub, so
it runs on no push or pull request. `deploy.yml` is dispatch-only and its `guard` job stops it before its
typecheck runs. The CI that runs on every pull request is `evidence-counts.yml` (recent runs `success`).
`no-debug-routes.yml` is built the same way, but it has not run yet: its first run is recorded after it lands,
and GitHub does not run `pull_request` workflows on a pull request with merge conflicts. It runs `apps/web/scripts/check-no-debug-routes.mjs --self-test` and then the checker over the app tree,
failing when the app has a debug or test route (TRZ-315); the same check also runs in front of every `next build`.
Its own tests are in `apps/web/scripts/__tests__/`.

**A red status does not block a merge today.** `domestic/phase-1a` has no branch protection and the only
ruleset (`BP1`) is disabled, so no check is required. Making one required is the owner's decision (TRZ-168).

---

## 6. The gate census (TRZ-357)

Every API route method and every server action names the gate that stops a caller who should not pass. This is
check (a) of ADR-018 Amendment 1 section 5: a route or action without a declared access rule fails the build.

- **What it reads.** Every exported `GET`/`POST`/`PUT`/`PATCH`/`DELETE`/`HEAD`/`OPTIONS` in a `route.ts` under
  `apps/web/app`, and every export of a `'use server'` file under `apps/web/app`, `apps/web/lib`, `packages/` and
  `domestic/packages/actions`. The demo API's routes have their own census (the write-path registry and the route
  registry in `buySideConfidentiality.test.ts`).
- **Where it is declared.** `apps/web/scripts/gate-census.json`, one line per entry, keyed `file#export`. The gates:
  `permission` (has_permission, a check*Permission helper, the route wrapper's `permission:` option),
  `super-admin` (`adminAction`, `isSuperAdmin`), `secret` (a shared secret or a signature check), `token` (a
  one-time token in the request is the credential), `self` (it acts only for the signed-in caller, by the id or
  address the session gives, and takes no other account or user as input: an OTP to the caller's own address, a team
  the caller will own; it needs a reason, and the census checks it is signed in and that its body reads the caller's
  identity, but whether its input names anybody else is for the reviewer; the census never suggests it), `sql` (the caller's own session does the work, so row security
  or the database function decides; no service-role client), `internal` (takes a database client argument, so a
  browser call can do nothing), `public` (open by design, with a reason) and `gap` (no gate yet, with the owning
  task and a reason).
- **What fails.** An entry that is not declared; a declaration the code does not bear out (a `permission` entry with
  no permission check, an `sql` entry that reaches the service-role client); a declaration whose entry no longer
  exists; a `gap` without an owner and a reason; a `public`, `token` or `self` entry without a reason; a `self` entry that is
  not signed in or whose body does not read `user.id`, `user.email` or `auth.uid()`.
- **Every use of the service-role client carries a reason.** A declared entry whose code reaches
  `getSupabaseServerAdminClient` has a `serviceRole` field saying why its own session is not enough (another
  account's rows, `auth.admin`, a function granted to the service role only); a gap's reason stands for it. A
  `serviceRole` field on an entry that no longer reaches the client fails, so the reasons stay true. 106 entries
  carry one on 30 Nov 2026 (143 were counted on 16 Nov, before TRZ-314 moved exports out of `'use server'` files).
- **How it reads code.** Source text: an entry's own body, the same-file helpers it calls, and functions it imports
  from the repository's own files, three files deep. It shows that each entry is declared and that the code shows
  the declared kind of gate, not that the gate is right; row security is pgTAP's job.
- **Where it runs.** Before every push (`.githooks/pre-push`), before every `next build` (`build`, `build:prod`,
  `build:test`) and in the clean room (step 3f). `pnpm --filter web check:gates` runs it on its own, and `--suggest`
  prints what an undeclared entry's code supports. Its tests are
  `apps/web/scripts/__tests__/check-gate-census.test.ts`.
- **Current failures.** The census lists 2 gaps on 30 Nov 2026 (4, 8, 13 and 22 earlier that day, 31 on 19 Nov, 33 on 18 Nov, 39 on 16 Nov), all owned by TRZ-314 (the
  service-role call-site review): entries that reach the service-role client with no check the census can see. Each
  is a line in `gate-census.json`, so a new one cannot appear without a reviewed change to that file. The census
  does not follow a dynamic `import()`, so an entry that reaches the service-role client that way would be missed:
  import a service-role helper statically, as `addCommentAction` now imports `createTaskReplyNotification`.
- **Every call site of the service-role client, not only the reached ones (TRZ-314).** The census sees the client only
  where a route or action reaches it, so a page, a component, a plain server module, a package service or a Supabase
  edge function could create it unseen. `apps/web/scripts/check-service-role-sites.mjs`, which the census runs (so it
  runs wherever the census does), finds every top-level declaration that creates the client
  (`getSupabaseServerAdminClient(`, or the service-role key itself) under `apps/web/app`, `apps/web/lib`, `packages/`,
  `domestic/packages/actions` and `apps/web/supabase/functions`, and requires each to be reached by a census entry or
  listed in `apps/web/scripts/service-role-sites.json` as `file#declaration` with a gate (`super-admin`, `secret`,
  `token`, `permission`, `internal`, `public` or `gap`, a gap with its owning task) and a reason. The gate must show in
  the file or the files it imports directly; a page under `app/admin` or in `packages/features/admin` shows
  `super-admin` by its path, because `proxy.ts` sends every `/admin` request through the super-admin check. An unlisted
  call site fails, and so does a line whose call site is gone or that a census entry now reaches. On 2 Dec 2026: 151
  call sites, 116 reached by the census, 35 listed, 6 of them gaps (`createTaskReplyNotification` left the list once
  `addCommentAction` imported it statically, #769). Tests:
  `apps/web/scripts/__tests__/check-service-role-sites.test.ts`.
- **Closing a gap.** A server action is callable by any browser, signed in or not. The checks in
  `apps/web/lib/server/assert-access.ts` require a signed-in session and then ask the caller's own session: a role on the
  account (`assertAccountAccess`), a named permission on it (`assertAccountPermission`), that row security lets it read the invoice or rate card (`assertInvoiceAccess`,
  `assertRateCardAccess`), or, for a rate-card upload, a role on the account or a vendor relationship with it that the
  caller's session can read (`assertRateCardUploadAccess`). An entry that makes one of them before it reaches the service-role client is declared
  `permission` with its `serviceRole` reason. Three of the gaps that had no sign-in check at all closed this way on
  30 Nov 2026 (`exportInvoiceToPDF`, `getComparisonCurrencyData`, `recalculateRateCardExchangeRates`). Two more closed
  by recognising a gate they already had: the two decline-invitation actions call `decline_received_invitation`, which
  refuses anyone but the invitee before the one notification is written, so the census now counts it as a permission
  check, the way it counts `submit_rate_card_for_approval`. Three rate-comparison reads (`getComparableRateCards`,
  `getAllRateCardsWithLanes`, `getFilteredLanePairs`) closed with `assertAccountAccess`, and an unused one
  (`getDetailedLaneComparison`) was deleted. The nine upload, create and update actions that reach the shared
  exchange-rate cache closed the same day: the upload paths (`uploadRateCardAction`, `uploadRateCardBatchAction`,
  `createUploadJobAction`, `startRateCardUploadAction`, `resumeRateCardUploadAction`) and `createRateCard` with
  `assertRateCardUploadAccess`, the two LSP uploads with `assertAccountAccess` in place of their own membership read,
  and `updateRateCard` with `assertRateCardAccess`. The five invoice actions followed: `createApprovalRequestAction`,
  `validateInvoiceAction`, `addCommentAction` and `createTaskAction` check `assertInvoiceAccess`, and
  `uploadInvoicesCsvAction`, which writes invoices with the service-role client, checks
  `assertAccountPermission(accountId, 'invoices.process')`, the permission the normal invoice upload asks for, so a role
  alone (a viewer, a driver) is not enough. `createTaskAction` also checks that the assignee is one the assign list offers (a vendor must be the
  invoice's own vendor when the invoice has one),
  since the service-role client writes the assignee a notification, and `addCommentAction` sends a reply notification
  only for a parent task the caller's session reads on the same invoice. `sendOtpEmailAction` and
  `createTeamAccountAction`, which act only for the caller, are declared with the `self` gate added for them. Then `leaveTeamAccountAction` stopped using
  the service-role client: the caller's own session deletes the caller's own membership, which
  `accounts_memberships_delete` admits, and it reports a failure when row security leaves nothing removed. The two
  LSP onboarding actions swapped their own membership read for `assertAccountAccess`, and `confirmTemplateImport`
  checks it in the action (not in `confirmShipmentImport`, which the email processor also calls).
- **The two left.** `getApproversForRateCard` waits for the rate-card party check (#763).
  `createTeamAccountWithTypeAction` cannot succeed: it calls `create_team_account(account_name, account_type)` through
  the service-role client, which passes no user, so the owner (`auth.uid()`) is empty and the insert fails its NOT NULL.
  Run that way on the local database on 30 Nov 2026 inside a rolled-back transaction, it failed with that error. It
  backs the Shipper/LSP dialog that "Create team" in the account switcher opens (`account-selector.tsx`, shown while
  `enableTeamCreation` is on, which is the default), so that dialog creates nothing today. Making it work lets any
  signed-in user create an account, which is a product decision for Sai, so the fix is its own pull request.
- **A server-side helper is not an action.** A function that only server code calls (a notification sender, a read
  for a server component) belongs in a plain module that starts with `import 'server-only'`, not in a `'use server'`
  file, where every export is an action a browser can call. TRZ-314 moved nine exports out this way, seven of them gaps; putting
  `'use server'` back on one of those files makes its exports undeclared actions again, and the census fails.

**Related:** [Application architecture](./01-architecture.md) · [Getting started](../00-getting-started.md) ·
[Infra / DevOps](../infra/01-devops.md)
