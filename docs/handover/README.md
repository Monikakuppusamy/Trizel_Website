# Trizel Platform — Handover Documentation

Complete technical documentation for the Trizel B2B logistics marketplace platform.

**Audience:** Vijay (technical team) + future developers
**Last updated:** 1 April 2026
**Source:** `/docs/handover/` in the trizel-ai repository

---

## Quick Start for New Developers

1. Read [01 — Platform Overview](./01-architecture/01-platform-overview.md) to understand the tech stack and structure
2. Read [02 — Multi-Tenant Architecture](./01-architecture/02-multi-tenant-architecture.md) to understand data isolation
3. Read [04 — Rate Card Engine](./04-rate-card-engine/README.md) — this is the core value of the platform
4. Set up local dev using [10 — Deployment](./10-deployment/README.md)
5. Check [12 — Troubleshooting](./12-troubleshooting/README.md) when things break

---

## Table of Contents

### 01 — Architecture
Platform overview, multi-tenant design, and key design decisions.
- [README](./01-architecture/README.md)
- [Platform Overview](./01-architecture/01-platform-overview.md) — tech stack, monorepo structure, routes, config
- [Multi-Tenant Architecture](./01-architecture/02-multi-tenant-architecture.md) — account types, RLS, relationships
- [Design Decisions](./01-architecture/03-design-decisions.md) — why Supabase, MakerKit, PKCE bypass, etc.

### 02 — Database
Schema organization, core tables, and RLS patterns.
- [README](./02-database/README.md)
- [Schema Overview](./02-database/01-schema-overview.md) — 45 schema files (00-75), migration workflow
- [Core Tables](./02-database/02-core-tables.md) — accounts, memberships, roles, relationships, subscriptions
- [RLS Patterns](./02-database/03-rls-patterns.md) — helper functions, policy patterns, SECURITY DEFINER rules

### 03 — API & Server Actions
How mutations and data fetching work.
- [README](./03-api/README.md)
- [Server Actions Pattern](./03-api/01-server-actions-pattern.md) — enhanceAction, Zod validation, examples
- [Route Handlers](./03-api/02-route-handlers.md) — enhanceRouteHandler, all API routes
- [Data Fetching](./03-api/03-data-fetching.md) — server vs client, admin client, workspace contexts

### 04 — Rate Card Engine (CRITICAL)
The core value of the platform — rate card creation, validation, versioning, comparison, and approval.
- [README](./04-rate-card-engine/README.md)
- [Rate Card Structure](./04-rate-card-engine/01-rate-card-structure.md) — data model, charge codes, segments, service scopes
- [Rate Card Creation](./04-rate-card-engine/02-rate-card-creation.md) — manual, CSV upload, LSP direct, partner
- [Validation Engine](./04-rate-card-engine/03-validation-engine.md) — 1600+ line service, tolerance, lane matching
- [Versioning System](./04-rate-card-engine/04-versioning-system.md) — V1/V2/V3, lane pair temporal validity
- [Comparison System](./04-rate-card-engine/05-comparison-system.md) — cross-vendor comparison for shippers
- [Approval & Assignment](./04-rate-card-engine/06-approval-and-assignment.md) — sequential approval, customer assignment

### 05 — Approval Workflows
Invoice and rate card approval systems.
- [README](./05-approval-workflows/README.md)
- [Approval Configuration](./05-approval-workflows/01-approval-configuration.md) — tables, settings, permissions
- [Internal Approver](./05-approval-workflows/02-internal-approver-workflow.md) — notification, review, response
- [External Approver](./05-approval-workflows/03-external-approver-workflow.md) — magic links, email, security
- [Rate Card Approval](./05-approval-workflows/04-rate-card-approval-workflow.md) — sequential chain, post-approval
- [Audit Trail](./05-approval-workflows/05-approval-history-audit-trail.md) — logging, revocation, queries

### 06 — LSP Management
LSP onboarding, invitations, approvals, and rate card submission.
- [README](./06-lsp-management/README.md)
- [LSP Onboarding](./06-lsp-management/01-lsp-onboarding.md) — multi-step wizard, profile schema
- [Invitation Workflow](./06-lsp-management/02-lsp-invitation-workflow.md) — shipper-to-LSP, LSP-to-shipper
- [Approval Process](./06-lsp-management/03-lsp-approval-process.md) — application review, verification
- [Rate Card Submission](./06-lsp-management/04-lsp-rate-card-submission.md) — submission flow, editing rules

### 07 — Customer (Shipper) Management
How shippers are onboarded and what they can do.
- [README](./07-customer-management/README.md) — customer role, invitation flow, dashboard, onboarding

### 08 — Admin Features
Super admin capabilities.
- [README](./08-admin-features/README.md) — account management, pricing tiers, subscriptions, master data

### 09 — Authentication & Authorization
How auth and RBAC work.
- [README](./09-authentication/README.md) — auth methods, 18 roles, permissions, MFA, PKCE bypass

### 10 — Deployment & Environment
How to set up, deploy, and manage environments.
- [README](./10-deployment/README.md) — 3 environments, CI/CD, migrations, env vars, feature flags

### 11 — Lovisa-Specific
First customer context.
- [README](./11-lovisa-specific/README.md) — go-live plan, account details, balance feature, contacts

### 12 — Troubleshooting
Common errors and how to fix them.
- [README](./12-troubleshooting/README.md) — 10 common errors, debug tools, SQL diagnostic queries

### 13 — Developer FAQ & Tips
Quick answers for common tasks.
- [FAQ](./13-developer-faq/README.md) — common operations, Claude Code tips

---

## Related Documentation

- [Customer Onboarding Flow — Technical Spec](https://www.notion.so/3339a11320b681409659f91b8141f1f8) (Notion)
- [Super Admin Setup Guide](https://www.notion.so/3349a11320b681ae93aefe8ce34dec0a) (Notion)
- [Trizel Technical Architecture & Codebase Guide — v1](https://www.notion.so/30e9a11320b6818aa3b5eaadfaffe137) (Notion)

---

## Scope

This documentation covers the **entire platform except shipment tracking** (handled by Vijay). Sections 63-69 in the database schema (shipment tracking core, permissions, RLS, master bills, documents) are documented at schema level but not at workflow level.
