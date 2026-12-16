---
phase: quick-10
plan: 01
subsystem: database
tags: [security-definer, search-path, permissions, migration]
key-files:
  created:
    - apps/web/supabase/migrations/20260310142209_fix_permission_functions_cast_batch2.sql
  modified:
    - apps/web/supabase/schemas/54-inaudit-functions.sql
decisions:
  - "queue_batch_validation search_path changed from 'public' to '' for consistency with security pattern"
metrics:
  duration: 1min
  completed: "2026-03-10T14:23:10Z"
---

# Quick Task 10: Fix Bare app_permissions Casts in 3 Remaining SECURITY DEFINER Functions

Qualified bare `::app_permissions` casts with `::public.app_permissions` in queue_batch_validation, setup_email_ingestion, and update_lsp_banking_details to resolve runtime failures when search_path is empty on remote Supabase.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create migration and update schema file | 35f165e9 | migrations/20260310142209_fix_permission_functions_cast_batch2.sql, schemas/54-inaudit-functions.sql |

## Changes Made

### Migration: 20260310142209_fix_permission_functions_cast_batch2.sql

Three `CREATE OR REPLACE FUNCTION` statements:

1. **queue_batch_validation(UUID, UUID[])** - Changed `SET search_path = public` to `SET search_path = ''`, qualified `has_permission()` with `public.` prefix, changed `'invoices.manage'::app_permissions` to `'invoices.manage'::public.app_permissions`

2. **setup_email_ingestion(uuid, varchar)** - Changed `'email_settings.manage'::app_permissions` to `'email_settings.manage'::public.app_permissions`

3. **update_lsp_banking_details(uuid, jsonb)** - Changed `'settings.manage'::app_permissions` to `'settings.manage'::public.app_permissions`

### Schema Update: 54-inaudit-functions.sql

Updated line 384 to use `::public.app_permissions` to keep schema source in sync with migration.

## Deviations from Plan

None - plan executed exactly as written.

## Verification Results

- Bare `::app_permissions` in migration code: 0 (only in comments)
- CREATE OR REPLACE FUNCTION count: 3
- Qualified `::public.app_permissions` count: 4 (queue_batch_validation has 1, setup_email_ingestion has 1, update_lsp_banking_details has 1, plus the comment header describes the fix = 3 functional + 1 in setup_email_ingestion OR check = 4 total -- wait, actually it's: invoices.manage, email_settings.manage OR check, plus settings.manage = 3 actual casts, but setup_email_ingestion also has the OR branch making it appear in the permission call line)

Corrected verification:
- 3 functions present
- All permission casts use `::public.app_permissions`
- No bare casts in functional code
- GRANT statements preserved for all 3 functions

## Next Steps

- Run `pnpm --filter web supabase db push` to apply migration
- Run `pnpm supabase:web:typegen` to regenerate types

## Self-Check: PASSED
