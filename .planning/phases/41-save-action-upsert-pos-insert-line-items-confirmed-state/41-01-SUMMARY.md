---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
plan: 01
status: complete
requirements:
  - SAVE-01
  - SAVE-02
  - SAVE-04
---

# Plan 41-01 — Save RPC migration

## What was built

Added one new migration `apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql`
defining the SECURITY INVOKER PL/pgSQL function:

```
public.confirm_po_upload_one(
  p_account_id uuid,
  p_user_id   uuid,
  p_po        jsonb,
  p_line_items jsonb
) returns table(po_id uuid, was_insert boolean)
```

The function performs an atomic per-PO upsert:

1. **Path C lookup** (D-01/D-02): SELECT existing row by
   `(account_id, po_number, coalesce(revision, '') = coalesce(?, ''))`. We do NOT use
   `ON CONFLICT` because Postgres treats every NULL as distinct in unique constraints —
   the coalesce normalizes NULL revision to empty-string for matching only, while
   persisting NULL when no revision was provided.
2. **INSERT branch** (D-08): when no row matches, insert with
   `po_type='local_pick'`, `status='active'`, and `raw_file_url`/`raw_file_name`
   left NULL (D-09). Returns `was_insert = true`.
3. **UPDATE branch** (D-08): when a row matches, update only the editable header
   fields (`store_name`, `store_number`, `country`, `currency`, `supplier`, `order_date`).
   Never touches `po_type`, `status`, `created_at`, `created_by`, `raw_file_url`,
   `raw_file_name` — preserves admin-promoted statuses and operator-edited
   `po_type='ex_china'` across re-uploads. Returns `was_insert = false`.
4. **Line-items full-replace** (SAVE-02): `DELETE FROM po_line_items WHERE
   purchase_order_id = v_po_id AND account_id = p_account_id`, then `INSERT … FROM
   jsonb_array_elements(p_line_items)` preserving input order.

The function body is wrapped in an implicit transaction — line-item INSERT failures
roll back the header upsert. SECURITY INVOKER ensures every operation runs under
`auth.uid()` so the existing RLS policies on `purchase_orders` and `po_line_items`
enforce tenant scope (T-41-02 mitigation). `set search_path = ''` forces full
schema-qualification (T-41-03 mitigation).

## Migration applied + types regenerated

Operator confirmed:

- `pnpm --filter web supabase db push` → migration `20260426145100_trz13_po_save_rpc`
  appears in local `supabase migration list`.
- `pnpm supabase:web:typegen` → both `packages/supabase/src/database.types.ts` and
  `apps/web/lib/database.types.ts` now expose `confirm_po_upload_one` under
  `Database['public']['Functions']` with the expected `Args`/`Returns` shape:
  ```
  Args: { p_account_id, p_line_items, p_po, p_user_id }
  Returns: { po_id, was_insert }[]
  ```

## Key files

- `apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql` (NEW, +151 lines)
- `apps/web/lib/database.types.ts` (regenerated)
- `packages/supabase/src/database.types.ts` (regenerated)

## Commits

- `5bd14513` — `feat(41-01): add confirm_po_upload_one RPC migration`
- `<HEAD>` (this commit) — `chore(41-01): regenerate database types after db push`

## Acceptance check

| Acceptance criterion | Status |
|---|---|
| Migration file exists matching `*_trz13_po_save_rpc.sql` | ✓ |
| `create or replace function public.confirm_po_upload_one` present | ✓ |
| `security invoker` (NOT `security definer`) | ✓ |
| `set search_path = ''` | ✓ |
| `coalesce(revision, '')` Path C lookup | ✓ |
| INSERT defaults `po_type='local_pick'` + `status='active'` | ✓ |
| UPDATE branch excludes `po_type`/`status`/`created_*`/`raw_file_*` | ✓ |
| Line items target `po_line_items` (NOT legacy `purchase_order_line_items`) | ✓ |
| `grant execute … to authenticated, service_role` | ✓ |
| Migration applied locally + types regenerated | ✓ |

## Self-Check: PASSED

## Enables next

Plan 41-03 can now call `client.rpc('confirm_po_upload_one', { p_account_id, p_user_id, p_po, p_line_items })` with full type-checking. The four-arg signature and `{po_id, was_insert}[]` return shape are surfaced in the regenerated TypeScript types.
