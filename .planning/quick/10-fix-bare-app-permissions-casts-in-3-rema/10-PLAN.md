---
phase: 10-fix-bare-app-permissions-casts
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/schemas/54-inaudit-functions.sql
  - apps/web/supabase/migrations/YYYYMMDDHHMMSS_fix_permission_functions_cast_batch2.sql
autonomous: true
requirements: [CAST-FIX-01]

must_haves:
  truths:
    - "All three SECURITY DEFINER functions use ::public.app_permissions instead of bare ::app_permissions"
    - "Functions behave identically after the fix (same logic, same permissions)"
  artifacts:
    - path: "apps/web/supabase/migrations/YYYYMMDDHHMMSS_fix_permission_functions_cast_batch2.sql"
      provides: "Migration that re-creates the 3 functions with qualified casts"
      contains: "::public.app_permissions"
  key_links:
    - from: "migration file"
      to: "public.queue_batch_validation, public.setup_email_ingestion, public.update_lsp_banking_details"
      via: "CREATE OR REPLACE FUNCTION"
      pattern: "::public\\.app_permissions"
---

<objective>
Fix bare `::app_permissions` casts in 3 remaining SECURITY DEFINER functions so they resolve correctly when `search_path = ''`.

Purpose: SECURITY DEFINER functions with `SET search_path = ''` cannot resolve bare `::app_permissions` type casts on remote Supabase. Must qualify as `::public.app_permissions`.
Output: One migration file that re-creates all three functions with qualified casts.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/supabase/migrations/20260310025449_fix_shipment_permission_functions_search_path.sql
@apps/web/supabase/schemas/54-inaudit-functions.sql
@apps/web/supabase/migrations/20250624120004_rate_validation_triggers.sql (lines 293-349)
@apps/web/supabase/migrations/20250712001000_add_lsp_profile_encryption.sql (lines 65-93)

<interfaces>
The three functions to fix and their bare casts:

1. `public.setup_email_ingestion(uuid, varchar)` — schema 54-inaudit-functions.sql line 384:
   `'email_settings.manage'::app_permissions` -> `'email_settings.manage'::public.app_permissions`

2. `public.queue_batch_validation(UUID, UUID[])` — migration 20250624120004 line 308:
   `'invoices.manage'::app_permissions` -> `'invoices.manage'::public.app_permissions`
   NOTE: This function uses `SET search_path = public` (not `= ''`) and calls `has_permission` without `public.` prefix. The migration should also fix the search_path to `''` and qualify all function calls with `public.` for consistency with the security pattern.

3. `public.update_lsp_banking_details(uuid, jsonb)` — migration 20250712001000 line 77:
   `'settings.manage'::app_permissions` -> `'settings.manage'::public.app_permissions`
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create migration and update schema file</name>
  <files>
    apps/web/supabase/migrations/YYYYMMDDHHMMSS_fix_permission_functions_cast_batch2.sql
    apps/web/supabase/schemas/54-inaudit-functions.sql
  </files>
  <action>
1. Ask user to run: `pnpm --filter web supabase migration new fix_permission_functions_cast_batch2`
   Then write the migration SQL into the created file.

2. **Migration content** — Re-create all 3 functions with `::public.app_permissions` replacing bare `::app_permissions`. Follow the exact pattern from migration `20260310025449`:

   a. `public.queue_batch_validation(UUID, UUID[])`:
      - Copy full function body from migration 20250624120004 lines 294-346
      - Change `SET search_path = public` to `SET search_path = ''`
      - Replace `has_permission(` with `public.has_permission(`
      - Replace `'invoices.manage'::app_permissions` with `'invoices.manage'::public.app_permissions`
      - Qualify all unqualified table/function references (auth.uid() is fine as-is)
      - Keep the GRANT statement

   b. `public.setup_email_ingestion(uuid, varchar)`:
      - Copy full function body from schema 54-inaudit-functions.sql lines 369-431
      - Replace `'email_settings.manage'::app_permissions` with `'email_settings.manage'::public.app_permissions`
      - Verify all other references are already qualified (they should be since it already has `SET search_path = ''`)
      - Keep the GRANT statement

   c. `public.update_lsp_banking_details(uuid, jsonb)`:
      - Copy full function body from migration 20250712001000 lines 66-89
      - Replace `'settings.manage'::app_permissions` with `'settings.manage'::public.app_permissions`
      - Verify all other references are already qualified
      - Keep the GRANT statement

   Add a header comment explaining the fix (same style as 20260310025449).

3. **Update schema file** — In `apps/web/supabase/schemas/54-inaudit-functions.sql`, change line 384:
   `'email_settings.manage'::app_permissions` -> `'email_settings.manage'::public.app_permissions`
   This keeps the schema source in sync with the migration.

IMPORTANT: Do NOT modify the original migration files (20250624120004, 20250712001000) — migrations are immutable. Only create a NEW migration that uses CREATE OR REPLACE.
  </action>
  <verify>
    <automated>grep -c "::public.app_permissions" apps/web/supabase/migrations/*fix_permission_functions_cast_batch2.sql && grep -c "::app_permissions" apps/web/supabase/migrations/*fix_permission_functions_cast_batch2.sql | grep -v public</automated>
  </verify>
  <done>
    - Migration file exists with all 3 CREATE OR REPLACE FUNCTION statements
    - Every `::app_permissions` cast in the migration is qualified as `::public.app_permissions`
    - No bare `::app_permissions` casts remain in any of the 3 functions
    - Schema file 54-inaudit-functions.sql updated to match
    - GRANT statements preserved for all 3 functions
  </done>
</task>

</tasks>

<verification>
```bash
# Verify no bare ::app_permissions in the new migration (should return 0 matches)
grep -n '::app_permissions' apps/web/supabase/migrations/*fix_permission_functions_cast_batch2.sql | grep -v '::public.app_permissions' | wc -l

# Verify all 3 functions are present
grep -c 'CREATE OR REPLACE FUNCTION' apps/web/supabase/migrations/*fix_permission_functions_cast_batch2.sql
# Expected: 3

# Verify qualified casts exist
grep -c '::public.app_permissions' apps/web/supabase/migrations/*fix_permission_functions_cast_batch2.sql
# Expected: 3 (one per function)
```
</verification>

<success_criteria>
- Migration file contains 3 CREATE OR REPLACE FUNCTION statements
- All `::app_permissions` casts are qualified as `::public.app_permissions`
- Schema source file updated to stay in sync
- Migration is ready for `pnpm --filter web supabase db push`
</success_criteria>

<output>
After completion, create `.planning/quick/10-fix-bare-app-permissions-casts-in-3-rema/10-SUMMARY.md`
</output>
