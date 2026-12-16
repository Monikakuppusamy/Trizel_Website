# Owner Role vs. Primary Owner Capability Gap Analysis

**Date:** 2026-04-11
**Scope:** Investigate why users with `owner`-tier roles (`owner`, `lsp_owner`, `lsp_account_manager`) have fewer capabilities than the account's `primary_owner_user_id`, across DB and app layers.

---

## TL;DR

Two distinct identity concepts are conflated:

1. **Primary Owner** — a single `uuid` stored on `public.accounts.primary_owner_user_id`. Set at account creation and only transferrable via a `service_role`-gated SQL function. One per account.
2. **Owner role** — any user whose `accounts_memberships.account_role` is one of the "owner-tier" roles (`owner`, `lsp_owner`, `lsp_account_manager`). Zero or more per account, assigned via seeded role permissions.

The `owner` role is seeded with a wide permission set (`roles.manage`, `billing.manage`, `settings.manage`, `members.manage`, `invites.manage`, plus every InAudit/shipments/PO permission). **In most places the app honors those permissions.** But several DB policies, helper functions, and UI components gate directly on `primary_owner_user_id` — so users with the `owner` role but who are *not* the primary owner silently lose those capabilities.

Nine concrete gaps are listed below, ranked by severity.

---

## Background: how each "owner" is defined

### Primary Owner (`accounts.primary_owner_user_id`)
- Set at row insert time (defaults to `auth.uid()`) — `apps/web/supabase/schemas/03-accounts.sql:14`
- Locked down by `kit.protect_account_fields()` trigger — `03-accounts.sql:189-206`
- Transferred only by `public.transfer_team_account_ownership(target_account_id, new_owner_id)` which requires `current_user = 'service_role'` — `03-accounts.sql:116-154`
- Checked via `public.is_account_owner(account_id)` helper — `03-accounts.sql:162-175` — a pure `primary_owner_user_id = auth.uid()` lookup, **unrelated to membership roles**.

### Owner-tier roles (in `public.roles` / `role_permissions`)
- `owner` (hierarchy_level 1) — seeded in `schemas/17-roles-seed.sql` with `roles.manage`, `billing.manage`, `settings.manage`, `members.manage`, `invites.manage`. Extended by `53-inaudit-roles-seed.sql`, `75-purchase-orders-permission-seeding.sql`, and migration `20260226120000_seed_shipment_permissions_to_roles.sql` to cover every domain permission.
- `lsp_owner` (hierarchy_level 12), `lsp_account_manager` (11) — seeded with the same five core permissions in migration `20250708230000_implement_planned_roles_system.sql`, plus rate_cards / invoices / analytics permissions in `20250708232000_assign_platform_permissions_to_roles.sql`.
- Checked via `public.has_role_on_account(account_id, role?)` (`05-memberships.sql:117-138`) and `public.has_permission(user_id, account_id, permission)` (`06-roles-permissions.sql:45-67`).

**Key point:** a user can have `account_role = 'owner'` (or `lsp_owner`) and be completely unrelated to `accounts.primary_owner_user_id`. That user is the target of this investigation.

---

## Gaps

### 🔴 P0 — Team account settings cannot be edited by Owner role

**Evidence:**
- RLS policy `accounts_self_update` on `public.accounts` — `schemas/03-accounts.sql:92-105`:
  ```sql
  create policy accounts_self_update on public.accounts
  for update to authenticated
    using ((select auth.uid()) = primary_owner_user_id)
    with check ((select auth.uid()) = primary_owner_user_id);
  ```
  Only the primary owner passes `USING`. No `OR has_permission(..., 'settings.manage'::app_permissions)` fallback.

- Server action `updateTeamAccountName` — `packages/features/team-accounts/src/server/actions/team-details-server-actions.ts:11-67` — has no explicit permission check and relies entirely on RLS. Non-primary-owner users get a silent `PGRST116` / no-row error; the UI surfaces `teams:updateTeamErrorMessage` with no indication it was an authorization failure.

- The UI container `TeamAccountSettingsContainer` — `packages/features/team-accounts/src/components/settings/team-account-settings-container.tsx:33-76` — renders `UpdateTeamAccountImage` and `UpdateTeamAccountNameForm` unconditionally; only `TeamAccountDangerZone` branches on `primary_owner_user_id` (line 70 of `team-account-danger-zone.tsx`).

**Impact:** A user with `role = 'owner'` (and `settings.manage` permission seeded) **sees** the "Team Name" / "Team Logo" forms on `/home/[account]/settings`, submits them, and silently fails. Equivalent gaps for email updates and anything else that `UPDATE`s `public.accounts`.

**Fix path:** Either (a) change the RLS policy to also accept `public.has_permission(auth.uid(), id, 'settings.manage')`, then rely on `kit.protect_account_fields()` to still block `primary_owner_user_id`/`is_personal_account`/`id`/`email` changes; or (b) accept that editing team identity is primary-owner-only and hide the forms in the UI when `user.id !== account.primaryOwnerUserId`. Option (a) is more consistent with the rest of the codebase.

---

### 🔴 P0 — Purchase Orders DELETE is primary-owner-only

**Evidence:** `schemas/72-purchase-orders-rls.sql:41-72`
```sql
create policy "purchase_orders_delete" on public.purchase_orders
  for delete to authenticated using (
    public.is_account_owner(account_id)   -- ONLY check, no OR
  );

create policy "po_line_items_delete" on public.purchase_order_line_items
  for delete to authenticated using (
    public.is_account_owner(account_id)   -- ONLY check, no OR
  );
```

**Impact:** The `owner` role has `purchase_orders.manage` seeded (`75-purchase-orders-permission-seeding.sql:12-13`), and `can_manage_purchase_orders()` grants INSERT/UPDATE, but DELETE is unreachable. Inconsistent with `invoices_delete` (which also checks `invoices.admin`) and with `shipments_delete` (which checks `shipments.admin`).

**Fix path:** Add `OR public.has_permission(auth.uid(), account_id, 'purchase_orders.manage'::app_permissions)` to both DELETE policies. Or introduce a dedicated `purchase_orders.admin` permission and seed it for owner-tier roles, matching the invoices/shipments pattern.

---

### 🟠 P1 — Team account DELETE is primary-owner-only (Makerkit inherited, confirmed intentional)

**Evidence:**
- RLS policy `delete_team_account` — `schemas/03-accounts.sql:225-233`: `using (auth.uid() = primary_owner_user_id)`.
- UI: `TeamAccountDangerZone` — `packages/features/team-accounts/src/components/settings/team-account-danger-zone.tsx:70-82` — only renders the Delete form when `user.id === primaryOwnerUserId`.

**Impact:** Intentional Makerkit default — team deletion is a destructive, irreversible operation and is kept to one human per account. Owner-role users see a "Leave team" UI instead. **This is by design; flag it only if the product wants to grant `owner` role holders this power.**

---

### 🟠 P1 — Ownership transfer is primary-owner-only (intentional)

**Evidence:**
- SQL function `public.transfer_team_account_ownership` — `schemas/03-accounts.sql:116-154`: `if current_user not in('service_role') then raise exception`.
- UI: `AccountMembersTable` — `packages/features/team-accounts/src/components/members/account-members-table.tsx:69`: `canTransferOwnership: isPrimaryOwner`.

**Impact:** Correctly gated. Owner role → cannot transfer ownership. By design; Makerkit convention. Only call this out if the product disagrees.

---

### 🟡 P2 — Capability helper functions fall back on `is_account_owner`, masking the permission model

**Evidence:** `schemas/51-inaudit-permissions.sql` and `64-shipment-tracking-permissions.sql` — helper functions like `can_manage_invoices`, `can_approve_invoices`, `can_manage_rate_cards`, `can_export_reports`, `can_view_shipments`, `can_manage_shipments`, `can_view_purchase_orders`, `can_manage_purchase_orders` all end with `OR public.is_account_owner(target_account_id)`.

`54-inaudit-functions.sql:310-366` also embeds the same pattern in `get_account_invoice_team` — it **over-reports** capability flags for the primary owner:

```sql
(public.has_permission(am.user_id, target_account_id, 'invoices.view') or
 public.is_account_owner(target_account_id)) as can_view_invoices
```

Note the bug: `is_account_owner(target_account_id)` checks whether *the calling user* (`auth.uid()` inside `is_account_owner`) is the primary owner — **not** whether `am.user_id` (the row being reported) is. So when the primary owner views this team report, *every* row appears to have all capabilities. A cosmetic reporting bug; does not affect actual RLS enforcement.

**Impact:** Inconsistent semantics. The `is_account_owner` fallback is redundant when the owner role has the matching permission seeded (which it does), and it creates the incorrect appearance in the report. It also hides bugs where the permission isn't seeded (see next gap).

**Fix path:** Remove the `is_account_owner` fallback from `can_*` helpers — trust the permission model. Separately fix `get_account_invoice_team` to reference `am.user_id` rather than the current-auth shortcut.

---

### 🟡 P2 — Schema vs. migration drift for seed data

**Evidence:** `shipments.*` permissions are seeded into `role_permissions` **only in migration `20260226120000_seed_shipment_permissions_to_roles.sql`**, not in `schemas/64-shipment-tracking-permissions.sql`. Same drift pattern for PO permissions: only added in `schemas/75-purchase-orders-permission-seeding.sql` after migration `20260330163029_seed_po_permissions_to_roles.sql` landed.

**Impact:** Running `supabase db diff` against a fresh schemas snapshot would not regenerate those seeds; a `db reset` (never to be run per CLAUDE.md) or a fresh environment seeded only from `schemas/` would leave the `owner` role without shipments/PO permissions, and `has_permission` would return false. Today this works only because the migration already ran on the prod DB.

**Fix path:** Move the permission seed inserts into `schemas/17-roles-seed.sql` or a dedicated `schemas/XX-role-permissions-seed.sql` so the schemas snapshot is the source of truth.

---

### 🟡 P2 — Redundant `is_account_owner` OR clauses in most account-scoped RLS policies

**Evidence:** `schemas/52-inaudit-rls-policies.sql` contains ~20 policies of the form:
```sql
public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
public.is_account_owner(account_id)
```
Same pattern in `schemas/65-shipment-tracking-rls-policies.sql`, `schemas/66-master-bills.sql:321`, `schemas/69-shipment-documents-storage.sql`, `schemas/73-po-documents-storage.sql:54`.

**Impact:** Functionally harmless today (the OR makes the policy strictly more permissive), but it's a code smell: it suggests the author did not trust the permission seeds. If any permission ever fails to seed, this fallback silently hides the bug from the primary owner's perspective but still blocks owner-role users — exactly the failure mode we're investigating.

**Fix path:** Drop the `is_account_owner` clauses once seed drift (P2 above) is fixed. Leave the permission check as the single source of truth.

---

### 🟡 P2 — Misleading `isOwner` variable name in role management UI

**Evidence:** `apps/web/app/home/[account]/settings/roles/_components/role-management-container.tsx:26-31`:
```tsx
const isOwner = account.primary_owner_user_id === user.id;
const canManageRoles = isOwner ||
  account.role === 'owner' ||
  account.role === 'shipper_account_manager' ||
  account.role === 'lsp_account_manager' ||
  account.permissions?.includes('roles.manage' as any);
```
Works correctly because of the explicit role-name checks, but the `isOwner` name conflates the two concepts that this whole investigation is about. Also, the string list is a hard-coded duplicate of the permission seed — easy to drift.

**Fix path:** Rename `isOwner` → `isPrimaryOwner`; replace the hard-coded role list with `account.permissions.includes('roles.manage')`. The `as any` cast is also a hint that types are out-of-date.

---

### 🟢 P3 — `accounts_memberships_delete` (self-leave) uses `can_action_account_member` hierarchy check

**Evidence:** `schemas/05-memberships.sql:314-324` — `can_action_account_member` (`05-memberships.sql:142-224`) requires the caller to have a **strictly higher** hierarchy level than the target. `owner` is at hierarchy_level 1; nothing is higher, so two owners cannot remove each other. `lsp_owner` is at 12; only `owner` (1), `invoice_admin` (2)…`lsp_account_manager` (11) are "above" it numerically (lower hierarchy_level = higher power).

**Impact:** Edge case. Two users both holding `account_role = 'owner'` cannot remove each other via the members UI — both are blocked by `has_same_role_hierarchy_level`. Only the primary owner is special-cased in `can_action_account_member` (line 162) and can remove any non-primary owner. This is the Makerkit design and probably intentional.

---

## Not a gap (checked and clear)

- **Billing pages**: gated on `billing.manage` which the `owner` role has — no `is_account_owner` shortcut.
- **Member invitations**: `members.manage` / `invites.manage` are seeded correctly; the members page (`apps/web/app/home/[account]/members/page.tsx:54-57`) reads `account.permissions.includes('roles.manage')` — owner role works.
- **Rate cards CRUD, invoices CRUD, shipments CRUD**: RLS uses `has_permission` OR `is_account_owner`; the `has_permission` branch is satisfied by owner role seeds.
- **Storage bucket policies** (`schemas/16-storage.sql:22-42`, `73-po-documents-storage.sql`): use `has_permission` with an `is_account_owner` fallback — both branches reachable for owner role on non-account-picture buckets. The `account_image` bucket intentionally uses `settings.manage` via `has_permission`, so owner role can upload team logos at the DB level (but the UI form still hits the `accounts_self_update` RLS gap described in P0).

---

## Recommended fix order

1. **P0a** — Decide whether the `owner` role should be able to edit team name / slug / logo. If yes: update `accounts_self_update` RLS to accept `has_permission(..., 'settings.manage')` (the `protect_account_fields` trigger already blocks the dangerous columns). If no: hide the `UpdateTeamAccountNameForm` / `UpdateTeamAccountImage` for non-primary-owner users and surface a clearer "only the primary owner can change this" message.
2. **P0b** — Add `OR has_permission(..., 'purchase_orders.manage')` to the two PO DELETE policies in `schemas/72-purchase-orders-rls.sql`.
3. **P2** — Consolidate permission seeds into `schemas/` so they survive a clean regeneration. Remove the `is_account_owner` OR clauses from helper functions and RLS policies once that's proven.
4. **P2** — Fix `get_account_invoice_team` to check `am.user_id`'s permissions instead of `auth.uid()`'s.
5. **P2** — Rename `isOwner` → `isPrimaryOwner` in `role-management-container.tsx` and stop hard-coding the role allow-list.

All fixes are backwards-compatible: they only *expand* owner-role capabilities, never reduce primary-owner capabilities.

---

## Files referenced

| File | Line(s) | What's there |
|---|---|---|
| `apps/web/supabase/schemas/03-accounts.sql` | 14, 92-105, 116-154, 162-175, 189-206, 225-233 | accounts table, self_update RLS, transfer/delete functions, is_account_owner, protect trigger |
| `apps/web/supabase/schemas/05-memberships.sql` | 117-138, 142-224, 314-324 | has_role_on_account, can_action_account_member, memberships_delete RLS |
| `apps/web/supabase/schemas/06-roles-permissions.sql` | 45-67 | has_permission |
| `apps/web/supabase/schemas/17-roles-seed.sql` | 9-47 | default owner/member role seed |
| `apps/web/supabase/schemas/51-inaudit-permissions.sql` | 37-115 | can_manage_invoices, can_approve_invoices, etc. |
| `apps/web/supabase/schemas/52-inaudit-rls-policies.sql` | 155-436 | 20+ RLS policies with is_account_owner fallback |
| `apps/web/supabase/schemas/53-inaudit-roles-seed.sql` | 79-94 | owner role InAudit permission grants |
| `apps/web/supabase/schemas/54-inaudit-functions.sql` | 310-366 | get_account_invoice_team (buggy) |
| `apps/web/supabase/schemas/64-shipment-tracking-permissions.sql` | 19-47 | can_view_shipments, can_manage_shipments |
| `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` | 39-148 | shipment RLS policies |
| `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` | 13-38 | can_view_purchase_orders, can_manage_purchase_orders |
| `apps/web/supabase/schemas/72-purchase-orders-rls.sql` | 41-72 | **PO DELETE policies (P0 gap)** |
| `apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql` | 10-65 | PO permission seeds |
| `apps/web/supabase/migrations/20250708230000_implement_planned_roles_system.sql` | (multiple) | lsp_owner, lsp_account_manager role creation |
| `apps/web/supabase/migrations/20250708232000_assign_platform_permissions_to_roles.sql` | (multiple) | lsp_owner domain permissions |
| `apps/web/supabase/migrations/20260226120000_seed_shipment_permissions_to_roles.sql` | 13-15 | owner shipments.* seeds (not mirrored in schemas/) |
| `apps/web/app/home/[account]/settings/page.tsx` | 46-170 | team settings page, unconditionally renders forms |
| `apps/web/app/home/[account]/members/page.tsx` | 54-57, 138 | members page, correct permission checks |
| `apps/web/app/home/[account]/settings/roles/_components/role-management-container.tsx` | 26-31 | misleading `isOwner` var |
| `packages/features/team-accounts/src/server/actions/team-details-server-actions.ts` | 11-67 | updateTeamAccountName (no auth check) |
| `packages/features/team-accounts/src/components/settings/team-account-settings-container.tsx` | 33-76 | always renders update forms |
| `packages/features/team-accounts/src/components/settings/team-account-danger-zone.tsx` | 70-82 | primary-owner-only delete UI |
| `packages/features/team-accounts/src/components/members/account-members-table.tsx` | 43-69, 94, 166-176, 229-231 | primary-owner-only transfer UI |
