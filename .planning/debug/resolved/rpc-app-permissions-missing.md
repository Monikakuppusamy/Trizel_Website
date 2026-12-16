---
slug: rpc-app-permissions-missing
status: resolved
trigger: |
  Error: type "app_permissions" does not exist — RPC confirm_po_upload_one fails on local DB only. All 3 POs return this error. Likely a missing enum in local schema.
created: 2026-04-26
updated: 2026-04-26
resolved: 2026-04-26
---

# Debug Session: rpc-app-permissions-missing

## Symptoms

DATA_START
- expected: confirmPoUpload server action successfully calls RPC `confirm_po_upload_one` and persists each of the 3 POs to the database
- actual: RPC fails with `Error: type "app_permissions" does not exist`. All 3 POs in the upload batch fail with the same error.
- error_messages: |
    type "app_permissions" does not exist
- timeline: Surfaced during Phase 41 UAT (multi-PO upload). Local DB only — production/QA presumably unaffected.
- reproduction: |
    1. Run multi-PO upload UAT flow on local Supabase
    2. Confirm the 3 staged POs
    3. confirmPoUpload server action calls RPC `confirm_po_upload_one` per PO
    4. Each call fails with `type "app_permissions" does not exist`
- environment: Local Supabase (port 54322). Schema files in apps/web/supabase/schemas/. Migrations in apps/web/supabase/migrations/.
- hypothesis_from_user: missing enum in local schema (likely a migration/schema-drift issue between local and other envs)
DATA_END

## Current Focus

- hypothesis: ROOT CAUSE IDENTIFIED — see Resolution. The error does not come from `confirm_po_upload_one` itself. It originates from the RLS `WITH CHECK / USING` clauses on `purchase_orders` (the `purchase_orders_insert` and `purchase_orders_update` policies), which call `public.can_manage_purchase_orders(account_id)`. That function is `SECURITY DEFINER` with `SET search_path = ''` AND its body uses an UNQUALIFIED enum cast (`'purchase_orders.manage'::app_permissions`). With empty search_path, Postgres cannot resolve `app_permissions` and raises the type error verbatim.
- test: completed — see Evidence below
- expecting: confirmed — direct invocation of `public.can_manage_purchase_orders(...)` reproduces the exact error message
- next_action: apply migration to qualify both `can_view_purchase_orders` and `can_manage_purchase_orders` with `::public.app_permissions`. Mirrors prior migration `20260310142209_fix_permission_functions_cast_batch2.sql`.

## Evidence

- timestamp: 2026-04-26 (initial investigation)
  source: schema file inspection
  finding: `confirm_po_upload_one` body (apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql) does NOT reference `app_permissions` anywhere. The error cannot originate inside the function body itself.

- timestamp: 2026-04-26
  source: live local DB (psql @ localhost:54322)
  finding: enum `public.app_permissions` exists and contains 44 values including `purchase_orders.view` and `purchase_orders.manage`. NOT a missing-enum / schema-drift issue.

- timestamp: 2026-04-26
  source: live local DB
  finding: function `public.confirm_po_upload_one` exists, owner `public`. Body matches migration source verbatim — no surprises.

- timestamp: 2026-04-26
  source: pg_policies query on tables `purchase_orders` and `po_line_items`
  finding: `purchase_orders` has 4 policies. The INSERT and UPDATE policies use `WITH CHECK can_manage_purchase_orders(account_id)`. The DELETE policy uses unqualified `'purchase_orders.manage'::app_permissions` directly in the qual.

- timestamp: 2026-04-26
  source: pg_proc query on `can_manage_purchase_orders`
  finding: function is SECURITY DEFINER, `SET search_path TO ''`, body references `'purchase_orders.manage'::app_permissions` UNQUALIFIED.

- timestamp: 2026-04-26
  source: direct invocation `SELECT public.can_manage_purchase_orders('00000000-...'::uuid);`
  finding: REPRODUCED the exact error: `ERROR: type "app_permissions" does not exist` with QUERY context showing the offending unqualified cast on the `purchase_orders.manage` line.

- timestamp: 2026-04-26
  source: pg_proc filter for functions with `app_permissions` (unqualified) AND `search_path = ''`
  finding: ONLY two functions match — `can_view_purchase_orders` and `can_manage_purchase_orders`. Other helpers in `51-inaudit-permissions.sql` were already patched by migration `20260310142209_fix_permission_functions_cast_batch2.sql` to use `::public.app_permissions`. The PO permission helpers (added later in `71-purchase-orders-permissions.sql`) inherited the same bug pattern but were never patched.

- timestamp: 2026-04-26
  source: call graph trace
  finding: confirmPoUploadAction → has_permission (works, takes a parameter typed `app_permissions` so PostgREST/Supabase JS supplies the cast at call boundary; this is unaffected) → confirmPoUpload → loop over `client.rpc('confirm_po_upload_one', ...)` → inside RPC: `INSERT INTO public.purchase_orders` → fires `purchase_orders_insert` policy `WITH CHECK can_manage_purchase_orders(account_id)` → broken function body raises the type error → bubbles up as RPC failure → caught in `confirmPoUpload` per-PO try/catch → each of 3 POs returns the same error.

## Eliminated

- Missing `app_permissions` enum on local DB — verified present with all 44 expected values.
- Function `confirm_po_upload_one` missing or having wrong body — verified present and matches migration verbatim.
- Schema drift between local and other envs causing the enum to be missing — enum is present.
- `confirm_po_upload_one` itself referencing `app_permissions` — body does not reference the type at all.
- Migration ordering issue (function created before enum) — both exist in correct order.

## Resolution

- root_cause: The PO permission helper functions `public.can_view_purchase_orders` and `public.can_manage_purchase_orders` (defined in schemas/71-purchase-orders-permissions.sql) are declared `SECURITY DEFINER` with `SET search_path = ''`, but their bodies use UNQUALIFIED enum casts (`'purchase_orders.manage'::app_permissions` instead of `::public.app_permissions`). With an empty search_path, Postgres cannot resolve the unqualified `app_permissions` type at execution time and raises `type "app_permissions" does not exist`. The error propagates from RLS policy enforcement (`purchase_orders_insert` WITH CHECK invokes `can_manage_purchase_orders`) into the `confirm_po_upload_one` RPC, which is why the symptom manifests "inside" the multi-PO upload flow even though the RPC body itself is innocent. This is the same bug class fixed for siblings in migration `20260310142209_fix_permission_functions_cast_batch2.sql`; the PO functions were added later and never patched.

- fix: Applied via migration `apps/web/supabase/migrations/20260426212417_fix_purchase_orders_permission_casts.sql`. CREATE OR REPLACE on both `can_view_purchase_orders` and `can_manage_purchase_orders` with `::public.app_permissions` (qualified) bodies, preserving SECURITY DEFINER + `SET search_path = ''` posture. Declarative source `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` patched to match (with explanatory comment) so future `db:diff` runs don't regenerate the bug. Schema 72 left untouched: dormant inline casts in `*_delete` RLS policies are safe at runtime because policy expressions resolve types at policy-creation time, not at evaluation.

- verification: Confirmed by user via UAT — multi-PO upload flow now persists all 3 POs successfully on local DB.

- files_changed:
  - `apps/web/supabase/migrations/20260426212417_fix_purchase_orders_permission_casts.sql` (new)
  - `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` (qualified casts + comment)

- specialist_hint: postgres
