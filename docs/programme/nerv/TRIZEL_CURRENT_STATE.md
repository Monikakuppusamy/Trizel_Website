# TRIZEL_CURRENT_STATE

**Snapshot 22 August 2026** · evidence-graded · statuses: COMPLETE / PARTIAL / IN PROGRESS / BLOCKED / MISSING / UNKNOWN
**Sources:** direct repo inspection (18–22 Aug), 493/498 migration execution, 7-agent discovery sweep (22 Aug), mobile spike RUN.md (68 verified steps), the original team's own `.planning/` GSD state machine.

---

## A. Executive summary

Trizel is a **rebranded Makerkit SaaS** (`trizel-ai` v2.23.12, 34 workspace packages, all `@kit/*`) operating as a two-sided freight marketplace + invoice-audit platform. It is **substantially real**: 158 tables build from scratch, 429 RLS policies, 109 vitest files, 25 e2e specs, full CI with `develop→qa→main` promotion, Vercel+Supabase+Azure infrastructure at Malvin SCM.

Three truths define the current state:

1. **The platform's own team stopped on 24 May 2026, mid-remediation** of known invoice-edit data-corruption bugs (Phase 50, PRs #260–262 on `develop`), leaving a written, adoptable backlog in `.planning/`.
2. **Every Broekman domestic domain is MISSING** — LR, master shipment, MAWB, booking, driver, vehicle, POD, E-Way Bill, GST issuance: zero tables, zero code, zero tests. Verified at schema, code and runtime level.
3. **The SVaaN workstream has already banked verified assets**: the audited doc set (00–11), a schema blueprint targeting a build-proven schema, and a 1,540-line offline mobile engine passing 12/12 hostile failure scenarios on an iOS dev client.

**Build readiness: AMBER.** Foundation work executable now; LR/finance domains gated on nine Broekman answers; multi-session code work on the platform gated on repo/git access (**D-GIT**).

## B. Repository status — PARTIAL (critical caveat)

What we hold is an **iCloud export with no `.git`** (4,190 files, 72 MB). The *real* repository exists at Malvin SCM with branches (`develop`, `qa`, `main`), PR history (#260+ referenced in `.planning/`), branch-guard promotion rules, and wired secrets. **We cannot branch, PR, or merge until D-GIT resolves** (preferred: GitHub collaborator access to the real repo; interim: SVaaN-hosted private mirror with Nagi's written consent). Two migrations are deliberately `.skip`-disabled — one leaves `rate_card_lane_pairs.container_size_id` referential integrity **unenforced**, likely due to orphan rows.

## C. Architecture status — COMPLETE (documented), decisions 6/18 closed

Consolidated doc set `docs/00–11` is current. Verified: `account_id` isolation (82 tables at runtime, 0 `tenant_id`), Makerkit RLS helpers, buy-side (AP) invoice direction, ocean shipment shape, `ex_china` merchandise PO. Closed: DEC-01/02/04/05/06 + BLK-01/02/03/04/07. Open: DEC-03/07/08…18, and D-GIT (new).

## D. Product status — PARTIAL

Existing product (marketplace/InAudit/tracking) is live-shaped with stubs: RFQs, analytics, connections, banking, certifications = "coming soon"; partner nav points at two non-existent pages; **dashboard fabricates mock data on any query error** (silent masking — `dashboard-queries.ts`) and demo charts are random numbers. Broekman product (docs/01, 78 requirements) is fully specified except the nine Q-gated definitions.

## E. Web status — PARTIAL

~30 route groups inventoried: WORKING core (shipments, invoices, rate-cards ~130 components, POs, charge-templates, admin, auth/onboarding, marketing, external approval flows); STUB periphery (rfqs, analytics, connections, banking, certifications, preview/option1-4); PARTIAL (validations depth unverified, customer-rates "coming soon" tile, billing usage). Hidden-nav mechanism (`hidden-nav-items.ts`) conceals Tasks and Analytics.

## F. Mobile status — IN PROGRESS (spike-proven engine; product app MISSING)

No mobile code in the Trizel repo (verified zero). SVaaN spike (local git, committed `d07aa24`+engine commit): **PROVEN on iOS dev client** — durable command queue (kill/reboot/upgrade-safe), operation-id idempotency (0 duplicates ever observed), dependency-ordered drain, cursor pull sync with atomic page apply + poison rollback + mid-pull resume, server-authoritative reject+acknowledge UX, auth hold-not-fail with 0-second post-login send, contract version negotiation both directions, foreground auto-sync with dual backoff, three-state network detection catching captive portals by content-type. **NOT yet**: product app promotion, Supabase auth, real API, push, BGTaskScheduler (simulator-Restricted — needs physical device), real camera, 4MB-photo-on-2G.

## G. Backend status — PARTIAL

85 API routes (admin CRUD, 8 cron, webhooks) + 122 `'use server'` files + 4 edge functions (`process-invoice` = 1,001-line Gemini extraction core). **No domain API a mobile client can consume.** Enhanced-action pattern + declarative `@kit/policies` engine available for the new API surface.

## H. Database status — COMPLETE (existing) / MISSING (domestic)

493/498 migrations apply from scratch (5 fail only on `pg_cron`/`pgsodium` locally; **zero repo defects**). 158 tables, 371 functions. Duplicate schema generation (BLK-05) is a clarity risk, not breakage. Blueprint for 14 new tables across 5 migrations written against this proven base (docs/05 §6).

## I. Authentication — COMPLETE (web) / IN PROGRESS (mobile pattern proven vs mock)

Supabase Auth + MFA/captcha/OTP via `@kit/auth`, `@kit/otp`. Nonce/OTP hardening migrations exist (pg_cron-dependent).

## J. RBAC — PARTIAL

Makerkit roles + `has_permission`(87)/`is_account_owner`(55)/`has_role_on_account`(47) + domain helpers (`can_manage_invoices` etc.) + declarative policies package. **Field roles (driver/airport/delivery/accounts/management) MISSING.**

## K. Multi-tenancy — COMPLETE

`account_id` everywhere; RLS on 156/158 tables (the 2 exceptions are a local pgsodium artefact — verified protected in the real environment).

## L. Operations (domestic) — MISSING

Booking, master shipment, MAWB, LR, transport legs, cargo, customer refs, driver, vehicle, assignment, pickup, airport, delivery, POD: **zero**. Ocean tracking module is COMPLETE but wrong-shaped and must not be touched (DEC-03).

## M. Finance (Broekman) — MISSING

GP, spend authorisation, drawdown ledger, GST determination, SAC, AR invoice, IRN: **zero** (`irn`=0, `sac_code`=0, `place_of_supply`=0). Existing tax tables are config-only. Existing invoices = AP receive-and-audit.

## N. Integrations — COMPLETE (existing set)

Supabase, Vercel (team `malvin-scm`), Gemini (per-account BYOK + platform fallback), Stripe, Resend, OER, Sentry, Clarity, Turnstile, Keystatic, Notion (UAT feedback→tasks), Azure Blob (DB backups). Broekman adds: push (Expo/FCM/APNs) and GSP for IRN — MISSING/Q-11.

## O. Notifications — PARTIAL

`@kit/notifications` + email templates + inbound ingestion exist. Per-customer event/channel config, pre-alert, DSR: MISSING (SVC-02/04/05).

## P. Offline/Sync — IN PROGRESS

See F — engine proven in spike; server half (change log, `processed_operations`, domain API) MISSING pending migration 3/5 + D-GIT.

## Q. Testing — PARTIAL

109 vitest (invoices 46, rate-cards 18, shipments 14, PO 10, other 21), 25 e2e, 28 pgTAP (8 RLS incl. owner-role + storage). **Never executed by us** — iCloud forbids install; needs local clone (D-GIT). Coverage gaps mirror the missing domains exactly: zero LR/GST/offline tests.

## R. DevOps — COMPLETE (at Malvin) / BLOCKED (for us)

8 workflows: CI security-audit, CodeQL weekly, branch-guard promotion, Vercel deploy, Supabase migrate-on-push, twice-daily Azure DB backup, CalVer releases, Notion sync. All wired to secrets we don't hold. **`build-workaround.sh` makes a failing build exit 0** (`next build || true` + relaxed tsconfig). **Corrected 22 Aug:** the earlier claim that the codebase does not compile clean was inferred, not measured, and is wrong for type-checking — `apps/web` type-checks CLEAN, 0 errors across 1,721 files under `strict` + `noUncheckedIndexedAccess`, verified with a deliberate-error probe. What the script masks lives elsewhere in `next build` (lint, page-data, static generation) and is still UNKNOWN. See `AT-CRIT-013-tsc-baseline.md`.

## S. Security — PARTIAL

RLS strong; **LIVE Gemini key still committed** (`start-supabase-with-env.sh`, BLK-06, confirmed by eye); admin-bypass + storage-policy inventories not yet enumerated; buy-side customer-denial projection (DEC-07) undesigned; SOC 2 public claim unresolved (Q-14); silent mock-data-on-error pattern is a data-integrity smell.

## T. Documentation — COMPLETE (program) / PARTIAL (platform)

SVaaN set docs/00–11 authoritative + NERV generated views. Platform's own: `.planning/` GSD (rich), agent-os 26 specs, root TASK reports; no user manual/runbooks for Broekman ops yet.

## U. Deployment — UNKNOWN (production parity)

The export ≠ proof of what runs in production. Supabase project topology, env promotion state, and whether `develop` has moved since 24 May are UNKNOWN until real repo access.

## V. Known blockers

D-GIT (new, gates all platform code sessions) · T-0120 workshop (Q-04..Q-12) · BLK-05 · BLK-06 · BLK-08 · DEC-14/17 (one Broekman IT email) · EXTERNAL store clocks (D-U-N-S, Apple, Google).

## W. Unknowns

Production parity; whether `develop` advanced past the export; test pass-rate when executed; real device behaviour (BGTask, camera, 2G); Supabase project count/plan; who operates Malvin's CI today.

## X. Technical debt (inherited)

38 TODOs (hotspot: rate-card approval SQL ×4) · 2 `.skip` migrations (one FK unenforced) · build-workaround.sh · mock-data-on-error dashboards · duplicate schema generation · hidden-nav stubs · deferred items in `.planning/STATE.md` (password-recovery UAT ×3, super-admin delete-user FK, invoice-edit remediation Plans 50-15/50-16) — **the team's own queued next work, adoptable as-is**.
