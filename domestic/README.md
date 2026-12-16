# `domestic/` · the SVaaN domestic air-logistics module

Everything in this directory was built between 18 and 23 August 2026 against the platform in the
repository root. It is **landed, and integration has begun**: it lives here as its own tree so that nothing was
stranded outside version control, and so the integration below can be done deliberately with the
verification intact rather than in one blind move. Step 1 of the five is done — the migrations are
now part of the platform's own history. Steps 2 to 5 are not started.

## What it is

| | |
|---|---|
| 44 migrations | `../apps/web/supabase/migrations/*_dom*.sql` · the domestic schema: LR spine, master shipment and MAWB, rate catalogue, invoicing, credit notes, provision and AR, notifications, reporting projection, documents, and the five domestic roles with their permissions |
| 17 pgTAP suites | `migrations/tests/` · 682 assertions, all cross-tenant, all matching their declared plan |
| 28 domain services | `packages/domain/src/` · pure where possible, integration-tested where not |
| 9 route modules | `packages/demo-api/routes/` · the API surface, one file per lane |
| 5 UI surfaces | `packages/ui-harness/src/` · ops desktop, customer portal (incl. its account view), admin, reports, finance desk |
| 7 evidence sets | `docs/evidence/` · browser and device walkthroughs, each naming the Postgres rows behind it |

`bash scripts/cleanroom-verify.sh` builds all of it from an empty PostgreSQL and reports
`CLEAN-ROOM VERDICT: PASS`: 542 migrations in one ordered pass (493 platform + these 44, plus 5 that
fail on `pg_cron`/`pgsodium` alone), then 682 pgTAP and 366 tests.

## What integration still requires, in order

1. ~~**Migration naming.**~~ **DONE, 23 August 2026.** The 44 were numbered `000`-`066` in lane
   ranges beside a platform that numbers by Supabase timestamp. They now live in
   `apps/web/supabase/migrations/` as `20260823140001_dom000_…` through `20260823140044_dom066_…`:
   one migration history, the `domNNN` keeping the lane range legible, and the apply order
   unchanged. The order is load-bearing (`nerv/SESSIONS.md` rule 9, a migration may only reference a
   lower range), so it was proven with a before/after schema fingerprint rather than assumed —
   `docs/adr/ADR-016-migration-integration.md` and `scripts/schema-snapshot.sh`.
2. **The demo API becomes route handlers.** `packages/demo-api/` is the mobile and web client's
   server half, written to exercise the real schema. In the platform it becomes Next.js route
   handlers in `apps/web` using the existing `enhanceAction` pattern. The command contract does not
   change; the transport does.
3. **`field_personas` gives way to Supabase Auth** (T-1602). As of 23 August it is no longer an
   authorisation table anywhere, so this is one resolution change: read `account_role` instead of
   `persona`. The demo sign-in and its one-time-code flow are what it still backs.
   **Since 13 November (TRZ-334)** the demo API also accepts a real Supabase Auth access token, verified on
   every request, with the company taken from the caller's own memberships (`x-account-id` chooses between
   them) and the persona from the platform role. The demo sign-in stays behind `TRIZEL_DEMO_MODE=1` (off unless a
   launcher opts in, and always off in production, TRZ-322) until the clients move over. Details: `docs/application/02-api-reference.md` §6.
4. **The UI harness becomes the product's desks** (CR-42, 28 Oct, replacing the plan to port them into
   `apps/web`). **Since 15 November (TRZ-335)** the operations desk signs in with the platform account (Supabase
   Auth, the authenticator code where the account has one, then a company picker for people with more than one seat),
   signs out at Supabase, sits in the shared desk shell (TRZ-284), and is served with security headers
   (`src/shell/securityHeaders.ts`). The other desks still use the demo sign-in.
5. **The seed becomes tenant onboarding.** `scripts/seed-demo*.sql` creates a tenant by hand. The
   product needs a provisioning path, and Broekman should be created through it.

## What must not be mistaken for product

`packages/demo-api/`, `packages/ui-harness/`, `scripts/seed-demo*.sql`, and `field_personas`. Every
customer, LR, invoice and person in a screenshot is seeded. The supplier registration numbers are
invented and every generated document says so until `supplier.identifiers_verified` is set.

## Where the reasoning lives

Founder-held, outside this repository: the decision register (`docs/08`), the demo assumptions and
their swap points (`docs/14`), the proposal alignment (`docs/15`), the go-live state (`docs/16`), and
the full `nerv/SESSIONS.md` log. Ask the founder; they are not on any path this repository can name.

In this repository: `nerv/BUILD-RULES.md` carries rules 11-16, the lane-discipline lessons the
parallel build waves learned, several of them expensively. The UAT script is at
`docs/17-uat-script.md`. The test strategy, covering verification layers, entry and exit criteria, the
S1–S4 severity scheme and the defect register (GitHub Issues), is [`domestic/docs/test-strategy.md`](docs/test-strategy.md) (TRZ-110).
