# Tasks, Notifications & Not-Yet-Built Features

Two cross-cutting features that are fully built (**Tasks** and **Notifications**), plus an honest record
of three features that are **provisioned but not implemented** (RFQs, Connections, Analytics) — so nobody
mistakes a placeholder page for a working feature.

**Last reviewed:** 2026-11-30 (TRZ-314: a task's assignee must be one the assign list offers, and a reply notifies only for a task on the same invoice; before that 2026-11-25: who may read account-wide notifications is now gated by `notifications.view`, `.manage` or `.dispatch`, and notifications addressed by link token are for the addressee only; before that 2026-11-23 TRZ-526: the RFQ and Analytics pages are closed and off the menus; TRZ-527: the connections and validations addresses are closed)

> Prerequisites: [Accounts & RBAC](./01-accounts-rbac.md), [Invoice audit](./03-invoice-audit.md).

---

## 1. Tasks (invoice action items)

**What it is:** an intermediate verification workflow between a **shipper** and their **LSP/vendor** during
invoice review. When someone reviewing an invoice finds a problem (wrong charge code, wrong amount, missing
info), they raise a **task** — an action item assigned to an internal teammate or to the external LSP
account, with a category, due date, and status. **Open tasks block invoice approval** until resolved (or an
admin overrides).

**Key fact:** a "task" is **not a separate to-do table** — it is a row in `invoice_comments` with
`is_action_item = true`. The `/tasks` dashboard and the "invoice task system" are the same thing.

**Data model:**
- `task_categories` (per-account; default set seeded: "Incorrect charge code", "Wrong amount", "Missing
  information", "Clarification needed", "Other").
- `invoice_comments` extended with `is_action_item`, `assignee_user_id`, `assignee_account_id`, `due_date`,
  `task_status` (`open` / `in_progress` / `resolved` / `cancelled`), `task_category_id`, `resolved_by/at`.
- `accounts.task_escalation_days` (an overdue-escalation setting; no escalation cron in scope).

**Workflow & actors:**
- Raise/assign/resolve happens on the invoice; the mutations live in
  `invoices/_lib/server/task-actions.ts` (`createTaskAction`, `updateTaskStatusAction`, `resolveTaskAction`,
  `overrideTaskAction`, `createTaskCategoryAction`, `checkApprovalBlockingAction`, …). Assignees can be
  internal members or an external LSP account (resolved via `vendor_relationships`). `createTaskAction` refuses any
  other assignee: a user must be a member of the invoice's account as vendor, owner, admin or member, and an account
  must be an active vendor of it, and the invoice's own vendor when the invoice has one, all read through the caller's
  session, the same list `getAssignableUsersAction` offers. A reply on a task notifies its participants only when the task is on the same invoice and readable by the
  replier.
- Governed by **invoice permissions** (no separate `tasks.*` set): creating requires
  `invoices.process`/`invoices.admin`; resolving requires being the assignee; admin override requires
  `invoices.admin` or owner. RLS gives an LSP visibility to tasks assigned to its account.
- Dashboard: `home/[account]/tasks/` — shippers see all action items across their invoices; LSP/vendor
  accounts see only tasks assigned to them. **Note:** the "Tasks" nav entry is currently **hidden** (in
  `hidden-nav-items.ts`) — the page is still reachable by URL.

---

## 2. Notifications (cross-cutting)

**What it is:** in-app (and email) notifications delivered across the platform — invoice validation results,
rate-card approvals, subscription updates, shipment imports, PO assignments, invitations, and more. Built
on MakerKit's base and heavily extended.

**In-app notifications:**
- Table `notifications` (`account_id`, `type` = `info`/`warning`/`error`, `body`, `link`, `channel`,
  `dismissed`, `expires_at`…), later extended with `user_id`, `title`, `link_text`, `related_entity`,
  `data` jsonb.
- **Targeting:** a row with `user_id` set is addressed to that person and is readable by them in any role.
  A personal account id equals the user id, so `account_id = <userId>` also targets one person. A row on
  `account_id = <teamAccountId>` with no `user_id` is an **account-wide notice**. It is readable only by
  an owner of that account, a member who holds `notifications.view`, `notifications.manage` or
  `notifications.dispatch` on it (a system role or an active custom role: the `lsp_*` management and finance
  roles), or, through a separate widening of the same policies that keeps today's behaviour for shipper staff,
  a seat holding an `invoice_*` or `shipper_*` role or the plain `member` role on it. That widening changes no
  permission, so those roles still do not read the domestic notification settings or message bodies. Field seats (`lsp_driver`, `lsp_airport_staff`,
  `lsp_delivery_staff`), `lsp_viewer`, `customer`, `partner` and `subcontractor` do not see account-wide notices. This is a restrictive read policy and a matching restrictive update policy on
  `notifications`, so the same people can dismiss them.
- **Approval links:** a notification whose link carries an approval token is readable and updatable only by the
  person it is addressed to, never as an account-wide notice. That the addressee alone holds the token depends on
  the column-level revoke on `rate_card_approvals.approval_token` (#469) landing with it.
- **Delivery:** Supabase Realtime — the `@kit/notifications` popover subscribes to INSERTs on
  `notifications` filtered by the user's account ids and shows a bell + unread count + dismiss.
- Inserts use the **admin client** (a signed-in session can't INSERT: a restrictive policy refuses it; only
  service-role and SECURITY DEFINER functions can). That includes the template-update notice written by
  `saveTemplateWithVersionAction` (its change summary is capped at 500 characters).

**Email notifications:** a **separate** `email_queue` table (`to_email`, `subject`, `body`, `template_id`,
`template_data`, `status`…). In-app and email are produced **independently** — email is *not* an
alternative `channel` value flipped on one row. Producers prepare an email payload and queue it.

**Two creation mechanisms:**
1. **DB triggers (SECURITY DEFINER)** — e.g. rate-card approval notifications fire on `rate_cards` status
   change, notifying every member holding `rate_cards.approve`.
2. **App server actions/services** (insert via admin client) — invoice validation
   (`validation-notification.service.ts`), invoice tasks (`task-notifications.ts`), shipment import,
   PO assignment, subscription requests, vendor/customer invitations, etc.

A global feature flag `enableNotifications` short-circuits sending.

---

## 3. Provisioned but NOT built (roadmap, not features)

These three have **RBAC permissions** but **no backing tables, server actions, or working UI**, and none of them has
a page any more: RFQs and Analytics answer 404 and are off the menus since TRZ-526, and Connections since TRZ-527.
Documented here so they aren't mistaken for shipped features.

| Feature | What exists | What's missing | Intended meaning |
|---------|-------------|----------------|------------------|
| **RFQs** (Request for Quote) | `rfq.create`/`rfq.manage` permissions (shipper managers, LSP ops) only; page and menu entry removed (TRZ-526) | No tables, actions, or RPCs | Shippers request rates; LSPs respond |
| **Connections** | `connections.approve`/`connections.manage` permissions only. The placeholder page had no menu entry, and its address (`/home/[account]/connections`) is **closed** since TRZ-527: the page file is removed and the address answers 404 | No tables/actions here | An umbrella over relationship approval — **the real logic already lives in the `vendors`/`customers`/`partners` features**, not here |
| **Analytics** (Spend Analytics) | `analytics.view`/`analytics.export` permissions only; page and menu entries removed (TRZ-526) | No freight-spend RPC or dashboard | Analyze freight spend / cost savings |

> Don't confuse **Spend Analytics** (unbuilt) with the **usage/billing analytics** that *do* exist:
> `get_usage_analytics(...)` powers an admin platform-metering dashboard, and `home/[account]/usage/` shows
> subscription quota usage. Those are billing metering, a different concern. Design intent for the unbuilt
> features lives in `docs/*IMPLEMENTATION_PLAN*.md` (roadmap, not shipped).

---

## 4. Who can do what

| Capability | Gate |
|------------|------|
| Create/resolve invoice tasks | `invoices.process` / assignee / `invoices.admin` (override) |
| View task dashboard | Any member (scoped: shipper sees all, LSP sees assigned) |
| Receive notifications | Any member of the targeted account |
| (RFQ/Connections/Analytics) | Permissions exist (`rfq.*`, `connections.*`, `analytics.*`) but gate nothing functional yet |

---

## Key files & references

- Tasks: `home/[account]/tasks/` (dashboard + loader), `invoices/_lib/server/task-actions.ts`,
  `task-notifications.ts`. Migration `20251125120000_add_invoice_task_system.sql`. Tables
  `task_categories`, `invoice_comments`.
- Notifications: `packages/features/notifications/`; table `notifications` (base
  `20221215192558`, extensions `20250731120827`, `20250824000001`); `email_queue`
  (`20250711000000`). Producers across most feature folders' `_lib/server/`.
- Stubs: none left. `rfqs` and `analytics` are removed (TRZ-526) and `connections` is a closed address (TRZ-527); nav
  `config/team-account-navigation-enhanced.config.tsx`; hidden entries `config/hidden-nav-items.ts`.
- Closed addresses (TRZ-527): `home/[account]/connections` and `home/[account]/validations` have no page file and
  answer 404 until they are built or retired (the unused validations components stay in `validations/_components`);
  `home/[account]/__tests__/closed-addresses.test.ts` lists them and fails if one opens again or a menu entry or link
  to one comes back.

**Related:** [Invoice audit](./03-invoice-audit.md) · [Accounts & RBAC](./01-accounts-rbac.md) ·
[Billing & subscriptions](./05-billing-subscriptions.md)
