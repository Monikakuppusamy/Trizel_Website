# Trizel Platform Documentation

The single, authoritative reference for the Trizel ("InAudit") platform. Everything you
need to understand **what the platform does**, **how it is built**, **how the data is
modelled**, and **how it runs** lives here.

> **This is the source of truth.** It lives in the repo so it travels with the code and is
> updated in the same pull requests that change behaviour. A copy may be mirrored to Notion
> for convenience, but the repo wins.

**Last reviewed:** 2026-12-02 (TRZ-341: the exposure and admin access runbook; before that 2026-12-02 TRZ-325: the restore-one-workspace runbook; before that 2026-11-24 TRZ-311: the runbooks area and the environments runbook; before that 2026-11-18)

> **New here?** Start with [Getting Started](./00-getting-started.md) — setup, run, and what to read.

---

## What is Trizel?

Trizel is a multi-tenant **B2B freight-logistics marketplace and invoice-audit platform**
(branded **"InAudit"** internally). It connects **Shippers** (importers/exporters/forwarders
who receive and pay freight invoices) with **LSPs** (Logistics Service Providers who issue
invoices and provide freight services), and delivers three things:

1. **Rate-card management** — negotiate, upload, version, compare and approve freight rate cards.
2. **Automated invoice audit** — AI-extract freight invoices and validate every line against the
   applicable rate card, flagging over/undercharges.
3. **Shipment & Purchase-Order tracking** — track shipments (MBL → HBL → Container → PO) through a
   14-milestone lifecycle with at-risk flagging.

It is invite-only, B2B, and pricing is negotiated (manual, admin-approved subscriptions — not
self-serve Stripe checkout).

---

## How this documentation is organised

The docs are split into **five areas**. The split is deliberate: the *business* area is durable
(it describes what the system does and who can do it — this survives any refactor), while the
*application / database / infra* areas describe how it is currently built.

| Area | Folder | Answers | Audience |
|------|--------|---------|----------|
| **Business** | [`business/`](./business/) | What each module does, who can access it, who can do what, and the rules. | Everyone — devs, product, new joiners, business |
| **Application** | [`application/`](./application/) | How the codebase is structured (one Next.js monolith: client + server together), the layers, the request lifecycle, and the conventions. | Developers |
| **Database** | [`database/`](./database/) | The data model — tables, relationships, enums, RLS, and where the real schema lives. | Developers |
| **Infra / DevOps** | [`infra/`](./infra/) | How it is deployed and operated — environments, CI/CD, crons, integrations, feature flags, backups. | Developers, ops |
| **Runbooks** | [`runbooks/`](./runbooks/) | Step-by-step procedures to follow: each environment, who holds each key, how a change is promoted, how an environment is recovered. | Sai, developers, ops |

### Why there is no separate "Frontend" and "Backend" doc

This app is a **single Next.js App Router monolith**, not a frontend plus a separate backend
service. For any one feature the UI, the server actions, the service logic and the database
policies are co-located and only make sense together. Splitting them into two docs would
fragment every feature. Instead:

- The **Application** doc describes both the client and server sides under one roof, following
  the actual code structure.
- The per-feature substance (actors, permissions, rules, workflows) lives in the **Business**
  module docs.

When the platform later splits into microservices / micro-frontends, the Business module docs
already pre-draw the service boundaries, and the Application doc is the baseline to fork from.

---

## Contents

### Business (per-module functional spec)
- [`business/01-accounts-rbac.md`](./business/01-accounts-rbac.md) — account types, the three
  relationships, roles & permissions, who-can-do-what.
- [`business/02-rate-cards.md`](./business/02-rate-cards.md) — rate-card lifecycle, creation,
  versioning, comparison, approval, assignment.
- [`business/03-invoice-audit.md`](./business/03-invoice-audit.md) — invoice lifecycle,
  AI extraction, validation against rate cards, approvals.
- [`business/04-shipments-po.md`](./business/04-shipments-po.md) — shipment hierarchy, milestones,
  at-risk, purchase orders, PO↔shipment linking.
- [`business/05-billing-subscriptions.md`](./business/05-billing-subscriptions.md) — pricing tiers,
  the manual subscription approval workflow, usage/metering.
- [`business/06-charge-codes-templates-tax.md`](./business/06-charge-codes-templates-tax.md) — charge-code
  catalog, vendor mappings, charge templates, template versioning/propagation, tax.
- [`business/07-admin-master-data.md`](./business/07-admin-master-data.md) — super-admin control plane,
  account/application review, subscription admin, global master data.
- [`business/08-tasks-notifications.md`](./business/08-tasks-notifications.md) — invoice tasks,
  notifications, and the provisioned-but-unbuilt features (RFQ/Connections/Analytics).
- [`business/09-blog.md`](./business/09-blog.md) — the public blog and the in-app authoring
  portal: blog_members roles, why the public read path uses the service-role client, and
  migrating the old file-backed posts.
- [`business/10-lsp-party-roles.md`](./business/10-lsp-party-roles.md) — how an LSP is linked to a PO
  or shipment today, that no origin or destination LSP role exists, and what a role per shipment needs.

### Application (code structure)
- [`application/01-architecture.md`](./application/01-architecture.md) — the whole monolith:
  monorepo layout, route tree, layers, request lifecycle, package map, conventions.
- [`application/02-api-reference.md`](./application/02-api-reference.md) — every route handler, edge
  function, cron, webhook, and the exchange-rate subsystem, with auth models.
- [`application/03-testing.md`](./application/03-testing.md) — Vitest + Playwright layers, how to run,
  the e2e suites, and CI.
- [`application/04-service-boundaries.md`](./application/04-service-boundaries.md) — future
  microservice/micro-frontend seams (the decomposition map).
- [`application/05-page-timing.md`](./application/05-page-timing.md) — TRZ-326: measuring the Lovisa
  pages from Australia against the Sydney deployment; the page list, the method and the open decisions.
- [`application/06-row-cap.md`](./application/06-row-cap.md) — TRZ-359: the 1,000-row cap on every
  PostgREST response, `fetchAllRows`, the ten list queries fixed, and the remaining ones in order.

### Database
- [`database/01-data-model.md`](./database/01-data-model.md) — table inventory, relationships,
  enums, RLS patterns, and the migrations-are-source-of-truth caveat.
- [`database/02-invoice-schema-freeze.md`](./database/02-invoice-schema-freeze.md) — the frozen
  customer-invoice (AR) schema, print model and IRN payload shape (FIN-07), and the change-control
  rule that governs them until the first live invoice is issued to Broekman.

### Infra / DevOps
- [`infra/01-devops.md`](./infra/01-devops.md) — environments, deployment, crons, integrations,
  env vars, feature flags, CI, backups.
- [`runbooks/environments.md`](./runbooks/environments.md) — the environments runbook: each environment's
  Supabase project and region, who holds each key, the promotion steps and who dispatches them, and recovery (TRZ-311).
- [`runbooks/restore-one-workspace.md`](./runbooks/restore-one-workspace.md) — recovering one workspace from a
  backup into a scratch project, never in place, with the extraction script and the drill record (TRZ-325).
- [`runbooks/exposure-and-admin-access.md`](./runbooks/exposure-and-admin-access.md) — what each environment exposes,
  the exposure check, the provider settings for admin access (second factor, named people, network), and the
  exceptions (TRZ-341).
- [`infra/02-release-automation.md`](./infra/02-release-automation.md) — CalVer versioning, automatic
  tagging and GitHub Releases on `main`, and how the release notes are derived.

### Getting started & reference
- [`00-getting-started.md`](./00-getting-started.md) — developer onboarding: setup, run, conventions,
  first PR.
- [`reference/glossary.md`](./reference/glossary.md) — freight/logistics + platform + technical
  terminology, mapped to the code/data where relevant.
- [`reference/diagrams.md`](./reference/diagrams.md) — Mermaid diagrams: relationship graph, ER,
  request lifecycle, and the state machines.
- [`reference/troubleshooting.md`](./reference/troubleshooting.md) — common symptoms → causes → fixes.

> Status: the initial set above is complete (2026-07-23). Each file states its own last-reviewed
> date — keep them current per the maintenance guide below.

---

## How to keep this up to date

1. **Docs change in the same PR as the code.** If a PR changes a workflow, permission, table,
   cron, or integration, update the relevant doc in that PR. Treat missing doc updates as a review
   comment.
2. **Prefer the durable layer.** When in doubt, capture the *rule/behaviour* in the Business doc
   (survives refactors) rather than implementation minutiae that will churn.
3. **Don't duplicate generated truth.** The generated `database.types.ts`, the migration files, and
   Zod schemas already encode exact shapes — link to them rather than restating them verbatim.
4. **Note the source of truth.** For the database, the `apps/web/supabase/migrations/` files are
   authoritative (applied in timestamp order); the `apps/web/supabase/schemas/*.sql` files are a
   partially-maintained mirror. Always verify against migrations.
5. **Date your edits.** Update the "Last reviewed" line at the top of any doc you touch.

---

## Legacy documentation (for reference, not maintained)

The repo also contains older documentation that predates this consolidated set. Treat it as
historical context, not current truth:

- `docs/handover/` — a structured handover set (dated April 2026; explicitly excludes shipment
  tracking). Useful background; verify against current code.
- `.planning/` — the "GSD" milestone-tracking workflow for the shipment-tracking track (runs to
  ~late May 2026). Rich history, but a snapshot in time.
- ~150 loose `*.md` / `*.sql` files in `docs/` root — point-in-time session/implementation notes.
  Not a maintained reference.
