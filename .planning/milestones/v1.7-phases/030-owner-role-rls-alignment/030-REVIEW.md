---
phase: 030-owner-role-rls-alignment
reviewed: 2026-04-11T22:00:00Z
depth: standard
files_reviewed: 4
files_reviewed_list:
  - apps/web/supabase/schemas/03-accounts.sql
  - apps/web/supabase/schemas/72-purchase-orders-rls.sql
  - apps/web/supabase/migrations/20260412043215_fix_owner_role_rls_alignment.sql
  - apps/web/supabase/tests/database/owner-role-rls.test.sql
findings:
  critical: 0
  warning: 2
  info: 2
  total: 4
status: issues_found
---

# Phase 030: Code Review Report

**Reviewed:** 2026-04-11T22:00:00Z
**Depth:** standard
**Files Reviewed:** 4
**Status:** issues_found

## Summary

The phase adds `has_permission()` OR clauses to three RLS policies (`accounts_self_update`, `purchase_orders_delete`, `po_line_items_delete`) so that users with appropriate role-based permissions can perform these operations without being the primary account owner. The migration file correctly mirrors the schema files, the pgTAP test suite covers the key positive and negative cases, and the `kit.protect_account_fields()` trigger remains unchanged.

Two warnings and two informational items were found. The warnings relate to test assertions that do not actually verify the expected outcome (RLS silent denials are indistinguishable from success with `lives_ok`), and a code duplication issue in the PO delete policies.

## Warnings

### WR-01: Test assertions for RLS denials do not verify row was actually unchanged

**File:** `apps/web/supabase/tests/database/owner-role-rls.test.sql:133-136` and `apps/web/supabase/tests/database/owner-role-rls.test.sql:176-179`
**Issue:** The PERM-04 negative tests use `lives_ok` to assert that a viewer/member cannot update/delete. However, RLS silently returns 0 affected rows rather than raising an exception. The `lives_ok` assertion only proves the statement did not throw -- it passes regardless of whether the row was actually protected. A misconfigured policy that grants access would also pass this test.
**Fix:** Add a follow-up assertion that verifies the data is unchanged after the attempted operation. For example:

```sql
-- After the viewer's UPDATE attempt:
select is(
  (select name from public.accounts where id = current_setting('test.account_id')::uuid),
  'OwnerRLSTest',
  'PERM-04: Account name should remain unchanged after viewer UPDATE attempt'
);

-- After the member's DELETE attempt:
select is(
  (select count(*)::int from public.purchase_orders where id = 'd0000000-0000-0000-0000-000000000003'::uuid),
  1,
  'PERM-04: Purchase order should still exist after member DELETE attempt'
);
```

Note: Adding these assertions would increase the plan count from 10 to 12.

### WR-02: PO delete policies duplicate logic already in can_manage_purchase_orders helper

**File:** `apps/web/supabase/schemas/72-purchase-orders-rls.sql:41-45` and `apps/web/supabase/schemas/72-purchase-orders-rls.sql:70-74`
**Issue:** The `purchase_orders_delete` and `po_line_items_delete` policies inline `has_permission(..., 'purchase_orders.manage') OR is_account_owner(...)`, which is the exact same logic as the existing `can_manage_purchase_orders()` helper function. The INSERT and UPDATE policies on the same tables already use `can_manage_purchase_orders()`. This inconsistency means if the permission logic ever changes (e.g., adding an additional check), it must be updated in three places instead of one.
**Fix:** Use the existing helper function for consistency:

```sql
create policy "purchase_orders_delete" on public.purchase_orders
  for delete to authenticated using (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_line_items_delete" on public.purchase_order_line_items
  for delete to authenticated using (
    public.can_manage_purchase_orders(account_id)
  );
```

## Info

### IN-01: Pre-existing issue documented -- unqualified app_permissions type cast in PO helper functions

**File:** `apps/web/supabase/schemas/71-purchase-orders-permissions.sql:18-19`
**Issue:** The `can_view_purchase_orders` and `can_manage_purchase_orders` functions use `'...'::app_permissions` (unqualified) with `SET search_path = ''`, which breaks in certain execution contexts. The test file works around this by recreating the functions with `public.app_permissions` qualification. This is a pre-existing issue noted in the phase summary, not a regression.
**Fix:** Update the schema file to use `'...'::public.app_permissions` for all casts in functions with `SET search_path = ''`.

### IN-02: Pre-existing issue -- kit.protect_account_fields() NULL email comparison

**File:** `apps/web/supabase/schemas/03-accounts.sql:185`
**Issue:** The `<>` operator returns NULL (not true) when comparing `new.email <> old.email` and either value is NULL. This means the trigger silently allows email changes from NULL to a non-NULL value. The test works around this by setting a non-NULL email before testing. This is a pre-existing issue, not introduced by this phase.
**Fix:** Use `IS DISTINCT FROM` instead of `<>` for NULL-safe comparison:

```sql
if new.id IS DISTINCT FROM old.id
   or new.is_personal_account IS DISTINCT FROM old.is_personal_account
   or new.primary_owner_user_id IS DISTINCT FROM old.primary_owner_user_id
   or new.email IS DISTINCT FROM old.email then
```

---

_Reviewed: 2026-04-11T22:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
