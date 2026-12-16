# Service Boundaries (Future Decomposition)

A forward-looking map: **if** Trizel splits from one Next.js monolith into microservices and
micro-frontends, where do the seams fall, what would each service own, and what's hard to separate. This
is not a plan to split now — it's the reference to make that decision deliberately when the time comes.

**Last reviewed:** 2026-07-23

> The business module docs already pre-draw these seams — each candidate service maps to a
> [business module](../business/). Read this with [Application architecture](./01-architecture.md).

---

## 1. Why the seams are where they are

The codebase is organised **by feature/domain**, not by layer: each feature folder
(`home/[account]/<feature>/`) bundles its UI, server actions, services, and (via migrations) its tables.
That domain organisation is the natural fault line for decomposition — a future service is almost always
"one feature folder + its tables + its edge/cron pieces."

Three things are *already* physically separate and would migrate cleanly:
- **AI extraction** — the Deno **edge functions** are a separate runtime already.
- **Scheduled work** — the **crons** are independent entry points.
- **Integrations** — email (Resend), FX (OXR), monitoring, CMS are external boundaries already.

---

## 2. Candidate services & what each owns

| Candidate service | Owns (tables) | Maps to | Notes |
|-------------------|---------------|---------|-------|
| **Identity & Accounts** | `accounts`, `accounts_memberships`, `roles`, `role_permissions`, the 3 relationship tables, `lsp_profiles`, invitations | [Accounts & RBAC](../business/01-accounts-rbac.md) | The **kernel** — everything depends on it (see §4). Hardest to split. |
| **Rate Cards** | `rate_cards`, `rate_card_lane_pairs`, `rate_card_charges`, approvals, assignments, `charge_templates` + versioning | [Rate cards](../business/02-rate-cards.md), [Charge codes/templates](../business/06-charge-codes-templates-tax.md) | Self-contained pricing engine. |
| **Invoice Audit** | `invoices`, `invoice_line_items`, validations, approvals, `incoming_emails` | [Invoice audit](../business/03-invoice-audit.md) | Depends on Rate Cards (read) + AI Extraction. |
| **AI Extraction** | (stateless) writes `invoices`/`ai_token_usage` | edge functions | Already a separate runtime. |
| **Shipments & PO** | `shipments`, `master_bills`, `shipment_containers`, documents, `purchase_orders`, `po_shipment_links` | [Shipments & PO](../business/04-shipments-po.md) | The most independent pillar. |
| **Billing & Subscriptions** | `pricing_tiers`, `subscription_requests`, `subscriptions`, usage/metering, `ai_token_usage` (aggregate) | [Billing](../business/05-billing-subscriptions.md) | Manual-approval workflow. |
| **Admin / Master Data** | global reference data (carriers, countries, currencies, incoterms, locations, UoM, service types, tax, charge codes) | [Admin & master data](../business/07-admin-master-data.md) | A **shared read dependency** for most services. |
| **Notifications** | `notifications`, `email_queue` | [Notifications](../business/08-tasks-notifications.md) | Already event-driven; a natural standalone service. |

**Micro-frontend split** mirrors this: the role-based dashboards and each `home/[account]/<feature>` route
group become independent frontends over the shared shell (nav, auth, `@kit/ui`).

---

## 3. Cross-module coupling to plan for

These are today's in-process calls that would become **network calls / events** after a split — the real
cost of decomposition:

| Coupling | Today | After split becomes |
|----------|-------|---------------------|
| Rate-card approval → release parked invoices | direct fn call (`handleRateCardApproval`) | an event ("RateCardApproved") Invoice Audit subscribes to |
| Invoice validation → shipment container count | cross-table read | a query/API to Shipments (or a denormalised copy) |
| Charge template publish → rate-card propagation | RPC across tables | an event/API from Charge Templates to Rate Cards |
| Any feature → account/role/permission check | RLS + `has_permission` | a call to Identity (or a shared authz token) |
| Any pricing feature → tier limits | table read | a call to Billing |
| Almost everything → master data | table read | a call to / cache from Master Data |

The **notification producers** are already decoupled (each feature emits independently), so Notifications
is the easiest first extraction.

---

## 4. The hard part: the shared kernel

Two things make this a monolith today and would be the crux of any split:

1. **The account/relationship graph.** `account_id` is the tenancy key on *every* table, and the
   vendor/customer/partner relationships gate cross-account access. A split means every service needs a
   consistent view of "who is related to whom and what may they see."
2. **RLS as the authorization layer.** Today, authorization lives in Postgres policies against a *shared*
   database. Splitting into services with separate datastores means re-homing that authorization into an
   application/service layer (or a shared authz service) — you lose the "RLS just handles it" guarantee.

Practical implication: **Identity & Accounts (with its authorization model) is the first thing to
stabilise as a service, and likely the last thing to fully separate.** A pragmatic interim step is a
**modular monolith** — enforce the module boundaries in code (no cross-feature imports except through
defined interfaces) before introducing network boundaries.

---

## 5. Recommended sequencing (when the time comes)

1. **Extract the leaf integrations first** — Notifications and AI Extraction (already separate runtimes).
2. **Harden module boundaries in-process** (modular monolith) — stop cross-feature reaching-in; route
   cross-module needs through explicit interfaces/events.
3. **Split the most independent pillar** — Shipments & PO — to prove the pattern (own DB, own authz).
4. **Then Rate Cards + Invoice Audit** together (they're tightly coupled via the approval→requeue seam).
5. **Keep Identity/Accounts + Master Data as shared platform services** the others depend on.

Each step should be justified by a real scaling or team-ownership need — not decomposition for its own
sake. Until then, this monolith with clear module boundaries is the right shape.

**Related:** [Application architecture](./01-architecture.md) · [API reference](./02-api-reference.md) ·
[Business modules](../business/)
