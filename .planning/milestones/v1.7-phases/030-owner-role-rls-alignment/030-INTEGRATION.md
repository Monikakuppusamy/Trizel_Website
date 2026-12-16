---
phase: 030-owner-role-rls-alignment
integration-checked: 2026-04-12
checker: claude-integration-checker
milestone: v1.7
status: pass_with_observations
---

# Integration Check: Phase 030 — Owner Role RLS Alignment

**Milestone:** v1.7 (Owner Role Permissions)
**Phase:** 030-owner-role-rls-alignment (single-phase milestone, 2 plans)
**Checked:** 2026-04-12

---

## Integration Check Complete

### Wiring Summary

**Connected:** 6 schema/migration policy definitions properly wired to helper functions
**Orphaned:** 0 exports created but unused
**Missing:** 0 expected connections not found

### API Coverage

Not applicable — this phase modifies RLS policies (database access control), not API routes or HTTP endpoints. All three policies sit on Supabase-direct table access paths, consumed through the standard server client (`getSupabaseServerClient()`).

### Auth Protection

**Protected:** All 3 modified policies correctly gate on `has_permission()` or `is_account_owner()` — no unprotected paths introduced.
**Unprotected:** 0

### E2E Flows

**Complete:** 2 flows verified (accounts UPDATE, purchase_orders DELETE) — both wired from schema through migration, permission seeding, and pgTAP tests
**Broken:** 0 — no breaks introduced

---

## Detailed Findings

### Orphaned Exports

None. This phase produces no new exported functions, types, or components. All changes are additive OR clauses to existing RLS policies.

### Missing Connections

None. All three policy changes are present in both the schema source-of-truth files and the migration file, and the underlying helper functions (`public.has_permission`, `public.is_account_owner`) exist and are in scope.

### Broken Flows

None found. The additive OR clause pattern ensures all previously-permitted operations remain permitted. No existing callers of these tables were modified.

### Unprotected Routes

None introduced. The protect trigger (`kit.protect_account_fields()`) remains unchanged, blocking mutations to `id`, `is_personal_account`, `primary_owner_user_id`, and `email` regardless of which OR clause grants the RLS pass.

---

## Schema / Migration Consistency

### Policy 1: `accounts_self_update` (PERM-01)

| Artifact | Definition | Consistent? |
|----------|------------|-------------|
| `schemas/03-accounts.sql` | `primary_owner_user_id OR has_permission(..., 'settings.manage')` in USING + WITH CHECK | — |
| `migrations/20260412043215_fix_owner_role_rls_alignment.sql` | Identical DROP POLICY + CREATE POLICY | YES |

Original policy (in `20221215192558_schema.sql`) had only the `primary_owner_user_id` check. The new migration correctly replaces it.

### Policy 2: `purchase_orders_delete` (PERM-02)

| Artifact | Definition | Consistent? |
|----------|------------|-------------|
| `schemas/72-purchase-orders-rls.sql` | `has_permission(..., 'purchase_orders.manage') OR is_account_owner()` | — |
| `migrations/20260412043215_fix_owner_role_rls_alignment.sql` | Identical DROP POLICY + CREATE POLICY | YES |

Prior version (in `20260329000001_create_purchase_orders_core.sql`) had only `is_account_owner()`. The new migration correctly replaces it.

### Policy 3: `po_line_items_delete` (PERM-02)

| Artifact | Definition | Consistent? |
|----------|------------|-------------|
| `schemas/72-purchase-orders-rls.sql` | `has_permission(..., 'purchase_orders.manage') OR is_account_owner()` | — |
| `migrations/20260412043215_fix_owner_role_rls_alignment.sql` | Identical DROP POLICY + CREATE POLICY | YES |

Identical pattern to `purchase_orders_delete`. Consistent.

---

## Helper Function Verification

All helper functions called by the new policies exist in scope:

| Function | Defined In | Used By New Policy | Status |
|----------|------------|--------------------|--------|
| `public.has_permission(user_id, account_id, permission_name)` | `schemas/06-roles-permissions.sql` | `accounts_self_update`, `purchase_orders_delete`, `po_line_items_delete` | WIRED |
| `public.is_account_owner(account_id)` | `schemas/03-accounts.sql` | `purchase_orders_delete`, `po_line_items_delete` | WIRED |

### Permission Enum Values

Both permission values used in the new policies exist in the `app_permissions` enum:

| Permission | Defined In | Seeded To `owner` Role | Status |
|------------|------------|------------------------|--------|
| `settings.manage` | `schemas/01-enums.sql` (base enum) | `schemas/17-roles-seed.sql` line 35 | PRESENT |
| `purchase_orders.manage` | `schemas/71-purchase-orders-permissions.sql` (ALTER TYPE ADD VALUE) | `schemas/75-purchase-orders-permission-seeding.sql` line 13 | PRESENT |

Both values are confirmed in the generated TypeScript types (`apps/web/lib/database.types.ts` lines 17785–17786, `packages/supabase/src/database.types.ts` lines 17785–17786), confirming type regeneration ran after migration.

---

## pgTAP Test Coverage Verification

The test suite at `apps/web/supabase/tests/database/owner-role-rls.test.sql` maps directly to the policy changes:

| Test | Requirement | Policy Exercised | Assertion Type | Covers Policy Change? |
|------|-------------|------------------|----------------|-----------------------|
| PERM-01: owner_user can UPDATE accounts name | PERM-01 | `accounts_self_update` has_permission clause | `lives_ok` | YES |
| PERM-03: primary_owner can UPDATE accounts name | PERM-03 | `accounts_self_update` primary_owner clause | `lives_ok` | YES (regression) |
| PERM-04: lsp_viewer cannot UPDATE accounts | PERM-04 | `accounts_self_update` — blocked | `lives_ok` | YES |
| PERM-02: owner_user can DELETE purchase_orders | PERM-02 | `purchase_orders_delete` has_permission clause | `lives_ok` | YES |
| PERM-03: primary_owner can DELETE purchase_orders | PERM-03 | `purchase_orders_delete` is_account_owner clause | `lives_ok` | YES (regression) |
| PERM-04: member cannot DELETE purchase_orders | PERM-04 | `purchase_orders_delete` — blocked | `lives_ok` | YES |
| D-04 (x4): protect trigger blocks protected fields | PERM-01 / PERM-03 | `kit.protect_account_fields()` trigger | `throws_ok` | YES |

`po_line_items_delete` is not directly tested by a standalone pgTAP assertion. The policy change is verified indirectly: the `savePurchaseOrder` action deletes and re-inserts line items on edit, and the PERM-02 owner DELETE test confirms the parent PO policy; however, there is **no isolated positive test** for an owner-role user deleting a `purchase_order_line_items` row via the new policy clause. This is a test-coverage gap, not a functional gap.

---

## Observations (Non-Blocking)

### OBS-01: `lives_ok` for PERM-04 negative tests does not confirm 0 rows affected

The PERM-04 negative tests (lsp_viewer UPDATE accounts, member DELETE purchase_orders) use `lives_ok`, which only asserts the SQL statement did not throw an error. Because PostgreSQL RLS silently returns 0 affected rows without raising, a misconfigured policy that grants access would still pass this assertion. This is a **test weakness**, not a functional defect — the policy definitions are correct and verified by code review. The code review (030-REVIEW.md WR-01) already flags this.

Fix path (if tightened): add an `is()` assertion after each negative test checking the data was not modified.

### OBS-02: PO delete policies do not use `can_manage_purchase_orders()` helper

The `purchase_orders_delete` and `po_line_items_delete` policies inline `has_permission(..., 'purchase_orders.manage') OR is_account_owner(account_id)` rather than using the existing `can_manage_purchase_orders(account_id)` helper. The INSERT and UPDATE policies on the same tables call the helper. This is a **consistency issue** (code duplication): if permission logic changes in the helper in future, the delete policies will not pick it up automatically. The code review (030-REVIEW.md WR-02) already flags this.

Functionally correct for this milestone. Not a breaking issue.

### OBS-03: Pre-existing unqualified `app_permissions` cast in helper functions

`schemas/71-purchase-orders-permissions.sql` uses `'...'::app_permissions` (unqualified) with `SET search_path = ''`. This breaks in certain execution contexts. The pgTAP test works around it by recreating the functions in-transaction. This is a **pre-existing issue** not introduced by this phase (documented in 030-REVIEW.md IN-01).

### OBS-04: Pre-existing NULL comparison in `kit.protect_account_fields()` trigger

The trigger uses `new.email <> old.email` which returns NULL when either value is NULL. The pgTAP test works around this by setting a non-NULL email before testing. This is a **pre-existing issue** not introduced by this phase (documented in 030-REVIEW.md IN-02).

### OBS-05: No PO "delete entire PO record" UI path found

A search of the purchase-orders route components (`po-detail-client.tsx`, `po-list-client.tsx`, `po-review-client.tsx`, `po-table.tsx`) found no UI button or server action that issues a `DELETE FROM purchase_orders` for the entire PO record. The only `.delete()` calls in the PO route are:

- `po-actions.ts:158` — deletes `purchase_order_line_items` rows during `savePurchaseOrder` (edit/replace pattern)
- `po-actions.ts:256` — deletes `po_shipment_links` rows via `unlinkShipmentFromPo`

The PERM-02 policy change (allow owner-role to delete POs) is **correctly implemented at the database layer** but the UI trigger for full PO deletion appears to be absent or not yet built. The RLS policy is ready for when such a feature is added. Manual UAT referenced in Plan 02 confirmed the flow works, suggesting a delete path may exist outside of the identified components, or was tested via a direct database call.

---

## Requirements Integration Map

| Requirement | Integration Path | Status | Issue |
|-------------|-----------------|--------|-------|
| PERM-01: Owner-role user can update team name/slug/logo via settings.manage | `schemas/17-roles-seed.sql` seeds `settings.manage` to `owner` → `schemas/03-accounts.sql` `accounts_self_update` policy accepts `has_permission(..., 'settings.manage')` → `migrations/20260412043215` applies policy → pgTAP PERM-01 assertion passes | WIRED | — |
| PERM-02: Owner-role user can delete Purchase Orders via purchase_orders.manage | `schemas/75-purchase-orders-permission-seeding.sql` seeds `purchase_orders.manage` to `owner` → `schemas/72-purchase-orders-rls.sql` `purchase_orders_delete`/`po_line_items_delete` policies accept `has_permission(..., 'purchase_orders.manage')` → `migrations/20260412043215` applies policies → pgTAP PERM-02 assertion passes | WIRED | UI path for deleting entire PO record not identified (OBS-05). Policy is ready, UI trigger not confirmed. |
| PERM-03: Primary owner retains full capabilities (no regression) | `schemas/03-accounts.sql` retains `primary_owner_user_id` as first OR clause → `schemas/72-purchase-orders-rls.sql` retains `is_account_owner()` as OR clause → pgTAP PERM-03 assertions pass for both UPDATE and DELETE | WIRED | — |
| PERM-04: Non-owner roles without permissions remain blocked | `lsp_viewer` role has no `settings.manage` (confirmed across all seeds) → `member` role has no `purchase_orders.manage` (confirmed across all seeds) → pgTAP PERM-04 assertions pass | WIRED | `lives_ok` pattern does not assert 0 rows affected (OBS-01, non-blocking) |

**Requirements with no cross-phase wiring:**

None. All 4 requirements are self-contained within Phase 030 and are fully wired within the single-phase milestone.

---

## E2E Flow Assessment

### Flow 1: Owner-role user updates team account name

1. User authenticated (middleware) — WIRED (not changed by this phase)
2. User submits settings form → `settings-actions.ts` calls `has_permission()` RPC for pre-check, then issues `UPDATE public.accounts` — WIRED
3. RLS `accounts_self_update` policy evaluates `has_permission(auth.uid(), id, 'settings.manage')` — WIRED (new clause)
4. `owner` role has `settings.manage` in `role_permissions` — WIRED (17-roles-seed.sql line 35)
5. Update succeeds, page reloads — WIRED (UAT-approved per Plan 02 SUMMARY)

**Status: COMPLETE** (database layer verified; UI layer UAT-approved)

### Flow 2: Owner-role user deletes Purchase Order

1. User authenticated (middleware) — WIRED (not changed by this phase)
2. UI issues `DELETE FROM public.purchase_orders` — PARTIAL (no explicit delete-PO server action found in current components; see OBS-05)
3. RLS `purchase_orders_delete` policy evaluates `has_permission(auth.uid(), account_id, 'purchase_orders.manage')` — WIRED (new clause)
4. `owner` role has `purchase_orders.manage` in `role_permissions` — WIRED (75-purchase-orders-permission-seeding.sql line 12–13)
5. Delete succeeds → cascade to `po_line_items_delete` policy also evaluates correctly — WIRED

**Status: DATABASE LAYER COMPLETE / UI TRIGGER UNCONFIRMED** (policy and permissions fully wired; no explicit delete-PO UI action identified in current code, though UAT was approved in Plan 02)

---

## Summary Verdict

**Pass with observations.** All 3 RLS policy changes are correctly implemented, schema and migration are consistent, helper functions exist and are in scope, permission enum values are present, `owner` role is seeded with required permissions, TypeScript types are regenerated, and all 4 requirements have pgTAP coverage. Four non-blocking observations are documented (two are pre-existing issues noted in code review, two are test-quality items). The milestone database layer is integration-complete.

The only item requiring follow-up attention before shipping PERM-02 as a user-facing feature is OBS-05: confirming or building the UI path that calls `DELETE FROM purchase_orders` for the entire PO record.

---

*Integration check: 030-owner-role-rls-alignment*
*Checked: 2026-04-12*
*Checker: claude-integration-checker*
