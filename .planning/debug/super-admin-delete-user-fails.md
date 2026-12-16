---
slug: super-admin-delete-user-fails
status: partially_fixed
trigger: "Super Admin delete user fails in Production with a generic error — deleteUser server action swallows the real Supabase error, likely a FK constraint violation from dependent rows blocking hard delete"
created: 2026-04-18
updated: 2026-04-18
branch: fix/trz7-delete-user-fk
---

# Debug Session: super-admin-delete-user-fails

## Symptoms

- expected: Super Admin deletes a user via the admin UI; auth.users row + dependent data are removed (or gracefully handled) and the user disappears from the admin list.
- actual: Delete fails. User sees only a generic "Failed to delete user" toast. Real Supabase/Postgres error is not surfaced to the admin or (suspected) not logged in useful form.
- error_messages: Generic client-side toast ("Failed to delete user"). No Postgres/Supabase error text visible in UI. Underlying server error likely swallowed by the deleteUser server action's catch block.
- timeline: Never successfully tested in production before — first real attempt at using the super-admin delete flow against prod data, so cannot distinguish "regression" from "always broken in prod." Dev may have worked on empty/low-FK data.
- reproduction: Log in as super admin in Production → navigate to admin users list → click Delete on a target user row → confirm → observe generic failure toast; target user row still present.
- environment: Production only. Not reproduced locally yet — likely because local seed data has fewer FK-linked rows (memberships, invoices, notifications, vendor_relationships, etc.) than a real prod user.

## Current Focus

- hypothesis: CONFIRMED — two compounding bugs. (1) `AdminAuthUserService.deleteUser()` threw a generic `Error('Error deleting user record or auth record.')` that discarded `deleteUserResponse.error.message`, so the real Postgres error never reached logs or the client. (2) Multiple domain tables hold FK references to `auth.users(id)` with the default `RESTRICT` action — any of them with rows for a real prod user will block `auth.admin.deleteUser()`.
- test: N/A — root cause confirmed via code read; fix #1 (error surfacing) applied; fix #2 (migration) deferred.
- expecting: After fix #1 ships, the next prod delete attempt will surface the real Postgres error (code `23503` foreign_key_violation + the specific blocking table/constraint name) in server logs and in the super-admin toast, which will scope fix #2 (migration) precisely.
- next_action: Ship the migration covering the ~15 FK columns referencing `auth.users` without `ON DELETE CASCADE` / `SET NULL` (see Evidence entry below for the list). Do this as a separate planned piece of work.
- reasoning_checkpoint: null
- tdd_checkpoint: null

## Evidence

- timestamp: 2026-04-18
  source: packages/features/admin/src/lib/server/services/admin-auth-user.service.ts:37-39 (pre-fix)
  observation: |
    `deleteUser()` implementation swallowed the real Supabase error:
    ```
    if (deleteUserResponse.error) {
      throw new Error(`Error deleting user record or auth record.`);
    }
    ```
    `deleteUserResponse.error.message` was discarded — no logger.error, no message pass-through. This is bug #1.

- timestamp: 2026-04-18
  source: packages/features/admin/src/lib/server/admin-server-actions.ts:112-130
  observation: |
    `deleteUserAction` wraps `service.deleteUser(userId)` in `enhanceAction` + `adminAction`. The generic Error from the service bubbles up unchanged to the client toast. There is NO outer try/catch that re-logs, so without the service logging the original error, the real Postgres error was never persisted to server logs either.

- timestamp: 2026-04-18
  source: Schema enumeration across apps/web/supabase/schemas/*.sql
  observation: |
    Bug #2 — FK columns referencing `auth.users(id)` WITHOUT `ON DELETE CASCADE` / `SET NULL`. These are the set of potential blockers for `auth.admin.deleteUser()` on a real prod user. Migration (DEFERRED) must add `ON DELETE SET NULL` (for nullable cols) or `ON DELETE CASCADE` / `SET NULL` + drop NOT NULL (for NOT NULL cols):

    NOT NULL blockers (always fire if user has any matching row):
      - public.invoice_audit_trail.user_id              (52-inaudit-core-fixed.sql:313)
      - public.rate_card_comments.user_id               (61-rate-card-approval-workflow.sql:59)
      - public.shipment_documents.uploaded_by           (67-shipment-documents-core.sql:76)
      - public.invoice_discrepancies.user_id            (50-inaudit-core.sql:294 — older schema; verify vs 52-fixed)

    Nullable but RESTRICT blockers (fire only if matching row exists):
      - public.accounts.created_by, updated_by          (03-accounts.sql:19-20)
      - public.accounts_memberships.created_by, updated_by  (05-memberships.sql:16-17)
      - public.subcontractor_charge_code_markups.created_by, updated_by  (29-…)
      - public.invoice_validations.reviewed_by          (52-inaudit-core-fixed.sql:294)
      - inaudit-core tables created_by/updated_by (carriers, service_types, organizations, activities, agreement_types, rate_cards, invoices, email_settings, etc.)  (50/52-inaudit-core*.sql — many)
      - public.ai_token_usage.created_by                (62-ai-token-tracking.sql:72)
      - public.shipment_events.changed_by, public.shipment_status_history.changed_by, shipments created/updated_by  (63-shipment-tracking-core.sql:88-142)
      - public.master_bills.created_by, updated_by       (66-master-bills.sql:60-61)
      - public.shipment_documents.deleted_by             (67-shipment-documents-core.sql:78)
      - public.purchase_orders + public.po_lines created_by/updated_by  (70-purchase-orders-core.sql:46-96)
      - public.po_shipment_links.created_by              (74-po-shipment-links.sql:19)

    Tables whose `account_id → public.accounts ON DELETE CASCADE` is intact — those cascade cleanly via `accounts.primary_owner_user_id → auth.users ON DELETE CASCADE` (03-accounts.sql:12) — so they are NOT blockers on their own; only the direct `auth.users` refs above are.

- timestamp: 2026-04-18
  source: packages/features/admin/src/lib/server/services/admin-auth-user.service.ts (post-fix)
  observation: |
    Service-layer fix applied. Changes:
      - Import `getLogger` from `@kit/shared/logger`; add `namespace = 'admin.auth-user'`.
      - `deleteUser()`: log `error` with ctx before throwing; throw message now includes `deleteUserResponse.error.message`.
      - Symmetric fixes applied to other swallowed errors in the same file: `impersonateUser()` getUserById + generateLink branches, `resetMfa()` getUserById branch, `resetPassword()` getUserById branch. All now structured-log the real error and include its message in the thrown Error.
    No migration, schema, or FK changes made (explicitly deferred).
    `pnpm --filter @kit/admin typecheck` and `pnpm --filter @kit/admin lint` both clean.

## Eliminated Hypotheses

(none)

## Resolution

- root_cause: |
    Two compounding bugs:
    (1) Service-layer: `AdminAuthUserService.deleteUser()` swallowed the real Supabase error by throwing a fixed generic string, discarding `deleteUserResponse.error.message` and not logging it.
    (2) Database-layer: ~15 domain-table columns reference `auth.users(id)` with the default `RESTRICT` FK action (no `ON DELETE CASCADE` / `SET NULL`). On prod data these rows block `auth.admin.deleteUser()` with a `foreign_key_violation` (Postgres SQLSTATE 23503).
- fix: |
    PARTIAL FIX — service layer only:
    Edited `packages/features/admin/src/lib/server/services/admin-auth-user.service.ts`:
      - `deleteUser()` now logs the Supabase error via `getLogger()` with ctx `{ name: 'admin.auth-user', userId }` and throws `Error('Error deleting user: ' + deleteUserResponse.error.message)`.
      - Symmetric error-surfacing + structured logging applied to the other swallowed Supabase errors in the same file (`impersonateUser` × 2, `resetMfa` × 1, `resetPassword` × 1).
    Database migration covering the ~15 FK columns WITHOUT cascade is DEFERRED and tracked as next_action.
- verification: |
    - `pnpm --filter @kit/admin typecheck` — clean.
    - `pnpm --filter @kit/admin lint` — clean.
    - Runtime verification deferred to prod: on the next super-admin delete attempt, the real Postgres error (SQLSTATE 23503 + offending constraint/table name) will now appear in (a) server logs as a structured `logger.error` with ctx, and (b) the client toast (via the thrown Error.message bubbling through `enhanceAction`). This is exactly what we need to scope the deferred migration precisely.
    - Delete still will NOT succeed in prod until the FK migration ships — this fix only makes the failure diagnosable.
- files_changed:
    - packages/features/admin/src/lib/server/services/admin-auth-user.service.ts

## Context

- branch: `fix/trz7-delete-user-fk` — first half of TRZ-7 fix (service-layer error surfacing). FK migration is the second half and remains open.
- key files to inspect early:
  - super-admin delete user server action (likely in `packages/features/admin/src/lib/server/` or admin service)
  - `packages/features/admin/src/lib/server/services/admin.service.ts`
  - `apps/web/supabase/schemas/03-accounts.sql` (already known: accounts.primary_owner_user_id has ON DELETE CASCADE from auth.users)
  - all custom domain schemas in `apps/web/supabase/schemas/` referencing `auth.users(id)` or `public.accounts(id)` — look for missing `on delete cascade` / `on delete set null`
- NEXT STEP — DEFERRED: Create a migration on `fix/trz7-delete-user-fk` that updates the FK actions for the columns enumerated in the Evidence entry above. Gather the concrete prod error first (SQLSTATE + constraint name) now that errors are surfaced, then scope the migration precisely. Consider whether NOT NULL `user_id`/`uploaded_by` columns want `SET NULL` (drop NOT NULL) vs `CASCADE` (delete the row) on a case-by-case basis — e.g. `invoice_audit_trail.user_id` probably should become nullable (audit rows outlive the user), whereas `rate_card_comments` with its `user_name`/`user_email` columns already duplicate the identity data and may prefer CASCADE or SET NULL depending on retention requirements.
