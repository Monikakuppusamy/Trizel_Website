# Billing & Subscriptions

Trizel is a B2B platform with **negotiated, admin-approved** pricing — not self-serve Stripe
checkout. This doc covers the pricing model, the manual subscription approval workflow, usage
metering, and AI token billing.

**Last reviewed:** 2026-07-23

> Prerequisite: [Accounts & RBAC](./01-accounts-rbac.md).
> Feature code: `apps/web/app/home/[account]/billing/`, admin at `apps/web/app/admin/pricing/` and
> `.../subscription-requests/`; config in `apps/web/config/billing-*.config.ts`.

---

## 1. The billing model in one paragraph

A business selects a pricing tier during onboarding. Instead of paying immediately, this creates a
**subscription request** that a **super admin reviews and activates**. Activated subscriptions are
recorded with `billing_provider = 'manual'`. Stripe (and the whole MakerKit billing gateway) is
wired up but **dormant** — the manual flow is what runs. This fits the reality that enterprise freight
customers negotiate pricing, use POs, and are invoiced.

---

## 2. Who does what

| Actor | Role(s) | What they do |
|-------|---------|--------------|
| **Account owner/admin** | `owner`, `*_account_manager` (`billing.manage`) | Choose a tier, submit a subscription request, view billing/usage. |
| **Super admin** | platform super admin | Review, approve/reject, and **activate** subscription requests; manage pricing tiers, limits, overage rules. |

Permission gate for the account side: `billing.manage`. The admin side is gated by
`isSuperAdmin` / `AdminGuard`.

---

## 3. Pricing model

Pricing is defined **per account type** and comes from **two sources**:

- **Static TS config** (fallback / marketing):
  - `config/billing-lsp.config.ts` — `lsp-starter` / `lsp-growth` / `lsp-enterprise`.
  - `config/billing-shipper.config.ts` — `shipper-starter` / `shipper-professional` /
    `shipper-enterprise`.
  - `config/billing.config.ts` — MakerKit sample (personal accounts / marketing pages).
  - Selected by `getBillingConfigByAccountType(accountType)`.
- **DB-backed tiers** (`pricing_tiers` table — the **runtime source of truth**): read via
  `getDatabaseBillingConfig()`, which **falls back to the static config** on error/empty.

A `pricing_tiers` row carries: `account_type`, prices (monthly/annual), included quantities
(`included_users`, `included_monthly_invoices`, `included_customer_accounts` / `included_lane_pairs`
for LSP, `included_lsp_connections` for shipper), `features`, `overage_rates`, and flags
(`is_active`, `is_popular`). Per-tier dynamic limits live in a separate table read via
`get_pricing_tier_limits`.

**Admin management** (super-admin only): `GET/POST /api/admin/pricing-tiers` (+ `[id]`, `/limits`,
`/toggle`), `/api/admin/pricing-limits`, `/api/admin/overage-rules`; UI under `admin/pricing/`.

---

## 4. The subscription approval workflow

The real lifecycle uses the `subscription_requests` table: **pending → approved → activated** (or
**rejected**). All in `billing/_lib/server/subscription-request-actions.ts`.

```
 user selects tier
      │  createSubscriptionRequest
      ▼
   pending ──(super admin)──▶ approved ──(super admin activates)──▶ activated
      │  reviewSubscriptionRequest          │  activateSubscriptionRequest
      ▼                                     ▼
   rejected                    creates billing_customers (manual_<accountId>),
                               subscriptions (billing_provider='manual', active),
                               subscription_items
```

- **Submit** (`createSubscriptionRequest`) — looks up the tier, blocks if a `pending` request already
  exists, emails the requester + admins.
- **Review** (`reviewSubscriptionRequest`) — approve/reject (super admin); writes in-app + email
  notifications.
- **Activate** (`activateSubscriptionRequest`) — creates the manual `billing_customers` /
  `subscriptions` / `subscription_items` records.

> A database-webhook path for subscription requests was **intentionally disabled** (it previously
> created a duplicate subscription on approval); the webhook now only logs. Provisioning happens in
> the admin activate action.

---

## 5. Usage metering & limits

A metered-billing system tracks consumption and computes overage against tier limits:

- **Tracking:** `track_usage_event(...)` writes raw events (`usage_realtime_events`), batched into
  daily aggregates (`usage_tracking`).
- **Billing cycles:** `ensure_billing_cycle` / `process_metered_charges` / `finalize_billing_cycle`
  compute base + overage (`overage = (usage − limit) × overage_rate` when overage is allowed) into
  `billing_cycles` / `metered_charges`.
- **Per-seat** billing is modeled as `included_users` + an `additional_user` overage rate on the tier
  (not Stripe per-seat).
- **Usage alerts / dunning:** threshold/overage events drive templated emails
  (`usage_email_sequences`, `usage_email_log`).
- Client APIs: `/api/billing/usage/[accountId]`, `/api/billing/alerts/...`.

---

## 6. AI token billing

AI extraction consumes Gemini tokens, metered separately via `@kit/token-usage`:

- Per-invoice usage lands in `ai_token_usage` (input/output/total tokens, model, source
  direct-upload/email, whether a custom key was used).
- `aggregate_ai_token_usage()` rolls those into `usage_tracking` metric rows so AI usage can feed the
  billing system.
- Accounts can bring their own Gemini key (`ai_provider_api_keys`, encrypted) — usage is still
  metered but not billed against the platform key.
- Dashboards: `/api/token-usage/[accountId]` (+ history/details/export); admin view under
  `admin/accounts/[id]/usage`.

---

## 7. Rules & gotchas

- **Two pricing sources** — DB `pricing_tiers` wins at runtime, with a **silent fallback** to the
  static TS config. Keep them in sync or a tier change may appear to "not take."
- **Stripe is dormant** — subscriptions are `billing_provider='manual'`; the Stripe webhook + gateway
  exist but are effectively idle.
- **Three billing/exchange crons exist but are NOT registered** in `vercel.json`
  (`/api/cron/billing`, `/api/cron/billing-cycle`, `/api/cron/refresh-exchange-rates`) — they must be
  triggered externally or registered. See [Infra / DevOps](../infra/01-devops.md).
- **Subscription provisioning is in the admin activate action**, not the DB webhook (which is
  log-only, to avoid duplicates).

---

## Key files & references

- Config: `config/billing-lsp.config.ts`, `config/billing-shipper.config.ts`, `config/billing.config.ts`;
  selector `lib/billing/get-billing-config.ts`; DB config `lib/billing/get-database-billing-config.ts`.
- Subscription workflow: `home/[account]/billing/_lib/server/subscription-request-actions.ts`;
  admin `admin/subscription-requests/`, `admin/pricing/`.
- Usage/metering migrations: `20250721223720_pricing_tiers_and_account_applications.sql`,
  `20250724220000_implement_metered_billing_system.sql`.
- AI metering: `packages/token-usage/`, schema `apps/web/supabase/schemas/62-ai-token-tracking.sql`.
- Tables: `pricing_tiers`, `subscription_requests`, `account_subscriptions`, `subscriptions`,
  `subscription_items`, `billing_customers`, `billing_cycles`, `metered_charges`, `usage_tracking`,
  `usage_realtime_events`, `ai_token_usage` → see [Data model](../database/01-data-model.md).

**Related:** [Accounts & RBAC](./01-accounts-rbac.md) · [Infra / DevOps](../infra/01-devops.md)
